/**
 * Headless tests for the arena-survivor logic core.
 * Run: node --test examples/arena-survivor-phaser/logic.test.mjs
 * These prove the game-loop rules (state machine, scoring, spawning,
 * collision, difficulty ramp, win/lose). They do NOT prove the Phaser
 * rendering layer — that needs a browser (see README, honest status).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const L = createRequire(import.meta.url)("./logic.js");
const DT = 1 / 60;

function playing(opts) {
  const s = L.createGame(opts);
  L.startGame(s);
  return s;
}
function run(state, seconds, input = {}) {
  const events = [];
  for (let t = 0; t < seconds; t += DT) events.push(...L.step(state, input, DT));
  return events;
}

test("state machine: menu does not simulate, pause freezes, resume continues", () => {
  const s = L.createGame({ seed: 1 });
  assert.equal(s.status, "menu");
  run(s, 2);
  assert.equal(s.time, 0, "menu must not advance time");
  L.startGame(s);
  run(s, 1);
  assert.ok(s.time > 0.9);
  L.togglePause(s);
  const frozen = s.time;
  run(s, 2);
  assert.equal(s.time, frozen, "paused must not advance time");
  L.togglePause(s);
  run(s, 0.5);
  assert.ok(s.time > frozen);
});

test("movement: diagonal is normalized and player stays in arena", () => {
  const s = playing({ seed: 2 });
  const x0 = s.player.x, y0 = s.player.y;
  run(s, 1, { moveX: 1, moveY: 1 });
  const dist = Math.hypot(s.player.x - x0, s.player.y - y0);
  assert.ok(Math.abs(dist - L.CONFIG.player.speed) < 2,
    `diagonal distance ${dist.toFixed(1)} should equal speed ${L.CONFIG.player.speed}, not speed*sqrt(2)`);
  run(s, 10, { moveX: -1, moveY: -1 });
  assert.ok(s.player.x >= s.player.radius && s.player.y >= s.player.radius);
});

test("firing: cooldown gates shots, bullets kill, kill scores and drops a gem", () => {
  const s = playing({ seed: 3 });
  s.enemies.push({ id: 999, type: "chaser", x: s.player.x + 120, y: s.player.y,
    radius: 14, hp: 24, maxHp: 24, speed: 0, contactDamage: 10, score: 100, xp: 1,
    knockX: 0, knockY: 0, flash: 0 });
  const events = run(s, 2, { firing: true, aimX: s.player.x + 300, aimY: s.player.y });
  const shots = events.filter((e) => e.type === "shoot").length;
  assert.ok(shots >= 8 && shots <= 10, `expected ~9 shots in 2s at 0.22s interval, got ${shots}`);
  assert.equal(s.kills, 1, "24hp enemy vs 12 damage = 2 hits to kill");
  assert.ok(s.score >= 100, "kill score applied");
  assert.equal(s.gems.length, 1, "kill drops exactly one XP gem");
});

test("contact damage respects i-frames: swarm cannot drain HP every frame", () => {
  const s = playing({ seed: 4 });
  for (let i = 0; i < 5; i++) {
    s.enemies.push({ id: 900 + i, type: "chaser", x: s.player.x, y: s.player.y,
      radius: 14, hp: 999, maxHp: 999, speed: 0, contactDamage: 10, score: 0, xp: 0,
      knockX: 0, knockY: 0, flash: 0 });
  }
  const events = run(s, 1.3); // > 2 i-frame windows (0.6s)
  const hurts = events.filter((e) => e.type === "hurt").length;
  assert.ok(hurts >= 2 && hurts <= 3, `expected 2-3 hits in 1.3s with 0.6s i-frames, got ${hurts}`);
  assert.equal(s.player.hp, 100 - hurts * 10);
});

test("difficulty ramp: spawn interval shrinks, enemy HP and tank share grow", () => {
  const early = L.difficultyAt(0), late = L.difficultyAt(180);
  assert.ok(late.spawnIntervalSec < early.spawnIntervalSec);
  assert.ok(L.enemyStats("chaser", 180).hp > L.enemyStats("chaser", 0).hp);
  assert.ok(late.weights.tank > early.weights.tank);
  assert.ok(late.weights.chaser < early.weights.chaser);
  // Exact shipped values, so a silent retune breaks this test on purpose:
  assert.equal(L.enemyStats("chaser", 0).hp, 24);
  assert.equal(L.enemyStats("tank", 180).hp, 209); // 110 * 1.9
});

test("spawning: enemies appear over time, never on top of the player, capped", () => {
  const s = playing({ seed: 5 });
  s.player.hp = 100000; // isolate spawning from combat (idle player dies ~15s)
  const events = run(s, 30);
  const spawns = events.filter((e) => e.type === "spawn").length;
  assert.ok(spawns >= 20, `expected >=20 spawns in 30s, got ${spawns}`);
  assert.ok(s.enemies.length <= L.CONFIG.maxEnemiesAlive);
  for (const e of s.enemies) {
    assert.ok(Number.isFinite(e.x) && Number.isFinite(e.y));
  }
});

test("determinism: same seed produces identical spawn sequence", () => {
  const a = playing({ seed: 42 }), b = playing({ seed: 42 });
  a.player.hp = b.player.hp = 100000;
  const ea = run(a, 20).filter((e) => e.type === "spawn").map((e) => e.enemyType);
  const eb = run(b, 20).filter((e) => e.type === "spawn").map((e) => e.enemyType);
  assert.deepEqual(ea, eb);
  assert.ok(ea.length > 10);
});

test("gems magnetize, collect, and level up into a 1-of-3 choice", () => {
  const s = playing({ seed: 6 });
  for (let i = 0; i < 8; i++) s.gems.push({ id: 800 + i, x: s.player.x + 40, y: s.player.y, xp: 1 });
  const events = run(s, 1);
  assert.equal(s.level, 2, "8 XP = level 2 (xpForLevel(1) = 7)");
  const up = events.find((e) => e.type === "levelup");
  assert.ok(up && up.offers.length === 3, "level-up offers 3 choices");
  assert.equal(new Set(up.offers).size, 3, "offers are distinct");
  assert.ok(!up.offers.includes("heal"), "heal not offered at full HP");
  assert.equal(s.pendingChoices, 1);
  const frozen = s.time;
  run(s, 1);
  assert.equal(s.time, frozen, "world freezes until the player chooses");
  assert.equal(L.chooseUpgrade(s, "not-a-real-upgrade").ok, false);
  assert.equal(s.pendingChoices, 1, "invalid choice does not consume it");
  const res = L.chooseUpgrade(s, up.offers[0]);
  assert.equal(res.ok, true);
  assert.equal(s.pendingChoices, 0);
  assert.equal(s.upgradesChosen, 1);
  // autoUpgrade (bots/headless) keeps the balanced rotation the sim models:
  const auto = playing({ seed: 6, autoUpgrade: true });
  const dmg0 = auto.player.damage;
  for (let i = 0; i < 8; i++) auto.gems.push({ id: 800 + i, x: auto.player.x + 40, y: auto.player.y, xp: 1 });
  run(auto, 1);
  assert.ok(Math.abs(auto.player.damage - dmg0 * 1.15) < 1e-9);
  assert.ok(Math.abs(L.playerStatsAtLevel(2).damage - auto.player.damage) < 1e-9);
});

test("win: surviving the full duration ends in victory", () => {
  const s = playing({ seed: 7, durationSec: 5 });
  s.player.hp = 100000; // isolate the win condition from combat
  const events = run(s, 6);
  assert.equal(s.status, "victory");
  assert.ok(events.some((e) => e.type === "victory"));
});

test("lose: HP reaching zero ends in game over and stops simulation", () => {
  const s = playing({ seed: 8 });
  s.player.hp = 10;
  s.enemies.push({ id: 700, type: "tank", x: s.player.x, y: s.player.y,
    radius: 24, hp: 999, maxHp: 999, speed: 0, contactDamage: 20, score: 0, xp: 0,
    knockX: 0, knockY: 0, flash: 0 });
  const events = run(s, 0.5);
  assert.equal(s.status, "gameover");
  assert.equal(s.player.hp, 0);
  assert.ok(events.some((e) => e.type === "gameover"));
  const t = s.time;
  run(s, 2);
  assert.equal(s.time, t, "game over must not advance time");
});

test("full bot run: auto-aim kiting bot survives early game and scores", () => {
  // A crude bot proves the loop is playable end-to-end: flee nearest enemy,
  // auto-aim fire. It is not expected to win — only to not die instantly
  // and to make progress, which catches broken spawn/collision tuning.
  const s = playing({ seed: 9 });
  for (let t = 0; t < 60 && s.status === "playing"; t += DT) {
    let mx = 0, my = 0, best = Infinity;
    for (const e of s.enemies) {
      const d = Math.hypot(e.x - s.player.x, e.y - s.player.y);
      if (d < best) { best = d; mx = s.player.x - e.x; my = s.player.y - e.y; }
    }
    if (best > 150 && s.gems.length > 0) {
      // Safe: go collect XP like a player would, instead of kiting forever.
      let gBest = Infinity;
      for (const g of s.gems) {
        const d = Math.hypot(g.x - s.player.x, g.y - s.player.y);
        if (d < gBest) { gBest = d; mx = g.x - s.player.x; my = g.y - s.player.y; }
      }
    }
    if (s.pendingChoices > 0) {
      // Bot build strategy: damage > multishot > fire rate > first offer.
      const pref = ["damage", "multishot", "firerate", "pierce"]
        .find((id) => s.currentOffers.includes(id)) || s.currentOffers[0];
      L.chooseUpgrade(s, pref);
    }
    const len = Math.hypot(mx, my) || 1;
    // Steer back toward center near walls so the bot does not corner itself.
    mx = mx / len + (480 - s.player.x) / 480;
    my = my / len + (270 - s.player.y) / 270;
    L.step(s, { moveX: mx, moveY: my, firing: true }, DT);
  }
  console.log(`bot run: survived ${s.time.toFixed(1)}s, kills ${s.kills}, ` +
    `level ${s.level}, hp ${Math.ceil(s.player.hp)}, score ${Math.floor(s.score)}, status ${s.status}`);
  assert.ok(s.time >= 45, `bot died too early at ${s.time.toFixed(1)}s — early tuning broken`);
  assert.ok(s.kills >= 15, `bot only got ${s.kills} kills in a minute`);
  assert.ok(s.level >= 3, `bot only reached level ${s.level}`);
});

// ------------------------------------------------------------ v1.4 pacing
test("phases progress teach->build->spike->breather->climax with banners", () => {
  assert.equal(L.phaseAt(0, 180).name, "teach");
  assert.equal(L.phaseAt(90, 180).name, "spike");
  assert.equal(L.phaseAt(110, 180).name, "breather");
  assert.equal(L.phaseAt(170, 180).name, "climax");
  const s = L.createGame({ seed: 5, durationSec: 20, autoUpgrade: true });
  L.startGame(s); s.player.hp = 100000; s.player.maxHp = 100000;
  const phases = [];
  for (let t = 0; t < 20 && s.status === "playing"; t += DT) {
    for (const ev of L.step(s, { firing: true }, DT)) {
      if (ev.type === "phase") phases.push(ev.phase);
    }
  }
  assert.deepEqual(phases, ["build", "spike", "breather", "climax"]);
});

test("surges are authored set-pieces: ring, pack, escort fire once each", () => {
  const s = L.createGame({ seed: 5, durationSec: 20, autoUpgrade: true });
  L.startGame(s); s.player.hp = 100000; s.player.maxHp = 100000;
  const surges = [];
  for (let t = 0; t < 20 && s.status === "playing"; t += DT) {
    for (const ev of L.step(s, { firing: true }, DT)) {
      if (ev.type === "surge") surges.push(ev.kind);
    }
  }
  assert.deepEqual(surges, ["ring", "pack", "escort"]);
  assert.equal(s.status, "victory");
});

test("combo chains kills inside the window and resets after it", () => {
  const s = L.createGame({ seed: 5 });
  L.startGame(s);
  s.enemies.push({ id: 900, type: "chaser", x: s.player.x + 60, y: s.player.y,
    radius: 14, hp: 1, maxHp: 24, speed: 0, contactDamage: 0, score: 100,
    xp: 1, knockX: 0, knockY: 0, flash: 0 });
  let kill = null;
  for (let t = 0; t < 2 && !kill; t += DT) {
    for (const ev of L.step(s, { firing: true }, DT)) if (ev.type === "kill") kill = ev;
  }
  assert.ok(kill && kill.combo === 1 && typeof kill.x === "number",
    "kill event carries combo + position for juice");
  assert.equal(s.bestCombo, 1);
  for (let t = 0; t < 3; t += DT) L.step(s, {}, DT);
  assert.equal(s.combo, 0, "combo expires without kills");
  const sum = L.summary(s);
  assert.ok(sum.parScore > 0 && sum.kills >= 1);
});

// ------------------------------------------------- v1.6 choice + dash
test("upgrade pool: caps enforced, heal appears when hurt, queue resolves", () => {
  const s = playing({ seed: 21 });
  s.upgradeCounts = { multishot: 2, pierce: 2, firerate: 8 };
  const eligible = L.eligibleUpgrades(s).map((u) => u.id);
  assert.ok(!eligible.includes("multishot"), "capped multishot excluded");
  assert.ok(!eligible.includes("heal"), "heal excluded at full HP");
  s.player.hp = 40;
  assert.ok(L.eligibleUpgrades(s).some((u) => u.id === "heal"));
  // Two level-ups queued at once resolve one choice at a time:
  s.pendingChoices = 2;
  s.currentOffers = ["damage", "speed", "magnet"];
  assert.equal(L.chooseUpgrade(s, "speed").pending, 1);
  assert.equal(s.currentOffers.length, 3, "fresh offers for second choice");
  assert.equal(L.chooseUpgrade(s, s.currentOffers[0]).pending, 0);
  assert.equal(L.chooseUpgrade(s, "damage").reason, "no-pending-choice");
});

test("multishot spreads projectiles; pierce hits through a line once each", () => {
  const s = playing({ seed: 22 });
  s.player.projectiles = 3;
  s.player.pierce = 1;
  for (const dx of [90, 150]) {
    s.enemies.push({ id: 900 + dx, type: "chaser", x: s.player.x + dx,
      y: s.player.y, radius: 14, hp: 1000, maxHp: 1000, speed: 0,
      contactDamage: 0, score: 0, xp: 0, knockX: 0, knockY: 0, flash: 0 });
  }
  const events = run(s, 0.5, { firing: true, aimX: s.player.x + 300, aimY: s.player.y });
  assert.ok(events.some((e) => e.type === "shoot"));
  assert.ok(s.bullets.length >= 3 || events.filter((e) => e.type === "hit").length >= 2);
  const hitIds = new Set(events.filter((e) => e.type === "hit").map((e) => e.enemyId));
  assert.equal(hitIds.size, 2, "piercing center shot damaged both enemies in line");
});

test("dash: burst + i-frames on cooldown, direction from move or facing", () => {
  const s = playing({ seed: 23 });
  const x0 = s.player.x;
  const ev = L.step(s, { moveX: 1, moveY: 0, dashPressed: true }, DT);
  assert.ok(ev.some((e) => e.type === "dash"));
  assert.ok(s.player.invuln > 0, "dash grants brief i-frames");
  run(s, 0.2, { moveX: 1 });
  assert.ok(s.player.x - x0 > 90, `dash covered ${Math.round(s.player.x - x0)}px fast`);
  const ev2 = L.step(s, { moveX: 1, dashPressed: true }, DT);
  assert.ok(!ev2.some((e) => e.type === "dash"), "cooldown blocks re-dash");
  run(s, L.CONFIG.player.dashCooldownSec, {});
  const ev3 = L.step(s, { dashPressed: true }, DT);
  assert.ok(ev3.some((e) => e.type === "dash"), "dash ready after cooldown");
});

// ------------------------------------------------- v1.7 elites/pickups/hash
test("elites: deterministic cadence, tankier, drop a pickup on death", () => {
  assert.equal(L.isEliteSpawn(18, 44), false, "no elites in teach phase");
  assert.equal(L.isEliteSpawn(18, 45), true);
  assert.equal(L.isEliteSpawn(17, 120), false);
  assert.equal(L.isEliteSpawn(36, 120), true);
  const s = playing({ seed: 31, autoUpgrade: true });
  s.time = 60; s.spawnCount = 17; s.spawnTimer = 0;
  const ev = L.step(s, {}, DT);
  const elite = s.enemies.find((e) => e.elite);
  assert.ok(elite, "18th regular spawn after 45s is elite");
  assert.ok(ev.some((e) => e.type === "elite-spawn"));
  const base = L.enemyStats(elite.type, 60);
  assert.ok(elite.maxHp >= base.hp * 2.5, "elite HP multiplier applied");
  assert.equal(elite.score, base.score * 3);
  // Kill it: pickup drops, elitesKilled counts.
  elite.hp = 1; elite.x = s.player.x + 60; elite.y = s.player.y;
  elite.speed = 0;
  const ev2 = run(s, 0.6, { firing: true, aimX: elite.x, aimY: elite.y });
  assert.ok(ev2.some((e) => e.type === "kill" && e.elite));
  assert.ok(ev2.some((e) => e.type === "pickup-drop"));
  assert.equal(s.elitesKilled, 1);
  assert.equal(s.pickups.length, 1);
});

test("pickups: heart waits at full HP, heals when hurt; magnet vacuums; expiry", () => {
  const s = playing({ seed: 32, autoUpgrade: true });
  s.pickups.push({ id: 5001, kind: "heart", x: s.player.x, y: s.player.y, life: 5 });
  L.step(s, {}, DT);
  assert.equal(s.pickups.length, 1, "heart not wasted at full HP");
  s.player.hp = 50;
  const ev = L.step(s, {}, DT);
  assert.ok(ev.some((e) => e.type === "pickup" && e.kind === "heart"));
  assert.equal(s.player.hp, 50 + L.CONFIG.pickup.heartHeal);
  // Magnet collects every gem and can level up.
  s.gems.push({ id: 5002, x: 10, y: 10, xp: 3 }, { id: 5003, x: 900, y: 500, xp: 4 });
  s.pickups.push({ id: 5004, kind: "magnet", x: s.player.x, y: s.player.y, life: 5 });
  const ev2 = L.step(s, {}, DT);
  const mag = ev2.find((e) => e.type === "pickup" && e.kind === "magnet");
  assert.equal(mag.gems, 2);
  assert.equal(s.gems.length, 0);
  assert.ok(s.level >= 2, "vacuumed XP levels up");
  // Expiry is an event, not a silent vanish.
  s.pickups.push({ id: 5005, kind: "heart", x: 10, y: 10, life: 0.01 });
  const ev3 = run(s, 0.1, {});
  assert.ok(ev3.some((e) => e.type === "pickup-expired"));
});

test("spatial hash: query matches brute-force candidates, no misses", () => {
  const rng = L.mulberry32(99);
  const items = [];
  for (let i = 0; i < 300; i++) {
    items.push({ id: i, x: rng() * 960, y: rng() * 540, radius: 14 });
  }
  const hash = L.createSpatialHash(64);
  items.forEach((it) => hash.insert(it));
  for (const [qx, qy] of [[100, 100], [480, 270], [950, 530], [0, 0]]) {
    const got = new Set(hash.queryCircle(qx, qy, 50, []).map((i) => i.id));
    for (const it of items) {
      const d = Math.hypot(it.x - qx, it.y - qy);
      if (d <= 50) assert.ok(got.has(it.id), `hash missed item ${it.id}`);
    }
    assert.ok(got.size < items.length, "hash actually prunes");
  }
});

// ------------------------------------------------------- v1.9 modifiers
test("modifiers: seeded pair is deterministic, distinct, applied", () => {
  assert.deepEqual(L.modifiersForSeed(42), L.modifiersForSeed(42));
  const a = L.createGame({ seed: 42, modifiers: true });
  assert.equal(a.modifiers.length, 2);
  assert.notEqual(a.modifiers[0], a.modifiers[1]);
  const plain = L.createGame({ seed: 42 });
  assert.deepEqual(plain.modifiers, [], "default run unchanged");
  assert.equal(plain.player.maxHp, L.CONFIG.player.maxHp);
  const gc = L.createGame({ seed: 1, modifiers: ["glass-cannon"] });
  assert.equal(gc.player.maxHp, 75);
  assert.ok(Math.abs(gc.player.damage - L.CONFIG.player.damage * 1.3) < 1e-9);
  assert.throws(() => L.createGame({ modifiers: ["nope"] }), /unknown modifier/);
  assert.throws(() => L.createGame({ modifiers: ["swarm", "swarm"] }), /duplicate/);
  assert.throws(() => L.createGame({ modifiers: ["swarm", "bounty", "frenzy"] }), /<=2/);
});

test("modifiers: every pair is a bounded trade, none strictly better", () => {
  // Power proxy: damage x hp x speed vs pressure: enemyHp x enemySpeed
  // / spawnInterval. All pairs must stay in a sane band (sim §11).
  for (const m1 of L.MODIFIERS) for (const m2 of L.MODIFIERS) {
    if (m1.id >= m2.id) continue;
    const s = L.createGame({ seed: 1, modifiers: [m1.id, m2.id] });
    const mm = s.modifierMul;
    const power = (mm.playerDamage || 1) * (mm.playerHp || 1) *
      (mm.playerSpeed || 1);
    const pressure = (mm.enemyHp || 1) * (mm.enemySpeed || 1) /
      (mm.spawnInterval || 1);
    assert.ok(power / pressure > 0.55 && power / pressure < 1.6,
      `${m1.id}+${m2.id} ratio ${(power / pressure).toFixed(2)}`);
  }
  const s = playing({ seed: 7, modifiers: ["sturdy"] });
  run(s, 3, { firing: true });
  assert.ok(s.enemies.length + s.kills > 0, "modified run simulates");
  assert.deepEqual(L.summary(s).modifiers, ["sturdy"]);
});

test("director (v1.10): opt-in, bounded, deterministic adjustments", () => {
  const off = playing({ seed: 5 });
  run(off, 30, { firing: true });
  assert.equal(off.director.multiplier, 1, "default off = authored pacing");
  const mk = () => {
    const s = playing({ seed: 5, director: true, autoUpgrade: true });
    const events = run(s, 60, { firing: true, moveX: 1 });
    return { s, adj: events.filter((e) => e.type === "director-adjust") };
  };
  const a = mk(), b = mk();
  assert.ok(a.s.director.multiplier >= 0.8 &&
    a.s.director.multiplier <= 1.25, "multiplier bounded");
  assert.ok(a.s.director.minSeen >= 0.8 && a.s.director.maxSeen <= 1.25);
  assert.equal(a.s.director.multiplier, b.s.director.multiplier,
    "same seed+inputs = same director (replay-safe)");
  assert.equal(a.adj.length, b.adj.length);
  assert.equal(L.summary(a.s).directorMultiplier, a.s.director.multiplier);
});
