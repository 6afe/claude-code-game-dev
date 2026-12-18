# Arena Survivor — Phaser 3 template

A complete, playable 3-minute arena survivor: WASD/arrows to move,
mouse to aim, hold click or Space to fire (Space alone auto-aims at
the nearest enemy), Shift to dash through danger, collect XP gems,
and on level-up **choose 1 of 3 upgrades** (damage / fire rate /
multishot / pierce / speed / magnet / max HP / heal — caps enforced,
world freezes while you decide; press 1/2/3). Survive
chasers/fasts/tanks — and gold-ringed **elites** (every 18th spawn
after 45s: tankier, knockback-resistant, 3× score/XP) that drop
**heart** (+22 HP, waits if you're full) or **magnet** (vacuums all
gems) pickups which expire in 14s, so detouring is a decision.
The run is paced in authored phases — teach → build → spike →
breather → climax — with surge set-pieces (ring/pack/escort), a kill
combo counter, title/tutorial/settings (O)/pause screens, graded
end screens with v3 records save (best score/grade, runs/wins), and shake/hit-stop/particles/
flash/procedural sound on every event. Win by surviving 3:00; lose
at 0 HP. P pauses, R restarts.

## Run it

Open `index.html` in a browser (works from `file://`), or serve it:

```
npx serve .        # or: python3 -m http.server
```

Phaser 3.60.0 loads from the jsDelivr CDN (pinned exact version — bump
deliberately and re-test), so first load needs internet. There are no
asset files: sprites are generated shapes, so nothing else can 404.

## Architecture: rules separate from rendering

- `logic.js` — the entire game as a pure, dependency-free module
  (state machine, spawning, collision math, scoring, difficulty ramp,
  seeded RNG). Loads in the browser as `window.ArenaLogic` and in
  Node via `require()`. **This is the file to fork and tune** — every
  number lives in `CONFIG` / `difficultyAt()`.
- `index.html` — Phaser shell only: input in, fixed-step (60 Hz)
  `ArenaLogic.step()` calls, sprite sync by entity id, shared
  juice/audio/shell libraries turning logic events into proportional
  feedback (feedback budget, not ad-hoc shake) and screens.
- `logic.test.mjs` — 22 headless tests (`node --test logic.test.mjs`),
  including a bot that plays the first minute choosing upgrades,
  choice-cap/dash/multishot-pierce/elite-pickup/spatial-hash tests,
  and phase/surge/combo tests
  over a full run. If you retune, these tell you what you broke.
  Headless callers that cannot choose pass `{autoUpgrade: true}` to
  `createGame` for the old balanced rotation (what the sim models).

Keeping rules engine-free is the point of the template: the same core
is unit-tested in CI, simulated by `../balance-sim/`, and mirrored by
the Godot template. When you outgrow generated shapes, add an atlas in
a Preload scene (see the `phaser-development` skill) and swap textures
in `makeTextures()` — the logic does not change.

## Honest status

Logic: tested headlessly (22/22). Rendering layer: smoke-executed
against a stubbed Phaser (`../renderer-smoke.test.mjs`), **not yet
runtime-tested in a browser or played by a human** — CDN/API details
and sound quality are the first things to check. Balance: see
`../balance-sim/RESULTS.md` (pressure 0.47 → 1.21, elite uplift
8.9% audited in §10). Logic-step cost ~0.2-0.45ms at the 60-enemy cap
(`../perf-bench.mjs`; the first spatial hash measured slower than
brute force and was rewritten — bench before claiming). Quality-
gate score: **76/100** playable prototype (unchanged in v1.9:
seeded modifier runs via M add replayability, not rubric points;
all 28 modifier pairs audited in balance-sim §11).
