# Examples — complete templates, headless-tested logic

Every template follows the same architecture: a **pure-JS logic core**
(no engine, no DOM) that Node tests step headlessly, a thin renderer
that feeds input and draws state, and events flowing back for feedback.
Tuning a constant changes the game, the tests, and the balance sim
together — that is the point.

| Example | What it is | How to run |
|---|---|---|
| [`arena-survivor-phaser/`](arena-survivor-phaser/) | Phaser 3 page (CDN, no build step) over a pure-JS core: pacing phases + surges, combo, 1-of-3 upgrade choices + dash, gold elites + heart/magnet pickups, seeded modifier runs (M), tutorial/settings/graded ends, juice+sound+trails/milestones wired | Open `index.html`, or serve the folder |
| [`arena-survivor-godot/`](arena-survivor-godot/) | Godot 4 project: 5 scenes, 5 typed GDScript files, phase banners/combo/shake toggle | Open the folder in Godot 4.x, press F5 |
| [`platformer/`](platformer/) | Canvas platformer: coyote/buffer/jump-cut movement, 3 handcrafted ASCII levels, springs/stars/key-door/hearts/flyers, level-select, seeded generated levels (G), tutorial/settings/end grade | Open `index.html`, or serve the folder |
| [`tower-defense/`](tower-defense/) | Canvas tower defense: BFS mazing, 15 authored waves + preview, 5 targeting modes, upgrade/sell/interest, meteor/frost-nova abilities, sniper + shatter synergy, seeded endless (E) | Open `index.html`, or serve the folder |
| [`shared/`](shared/) | Juice + procedural audio + game shell (tutorial/settings/flow/pacing/grading) + save/settings | `node --test shared/shared.test.mjs` |
| [`balance-sim/`](balance-sim/) | DPS/TTK, pressure, XP, loot tails, economy, jump metrics, TD bots, pacing/level audit | `node balance-sim/simulate.mjs` |
| [`renderer-smoke.test.mjs`](renderer-smoke.test.mjs) | Real pages executed headlessly vs stubbed DOM/canvas/Phaser | `node --test renderer-smoke.test.mjs` |
| [`perf-bench.mjs`](perf-bench.mjs) | Logic-step cost at worst-case loads, CI ceilings | `node perf-bench.mjs --check` |

Every template now ships the full shell: title screen → event-driven
tutorial → play (shake/hit-stop/particles/flash/sound on events,
proportional via the feedback budget) → pause → settings menu
(volume/shake/flash/reduce-motion/difficulty/language/mute/high
contrast, persisted) → graded game-over/victory screen with v3
records save (best score/grade, runs/wins). Difficulty actually
applies (arena HP, platformer hearts, TD gold/lives). Blur/tab-hide
auto-pauses every template.

## Honest status (read before quoting)

- **Logic cores: tested headlessly (96 tests + 3 smoke = 99).** Arena
  22 (60s bot that chooses upgrades, phases/surges/combo, choice caps,
  dash, elites/pickups, spatial hash vs brute force, seeded modifiers),
  platformer 24 (feel model, springs/stars, key/door/heart/flyer,
  activation culling, a bot completing all 3 campaign levels with 0
  deaths, 600 generated levels audited + 12 seeds bot-completed),
  tower defense 21 (mazing, targeting, economy, wave plan, abilities,
  sniper/shatter, endless past wave 15, strategy bots: good build wins
  with 18 lives, no-upgrade loses wave 13, bad placement wave 3),
  shared 29 (juice incl. trails/slow-mo/milestones, audio vs fake
  AudioContext, shell, save v3 migration/records).
- **Renderers: smoke-executed, NOT browser-tested.** 3 smoke tests run
  the real pages in a vm against stubbed DOM/canvas/Phaser and drive
  title→play→settings (asserting persistence)→pause→end screens; they
  caught a real bug (settings unreachable from playing). That proves
  wiring, not layout, real input, CDN loading, sound quality, or fun.
- **Balance: simulated.** `balance-sim/RESULTS.md` generated from the
  shipped constants; 49 sanity assertions incl. pacing-curve,
  per-level gap, agency, depth and procedural audits (greedy-build
  ceiling, elite uplift 8.9%, sniper niche, shatter bound, modifier
  pairs 0.64–1.27, 600/600 generated levels, endless growth bounded).
- **Performance: benched headlessly, not profiled in a browser.**
  `perf-bench.mjs` measures logic-step cost at worst-case loads
  (arena ~0.2-0.45ms/step at the 60-enemy cap, TD/platformer ~0.01-0.05ms
  on the author machine) with generous CI ceilings. It caught a real
  regression during v1.7: the first spatial hash was slower than
  brute force at cap. Rendering/GC/device cost remain unmeasured.
- **Quality-gate scores v1.10.0: arena 76, platformer 76, tower
  defense 76** (unchanged; director/assist/comeback are opt-in and
  unplayed by a human — worked example VII) — all still "playable prototype": first-60-seconds
  teaching and in-browser performance cannot pass on headless
  evidence. First runtime risks: `file://` script loading
  (serve the folder if blocked), canvas click scaling on hiDPI,
  Phaser CDN drift, GDScript typing slips, synth sounds that grate.
  Report what you find — that report is the missing evidence rung.

Controls: arena WASD/arrows + mouse/Space fire, Shift dash, 1/2/3
choose upgrade, M modifier run, D director run (title), P pause, O settings, R restart.
Platformer arrows/AD + Space jump, down+jump drop-through, title 1/2/3
level select, G generated level, A assist toggle (title), P pause, O settings. Tower defense
1/2/3/4 tower type (4 = sniper), click build/select, U upgrade, X sell,
T targeting, Q meteor, W frost nova, Space wave, F speed, E endless,
C comeback toggle (title), P pause, O settings.
