/**
 * Renderer smoke tests: execute each template page's real scripts in a
 * Node vm with stubbed DOM/canvas/Phaser, drive keys + frames, and assert
 * nothing throws and settings actually persist. This is wiring evidence,
 * NOT a browser runtime test — layout, real input, CDN loading, and how
 * it feels still need a human pressing play (see examples/README.md).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const here = dirname(fileURLToPath(import.meta.url));

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    _map: map,
  };
}

function canvasStub() {
  const calls = { total: 0 };
  const ctx = new Proxy({}, {
    get: (target, key) => {
      if (key in target) return target[key];
      return () => { calls.total++; };
    },
    set: (target, key, value) => { target[key] = value; return true; },
  });
  const listeners = {};
  return {
    width: 960, height: 540, calls, listeners,
    getContext: () => ctx,
    addEventListener: (type, fn) => { listeners[type] = fn; },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 960, height: 540 }),
  };
}

/** Load a template page (local scripts only) into a vm sandbox. */
function loadPage(rel, extra = {}) {
  const html = readFileSync(join(here, rel), "utf8");
  const canvas = canvasStub();
  const listeners = {};
  let rafCallback = null;
  const sandbox = {
    console, Math, JSON, performance: { now: () => 0 },
    localStorage: memoryStorage(),
    document: { getElementById: () => canvas },
    addEventListener: (type, fn) => { listeners[type] = fn; },
    requestAnimationFrame: (cb) => { rafCallback = cb; },
    ...extra,
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  const dir = dirname(join(here, rel));
  for (const m of html.matchAll(/<script src="([^"]+)"><\/script>/g)) {
    if (/^https?:/.test(m[1])) continue; // CDN: stubbed by caller (Phaser)
    vm.runInContext(readFileSync(join(dir, m[1]), "utf8"), sandbox, { filename: m[1] });
  }
  for (const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
    vm.runInContext(m[1], sandbox, { filename: rel });
  }
  let now = 0;
  return {
    sandbox, canvas,
    key: (code) => listeners.keydown && listeners.keydown({ code, preventDefault() {} }),
    keyup: (code) => listeners.keyup && listeners.keyup({ code }),
    fire: (type) => listeners[type] && listeners[type]({}),
    frames: (n) => {
      for (let i = 0; i < n; i++) { now += 16.7; const cb = rafCallback; rafCallback = null; cb(now); }
    },
  };
}

test("platformer page: title -> play -> settings persist -> pause/resume", () => {
  const page = loadPage("platformer/index.html");
  page.frames(5); // title screen draws
  page.key("Enter");
  page.key("ArrowRight");
  page.frames(120); // 2s of running: tutorial, particles, HUD
  page.keyup("ArrowRight");
  page.key("Space"); page.frames(30); // jump
  page.key("KeyO"); // settings (from playing -> paused -> settings)
  page.frames(2);
  page.key("ArrowRight"); // master volume +0.1
  const saved = JSON.parse(page.sandbox.localStorage.getItem("platformer.settings"));
  assert.ok(saved.masterVolume > 0.8, `settings persisted: ${saved.masterVolume}`);
  page.key("Escape"); // close settings -> paused
  page.frames(2);
  page.key("KeyP"); // resume
  page.frames(30);
  page.key("KeyR"); // restart
  page.frames(30);
  page.fire("blur"); // window blur auto-pauses + clears held keys
  page.frames(5);
  page.key("KeyP"); // resume from auto-pause
  page.frames(10);
  assert.ok(page.canvas.calls.total > 500, "renderer actually drew");
  // v1.9: G on title starts a generated level.
  const gen = loadPage("platformer/index.html");
  gen.frames(3);
  gen.key("KeyG");
  gen.key("ArrowRight");
  gen.frames(180);
  assert.ok(gen.canvas.calls.total > 200, "generated level drew");
});

test("tower-defense page: title -> build -> wave -> settings -> pause", () => {
  const page = loadPage("tower-defense/index.html");
  page.frames(5);
  page.key("Enter");
  // Click a buildable cell near the path (col 4, row 3 + HUD offset).
  page.canvas.listeners.mousemove({ clientX: 4.5 * 48, clientY: 80 + 3.5 * 48 });
  page.canvas.listeners.click({});
  page.frames(5);
  page.key("Digit4"); // sniper (v1.7)
  page.canvas.listeners.mousemove({ clientX: 5.5 * 48, clientY: 80 + 3.5 * 48 });
  page.canvas.listeners.click({}); // build sniper if affordable
  page.frames(5);
  page.key("Space"); // start wave 1
  page.frames(600); // 10s of combat: shots, kills, floaters, sounds (no ctx)
  page.key("KeyQ"); // meteor at hover cell
  page.key("KeyW"); // frost nova
  page.key("KeyQ"); // on cooldown: denied path, no crash
  page.frames(60);
  page.key("KeyO");
  page.frames(2);
  page.key("ArrowDown"); page.key("ArrowLeft"); // sfx volume down
  const saved = JSON.parse(page.sandbox.localStorage.getItem("tower-defense.settings"));
  assert.ok(saved.sfxVolume < 0.9, `settings persisted: ${saved.sfxVolume}`);
  page.key("Escape"); page.key("KeyP"); // close -> paused -> resume
  page.frames(60);
  page.key("KeyR");
  page.frames(10);
  assert.ok(page.canvas.calls.total > 1000, "renderer actually drew");
  // v1.9: E on title starts endless mode.
  const endless = loadPage("tower-defense/index.html");
  endless.frames(3);
  endless.key("KeyE");
  endless.key("Space");
  endless.frames(300);
  assert.ok(endless.canvas.calls.total > 200, "endless mode drew");
});

// ------------------------------------------------------------ Phaser stub
function chainable() {
  const obj = { _text: "" };
  const proxy = new Proxy(obj, {
    get: (target, key) => {
      if (key in target) return target[key];
      return (...args) => {
        if (key === "setText") target._text = args[0];
        if (key === "generateTexture") return undefined;
        return proxy;
      };
    },
    set: (target, key, value) => { target[key] = value; return true; },
  });
  return proxy;
}

test("arena Phaser page: scene creates, plays, settings/pause/end screens", () => {
  let gameConfig = null;
  class Scene { constructor(key) { this.key = key; } }
  const Phaser = {
    Scene, AUTO: 0,
    Scale: { FIT: 1, CENTER_BOTH: 1 },
    Game: class { constructor(config) { gameConfig = config; } },
  };
  const page = loadPage("arena-survivor-phaser/index.html", { Phaser });
  const scene = new gameConfig.scene[0]();
  const keys = {};
  for (const k of ["W", "A", "S", "D", "UP", "DOWN", "LEFT", "RIGHT", "SPACE", "SHIFT"]) {
    keys[k] = { isDown: false };
  }
  scene.make = { graphics: () => chainable() };
  scene.add = {
    rectangle: () => chainable(), text: () => chainable(),
    sprite: () => chainable(), graphics: () => chainable(),
  };
  scene.input = {
    keyboard: { addKeys: () => keys, on: () => {} },
    on: () => {}, activePointer: { isDown: false, worldX: 0, worldY: 0 },
  };
  scene.cameras = { main: { setScroll() {}, setRotation() {} } };
  scene.time = { now: 0 };
  scene.create();
  scene.update(0, 16.7); // title/menu frame
  scene.onKey({ code: "Space" }); // start
  keys.D.isDown = true; keys.SPACE.isDown = true;
  for (let i = 0; i < 300; i++) { scene.time.now += 16.7; scene.update(scene.time.now, 16.7); }
  keys.D.isDown = false; keys.SPACE.isDown = false;
  keys.SHIFT.isDown = true; keys.D.isDown = true; // dash
  scene.update(scene.time.now += 16.7, 16.7);
  keys.SHIFT.isDown = false; keys.D.isDown = false;
  // Level-up choice overlay + Digit1 resolution:
  scene.state.pendingChoices = 1;
  scene.state.currentOffers = ["damage", "speed", "magnet"];
  scene.update(scene.time.now += 16.7, 16.7);
  const chosenBefore = scene.state.upgradesChosen;
  scene.onKey({ code: "Digit1" });
  assert.equal(scene.state.pendingChoices, 0, "choice resolved via Digit1");
  assert.equal(scene.state.upgradesChosen, chosenBefore + 1);
  // Every juice event path, incl. surge/phase/end:
  scene.handleEvents([
    { type: "phase", phase: "spike", banner: "Surge incoming!" },
    { type: "surge", kind: "ring", count: 8 },
    { type: "kill", enemyType: "tank", x: 100, y: 100, combo: 7 },
    { type: "hurt", x: 480, y: 270, hp: 50 },
    { type: "gem", x: 480, y: 270, xp: 1 },
    { type: "levelup", level: 2, upgrade: "+15% damage" },
    { type: "dash", x: 480, y: 270, dirX: 1, dirY: 0 },
    { type: "elite-spawn", enemyType: "tank", x: 100, y: 100 },
    { type: "kill", enemyType: "tank", elite: true, x: 100, y: 100, combo: 9 },
    { type: "pickup-drop", kind: "heart", x: 100, y: 100 },
    { type: "pickup", kind: "heart", healed: 22, x: 480, y: 270 },
    { type: "pickup", kind: "magnet", gems: 4, x: 480, y: 270 },
  ]);
  scene.update(scene.time.now += 16.7, 16.7);
  scene.onKey({ code: "KeyO" }); // pause + settings
  scene.onKey({ code: "ArrowRight" });
  const saved = JSON.parse(page.sandbox.localStorage.getItem("arena-survivor.settings"));
  assert.ok(saved.masterVolume > 0.8, `settings persisted: ${saved.masterVolume}`);
  scene.onKey({ code: "Escape" }); // close -> paused
  scene.update(scene.time.now += 16.7, 16.7);
  scene.onKey({ code: "KeyP" }); // resume
  scene.state.player.hp = 1;
  scene.handleEvents([{ type: "gameover", score: 123 }]);
  scene.state.status = "gameover";
  scene.update(scene.time.now += 16.7, 16.7); // end screen with grade
  scene.onKey({ code: "KeyM" }); // v1.9 seeded modifier run
  assert.equal(scene.state.status, "playing");
  assert.equal(scene.state.modifiers.length, 2, "modifier run rolled a pair");
  scene.update(scene.time.now += 16.7, 16.7); // HUD shows modifier labels
  scene.handleEvents([{ type: "kill", enemyType: "chaser", x: 1, y: 1, combo: 10 }]);
  scene.onKey({ code: "KeyR" }); // restart keeps modifiers
  assert.equal(scene.state.status, "playing");
  assert.equal(scene.state.modifiers.length, 2);
});
