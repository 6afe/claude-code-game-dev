#!/usr/bin/env node
/**
 * Headless performance bench for the template logic cores (v1.7).
 *
 *   node examples/perf-bench.mjs           print ms/step table
 *   node examples/perf-bench.mjs --check   assert generous ceilings (CI)
 *
 * Why this exists: "optimization" claims need numbers. Each bench loads
 * a worst-ish case (arena at the 60-enemy cap, TD wave 15 with a full
 * build, platformer campaign) and measures best-of-5 ms per logic step
 * (minimum, not median: on shared CI CPUs the minimum is the run least
 * polluted by neighbours, which is what a regression alarm wants).
 * Ceilings are deliberately generous (several x the observed local
 * numbers) so CI noise cannot flake them — they exist to catch
 * an accidental O(n^2)-with-big-n regression, not to grade hardware.
 *
 * Honest limit: this measures logic-step cost in Node on this machine.
 * It is NOT a browser frame profile: rendering, GC pauses, and device
 * thermals are the missing rung (see quality-gate worked example V).
 */
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const Arena = require("./arena-survivor-phaser/logic.js");
const Platformer = require("./platformer/logic.js");
const TD = require("./tower-defense/logic.js");

function best(xs) { return Math.min(...xs); }

function bench(name, setup, stepOnce, steps) {
  const runs = [];
  for (let r = 0; r < 5; r++) {
    const ctx = setup();
    const t0 = process.hrtime.bigint();
    for (let i = 0; i < steps; i++) stepOnce(ctx, i);
    const t1 = process.hrtime.bigint();
    runs.push(Number(t1 - t0) / 1e6 / steps);
  }
  return { name, msPerStep: best(runs), steps };
}

// Arena at cap: 60 enemies (spatial-hash separation + bullet queries),
// player firing with multishot/pierce, gems/pickups on the field.
const arena = bench("arena (60 enemies, firing)", () => {
  const s = Arena.createGame({ seed: 7, autoUpgrade: true });
  Arena.startGame(s);
  s.time = 120;
  s.player.hp = 1e9; s.player.maxHp = 1e9;
  s.player.projectiles = 3; s.player.pierce = 2;
  return s;
}, (s) => {
  while (s.enemies.length < Arena.CONFIG.maxEnemiesAlive) {
    const n = s.enemies.length;
    s.enemies.push({
      id: 10000 + n + Math.floor(s.time * 60), type: "chaser",
      x: 60 + (n % 12) * 72, y: 50 + Math.floor(n / 12) * 95,
      radius: 14, hp: 1e6, maxHp: 1e6, speed: 60, contactDamage: 0,
      score: 0, xp: 1, knockX: 0, knockY: 0, flash: 0, elite: n % 9 === 0,
    });
  }
  s.player.invuln = 1;
  Arena.step(s, { moveX: 0.4, moveY: 0.2, firing: true }, 1 / 60);
  if (s.status !== "playing") { s.status = "playing"; s.time = 120; }
}, 1800);

// TD wave 15 with a full upgraded build (targeting + projectile map).
const td = bench("tower-defense (wave 15, 15 towers)", () => {
  const s = TD.createGame({ startGold: 100000, startLives: 100000 });
  const spots = [
    ["arrow", 4, 3], ["arrow", 4, 5], ["frost", 7, 3], ["cannon", 7, 5],
    ["arrow", 10, 3], ["arrow", 10, 5], ["cannon", 7, 4], ["sniper", 12, 3],
    ["frost", 10, 4], ["cannon", 12, 5], ["arrow", 2, 3], ["arrow", 2, 5],
    ["cannon", 4, 4], ["sniper", 13, 5], ["arrow", 13, 3],
  ];
  for (const [type, c, r] of spots) {
    const placed = TD.placeTower(s, type, c, r);
    if (placed.ok) { TD.upgradeTower(s, placed.tower.id); TD.upgradeTower(s, placed.tower.id); }
  }
  s.wave = 14;
  TD.startWave(s);
  return s;
}, (s) => {
  TD.step(s, 1 / 30);
  if (s.status !== "wave") { // wave resolved: restart it, keep measuring
    s.status = "build"; s.wave = 14; s.enemies = []; s.projectiles = [];
    TD.startWave(s);
  }
}, 1800);

// Platformer campaign level 3 (tile collision + culled patrols + flyer).
const plat = bench("platformer (Gauntlet, running)", () => {
  const s = Platformer.createGame({ levelIndex: 2 });
  Platformer.startGame(s);
  return s;
}, (s, i) => {
  Platformer.step(s, {
    right: true, jumpHeld: i % 50 < 25, jumpPressed: i % 50 === 0,
  }, 1 / 60);
  if (s.status !== "playing") {
    const fresh = Platformer.createGame({ levelIndex: 2 });
    Platformer.startGame(fresh);
    Object.assign(s, fresh);
  }
}, 3600);

const results = [arena, td, plat];
console.log("Logic-step cost (best of 5 runs, Node, this machine):");
for (const r of results) {
  console.log(`- ${r.name}: ${r.msPerStep.toFixed(3)} ms/step ` +
    `(${Math.round(1000 / r.msPerStep).toLocaleString()} steps/sec, ` +
    `${r.steps} steps/run)`);
}
console.log("Frame budget reference: 16.7ms at 60fps — logic should be a " +
  "small slice; rendering is not measured here.");

if (process.argv.includes("--check")) {
  // Generous ceilings: catch algorithmic regressions, not CI noise.
  const ceilings = { [arena.name]: 1, [td.name]: 0.75, [plat.name]: 0.5 };
  let failed = false;
  for (const r of results) {
    const ok = r.msPerStep < ceilings[r.name];
    console.log(`- ${ok ? "PASS" : "FAIL"} ${r.name} < ${ceilings[r.name]}ms/step ` +
      `(${r.msPerStep.toFixed(3)}ms)`);
    if (!ok) failed = true;
  }
  process.exit(failed ? 1 : 0);
}
