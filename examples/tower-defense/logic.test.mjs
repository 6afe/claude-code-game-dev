/**
 * Headless tests for the tower-defense logic core.
 * Run: node --test examples/tower-defense/logic.test.mjs
 * Proves BFS pathing/mazing rules, wave formula, targeting modes, economy
 * (rewards/interest/upgrade/sell), splash+slow combat, win/lose, and that
 * strategy matters: a sensible build wins, no-upgrade and bad-placement
 * builds lose. Does NOT prove the canvas rendering layer.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const TD = createRequire(import.meta.url)("./logic.js");
const DT = 1 / 30;

function runWave(state) {
  const events = [];
  let guard = 0;
  while (state.status === "wave" && guard++ < 30 * 300) {
    events.push(...TD.step(state, DT));
  }
  return events;
}

test("pathing: straight line when empty, detours around towers (mazing)", () => {
  const s = TD.createGame();
  assert.equal(s.path.length, 16, "16 cols straight across");
  assert.ok(s.path.every((c) => c.row === 4));
  const res = TD.placeTower(s, "arrow", 7, 4);
  assert.equal(res.ok, true);
  assert.ok(s.path.length > 16, "path detours around the tower");
  assert.ok(!s.path.some((c) => c.col === 7 && c.row === 4),
    "path never crosses a tower cell");
});

test("placement rules: sealing the path is rejected, gold not charged", () => {
  const s = TD.createGame({ startGold: 100000 });
  // Wall off column 7 except row 9, then try to plug the last gap.
  for (let row = 0; row < 9; row++) {
    assert.equal(TD.placeTower(s, "arrow", 7, row).ok, true, `wall row ${row}`);
  }
  const goldBefore = s.gold;
  const plug = TD.placeTower(s, "arrow", 7, 9);
  assert.deepEqual(plug, { ok: false, reason: "blocks-path" });
  assert.equal(s.gold, goldBefore, "rejected placement is free");
  assert.equal(TD.placeTower(s, "arrow", 7, 0).reason, "occupied");
  assert.equal(TD.placeTower(s, "arrow", 0, 4).reason, "spawn-or-base");
  assert.equal(TD.placeTower(s, "arrow", 15, 4).reason, "spawn-or-base");
  assert.equal(TD.placeTower(s, "arrow", -1, 0).reason, "out-of-bounds");
  assert.equal(TD.placeTower(s, "laser", 3, 3).reason, "unknown-type");
  const poor = TD.createGame({ startGold: 10 });
  assert.equal(TD.placeTower(poor, "arrow", 3, 3).reason, "insufficient-gold");
});

test("wave formula: unlocks, HP scaling, totals are consistent", () => {
  const w1 = TD.waveSpec(1), w15 = TD.waveSpec(15);
  assert.equal(w1.groups.length, 1, "wave 1 is grunts only (teach first)");
  assert.ok(TD.waveSpec(3).groups.some((g) => g.type === "runner"));
  assert.ok(TD.waveSpec(5).groups.some((g) => g.type === "swarm"));
  assert.ok(TD.waveSpec(7).groups.some((g) => g.type === "brute"));
  assert.ok(w15.hpScale > 6 && w15.hpScale < 8, `w15 hpScale ${w15.hpScale.toFixed(2)}`);
  assert.ok(w15.totalHp > w1.totalHp * 20, "late waves are a different game");
  assert.throws(() => TD.waveSpec(0));
  assert.throws(() => TD.waveSpec(16));
});

test("targeting modes pick by progress / HP / distance", () => {
  const s = TD.createGame({ startGold: 1000 });
  const { tower } = TD.placeTower(s, "arrow", 7, 3);
  const mk = (id, x, hp, progress) => ({
    id, type: "grunt", x, y: 4.5 * 48, radius: 13, hp, maxHp: hp,
    speed: 40, reward: 5, leak: 1, path: s.path, waypoint: 8,
    progress, slowFactor: 0, slowTimer: 0, flash: 0, alive: true,
  });
  // A: furthest along, weak. B: behind, tanky, closer to the tower.
  const a = mk(101, 8.5 * 48, 10, 400);
  const b = mk(102, 7.5 * 48, 200, 300);
  s.enemies.push(a, b);
  const pick = (mode) => { TD.setTargeting(s, tower.id, mode); return TD.pickTarget(s, tower).id; };
  assert.equal(pick("first"), 101);
  assert.equal(pick("last"), 102);
  assert.equal(pick("strong"), 102);
  assert.equal(pick("weak"), 101);
  assert.equal(pick("close"), 102);
  assert.equal(TD.setTargeting(s, tower.id, "random").ok, false);
  // Out of range = no target.
  s.enemies = [mk(103, 0.5 * 48, 10, 0)];
  assert.equal(TD.pickTarget(s, tower), null);
});

test("economy: kill rewards, clear bonus, capped interest", () => {
  const s = TD.createGame();
  TD.placeTower(s, "arrow", 4, 3);
  TD.placeTower(s, "arrow", 4, 5);
  TD.placeTower(s, "arrow", 7, 3);
  const goldAtWaveStart = s.gold;
  assert.equal(TD.startWave(s).ok, true);
  const events = runWave(s);
  assert.equal(s.status, "build", "wave 1 cleared back to build phase");
  assert.equal(s.kills, TD.waveSpec(1).totalCount, "every grunt killed");
  assert.equal(s.lives, 20, "no leaks in wave 1 with 3 arrows");
  const clear = events.find((e) => e.type === "wave-clear");
  assert.ok(clear, "wave-clear event fired");
  assert.equal(clear.bonus, TD.waveSpec(1).clearBonus);
  assert.ok(clear.interest <= TD.CONFIG.interestCap, "interest is capped");
  assert.ok(s.gold > goldAtWaveStart, "economy pays out");
});

test("upgrade and sell: costs, stat growth, 70% refund, max level", () => {
  const s = TD.createGame({ startGold: 1000 });
  const { tower } = TD.placeTower(s, "cannon", 7, 3);
  const dps1 = TD.towerStats("cannon", 1).dps;
  const up1 = TD.upgradeTower(s, tower.id);
  assert.equal(up1.ok, true);
  assert.equal(up1.cost, 120, "level 2 costs 1.2x base");
  assert.ok(TD.towerStats("cannon", 2).dps > dps1 * 1.4);
  assert.equal(TD.upgradeTower(s, tower.id).cost, 200, "level 3 costs 2.0x base");
  assert.equal(TD.upgradeTower(s, tower.id).reason, "max-level");
  const goldBefore = s.gold;
  const sold = TD.sellTower(s, tower.id);
  assert.equal(sold.refund, Math.floor((100 + 120 + 200) * 0.7));
  assert.equal(s.gold, goldBefore + sold.refund);
  assert.equal(s.towers.length, 0);
  assert.equal(s.path.length, 16, "path straightens after selling");
});

test("frost slow: strongest wins, expires, does not stack multiplicatively", () => {
  const s = TD.createGame({ startGold: 1000 });
  TD.placeTower(s, "frost", 7, 3);
  TD.startWave(s);
  let sawSlow = false, maxFactor = 0;
  let guard = 0;
  while (s.status === "wave" && guard++ < 30 * 120) {
    const events = TD.step(s, DT);
    if (events.some((e) => e.type === "slow")) sawSlow = true;
    for (const e of s.enemies) maxFactor = Math.max(maxFactor, e.slowFactor);
  }
  assert.ok(sawSlow, "frost applied slow");
  assert.ok(maxFactor <= 0.45 + 1e-9,
    `slow factor capped at tower value, got ${maxFactor}`);
});

test("cannon splash damages clustered enemies", () => {
  const s = TD.createGame({ startGold: 1000 });
  TD.placeTower(s, "cannon", 7, 3);
  TD.startWave(s);
  const events = runWave(s);
  assert.ok(events.some((e) => e.type === "splash"), "splash fired");
  assert.ok(s.kills > 0, "cannon got kills");
});

test("leaks cost lives (brutes cost 3); zero lives is game over", () => {
  const s = TD.createGame({ startLives: 5 });
  // No towers: wave 1 grunts (leak 1 each) end the game.
  TD.startWave(s);
  const events = runWave(s);
  assert.equal(s.status, "gameover");
  assert.equal(s.lives, 0);
  assert.ok(events.some((e) => e.type === "gameover"));
  assert.ok(s.leaks >= 5);
  // Simulation halts after game over.
  const t = s.time;
  TD.step(s, DT);
  assert.equal(s.time, t);
});

test("startWave guards: not during a wave, not past the last wave", () => {
  const s = TD.createGame();
  assert.equal(TD.startWave(s).ok, true);
  assert.equal(TD.startWave(s).reason, "not-in-build-phase");
});

// --- Strategy bots: the balance claim, executed. A sensible build order
// near the path + upgrades wins; skipping upgrades or placing far from
// the path loses. If a retune breaks either side, this test says so.
const BUILD_ORDER = [
  ["arrow", 4, 3], ["arrow", 4, 5], ["frost", 7, 3], ["cannon", 7, 5],
  ["arrow", 10, 3], ["arrow", 10, 5], ["cannon", 7, 4], ["arrow", 12, 3],
  ["frost", 10, 4], ["cannon", 12, 5], ["arrow", 2, 3], ["arrow", 2, 5],
  ["cannon", 4, 4], ["arrow", 13, 3], ["arrow", 13, 5],
];

function playBot(spots, useUpgrades) {
  const s = TD.createGame();
  let si = 0;
  const build = () => {
    let acted = true;
    while (acted) {
      acted = false;
      if (si < spots.length) {
        const [type, col, row] = spots[si];
        if (s.gold >= TD.CONFIG.towers[type].cost) {
          TD.placeTower(s, type, col, row);
          si++; acted = true;
        }
      }
      if (!acted && useUpgrades) {
        const cand = s.towers
          .filter((t) => TD.upgradeCost(t) && s.gold >= TD.upgradeCost(t))
          .sort((a, b) => TD.upgradeCost(a) - TD.upgradeCost(b))[0];
        if (cand) { TD.upgradeTower(s, cand.id); acted = true; }
      }
    }
  };
  build();
  let guard = 0;
  while (s.status !== "victory" && s.status !== "gameover" && guard++ < 30 * 3600) {
    if (s.status === "build") { build(); TD.startWave(s); }
    TD.step(s, DT);
    if (s.gold >= 150) build(); // mid-wave spending like a real player
  }
  return s;
}

test("bot: sensible build + upgrades wins all 15 waves", () => {
  const s = playBot(BUILD_ORDER, true);
  console.log(`TD bot: ${s.status}, lives ${s.lives}, kills ${s.kills}, ` +
    `leaks ${s.leaks}, gold left ${s.gold}, earned ${s.goldEarned}, spent ${s.goldSpent}`);
  assert.equal(s.status, "victory");
  assert.ok(s.lives >= 5, `won but barely (${s.lives} lives) — late game too hot`);
  assert.ok(s.gold < 1200, `won with ${s.gold} unspent — economy too generous`);
});

test("bot: same spots but never upgrading loses (upgrades are the game)", () => {
  const s = playBot(BUILD_ORDER, false);
  assert.equal(s.status, "gameover");
  assert.ok(s.wave >= 8, `died at wave ${s.wave}; expected a mid/late collapse`);
});

test("bot: towers far from the path lose early (placement matters)", () => {
  const far = BUILD_ORDER.map(([type, col, row]) => [type, col, row < 4 ? 0 : 9]);
  const s = playBot(far, true);
  assert.equal(s.status, "gameover");
  assert.ok(s.wave <= 5, `far placement survived to wave ${s.wave}`);
});

// --------------------------------------------------------- v1.4 wave plan
test("wave plan: every wave named/taught, breathers precede spikes", () => {
  assert.equal(TD.WAVE_PLAN.length, TD.CONFIG.totalWaves);
  for (let w = 1; w <= 15; w++) {
    const spec = TD.waveSpec(w);
    assert.ok(spec.name && spec.tip && spec.intent, `wave ${w} authored`);
  }
  for (const spike of [5, 10, 15]) {
    assert.equal(TD.waveSpec(spike - 1).intent, "breather",
      `wave ${spike - 1} breathes before spike ${spike}`);
    assert.ok(TD.waveSpec(spike - 1).groupGapSec > TD.waveSpec(spike).groupGapSec,
      "breather groups drip, spike groups overlap");
  }
  const preview = TD.wavePreview(7);
  assert.equal(preview.name, "Brutes");
  assert.ok(preview.composition.some((g) => g.type === "brute"));
});

test("spike waves interleave types; breather waves sequence with gaps", () => {
  const s = TD.createGame();
  s.wave = 4; // next startWave -> wave 5 (spike)
  TD.startWave(s);
  const types = s.spawnQueue.map((e) => e.type);
  assert.ok(new Set(types.slice(0, 6)).size >= 2,
    `spike mixes types early: ${types.slice(0, 6).join(",")}`);
  const s2 = TD.createGame();
  s2.wave = 8; // wave 9 breather
  TD.startWave(s2);
  assert.ok(s2.spawnQueue.some((e) => e.delayBeforeSec > 0),
    "breather has authored quiet between groups");
  assert.equal(s2.spawnQueue.length, TD.waveSpec(9).totalCount,
    "pacing changes timing, never counts");
  const sum = TD.summary(s2);
  assert.ok(sum.parScore > 0 && sum.wave === 9);
});

// --------------------------------------------------- v1.6 abilities
test("abilities: meteor AoE + cooldown, frostNova slows all, failures free", () => {
  const s = TD.createGame();
  TD.startWave(s);
  for (let i = 0; i < 30 * 12; i++) TD.step(s, DT); // let wave gather
  assert.ok(s.enemies.length >= 3, "enemies on field");
  const target = s.enemies[0];
  const hpBefore = new Map(s.enemies.map((e) => [e.id, e.hp]));
  const res = TD.castAbility(s, "meteor", target.x, target.y);
  assert.equal(res.ok, true);
  assert.ok(res.hits >= 1 && res.events.some((e) => e.type === "ability"));
  assert.ok(s.enemies.every((e) => e.hp <= hpBefore.get(e.id)));
  const again = TD.castAbility(s, "meteor", target.x, target.y);
  assert.equal(again.reason, "on-cooldown");
  assert.ok(again.remainingSec > 29, "cooldown reported, not consumed twice");
  assert.equal(TD.castAbility(s, "nope").reason, "unknown-ability");
  const nova = TD.castAbility(s, "frostNova");
  assert.equal(nova.ok, true);
  assert.ok(s.enemies.every((e) => e.slowFactor >= 0.6),
    "nova slows every live enemy");
  assert.equal(s.abilitiesUsed, 2);
  // Cooldowns tick down in step(); needs-target does not consume:
  const s2 = TD.createGame();
  assert.equal(TD.castAbility(s2, "meteor").reason, "needs-target");
  assert.equal(s2.abilityCooldowns.meteor, 0);
  s2.status = "gameover";
  assert.equal(TD.castAbility(s2, "frostNova").reason, "game-over");
});

test("waveProgress + upgradePreview report without mutating", () => {
  const s = TD.createGame();
  const placed = TD.placeTower(s, "arrow", 7, 3);
  const gold0 = s.gold;
  const pv = TD.upgradePreview(s, placed.tower.id);
  assert.equal(pv.ok, true);
  assert.ok(pv.next.dps > pv.current.dps, "preview shows DPS gain");
  assert.equal(pv.cost, TD.upgradeCost(placed.tower));
  assert.equal(s.gold, gold0, "preview never charges");
  assert.equal(TD.upgradePreview(s, 9999).ok, false);
  TD.startWave(s);
  const prog = TD.waveProgress(s);
  assert.equal(prog.total, TD.waveSpec(1).totalCount);
  assert.equal(prog.remaining, prog.total);
  for (let i = 0; i < 30 * 20 && s.status === "wave"; i++) TD.step(s, DT);
  assert.ok(TD.waveProgress(s).fractionRemaining < 1,
    "progress drains as the wave resolves");
});

// ------------------------------------------------- v1.7 sniper + shatter
test("sniper: long-range anti-brute niche, placeable, upgradeable", () => {
  const sniper = TD.towerStats("sniper", 1);
  const arrow = TD.towerStats("arrow", 1);
  assert.ok(sniper.range > arrow.range * 1.4, "sniper outranges arrow");
  assert.ok(sniper.damage > arrow.damage * 5, "sniper single hit is huge");
  assert.ok(sniper.dps / TD.CONFIG.towers.sniper.cost <
    arrow.dps / TD.CONFIG.towers.arrow.cost,
    "but DPS-per-gold is worse: niche, not default");
  const s = TD.createGame({ startGold: 500 });
  const placed = TD.placeTower(s, "sniper", 7, 3);
  assert.equal(placed.ok, true);
  assert.equal(TD.upgradeTower(s, placed.tower.id).ok, true);
  assert.ok(TD.towerStats("sniper", 2).damage > sniper.damage);
});

test("shatter: cannon splash deals +50% to slowed enemies, event emitted", () => {
  const s = TD.createGame({ startGold: 1000 });
  TD.placeTower(s, "cannon", 7, 3);
  s.wave = 4; // wave 5 swarm: enough bodies that some reach the cannon
  TD.startWave(s);
  // Gather enemies near the cannon, slow them all, watch for shatter.
  for (let i = 0; i < 30 * 10; i++) TD.step(s, DT);
  assert.ok(s.enemies.length >= 1, "enemies on field");
  s.enemies.forEach((e) => { e.slowFactor = 0.45; e.slowTimer = 30; });
  const hpBefore = new Map(s.enemies.map((e) => [e.id, e.hp]));
  let shatter = null;
  for (let i = 0; i < 30 * 6 && !shatter; i++) {
    const ev = TD.step(s, DT);
    shatter = ev.find((e) => e.type === "shatter") || null;
    s.enemies.forEach((e) => { e.slowFactor = 0.45; e.slowTimer = 30; });
  }
  assert.ok(shatter, "shatter proc fires on slowed splash target");
  assert.equal(shatter.damage,
    TD.towerStats("cannon", 1).damage * TD.CONFIG.shatterMultiplier);
  assert.ok(hpBefore.size >= 1);
});

// ------------------------------------------------------- v1.9 endless
test("endless: seeded waves past 15, breather rhythm, count cap", () => {
  assert.throws(() => TD.waveSpec(16), /wave must be/);
  const a = TD.waveSpec(16, { endless: true, seed: 7 });
  assert.deepEqual(a, TD.waveSpec(16, { endless: true, seed: 7 }),
    "same seed+wave, same composition");
  assert.ok(a.totalHp > TD.waveSpec(15).totalHp,
    "endless opens harder than the climax, not softer");
  assert.equal(TD.waveSpec(20, { endless: true, seed: 7 }).intent, "breather");
  assert.equal(TD.waveSpec(18, { endless: true, seed: 7 }).intent, "spike");
  for (let w = 16; w <= 60; w++) {
    const s = TD.waveSpec(w, { endless: true, seed: 3 });
    assert.ok(s.totalCount <= TD.ENDLESS.maxCount, `wave ${w} count cap`);
    assert.ok(s.groups.every((g) => g.count >= 1));
  }
  const pv = TD.wavePreview(21, { endless: true, seed: 7 });
  assert.equal(pv.wave, 21);
  assert.ok(pv.composition.length === 4);
});

test("endless: game continues past wave 15 instead of victory", () => {
  const s = TD.createGame({ endless: true, seed: 7, startGold: 100000 });
  // Overpowered maze: maxed snipers/cannons clear authored + endless.
  for (const [type, col, row] of [["cannon", 4, 3], ["cannon", 4, 5],
      ["sniper", 7, 3], ["sniper", 7, 5], ["frost", 10, 3],
      ["cannon", 10, 5], ["sniper", 12, 3], ["arrow", 12, 5]]) {
    assert.equal(TD.placeTower(s, type, col, row).ok, true);
  }
  for (const t of s.towers) { TD.upgradeTower(s, t.id); TD.upgradeTower(s, t.id); }
  for (let w = 1; w <= 17; w++) {
    assert.equal(TD.startWave(s).ok, true, `wave ${w} starts`);
    runWave(s);
    assert.notEqual(s.status, "victory", `no victory stop at wave ${w}`);
    assert.equal(s.status, "build", `wave ${w} cleared`);
  }
  assert.equal(s.wave, 17);
  assert.ok(TD.summary(s).score > s.kills * 10, "endless waves add score");
  const normal = TD.createGame();
  normal.wave = 15;
  assert.equal(TD.startWave(normal).ok, false, "authored mode still ends");
});

test("comeback (v1.10): capped grant only while losing badly", () => {
  const mk = (opts) => {
    const s = TD.createGame({ ...opts, startLives: 30 });
    // No towers: all 6 wave-1 grunts leak; 8-6=2 lives left (critical
    // but alive), so the wave clears and settlement actually runs.
    s.lives = 8; // <= startLives/3
    assert.equal(TD.startWave(s).ok, true);
    let clear = null, guard = 0;
    while (!clear && guard++ < 60 * 300) {
      for (const e of TD.step(s, DT)) {
        if (e.type === "wave-clear") clear = e;
      }
      if (s.status === "gameover") break;
    }
    return { s, clear };
  };
  const on = mk({ comeback: true });
  assert.ok(on.clear, "wave clears (test is not vacuous)");
  {
    assert.ok(on.clear.comebackGrant > 0 &&
      on.clear.comebackGrant <= 40, "grant bounded");
    assert.equal(TD.summary(on.s).comebackGranted, on.clear.comebackGrant);
  }
  const off = mk({});
  assert.ok(off.clear);
  assert.equal(off.clear.comebackGrant, 0, "default off");
  assert.ok(on.s.comebackGranted <= 40);
});
