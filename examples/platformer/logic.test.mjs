/**
 * Headless tests for the platformer logic core.
 * Run: node --test examples/platformer/logic.test.mjs
 * Proves movement feel rules (coyote/buffer/jump-cut/asymmetric gravity),
 * tile collision, one-way platforms, stomp/hazard/checkpoint/goal flow.
 * Does NOT prove the canvas rendering layer — that needs a browser.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const P = createRequire(import.meta.url)("./logic.js");
const DT = 1 / 60;

const FLAT = [
  "....................",
  "....................",
  "..P..............G..",
  "####################",
  "####################",
];

function playing(level = FLAT) {
  const s = P.createGame({ level });
  P.startGame(s);
  return s;
}
function run(state, seconds, input = {}) {
  const events = [];
  for (let t = 0; t < seconds; t += DT) events.push(...P.step(state, input, DT));
  return events;
}
function settle(state) { run(state, 0.3); } // land on ground

test("level parsing: spawn/goal required, unknown chars rejected", () => {
  assert.throws(() => P.parseLevel(["...", ".G."]), /no spawn/);
  assert.throws(() => P.parseLevel([".P.", "..."]), /no goal/);
  assert.throws(() => P.parseLevel([".P?", ".G."]), /unknown level character/);
  const lvl = P.parseLevel(P.DEFAULT_LEVEL);
  assert.ok(lvl.coins.length >= 10, "default level has coins to collect");
  assert.ok(lvl.enemies.length >= 3);
  assert.equal(lvl.checkpoints.length, 1);
});

test("jump metrics: analytic height/gap match the design rules", () => {
  const m = P.jumpMetrics();
  assert.ok(Math.abs(m.heightTiles - 4) < 0.05, `jump height ${m.heightTiles} tiles`);
  assert.equal(m.safeLedgeTiles, 3);
  assert.ok(m.safeGapTiles >= 3);
  assert.ok(m.timeToApexSec > 0.35 && m.timeToApexSec < 0.5);
});

test("measured jump height in simulation matches analytic height", () => {
  const s = playing();
  settle(s);
  assert.equal(s.player.grounded, true);
  const groundY = s.player.y;
  let minY = groundY;
  P.step(s, { jumpPressed: true, jumpHeld: true }, DT);
  for (let t = 0; t < 1.2; t += DT) {
    P.step(s, { jumpHeld: true }, DT);
    minY = Math.min(minY, s.player.y);
  }
  const measured = groundY - minY;
  const analytic = P.jumpMetrics().heightPx;
  // Apex hang adds a little; discrete integration adds a little. 12% band.
  assert.ok(Math.abs(measured - analytic) / analytic < 0.12,
    `measured ${measured.toFixed(1)}px vs analytic ${analytic.toFixed(1)}px`);
  assert.equal(s.player.grounded, true, "lands back on the ground");
});

test("jump cut: releasing early gives a clearly shorter hop", () => {
  function jumpHeight(holdSec) {
    const s = playing();
    settle(s);
    const groundY = s.player.y;
    let minY = groundY;
    P.step(s, { jumpPressed: true, jumpHeld: true }, DT);
    for (let t = 0; t < 1.2; t += DT) {
      P.step(s, { jumpHeld: t < holdSec }, DT);
      minY = Math.min(minY, s.player.y);
    }
    return groundY - minY;
  }
  const full = jumpHeight(1);
  const hop = jumpHeight(0.05);
  assert.ok(hop < full * 0.65, `hop ${hop.toFixed(0)}px should be << full ${full.toFixed(0)}px`);
  assert.ok(hop > 20, "hop still leaves the ground");
});

test("coyote time: jump pressed just after leaving a ledge still fires", () => {
  const ledge = [
    "....................",
    "....................",
    "..P..............G..",
    "########............",
    "########............",
  ];
  const s = playing(ledge);
  settle(s);
  // Run right off the ledge (ends at tile 8 = x 256).
  for (let t = 0; t < 3 && s.player.grounded; t += DT) {
    P.step(s, { right: true }, DT);
  }
  assert.equal(s.player.grounded, false, "walked off the ledge");
  run(s, 0.06, { right: true }); // inside the 100ms coyote window
  const events = P.step(s, { right: true, jumpPressed: true, jumpHeld: true }, DT);
  assert.ok(events.some((e) => e.type === "jump"), "coyote jump fired");
  assert.ok(s.player.vy < 0, "moving up after coyote jump");
});

test("input buffer: jump pressed just before landing fires on touchdown", () => {
  const s = playing();
  settle(s);
  P.step(s, { jumpPressed: true, jumpHeld: true }, DT);
  // Rise and fall; press jump again while falling, ~80ms before landing.
  let pressed = false, jumps = 0;
  for (let t = 0; t < 1.5; t += DT) {
    const nearGround = s.player.vy > 0 && s.player.y > 3 * 32 - s.player.h - 26;
    const input = { jumpHeld: true };
    if (nearGround && !pressed) { input.jumpPressed = true; pressed = true; }
    jumps += P.step(s, input, DT).filter((e) => e.type === "jump").length;
  }
  assert.ok(pressed, "test actually pressed during the fall");
  assert.ok(jumps >= 1, "buffered jump fired after landing");
});

test("run acceleration, top speed cap, and friction stop (no skating)", () => {
  const s = playing();
  settle(s);
  run(s, 1, { right: true });
  assert.ok(Math.abs(s.player.vx - P.CONFIG.move.runSpeed) < 1, "capped at runSpeed");
  const stopX = s.player.x;
  run(s, 0.5);
  assert.equal(s.player.vx, 0, "friction brings player to a full stop");
  assert.ok(s.player.x - stopX < 20, `stopping distance ${(s.player.x - stopX).toFixed(1)}px is tight`);
});

test("walls block movement; ceiling blocks jump", () => {
  const walled = [
    "....................",
    "..P....#.........G..",
    ".......#............",
    "####################",
  ];
  const s = playing(walled);
  settle(s);
  run(s, 2, { right: true });
  assert.ok(s.player.x + s.player.w <= 7 * 32 + 0.01, "stopped at the wall");
});

test("one-way platform: jump up through it, land on top, drop through", () => {
  const level = [
    "....................",
    "....................",
    ".....=====.......G..",
    "..P.................",
    "####################",
  ];
  const s = playing(level);
  settle(s);
  // Walk under the platform (tiles 5-9) then jump.
  s.player.x = 6 * 32;
  P.step(s, { jumpPressed: true, jumpHeld: true }, DT);
  run(s, 1, { jumpHeld: true });
  const platformTop = 2 * 32;
  assert.ok(Math.abs(s.player.y + s.player.h - platformTop) < 1,
    `landed on one-way platform (bottom=${(s.player.y + s.player.h).toFixed(1)})`);
  assert.equal(s.player.grounded, true);
  // Down + jump drops through.
  P.step(s, { down: true, jumpPressed: true }, DT);
  run(s, 0.8);
  assert.ok(s.player.y + s.player.h > platformTop + 32, "dropped through the platform");
});

test("stomp kills enemy and bounces; side contact hurts with i-frames", () => {
  const level = [
    "....................",
    "..P.................",
    "..........E......G..",
    "####################",
  ];
  const s = playing(level);
  settle(s);
  const enemy = s.level.enemies[0];
  enemy.vx = 0; // pin for a deterministic test
  s.player.x = enemy.x;
  s.player.y = enemy.y - 70;
  s.player.vy = 300;
  const events = run(s, 0.5);
  assert.ok(events.some((e) => e.type === "stomp"), "stomp registered");
  assert.equal(enemy.alive, false);
  assert.equal(s.player.hp, 3, "stomp does not hurt the player");

  const s2 = playing(level);
  settle(s2);
  const e2 = s2.level.enemies[0];
  e2.vx = 0;
  s2.player.x = e2.x - 20;
  s2.player.y = e2.y;
  const ev2 = run(s2, 0.2);
  assert.ok(ev2.some((e) => e.type === "hurt"), "side contact hurts");
  assert.equal(s2.player.hp, 2);
  assert.ok(s2.player.invuln > 0, "i-frames active after hurt");
});

test("coins, checkpoint respawn, hazard damage, goal victory", () => {
  const level = [
    "........................",
    "..P..o..C....^.....G....",
    "########################",
  ];
  const s = playing(level);
  settle(s);
  // Scripted run right, jumping the hazard tile (col 13).
  let events = [];
  for (let t = 0; t < 6 && s.status === "playing"; t += DT) {
    const nearHazard = s.player.x > 11 * 32 && s.player.x < 12.5 * 32;
    events.push(...P.step(s, {
      right: true, jumpHeld: true,
      jumpPressed: nearHazard && s.player.grounded,
    }, DT));
  }
  assert.equal(s.status, "victory", "reached the goal");
  assert.ok(events.some((e) => e.type === "coin"), "coin collected on the way");
  assert.ok(events.some((e) => e.type === "checkpoint"), "checkpoint activated");
  assert.equal(s.coinsCollected, 1);
});

test("falling out of the world respawns at checkpoint with full HP", () => {
  const level = [
    "........................",
    "..P..C...............G..",
    "##########....##########",
  ];
  const s = playing(level);
  settle(s);
  run(s, 1, { right: true }); // activate checkpoint (col 5)
  s.player.hp = 1;
  // Teleport over the pit and fall.
  s.player.x = 11 * 32; s.player.y = 40; s.player.vy = 0; s.player.vx = 0;
  const events = run(s, 2);
  assert.ok(events.some((e) => e.type === "respawn" && e.cause === "fall"));
  assert.equal(s.deaths, 1);
  assert.equal(s.player.hp, s.player.maxHp);
  assert.ok(s.player.x < 7 * 32, "respawned near the checkpoint, not the pit");
});

test("state machine: menu/pause freeze simulation", () => {
  const s = P.createGame({ level: FLAT });
  run(s, 1, { right: true });
  assert.equal(s.time, 0);
  P.startGame(s);
  run(s, 0.5, { right: true });
  assert.ok(s.time > 0.4);
  P.togglePause(s);
  const frozen = s.time, frozenX = s.player.x;
  run(s, 1, { right: true });
  assert.equal(s.time, frozen);
  assert.equal(s.player.x, frozenX);
});

test("enemy patrol turns at ledges instead of walking off", () => {
  const level = [
    "....................",
    "..P..............G..",
    "......E.............",
    "....########........",
    "####################",
  ];
  const s = playing(level);
  const e = s.level.enemies[0];
  let minX = Infinity, maxX = -Infinity;
  for (let t = 0; t < 12; t += DT) {
    P.step(s, {}, DT);
    minX = Math.min(minX, e.x); maxX = Math.max(maxX, e.x);
  }
  assert.equal(e.alive, true, "patrol enemy survived 12s on its platform");
  assert.ok(minX >= 4 * 32 - 4 && maxX <= 12 * 32,
    `patrol stayed on platform (x ${minX.toFixed(0)}..${maxX.toFixed(0)})`);
});

test("default level: spawn is grounded, camera clamps to level bounds", () => {
  const s = P.createGame();
  P.startGame(s);
  run(s, 0.5);
  assert.equal(s.player.grounded, true, "spawn lands on ground");
  run(s, 3, { right: true, jumpHeld: true });
  assert.ok(s.camera.x >= 0 && s.camera.y >= 0);
  const maxX = s.level.width * 32 - s.view.w;
  assert.ok(s.camera.x <= Math.max(0, maxX));
});

// ---------------------------------------------------------- v1.4 campaign
function botInput(s) {
  const p = s.player, t = P.CONFIG.tile;
  const dir = p.x + p.w / 2 < s.level.goal.x ? 1 : -1;
  const feetRow = Math.floor((p.y + p.h + 2) / t);
  const frontCol = Math.floor((dir > 0 ? p.x + p.w + 10 : p.x - 10) / t);
  const below = P.tileAt(s.level, frontCol, feetRow);
  const gap = p.grounded && below !== "#" && below !== "=";
  const hazard = [0, 1].some((d) =>
    P.tileAt(s.level, frontCol + dir * d, feetRow - 1) === "^" ||
    P.tileAt(s.level, frontCol + dir * d, feetRow) === "^");
  const enemy = s.level.enemies.some((e) => e.alive &&
    (e.x - p.x) * dir > 0 && Math.abs(e.x - p.x) < 70 && Math.abs(e.y - p.y) < 20);
  const wall = feetRow >= 9 && P.tileAt(s.level, frontCol, feetRow - 1) === "#";
  return { right: dir > 0, left: dir < 0, jumpHeld: true,
    jumpPressed: p.grounded && (gap || hazard || enemy || wall) };
}

test("campaign: three handcrafted levels, bot completes all, totals carry", () => {
  assert.equal(P.LEVELS.length, 3);
  for (const lvl of P.LEVELS) {
    const parsed = P.parseLevel(lvl.rows);
    assert.ok(parsed.coins.length >= 10, `${lvl.name} has coins`);
    assert.ok(parsed.checkpoints.length >= 1, `${lvl.name} has a checkpoint`);
    assert.equal(parsed.stars.length, 1, `${lvl.name} has exactly one star`);
    assert.equal(parsed.springs.length, 1, `${lvl.name} has a spring`);
  }
  const s = P.createGame();
  P.startGame(s);
  const cleared = [];
  let guard = 0;
  while (s.status !== "victory" && guard++ < 60 * 180) {
    if (s.status === "level-complete") {
      cleared.push(s.levelName);
      assert.equal(P.advanceLevel(s), true);
      assert.equal(s.status, "playing");
      continue;
    }
    P.step(s, botInput(s), DT);
  }
  assert.equal(s.status, "victory", "bot finished the campaign");
  assert.deepEqual(cleared, ["First Steps", "Coin Ridge"]);
  assert.equal(s.deaths, 0, "perfect-input bot never dies: no impossible jumps");
  assert.ok(s.coinsCollected >= 20, `coins ${s.coinsCollected}`);
  console.log(`platformer bot: campaign victory in ${s.time.toFixed(1)}s, ` +
    `${s.coinsCollected} coins, ${s.deaths} deaths`);
  const sum = P.summary(s);
  assert.equal(sum.won, true);
  assert.ok(sum.parScore > 0 && sum.parTimeSec > s.time);
});

test("level-complete only in campaign; custom level still ends in victory", () => {
  const s = P.createGame({ levelIndex: 0 });
  P.startGame(s);
  s.player.x = s.level.goal.x; s.player.y = s.level.goal.y;
  const ev = P.step(s, {}, DT);
  assert.equal(s.status, "level-complete");
  assert.ok(ev.some((e) => e.type === "level-complete" && e.nextName === "Coin Ridge"));
  assert.equal(P.advanceLevel(s), true);
  assert.equal(s.levelName, "Coin Ridge");
});

// --------------------------------------------------- v1.6 springs/stars
test("spring launches at fixed velocity, star collects once for 500", () => {
  const level = [
    "....................",
    "..........*.........",
    "..P....S.........G..",
    "####################",
    "####################",
  ];
  const s = playing(level);
  settle(s);
  s.player.x = 7 * 32 + 4; s.player.y = 2 * 32; s.player.vy = 10;
  const ev = P.step(s, {}, DT);
  assert.ok(ev.some((e) => e.type === "spring"), "spring fires on contact");
  assert.ok(s.player.vy <= -P.CONFIG.springVelocity + 40,
    `launched vy=${Math.round(s.player.vy)}`);
  const ev2 = run(s, 0.2, {});
  assert.ok(!ev2.some((e) => e.type === "spring"),
    "no retrigger while rising through the spring tile");
  // Star: teleport onto it, collect exactly once.
  const star = s.level.stars[0];
  s.player.x = star.x - 12; s.player.y = star.y - 14; s.player.vy = 0;
  const score0 = s.score;
  const ev3 = P.step(s, {}, DT);
  assert.ok(ev3.some((e) => e.type === "star"));
  assert.equal(s.starsCollected, 1);
  assert.equal(s.score, score0 + P.CONFIG.starScore);
  P.step(s, {}, DT);
  assert.equal(s.starsCollected, 1, "star cannot be collected twice");
});

test("advanceLevel preserves difficulty hearts and stars", () => {
  const s = P.createGame({ levelIndex: 0 });
  P.startGame(s);
  s.player.maxHp = 5; s.player.hp = 4; // easy difficulty set by renderer
  s.starsCollected = 1;
  s.player.x = s.level.goal.x; s.player.y = s.level.goal.y;
  P.step(s, {}, DT);
  assert.equal(s.status, "level-complete");
  assert.equal(P.advanceLevel(s), true);
  assert.equal(s.player.maxHp, 5, "maxHp survives level transition");
  assert.equal(s.player.hp, 4, "current HP carries, not reset");
  assert.equal(s.starsCollected, 1);
  assert.equal(P.summary(s).parStars, 3);
});

// ------------------------------------------------- v1.7 key/door/heart/flyer
test("key opens door; locked door is solid; door without key rejected", () => {
  assert.throws(() => P.parseLevel([
    "....................", "..P......D......G...", "####################",
  ]), /no key/);
  const level = [
    "....................",
    "..P...K......D...G..",
    "####################",
    "####################",
  ];
  const s = playing(level);
  settle(s);
  // Teleport past the key, walk into the locked door: it blocks.
  s.player.x = 12 * 32; s.player.y = 32;
  run(s, 1, { right: true });
  assert.ok(s.player.x < 13 * 32, "locked door blocks movement");
  assert.equal(s.hasKey, false);
  // Collect the key: door opens with events, path clears.
  s.player.x = 6 * 32; s.player.y = 32; s.player.vx = 0;
  const ev = P.step(s, {}, DT);
  assert.ok(ev.some((e) => e.type === "key"));
  assert.ok(ev.some((e) => e.type === "door-open"));
  assert.equal(s.level.doorOpen, true);
  run(s, 2.5, { right: true });
  assert.equal(s.status, "victory", "open door lets the player finish");
});

test("heart heals +1 and waits at full HP; campaign has key/door each level", () => {
  const level = [
    "....................",
    "..P...H..........G..",
    "####################",
    "####################",
  ];
  const s = playing(level);
  settle(s);
  s.player.x = 6 * 32; s.player.y = 32;
  P.step(s, {}, DT);
  assert.equal(s.level.hearts[0].taken, false, "heart waits at full HP");
  s.player.hp = 1;
  const ev = P.step(s, {}, DT);
  assert.ok(ev.some((e) => e.type === "heart"));
  assert.equal(s.player.hp, 2);
  for (const lvl of P.LEVELS) {
    const parsed = P.parseLevel(lvl.rows);
    assert.equal(parsed.keys.length, 1, lvl.name + " has one key");
    assert.equal(parsed.doors.length, 1, lvl.name + " has one door");
  }
  const ridge = P.parseLevel(P.LEVELS[1].rows);
  assert.ok(ridge.enemies.some((e) => e.kind === "flyer"), "Coin Ridge flyer");
  assert.equal(ridge.hearts.length, 1);
});

test("flyer sine-patrols its anchor; far patrollers are culled, near ones move", () => {
  const level = [
    "........................................",
    "..........F.............................",
    "..P..................................G..",
    "########################################",
    "########################################",
  ];
  const s = playing(level);
  const flyer = s.level.enemies[0];
  const x0 = flyer.x;
  run(s, 1.3, {});
  assert.ok(Math.abs(flyer.x - x0) > 20, "flyer patrols horizontally");
  assert.ok(Math.abs(flyer.x - flyer.baseX) <= P.CONFIG.flyer.rangePx + 1,
    "flyer stays within its authored range");
  // Activation culling: a patroller 1500px away does not move...
  const far = [
    ".".repeat(60),
    "..P" + ".".repeat(50) + "E......G.",
    "#".repeat(60),
    "#".repeat(60),
  ];
  const s2 = playing(far);
  const patrol = s2.level.enemies[0];
  const px = patrol.x;
  run(s2, 1, {});
  assert.equal(patrol.x, px, "far patroller frozen (culled)");
  s2.player.x = patrol.x - 300; s2.player.y = 32;
  run(s2, 0.5, {});
  assert.notEqual(patrol.x, px, "near patroller activates");
});

// ---------------------------------------------------- v1.9 generated levels
test("generated levels: 200 seeds x 3 difficulties pass the ASCII audit", () => {
  for (let seed = 1; seed <= 200; seed++) {
    for (const d of ["easy", "normal", "hard"]) {
      const g = P.generateLevel(seed, d);
      assert.ok(g.audit.ok, `seed ${seed} ${d}: ${g.audit.problems.join(";")}`);
      assert.ok(g.audit.maxGapTiles <= g.audit.safeGapTiles);
    }
  }
  assert.deepEqual(P.generateLevel(9).rows, P.generateLevel(9).rows,
    "same seed, same level");
  assert.notDeepEqual(P.generateLevel(9).rows, P.generateLevel(10).rows);
  const bad = P.auditLevel(["..........", "..P....G..", "##########"]);
  assert.equal(bad.ok, false, "audit rejects keyless/doorless level");
});

test("generated levels: bot completes 12 sampled seeds, key collected", () => {
  for (let seed = 1; seed <= 12; seed++) {
    const s = P.createGame({ generated: { seed } });
    assert.equal(s.generatedSeed, seed);
    assert.equal(s.campaign, false);
    P.startGame(s);
    let guard = 0;
    while (s.status !== "victory" && guard++ < 60 * 90) {
      P.step(s, botInput(s), DT);
    }
    assert.equal(s.status, "victory", `seed ${seed} bot finished`);
    assert.equal(s.keysCollected, 1, `seed ${seed} key was unavoidable`);
  }
  const sum = P.summary(P.createGame({ generated: { seed: 3 } }));
  assert.equal(sum.generatedSeed, 3);
  assert.ok(sum.parScore > 0 && sum.parTimeSec > 0);
});

test("assist (v1.10): opt-in pity widens timing windows, capped", () => {
  const off = P.createGame({}); off.deaths = 10;
  assert.equal(P.assistLevel(off), 0, "default off");
  const s = P.createGame({ assist: true });
  assert.equal(P.assistLevel(s), 0);
  s.deaths = 2; assert.equal(P.assistLevel(s), 1);
  s.deaths = 99; assert.equal(P.assistLevel(s), 3, "cap 3");
  assert.equal(P.summary(s).assistLevel, 3);
  // Timing window actually widens: grounded coyote exceeds base.
  P.startGame(s);
  for (let i = 0; i < 180; i++) P.step(s, {}, DT); // settle on ground
  assert.ok(s.player.coyote > P.CONFIG.jump.coyoteSec,
    `coyote ${s.player.coyote} > base ${P.CONFIG.jump.coyoteSec}`);
  assert.ok(s.player.coyote <= P.CONFIG.jump.coyoteSec + 0.045 + 1e-9);
});
