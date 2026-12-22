/**
 * Headless tests for the shared juice + save/settings libraries.
 * Run: node --test examples/shared/shared.test.mjs
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const Juice = require("./juice.js");
const Save = require("./save-settings.js");
const DT = 1 / 60;

// ------------------------------------------------------------------- juice

test("easings: endpoints exact, outBack overshoots, others stay in [0,1]", () => {
  for (const [name, fn] of Object.entries(Juice.EASINGS)) {
    assert.ok(Math.abs(fn(0)) < 1e-9, `${name}(0)`);
    assert.ok(Math.abs(fn(1) - 1) < 1e-9, `${name}(1)`);
    if (name !== "outBack" && name !== "outElastic") {
      for (let t = 0; t <= 1; t += 0.05) {
        assert.ok(fn(t) >= -1e-9 && fn(t) <= 1 + 1e-9, `${name}(${t}) in range`);
      }
    }
  }
  assert.ok(Juice.EASINGS.outBack(0.7) > 1, "outBack overshoots for pop-in");
  assert.equal(Juice.EASINGS.outCubic(-1), 0, "clamps below");
  assert.equal(Juice.EASINGS.outCubic(2), 1, "clamps above");
});

test("damp is frame-rate independent", () => {
  const step = (dt, n) => { let v = 0; for (let i = 0; i < n; i++) v = Juice.damp(v, 100, 5, dt); return v; };
  const at60 = step(1 / 60, 60), at20 = step(1 / 20, 20);
  assert.ok(Math.abs(at60 - at20) < 0.5, `60fps ${at60.toFixed(2)} vs 20fps ${at20.toFixed(2)}`);
});

test("trauma shake: trauma^2 scaling, decay, accessibility zeroes it", () => {
  const tr = Juice.createTrauma({ seed: 3 });
  assert.equal(tr.update(DT, {}).shake, 0, "no trauma, no shake");
  tr.add(0.5);
  const half = tr.update(0, {});
  assert.ok(Math.abs(half.shake - 0.25) < 1e-9, "shake = trauma^2");
  tr.add(0.5);
  assert.ok(Math.abs(tr.update(0, {}).shake - 1) < 1e-9, "trauma caps at 1");
  tr.add(5);
  assert.equal(tr.trauma, 1, "add clamps");
  const reduced = tr.update(0, { reduceMotion: true });
  assert.equal(reduced.x, 0); assert.equal(reduced.y, 0);
  const scaled = tr.update(0, { screenShake: 0.5 });
  assert.ok(Math.abs(scaled.shake - 0.5) < 1e-9, "settings scale shake");
  for (let t = 0; t < 2; t += DT) tr.update(DT, {});
  assert.equal(tr.trauma, 0, "trauma fully decays");
});

test("hit-stop: freezes time scale, overlapping triggers take max not sum", () => {
  const hs = Juice.createHitStop();
  assert.equal(hs.update(DT), 1, "inactive = normal speed");
  hs.trigger(0.05);
  assert.equal(hs.update(0.01), 0.05);
  hs.trigger(0.03); // shorter than remaining 0.04: must not extend or stack
  hs.update(0.04);
  assert.equal(hs.active, false, "expired after the longer trigger only");
  assert.equal(hs.update(DT), 1);
});

test("squash preserves area and springs back to rest", () => {
  for (const a of [-0.3, -0.1, 0.2, 0.45]) {
    const { sx, sy } = Juice.squashScale(a);
    assert.ok(Math.abs(sx * sy - 1) < 1e-9, `area preserved at ${a}`);
  }
  const sq = Juice.createSquash();
  sq.trigger(-0.3);
  let scale = sq.update(DT);
  assert.ok(scale.sx > 1 && scale.sy < 1, "landing squash is wide+short");
  for (let t = 0; t < 2; t += DT) scale = sq.update(DT);
  assert.ok(Math.abs(scale.sx - 1) < 0.01 && Math.abs(scale.sy - 1) < 0.01,
    "settles back to 1x1");
});

test("particles: pooled cap, recycling, fade, reduce-motion", () => {
  const rng = () => 0.5;
  const ps = Juice.createParticles(32);
  ps.burst(0, 0, { count: 20, rng });
  assert.equal(ps.aliveCount, 20);
  ps.burst(0, 0, { count: 20, rng }); // overflow recycles oldest
  assert.equal(ps.aliveCount, 32, "never exceeds capacity");
  assert.equal(ps.burst(0, 0, { count: 10, rng, reduceMotion: true }), 0);
  for (let t = 0; t < 2; t += DT) ps.update(DT);
  assert.equal(ps.aliveCount, 0, "all particles die");
  ps.burst(0, 0, { count: 5, rng });
  let seen = 0;
  ps.forEach((p, alpha) => { seen++; assert.ok(alpha > 0 && alpha <= 1); });
  assert.equal(seen, 5);
});

test("floaters rise, pop, fade, and expire; combo pitch caps at octave", () => {
  const fl = Juice.createFloaters(4);
  fl.add(100, 100, "+100");
  const first = fl.list()[0];
  fl.update(0.4);
  const mid = fl.list()[0];
  assert.ok(mid.y < first.y, "rises");
  assert.ok(mid.scale > first.scale, "scale pops in");
  fl.update(0.6);
  assert.equal(fl.count, 0, "expires");
  assert.equal(Juice.comboPitch(0), 1);
  assert.ok(Math.abs(Juice.comboPitch(12) - 2) < 1e-9, "12 semitones = octave");
  assert.equal(Juice.comboPitch(99), Juice.comboPitch(12), "capped");
});

test("spring settles without jitter, even at low frame rates", () => {
  const sp = Juice.createSpring({ value: 0 });
  sp.to(1);
  for (let t = 0; t < 3; t += 1 / 20) sp.update(1 / 20);
  assert.equal(sp.settled, true);
  assert.equal(sp.value, 1);
});

test("feedback budget: proportional, flash capped, settings respected", () => {
  const pickup = Juice.feedbackFor("pickup", {});
  const boss = Juice.feedbackFor("bossDeath", {});
  assert.ok(boss.trauma > pickup.trauma * 5, "boss >> pickup");
  assert.equal(pickup.trauma, 0, "pickup never shakes");
  for (const event of Object.keys(Juice.FEEDBACK)) {
    assert.ok(Juice.feedbackFor(event, {}).flashAlpha <= Juice.MAX_FLASH_ALPHA,
      `${event} flash under photosensitivity cap`);
  }
  const calm = Juice.feedbackFor("playerHurt",
    { screenShake: 0, flashIntensity: 0, reduceMotion: true });
  assert.equal(calm.trauma, 0);
  assert.equal(calm.flashAlpha, 0);
  assert.equal(calm.particles, 0);
  assert.ok(calm.hitStop > 0, "hit-stop (timing) survives motion settings");
  assert.throws(() => Juice.feedbackFor("explosion", {}));
});

// -------------------------------------------------------------------- save

test("settings validation: clamps, drops unknown keys, enum/language guards", () => {
  const s = Save.validateSettings({
    masterVolume: 7, sfxVolume: -2, screenShake: "loud",
    difficulty: "nightmare", language: "ar", reduceMotion: "yes",
    hacked: true,
  });
  assert.equal(s.masterVolume, 1);
  assert.equal(s.sfxVolume, 0);
  assert.equal(s.screenShake, Save.DEFAULT_SETTINGS.screenShake);
  assert.equal(s.difficulty, "normal");
  assert.equal(s.language, "ar");
  assert.equal(s.reduceMotion, false, "only literal true enables booleans");
  assert.ok(!("hacked" in s), "unknown keys dropped");
  assert.equal(Save.isRtlLanguage("ar"), true);
  assert.equal(Save.isRtlLanguage("en"), false);
  const s2 = Save.validateSettings({ muted: true, highContrast: "yes" });
  assert.equal(s2.muted, true);
  assert.equal(s2.highContrast, false, "highContrast needs literal true");
  assert.deepEqual(Save.validateSettings(null), Save.DEFAULT_SETTINGS);
  assert.deepEqual(Save.validateSettings("garbage"), Save.DEFAULT_SETTINGS);
});

test("save round-trip across slots; listSlots summarizes", () => {
  let clock = 1000;
  const store = Save.createSaveStore(Save.memoryStorage(), { now: () => clock });
  const payload = Save.freshPayload();
  payload.progress.level = 7;
  payload.progress.gold = 1234;
  assert.equal(store.save(1, payload).ok, true);
  clock = 2000;
  const loaded = store.load(1);
  assert.equal(loaded.ok, true);
  assert.equal(loaded.data.progress.level, 7);
  assert.equal(loaded.savedAt, 1000);
  assert.equal(loaded.migratedFrom, null);
  assert.equal(store.load(2).error, "empty");
  const slots = store.listSlots();
  assert.equal(slots[0].exists, true);
  assert.equal(slots[0].level, 7);
  assert.equal(slots[1].exists, false);
  store.deleteSlot(1);
  assert.equal(store.load(1).error, "empty");
  assert.throws(() => store.save(9, payload), /slot/);
});

test("corrupt saves never throw: bad JSON, tampering, newer version", () => {
  const storage = Save.memoryStorage();
  const store = Save.createSaveStore(storage);
  storage.setItem("game.slot1", "{not json");
  assert.equal(store.load(1).error, "corrupt-json");
  storage.setItem("game.slot1", JSON.stringify({ hello: "world" }));
  assert.equal(store.load(1).error, "bad-envelope");

  store.save(1, Save.freshPayload());
  const raw = JSON.parse(storage.getItem("game.slot1"));
  raw.payload.progress.gold = 999999; // tamper without fixing checksum
  storage.setItem("game.slot1", JSON.stringify(raw));
  assert.equal(store.load(1).error, "checksum-mismatch");

  const future = { version: 99, savedAt: 0, checksum: "x", payload: {} };
  storage.setItem("game.slot1", JSON.stringify(future));
  const res = store.load(1);
  assert.equal(res.error, "newer-version", "refuses to mangle a newer save");
});

test("v1 saves migrate through v2 to v3 shape; settings re-validated", () => {
  const storage = Save.memoryStorage();
  const store = Save.createSaveStore(storage);
  const v1Payload = { name: "Mohammed", level: 12, gold: 500, coins: 33,
    settings: { masterVolume: 42, difficulty: "hard" } };
  storage.setItem("game.slot2", JSON.stringify({
    version: 1, savedAt: 123,
    checksum: Save.checksum(JSON.stringify(v1Payload)),
    payload: v1Payload,
  }));
  const loaded = store.load(2);
  assert.equal(loaded.ok, true);
  assert.equal(loaded.migratedFrom, 1);
  assert.equal(loaded.data.profile.name, "Mohammed");
  assert.equal(loaded.data.progress.level, 12);
  assert.equal(loaded.data.progress.gold, 500);
  assert.equal(loaded.data.settings.masterVolume, 1, "clamped during migration");
  assert.equal(loaded.data.settings.difficulty, "hard");
  assert.deepEqual(loaded.data.progress.unlocked, []);
  assert.equal(loaded.data.records.bestScore, 0, "v3 records seeded");
  assert.equal(Save.CURRENT_VERSION, 3);
});

test("v2 saves migrate to v3 records; recordRun updates without mutating", () => {
  const storage = Save.memoryStorage();
  const store = Save.createSaveStore(storage);
  const v2 = { profile: { name: "P" },
    progress: { level: 2, gold: 0, coins: 0, unlocked: [], bestScore: 4200 },
    settings: {}, playtimeSec: 60 };
  storage.setItem("game.slot1", JSON.stringify({ version: 2, savedAt: 5,
    checksum: Save.checksum(JSON.stringify(v2)), payload: v2 }));
  const loaded = store.load(1);
  assert.equal(loaded.migratedFrom, 2);
  assert.equal(loaded.data.records.bestScore, 4200, "bestScore carried into records");
  const after = Save.recordRun(loaded.data, { score: 5000, grade: "A", won: true });
  assert.equal(after.records.runs, 1);
  assert.equal(after.records.wins, 1);
  assert.equal(after.records.bestScore, 5000);
  assert.equal(after.records.bestGrade, "A");
  assert.equal(after.progress.bestScore, 5000, "legacy field kept in sync");
  assert.equal(loaded.data.records.runs, 0, "input payload untouched");
  const worse = Save.recordRun(after, { score: 10, grade: "D", won: false });
  assert.equal(worse.records.bestGrade, "A", "best grade never downgrades");
  assert.equal(worse.records.runs, 2);
  const garbage = Save.recordRun(null, { score: "x", grade: "Z", won: "yes" });
  assert.equal(garbage.records.bestScore, 0);
  assert.equal(garbage.records.bestGrade, null);
  assert.equal(garbage.records.wins, 0, "only literal true counts as a win");
});

test("export/import: valid backup restores, invalid is refused", () => {
  const a = Save.createSaveStore(Save.memoryStorage());
  const payload = Save.freshPayload();
  payload.progress.level = 3;
  a.save(1, payload);
  const backup = a.exportSlot(1);
  const b = Save.createSaveStore(Save.memoryStorage());
  assert.equal(b.importSlot(2, backup).ok, true);
  assert.equal(b.load(2).data.progress.level, 3);
  assert.equal(b.importSlot(2, "{broken").ok, false);
  assert.equal(b.load(2).data.progress.level, 3, "failed import keeps old save");
  assert.equal(a.exportSlot(3), null);
});

test("settings persistence falls back to defaults on corruption", () => {
  const storage = Save.memoryStorage();
  const store = Save.createSaveStore(storage);
  store.saveSettings({ musicVolume: 0.25, language: "ar" });
  const loaded = store.loadSettings();
  assert.equal(loaded.musicVolume, 0.25);
  assert.equal(loaded.language, "ar");
  storage.setItem("game.settings", "###");
  assert.deepEqual(store.loadSettings(), Save.DEFAULT_SETTINGS,
    "corrupt settings never block boot");
});

test("autosaver throttles writes and flush forces", () => {
  let clock = 0;
  const store = Save.createSaveStore(Save.memoryStorage(), { now: () => clock });
  let level = 1;
  const auto = Save.createAutosaver(store, 1, {
    intervalSec: 10, now: () => clock,
    getPayload: () => ({ ...Save.freshPayload(),
      progress: { level, gold: 0, coins: 0, unlocked: [] } }),
  });
  auto.markDirty();
  assert.equal(auto.tick(), true, "first tick writes immediately");
  level = 2; auto.markDirty();
  clock = 5000;
  assert.equal(auto.tick(), false, "throttled inside interval");
  assert.equal(store.load(1).data.progress.level, 1, "old value still stored");
  clock = 11000;
  assert.equal(auto.tick(), true, "writes after interval");
  assert.equal(store.load(1).data.progress.level, 2);
  level = 3; auto.markDirty();
  auto.flush();
  assert.equal(store.load(1).data.progress.level, 3, "flush ignores throttle");
  assert.equal(auto.writes, 3);
});

test("storage failures are reported, not thrown (quota/full disk)", () => {
  const broken = {
    getItem: () => { throw new Error("io"); },
    setItem: () => { throw new Error("quota"); },
    removeItem: () => {},
  };
  const store = Save.createSaveStore(broken);
  assert.equal(store.save(1, Save.freshPayload()).ok, false);
  assert.equal(store.load(1).error, "storage-read-failed");
  assert.deepEqual(store.loadSettings(), Save.DEFAULT_SETTINGS);
});

// ------------------------------------------------------- audio + shell (v1.4)
const GameAudio = require("./audio.js");
const Shell = require("./shell.js");

function fakeContext() {
  const made = { oscillators: [], gains: [], sources: [] };
  return {
    made, currentTime: 0, sampleRate: 44100, state: "running",
    destination: {},
    resume() { this.state = "running"; },
    createGain() {
      const g = { gain: { value: 0, setValueAtTime(v) { this.value = v; },
        exponentialRampToValueAtTime() {} }, connect() {} };
      made.gains.push(g); return g;
    },
    createOscillator() {
      const o = { type: "", frequency: { setValueAtTime(v) { this.v = v; },
        exponentialRampToValueAtTime() {} }, connect() {}, start() {}, stop() {} };
      made.oscillators.push(o); return o;
    },
    createBuffer(ch, len) { return { getChannelData: () => new Float32Array(len) }; },
    createBufferSource() {
      const src = { connect() {}, start() {}, stop() {} };
      made.sources.push(src); return src;
    },
    createBiquadFilter() {
      return { type: "", frequency: { setValueAtTime() {},
        exponentialRampToValueAtTime() {} }, connect() {} };
    },
  };
}

test("audio: silent before unlock, plays after, volume/mute/throttle respected", () => {
  let clock = 0;
  const ctx = fakeContext();
  const settings = { masterVolume: 1, sfxVolume: 1 };
  const audio = GameAudio.createAudio({
    getSettings: () => settings, contextFactory: () => ctx, now: () => clock,
  });
  assert.equal(audio.play("coin"), false, "no sound before a user gesture unlocks");
  assert.equal(audio.unlock(), true);
  assert.equal(audio.play("coin"), true);
  assert.equal(ctx.made.oscillators.length, 1);
  assert.equal(audio.play("coin"), false, "same sound throttled inside minGap");
  clock += 0.1;
  settings.muted = true;
  assert.equal(audio.play("coin"), false, "muted is silent");
  settings.muted = false; settings.masterVolume = 0;
  assert.equal(audio.play("coin"), false, "zero master volume is silent");
  assert.throws(() => audio.play("nope"), /unknown sound/);
});

test("audio: combo pitch rises by semitones, noise sounds use buffer source", () => {
  let clock = 0;
  const ctx = fakeContext();
  const audio = GameAudio.createAudio({
    getSettings: () => ({ masterVolume: 1, sfxVolume: 1 }),
    contextFactory: () => ctx, now: () => clock,
  });
  audio.unlock();
  audio.play("pickup", { combo: 0 });
  clock += 1; audio.play("pickup", { combo: 12 });
  const [a, b] = ctx.made.oscillators;
  assert.ok(Math.abs(b.frequency.v / a.frequency.v - 2) < 0.01, "12 combo = octave");
  clock += 1;
  assert.equal(audio.play("land"), true);
  assert.equal(ctx.made.sources.length, 1, "land is filtered noise, not an oscillator");
  for (const [name, spec] of Object.entries(GameAudio.SOUNDS)) {
    assert.ok(spec.dur > 0 && spec.gain > 0 && spec.gain <= 0.35, `${name} sane envelope`);
  }
});

test("tutorial: steps complete in order by doing the verb, skip works", () => {
  const tut = Shell.createTutorial([
    { id: "move", text: "Move", event: "moved", count: 2 },
    { id: "jump", text: "Jump", event: "jump" },
  ]);
  assert.equal(tut.current.id, "move");
  assert.equal(tut.notify("jump"), null, "early verb does not skip teaching");
  assert.equal(tut.notify("moved"), null, "needs count=2");
  assert.equal(tut.notify("moved").id, "move");
  assert.equal(tut.current.id, "jump");
  tut.notify("jump");
  assert.equal(tut.done, true);
  const tut2 = Shell.createTutorial([{ id: "x", text: "x", event: "x" }]);
  tut2.skip(); assert.equal(tut2.done, true);
});

test("settings menu: navigation wraps, sliders clamp, cycles/toggles flip", () => {
  const menu = Shell.createSettingsMenu(
    Save.validateSettings({ masterVolume: 0.95 }), Save.validateSettings);
  assert.equal(menu.rows()[0].selected, true);
  menu.handleKey("up");
  assert.equal(menu.cursor, Shell.SETTINGS_ROWS.length - 1, "wraps to bottom");
  menu.handleKey("down");
  assert.equal(menu.handleKey("right"), true);
  assert.equal(menu.settings.masterVolume, 1, "clamped at 1, never above");
  menu.handleKey("right");
  assert.equal(menu.settings.masterVolume, 1);
  for (let i = 0; i < 5; i++) menu.handleKey("down"); // reduceMotion row
  menu.handleKey("right");
  assert.equal(menu.settings.reduceMotion, true);
  menu.handleKey("down"); // difficulty
  menu.handleKey("right");
  assert.equal(menu.settings.difficulty, "hard");
  menu.handleKey("right");
  assert.equal(menu.settings.difficulty, "easy", "cycle wraps");
});

test("screen flow: legal transitions only, settings returns to opener", () => {
  const flow = Shell.createScreenFlow();
  assert.equal(flow.screen, "title");
  assert.equal(flow.go("gameover"), false, "cannot game-over from title");
  assert.equal(flow.go("playing"), true);
  assert.equal(flow.go("settings"), false, "settings only via pause/title");
  flow.go("paused"); flow.go("settings");
  assert.equal(flow.closeSettings(), true);
  assert.equal(flow.screen, "paused", "back to pause, not title");
  flow.go("playing"); flow.go("victory");
  assert.equal(flow.go("paused"), false, "no pause during victory (soft-lock)");
  assert.equal(flow.go("playing"), true, "restart from victory");
});

test("pacing curve: teach low, spike, breather dips, climax highest", () => {
  const at = (f) => Shell.pacingAt(f);
  assert.ok(at(0).intensity < at(0.4).intensity, "builds to spike");
  assert.ok(at(0.55).intensity < at(0.4).intensity, "breather actually dips");
  assert.ok(at(0.88).intensity >= at(0.4).intensity, "climax is the peak");
  assert.equal(at(0).phase, "teach");
  assert.equal(at(1).phase, "climax");
  assert.equal(at(-1).intensity, at(0).intensity, "clamps below");
});

test("gradeRun: letters by par ratio, loss caps grade, lines report stats", () => {
  assert.equal(Shell.gradeRun({ won: true, score: 130, parScore: 100 }).grade, "S");
  assert.equal(Shell.gradeRun({ won: true, score: 100, parScore: 100 }).grade, "A");
  assert.equal(Shell.gradeRun({ won: false, score: 200, parScore: 100 }).grade, "C",
    "losing caps the grade no matter the score");
  const g = Shell.gradeRun({ won: true, score: 50, parScore: 100, kills: 9,
    deaths: 2, timeSec: 95, parTimeSec: 120 });
  assert.ok(g.lines.some((l) => l.includes("Kills 9")));
  assert.ok(g.lines.some((l) => l.includes("1:35")), "time formatted");
  const g2 = Shell.gradeRun({ won: true, score: 100, parScore: 100,
    stars: 2, parStars: 3, abilitiesUsed: 4, upgradesChosen: 7 });
  assert.ok(g2.lines.some((l) => l.includes("Stars 2/3")));
  assert.ok(g2.lines.some((l) => l.includes("Abilities used 4")));
  assert.ok(g2.lines.some((l) => l.includes("Upgrades chosen 7")));
  for (const ev of ["dash", "spring", "star", "ability"]) {
    const f = Juice.feedbackFor(ev, {});
    assert.ok(f.flashAlpha <= Juice.MAX_FLASH_ALPHA, `${ev} flash capped`);
  }
  for (const name of ["dash", "spring", "star", "meteor", "freeze"]) {
    assert.ok(GameAudio.SOUNDS[name], `sound ${name} exists`);
  }
  const keys = Shell.SETTINGS_ROWS.map((r) => r.key);
  assert.ok(keys.includes("muted") && keys.includes("highContrast"),
    "mute + high contrast are settable in-game, not just in storage");
});

// ------------------------------------------------- v1.7 trail/slow-mo/feedback
test("trail: rate-limited ghosts fade; reduce-motion refuses", () => {
  const trail = Juice.createTrail(8);
  assert.equal(trail.add(0, 0, {}), true);
  assert.equal(trail.add(5, 0, {}), false, "min interval rate-limits");
  trail.update(0.05);
  assert.equal(trail.add(10, 0, {}), true);
  assert.equal(trail.count, 2);
  assert.ok(trail.list()[0].alpha < trail.list()[1].alpha, "older = fainter");
  trail.update(1);
  assert.equal(trail.count, 0, "ghosts expire");
  assert.equal(trail.add(0, 0, { reduceMotion: true }), false);
});

test("slow-mo: eases below 1, recovers to 1, overlaps never multiply", () => {
  const sm = Juice.createSlowMo();
  assert.equal(sm.update(DT), 1);
  sm.trigger(0.35, 0.45);
  let min = 1;
  for (let i = 0; i < 30; i++) min = Math.min(min, sm.update(DT));
  assert.ok(min < 0.6 && min >= 0.3, `slow-mo floor ~0.35, got ${min}`);
  assert.equal(sm.update(1), 1, "recovers fully");
  sm.trigger(0.5, 1); sm.trigger(0.5, 1);
  let min2 = 1;
  for (let i = 0; i < 60; i++) min2 = Math.min(min2, sm.update(DT));
  assert.ok(min2 >= 0.45, "double trigger does not square the scale");
  // New feedback events exist and stay proportional + capped.
  for (const ev of ["eliteKill", "heart", "key", "door", "shatter"]) {
    const f = Juice.feedbackFor(ev, {});
    assert.ok(f.flashAlpha <= Juice.MAX_FLASH_ALPHA, ev);
  }
  assert.equal(Juice.feedbackFor("heart", {}).trauma, 0, "good news, no shake");
  assert.ok(GameAudio.SOUNDS.heart && GameAudio.SOUNDS.shatter &&
    GameAudio.SOUNDS.key && GameAudio.SOUNDS.door, "new sounds in table");
  const g = Shell.gradeRun({ won: true, score: 100, parScore: 100,
    elitesKilled: 2, pickupsTaken: 1, keys: 3, hearts: 1 });
  assert.ok(g.lines.some((l) => l.includes("Elites")));
  assert.ok(g.lines.some((l) => l.includes("Keys")));
});

// ------------------------------------------------------- v1.9 juice
test("combo milestones: only thresholds celebrate", () => {
  assert.equal(Juice.comboMilestone(4), null);
  assert.match(Juice.comboMilestone(5), /Combo x5/);
  assert.match(Juice.comboMilestone(15), /RAMPAGE/);
  assert.match(Juice.comboMilestone(25), /UNSTOPPABLE/);
  assert.equal(Juice.comboMilestone(26), null);
  const f = Juice.feedbackFor("milestone", {});
  assert.ok(f.flashAlpha <= Juice.MAX_FLASH_ALPHA);
  assert.ok(f.particles > Juice.feedbackFor("enemyDeath", {}).particles);
  assert.equal(Juice.feedbackFor("milestone", { reduceMotion: true }).particles, 0);
});

test("floaters: reduce-motion keeps text, removes travel", () => {
  let calm = false;
  const fl = Juice.createFloaters(4, { reduceMotion: () => calm });
  fl.add(100, 100, "+100");
  fl.update(0.4);
  assert.ok(fl.list()[0].y < 100, "normal floater rises");
  calm = true;
  fl.add(100, 100, "calm");
  fl.update(0.4);
  const calmItem = fl.list().find((f) => f.text === "calm");
  assert.equal(calmItem.y, 100, "reduce-motion floater stays put");
});

// ------------------------------------------------------- director (v1.10)
const Director = require("./director.js");

test("director: bounded, deadbanded, rate-capped convergence", () => {
  const d = Director.createDirector();
  for (let t = 0; t < 120; t += DT) d.update(1, DT);
  assert.ok(d.multiplier > 1.15 && d.multiplier <= 1.25,
    `dominating player -> pressure up, capped (${d.multiplier})`);
  const d2 = Director.createDirector();
  for (let t = 0; t < 120; t += DT) d2.update(0, DT);
  assert.ok(d2.multiplier >= 0.8 && d2.multiplier < 0.9,
    `struggling player -> pressure down, floored (${d2.multiplier})`);
  const d3 = Director.createDirector();
  for (let t = 0; t < 60; t += DT) d3.update(0.55, DT);
  assert.equal(d3.multiplier, 1, "deadband: on-target = no movement");
  assert.equal(d3.adjustments, 0);
  const d4 = Director.createDirector();
  d4.update(1, 1);
  assert.ok(d4.multiplier - 1 <= 0.012 + 1e-9, "rate cap per second");
  assert.throws(() => Director.createDirector({ min: 1.1, max: 1.3 }),
    /straddle/);
});

test("director: noisy performance does not oscillate wildly", () => {
  const d = Director.createDirector();
  let lo = 1, hi = 1;
  for (let t = 0; t < 300; t += DT) {
    d.update(0.55 + 0.45 * Math.sin(t * 2.1), DT);
    lo = Math.min(lo, d.multiplier); hi = Math.max(hi, d.multiplier);
  }
  assert.ok(hi - lo < 0.2, `swing ${(hi - lo).toFixed(3)} stays calm`);
});

test("assistForFails: capped pity, never trivializing", () => {
  assert.equal(Director.assistForFails(0).level, 0);
  assert.equal(Director.assistForFails(2).level, 1);
  const max = Director.assistForFails(99);
  assert.equal(max.level, 3);
  assert.ok(Math.abs(max.coyoteBonusSec - 0.045) < 1e-9);
  assert.ok(max.damageTakenMul >= 0.85);
});

test("telemetry: bounded ring, funnel, percentiles", () => {
  const tel = Director.createTelemetry(16);
  for (let i = 0; i < 40; i++) tel.record("kill", i, i);
  const s = tel.summary();
  assert.equal(s.total, 16); assert.equal(s.dropped, 24);
  assert.equal(tel.percentile("kill", 50), 31);
  assert.equal(tel.percentile("nope", 50), null);
  const t2 = Director.createTelemetry();
  for (let i = 0; i < 100; i++) t2.record("start", i);
  for (let i = 0; i < 60; i++) t2.record("level2", i);
  for (let i = 0; i < 30; i++) t2.record("win", i);
  const f = t2.funnel(["start", "level2", "win"]);
  assert.equal(f[1].fromPrev, 0.6); assert.equal(f[2].fromFirst, 0.3);
});

test("replay checksum: deterministic, divergence pinpointed", () => {
  const a = [Director.checksum([1.5, "kill", 42]),
    Director.checksum([2.5, "kill", 43])];
  const b = [Director.checksum([1.5, "kill", 42]),
    Director.checksum([2.6, "kill", 43])];
  assert.equal(a[0], b[0]);
  assert.notEqual(a[1], b[1]);
  assert.deepEqual(Director.verifyReplay(a, a),
    { ok: true, firstDivergence: -1, checked: 2 });
  assert.equal(Director.verifyReplay(a, b).firstDivergence, 1);
  assert.equal(Director.verifyReplay(a, a.slice(0, 1)).ok, false);
});

test("feedbackForScaled: intensity scales, accessibility + flash cap win", () => {
  const base = Juice.feedbackFor("bossDeath", {});
  const hot = Juice.feedbackForScaled("bossDeath", {}, 1.5);
  assert.ok(hot.particles > base.particles);
  assert.ok(hot.flashAlpha <= Juice.MAX_FLASH_ALPHA);
  assert.ok(hot.hitStop <= 0.18);
  const calm = Juice.feedbackForScaled("bossDeath",
    { reduceMotion: true }, 1.5);
  assert.equal(calm.trauma, 0); assert.equal(calm.particles, 0);
  assert.equal(Juice.feedbackForScaled("pickup", {}, 99).particles,
    Math.round(Juice.feedbackFor("pickup", {}).particles * 1.5));
});

// ------------------------------------------------------------------- loot
const Loot = require("./loot.js");

test("loot: seeded sequence is reproducible and seed-sensitive", () => {
  const mk = (seed) => Loot.createTable(
    [{ id: "common", weight: 90 }, { id: "rare", weight: 9 },
     { id: "legendary", weight: 1 }], { seed });
  const seq = (t) => Array.from({ length: 50 }, () => t.roll());
  assert.deepEqual(seq(mk(7)), seq(mk(7)), "same seed, same drops (replayable)");
  assert.notDeepEqual(seq(mk(7)), seq(mk(8)), "different seed, different drops");
});

test("loot: exact odds and expected value come from the weights", () => {
  const t = Loot.createTable(
    [{ id: "common", weight: 90, value: 1 }, { id: "rare", weight: 9, value: 10 },
     { id: "legendary", weight: 1, value: 100 }], { seed: 1 });
  assert.deepEqual(t.odds(), { common: 0.9, rare: 0.09, legendary: 0.01 });
  assert.ok(Math.abs(t.expectedValue() - 2.8) < 1e-12, "EV = .9*1+.09*10+.01*100");
});

test("loot: pity is a hard cap on dry streaks, audit proves realised rates", () => {
  const t = Loot.createTable(
    [{ id: "common", weight: 99 }, { id: "legendary", weight: 1 }],
    { seed: 3, pity: { id: "legendary", maxDry: 40 } });
  const a = t.audit(20000, 99, 0.01);
  assert.equal(a.pityHeld, true, `longest dry ${a.longestDry} <= 40`);
  assert.ok(a.rates.legendary > a.exact.legendary,
    "pity raises the long-run legendary rate above the raw 1%");
  assert.equal(a.withinTolerance, true, "non-pity rates match exact odds");
  assert.equal(t.rolls, 0, "audit runs on a fresh table, live sequence untouched");
});

test("loot: invalid tables fail at construction, never silently", () => {
  assert.throws(() => Loot.createTable([]), /at least one/);
  assert.throws(() => Loot.createTable([{ id: "a", weight: 0 }]), /weight/);
  assert.throws(() => Loot.createTable(
    [{ id: "a", weight: 1 }, { id: "a", weight: 1 }]), /duplicate/);
  assert.throws(() => Loot.createTable([{ id: "a", weight: 1 }],
    { pity: { id: "ghost", maxDry: 5 } }), /pity id/);
  assert.throws(() => Loot.createTable([{ id: "a", weight: 1 }],
    { pity: { id: "a", maxDry: 0 } }), /maxDry/);
});
