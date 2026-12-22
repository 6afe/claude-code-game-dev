## 1.13.0 · 2026-12-18

Trusted match session adapter and deterministic tower-defense economy, replay and strategy regression tests. Simulation policies are diagnostic. Confirm fun, fairness and accessibility through playtesting. See CHANGES.md for verification and limits.

# Changelog

## 1.13.0 — 2026-12-22

- **New `examples/shared/loot.js`:** seeded (mulberry32) weighted
  loot tables from first principles — exact odds/expected value
  from weights, hard pity cap on dry streaks, Monte-Carlo
  `audit()` comparing realised rates against pity-adjusted exact
  odds, invalid tables throw at construction. 4 new tests
  (shared suite 35 -> 39, all passing headlessly).

- **New:** `scripts/selftest.mjs` — mutation self-test proving `validate.mjs` actually fails on version mismatch / missing skill description (with clean-tree positive control).

## 1.11.0 — 2026-12-17

Round 7: engine-API currency + an engine-free Godot checker
(local/private; nothing uploaded). No template gameplay changed.

- **`scripts/gdcheck.mjs` (new):** static checker for a Godot 4
  project — Godot-3 leftovers (yield, export/onready var, setget,
  .instance(), KinematicBody, 3-arg connect, move_and_slide(arg),
  change_scene...), ExtResource/SubResource ids, node parents,
  load_steps, [connection] methods, collision layers vs named layers,
  preload paths, duplicate func/class_name, `$Path`/`%Unique` nodes
  resolved against every scene that attaches the script, input
  actions. Not a GDScript parser; does not replace running Godot.
- **`scripts/gdcheck.test.mjs` (new):** 12 fault-injection tests
  (clean template + 11 injected faults each must be reported).
- **Validator:** runs gdcheck on the Godot template + its tests, scans
  C# examples for obsolete Unity APIs, requires the new skill sections.
- **Skills:** `godot-development` and `unity-development` gained an
  "Engine API currency" table (old → current, since-version) with an
  explicit "Verified against" line; Godot skill fixed
  `MultiMeshInstance` → `MultiMeshInstance2D/3D`, and now gives the
  headless first-run command as the missing evidence rung.
- **Godot boot proof (installed with Mohammed's OK, winget
  GodotEngine.GodotEngine 4.8):** `--import` clean, then
  `--headless --quit-after 900` = 900 frames, exit 0, 0 ERROR/WARNING
  lines. Boot only: nobody played it. Godot added `.uid` sidecars
  (kept). Template still targets 4.2 features.
- **Honest limits:** Context7
  timed out, so API rows come from release notes known at authoring and
  say so. Unity/Godot examples remain never run in-engine.
- Validator result: `All checks passed (10 skills).`

## 1.10.0 — 2026-12-17

Round 6: bounded adaptive director + telemetry/replay audit
(local/private; nothing uploaded). All adaptation is opt-in;
default runs and authored pacing are unchanged.

- **Shared `director.js`:** pressure multiplier bounded [0.80, 1.25],
  EMA + deadband + rate cap (noise swing 0.012 over 300s), pity
  assist capped (coyote +45ms, damage x0.85), bounded telemetry ring
  with funnel/percentiles, quantized replay checksums with
  first-divergence pinpointing. Juice gains `feedbackForScaled`
  (intensity [0.5, 1.5], accessibility + flash cap still win).
- **Templates:** arena director run (D, logic-core sampled,
  deterministic, `director-adjust` events), platformer pity assist
  (A, timing windows only — physics/audits unchanged), TD comeback
  grant (C, <=40g < one arrow tower, only at critical lives).
- **Engines:** Godot `AdaptiveDirector` GDScript mirror + Unity
  `examples/unity-director/AdaptiveDirector.cs`, constants identical
  to director.js, both UNTESTED in-editor with first-run checklists;
  phaser/balance/feel/procedural/playtesting skills updated.
- Tests 99 -> 108; balance sim 42 -> 49 checks (section 12 director
  audit: convergence 0.80->1.25 monotonic, arena bot 12 adjustments
  in-bounds, caps, funnel/replay exactness); validator enforces
  v1.10 wiring (44 example files).
- Quality-gate re-score (worked example VII): 76/76/76 unchanged —
  adaptation feel is human evidence headless audits cannot supply.

## 1.9.0 — 2026-12-17

Round 5: seeded procedural variety with proofs (local/private; nothing
uploaded). Medium-effort execution contracts unchanged and still
validator-enforced. Default runs in all three templates are unchanged;
every new mode is opt-in from the title screen.

- **Arena — seeded modifier runs (M):** two distinct trade-off
  modifiers drawn from the run seed (8-modifier pool: glass cannon,
  swarm, sturdy, swift, bounty, scholar, tank plating, frenzy),
  applied in the logic core, named in HUD/summary, kept on restart.
  All 28 pairs audited: power/pressure 0.64–1.27 (sim §11), so no
  seed rolls a strictly-better or impossible run. Unknown/duplicate
  modifier ids throw.
- **Platformer — seeded generated levels (G):** solvable by
  construction (gaps ≤ safe jump limit, key<door<goal, obstacles early
  in their segment, spring after the key with a safe landing), then
  re-audited from ASCII alone (`auditLevel`). 200 seeds × 3
  difficulties pass; sampled seeds bot-completed with key collected.
  The bot found four placement bugs during development (spring over
  key, hazard-then-pit arc, key under the gap arc, spring landing on
  a patroller) — all fixed in placement rules, not in the bot.
  R retries the same seed; summary/grading use generated pars.
- **Tower defense — seeded endless (E):** past the authored 15 waves,
  budget-driven seeded composition, HP +6%/wave, breather every 5th
  wave, enemy count capped at 96 (perf gate, proportional trim).
  Opens harder than wave 15, 5-wave HP growth 1.56×/1.60×. Authored
  mode still ends at 15 (`waveSpec(16)` still throws without endless).
- **Juice/audio:** combo milestones only at thresholds (5/10/15/25/
  40/60: named floater + milestone feedback row + synth sound) in
  arena/TD instead of per-kill combo spam; floaters respect
  reduce-motion (text stays, travel goes) wired to live settings in
  all three renderers.
- **Skills:** procedural-content-generation gains the seeded-runs
  pattern (audit + bot, seed hygiene); game-balance worked simulation
  III; game-feel milestones; phaser/godot/unity parity notes (Godot
  mirror divergence documented, Unity pattern unverified in-editor).
- Tests 91 → 99 (arena 22, platformer 24, TD 21, shared 29, smoke 3
  now driving M/G/E); balance sim 37 → 42 checks (§11 procedural
  audit); validator enforces v1.9 wiring markers.
- Quality-gate re-score (worked example VI): arena 76, platformer
  74 → 76 (balance evidence), tower defense 76. Replayability alone
  buys no points; still no human has played/heard/profiled any of it.

## 1.8.0 — 2026-12-17

Procedural VFX generation examples (local/private; nothing uploaded).
Reference packs set the quality bar only; all shapes/textures/code are
original and generated from primitives. Built + structurally checked,
not runtime-tested in Godot/Unity editors — first-run checklists ship
in each example README.

- **`examples/godot-floral-vfx/`:** original sakura kit for Godot 4 —
  `sakura_floral_vfx.gd` GPUParticles3D builder (5-hit combo, shield
  dome sphere emission, tornado ring + orbit velocity, beam stream,
  thorn eruption) with colour-ramp/scale-curve recipe, budget ledger
  (52/76/56/101/91/76), quality scaling, cleanup discipline; README
  carries the full GPUParticles3D spec table, texture generation +
  import settings, theme-recipe mapping, mobile budget notes.
- **`examples/unity-time-vfx/`:** original time-spells kit for Unity —
  `TimeSpellsVFX.cs` (pulsing clock with quantised spinning hands,
  golden-spark shockwave pulse, warp rift with counter-rotating gear,
  rewind ghost trail, slow-mo with timeScale + fixedDeltaTime scaled
  together and always restored), ParticleSystem ledger
  (58/64/88/54/41), warp-distortion/VFX Graph notes in README.
- **Engine skills:** godot-development and unity-development gain
  procedural-VFX-generation sections (decompose → draw textures by
  math → generate→preview→compare→iterate → recipe-driven layers,
  budgets, cleanup, theme swap).
- Validator: new example files required; v1.8 wiring markers for both
  skills and examples; GDScript structural balance check.

## 1.7.0 — 2026-12-17

Round 4 depth: elites/pickups, key/door/flyer, sniper/shatter, juice
trails/slow-mo, measured optimization (local/private; nothing
uploaded). Medium-effort execution contracts unchanged and still
validator-enforced.

- **Arena**: gold elites on a deterministic cadence (every 18th regular
  spawn after 45s; HP x2.6, score/XP x3, knockback-resistant, banner +
  slow-mo on kill) dropping heart (+22 HP, not consumed at full HP) or
  magnet (vacuums all gems) pickups that expire in 14s. Surge spawns
  never elite and never advance the counter.
- **Platformer**: key/door pair in every level (locked door is solid;
  parser rejects a door with no key), hearts (+1, wait at full HP),
  sine-patrol flyers guarding air routes in levels 2-3. Campaign bot
  still completes all three levels, 0 deaths.
- **Tower defense**: sniper tower (key 4; longest range, biggest hit,
  worst DPS-per-gold — audited niche) and shatter synergy (cannon
  splash x1.5 vs slowed enemies, event + sound + particles). Bots
  re-verified: good build wins with 18 lives (shatter helps), no-
  upgrade still loses (wave 13), bad placement wave 3.
- **Juice/audio/shell**: pooled afterimage trails (rate-limited,
  reduce-motion refuses), graded slow-mo (overlaps never multiply),
  feedback + sounds for elite/heart/magnet/key/door/shatter, grade
  lines for elites/pickups/keys/hearts. Trails wired to arena dash
  and platformer spring flight; slow-mo to elite kills and stars.
- **Optimization, measured**: `examples/perf-bench.mjs` benches logic
  steps at worst-case loads with generous CI ceilings. It caught the
  first spatial-hash version being slower than brute force at the
  60-enemy cap (2.0ms/step: two hashes + pair sorting); the shipped
  single-hash, allocation-light version measures ~0.2-0.45ms/step arena,
  ~0.01-0.05ms TD/platformer on this machine. Also: TD enemy-id map
  for projectiles, squared-distance targeting, spawn-index pointer
  (no `shift()`), platformer activation culling for far patrollers.
- Tests 81 -> 91 (arena 20, platformer 22, TD 19, shared 27, smoke 3);
  balance sim 30 -> 37 checks (section 10 depth audit: elite uplift
  8.9%, sniper niche, shatter bound, key/door pairs).
- Quality-gate re-score (worked example V): arena 75 -> 76,
  platformer 73 -> 74, tower defense 75 -> 76. Only performance rose
  (3 -> 3.5, bench evidence); feel/polish/balance unchanged — still
  no human has played, heard, or profiled any of it in a browser.
- Godot mirror: elites/pickups join dash/choice as Phaser-only for
  now (documented divergence, not drift).

## 1.6.0 — 2026-12-17

Round 3 depth: agency + readability + records (local/private; nothing
uploaded). Medium-effort execution contracts unchanged and still
validator-enforced.

- **Arena**: level-up is now a 1-of-3 choice (8-upgrade pool:
  damage/fire-rate/multishot/pierce/speed/magnet/max-HP/heal, caps
  enforced, heal only when hurt, world freezes while choosing;
  `autoUpgrade` keeps the balanced rotation for bots/sim) + Shift dash
  (burst + brief i-frames, 2.2s cooldown, HUD readiness). Bot now
  builds by choosing; greedy swarm-DPS ceiling audited in sim §9.
- **Platformer**: springs (`S`, ~9-tile launch) and one optional star
  (`*`, +500) per level, title level-select for unlocked levels,
  difficulty hearts + stars now survive `advanceLevel()` (was a bug).
- **Tower defense**: player abilities — Q meteor (targeted AoE, 30s)
  and W frost nova (slow-all, 45s), failed casts never consume
  cooldown; `waveProgress()` HUD readout and `upgradePreview()`
  (DPS now→next, affordability, sell refund) without mutation.
- **Shared save v3**: migration chain v1→v2→v3 adds `records`
  (best score/grade, runs/wins) seeded from v2 bestScore;
  `recordRun()` updates records without mutating input and keeps the
  legacy field in sync. All three templates record runs; unlocks
  never regress. Settings gain settable `muted` + `highContrast`
  (menu rows, validated, renderer palettes wired).
- **Juice/audio/shell**: feedback + sounds for dash/spring/star/
  ability/meteor/freeze; grade lines report stars/abilities/upgrades.
- **Recoverability**: blur/tab-hide auto-pauses all three templates
  and clears held keys (hard gate 6).
- Tests 73 -> 81 (arena 17, platformer 19, TD 17, shared 25, smoke 3);
  balance sim 26 -> 30 checks (§9 agency audit). Smoke tests now drive
  dash, the choice overlay, abilities, and blur auto-pause — and caught
  a real bug during the round (choice overlay inserted into the key
  handler instead of the HUD; fixed, regression-covered).
- Quality-gate re-score (worked example IV): arena 73 -> 75,
  platformer 71 -> 73, tower defense 73 -> 75. Polish 3.5 -> 4 on
  records/choice/ability-HUD evidence; feel/performance unchanged —
  still no human has played, heard, or profiled any of it.
- Godot mirror: dash/choice remain Phaser-only for now (documented
  divergence, like surges/settings before them).

## 1.5.0 — 2026-12-17

Medium-effort robustness pass (local/private; nothing uploaded).
Designed for Claude Opus at medium effort: quality workflow is now
structural, not dependent on the model choosing to be thorough.

- **Execution contract in all 16 entry points** (4 commands, 10 skills,
  2 agents): filled defaults (>=10k seeded simulation runs, median/
  p90/p99, pre-registered playtest thresholds, save envelope, pooling,
  >=3 feedback channels), numbered checklist with evidence per box,
  anti-skip rules, explicit N/A whitelist, hard GATE (un-simulated
  recommendation = FAIL; load that throws = FAIL; hard-gate failure
  cannot be averaged away), mandatory closing status table +
  `Unverified:` line.
- **Optional language tightened**: soft-pity ramp is a default, not an
  ideal; first session must contain several unlocks; every level must
  change a decision; crowd animation defaults to Playables/state
  machine; atlases compressed to budget; hits must register in sight,
  sound, and motion.
- **README effort guidance**: medium = single system/audit/plan;
  high = GDD/economy/save-migration/perf audit; max = live repricing,
  save-format breaks, pre-release quality gate.
- **Validator enforces the contract** markers + README effort
  guidance + changelog/version agreement.

## 1.4.0

Polish round: templates from "playable prototype" (60-69) toward
respectable quality — juice wired into every event, handcrafted
levels/waves with pacing curves, onboarding, settings, graded end
screens. Still locally checked, NOT human-playtested; scores say so.

- Shared `audio.js`: procedural WebAudio synth as data (20 sounds, no
  assets), lazy gesture unlock, settings volume/mute, per-sound
  anti-fatigue throttle + voice cap, combo pitch; fake-context tests.
- Shared `shell.js`: event-driven tutorial (complete by doing the
  verb), keyboard settings menu over validated settings, screen-flow
  machine rejecting illegal transitions, authored pacing curve
  (teach/build/spike/breather/climax), S/A/B/C/D run grading.
- Every template gets the full shell: title -> tutorial -> play ->
  pause -> settings (O; volume/shake/flash/reduce-motion/difficulty/
  language, persisted) -> graded game-over/victory + best-score save.
  Difficulty applies (arena HP, platformer hearts, TD gold/lives).
  Shake/hit-stop/particles/flash/sound wired to all logic events via
  the proportional feedback budget (events now carry positions).
- Platformer: 3 handcrafted levels (First Steps / Coin Ridge / The
  Gauntlet, pars, teach lines), level-complete flow with cumulative
  totals. v1.3's ridge-over-pit jump blocker found by the new
  completion bot and rebuilt; bot now finishes the campaign 0 deaths.
- Tower defense: authored `WAVE_PLAN` (name/intent/tip per wave),
  breathers before spikes, spike groups interleaved, build-phase
  `wavePreview()`. Timing-only change; bots re-verified (good build
  wins 15 lives, no-upgrade loses wave 12, bad placement wave 3).
- Arena: pacing phases + surge set-pieces (ring/pack/escort), kill
  combo/best-combo, summary grading. Godot mirror: phase banners,
  combo, shake toggle (M); surges/settings menu Phaser-only for now.
- Renderer smoke tests (`examples/renderer-smoke.test.mjs`): real
  pages executed in a vm vs stubbed DOM/canvas/Phaser, driving
  title/play/settings-persistence/pause/end screens. Caught a real
  bug: settings was unreachable from playing (illegal transition).
- Balance sim §8: pacing/level audit; 20 -> 26 sanity checks.
- Tests 56 -> 73. Quality-gate re-score with evidence (worked example
  III): arena 69 -> 73, platformer 60 -> 71, tower defense 69 -> 73 —
  all still "playable prototype" until a human plays/hears/profiles.
- Validator: new shared files + smoke tests, shared-lib wiring checks
  for all three pages.

## 1.3.0

Deep quality round: two more complete genres, shared systems libraries,
and balance evidence for all of it. Logic cores tested headlessly;
canvas renderers built and parse-checked but NOT runtime-tested in a
browser by the author (labelled in each example README).

- Platformer template (`examples/platformer/`): pure-JS logic core
  (axis-separated AABB tile collision, ASCII levels with parser
  validation, one-way platforms + drop-through, patrolling enemies
  that turn at ledges, stomp/hazard/checkpoint/goal, deadzone+lookahead
  camera) with the feel model as named dials — coyote 100ms, buffer
  120ms, jump cut x0.45, fall gravity 1.8x rise, apex hang — plus
  `jumpMetrics()` deriving level-design limits (4.0-tile jump, safe
  ledge/gap <=3 tiles) from the constants. Canvas renderer wired to
  juice + save/settings. 15 headless tests incl. measured-vs-analytic
  jump height.
- Tower-defense template (`examples/tower-defense/`): BFS pathing with
  mazing allowed and path-sealing placements rejected, live-enemy
  repathing, formula waves (unlocks at w3/5/7, HP scale 1x->6.99x),
  five targeting modes (first/last/strong/weak/close), homing
  projectiles, cannon splash, frost slow (strongest wins, no stacking),
  economy with capped interest, upgrade/sell. Canvas renderer with
  path preview, range rings, speed control. 13 headless tests incl.
  strategy bots: good build + upgrades wins (18 lives, 12% gold
  leftover), no-upgrade loses wave 13, bad placement loses wave 3.
  Sim caught the first tuning's economy faucet dwarfing the sink
  (4,267 unspent gold -> 566 after retune).
- Shared libraries (`examples/shared/`): `juice.js` (trauma shake,
  hit-stop, volume-preserving squash, pooled particles, floating text,
  combo pitch, proportional feedback budget with hard flash cap and
  accessibility scaling) and `save-settings.js` (versioned+checksummed
  save slots, migration chain v1->v2, corruption/tamper/newer-version
  loads that return errors instead of throwing, validated/clamped
  settings with RTL language awareness, export/import, throttled
  autosaver). 17 headless tests.
- New skill `save-and-settings`: envelope design, load-never-throws
  table, migration rules, settings-as-untrusted-input, autosave
  throttling/atomicity, cloud conflicts, engine notes. Skill count:
  nine -> ten.
- Balance sim extended (§6 platformer jump metrics, §7 TD wave curve +
  four strategy bots executed against the real logic): 12 -> 20 sanity
  assertions, `RESULTS.md` regenerated.
- `game-feel` documents the juice library; `game-balance` gains the
  platformer/TD worked simulation; `game-quality-gate` gains honest
  worked scores (platformer 60, tower defense 69, both playable
  prototypes pending human runtime test).
- Validator extended: new skill, 12 new example files, canvas page
  parse + wiring checks, and it now runs all 56 logic tests
  (arena 11 + platformer 15 + tower defense 13 + shared 17) plus the
  balance-sim checks.

## 1.2.0

- Complete mini-game templates, one genre done deeply (arena survivor,
  same constants/formulas in both engines): Phaser 3 page (pinned CDN,
  no build step) over a pure-JS logic core (`logic.js`: state machine,
  spawning, collision math, scoring, difficulty ramp, seeded RNG) with
  11 headless Node tests including a 60s bot run; Godot 4 project
  (project.godot, 5 scenes as text .tscn, 5 typed GDScript files:
  player/enemies/HUD/game-over/restart). Logic tested headlessly;
  Phaser rendering and Godot project structurally validated but NOT
  runtime-tested in browser/editor (no Godot binary in the author
  environment) — labelled as such in `examples/README.md`.
- Balance simulation (`examples/balance-sim/simulate.mjs`) executed
  against the shipped constants: DPS/TTK by level, wave pressure ratio
  0.47 -> 1.21, XP pacing (level 10 by 180s), 1% loot tails with/without
  pity (100k Monte-Carlo), meta-economy faucet/sink; 12 sanity
  assertions, generated `RESULTS.md`. It caught two real tuning bugs
  before release (XP curve ending runs at level 8; gem magnet radius
  starving leveling, 90px -> 130px).
- New skill `game-quality-gate`: hard gates, evidence-scored rubric
  (loop/feel/balance/performance/polish), honest rung labels, and a
  failure-mode catalogue (floaty jump, sponge enemies, economy
  inflation, ...) with cause, fix, and verification.
- `game-feel`: per-genre tuning tables (coyote, buffer, hit-stop,
  trauma decay, knockback, i-frames) for precision/action platformer,
  arena survivor, melee brawler, and fighting game, with rationale.
- `game-balance`: worked-simulation section with the real numbers and
  how to read/adjust each table.
- Skill count: eight -> nine. Validator extended: example files,
  Phaser inline-script parse + pinned CDN, Godot scene paths/GDScript
  structure/tuning parity, and it runs the logic tests + sim checks.

## 1.1.0

- New skill `first-principles-generation`: build games/mechanics/content
  from a description by decomposing into primitives, rules, and exposed
  parameters; generate procedurally with seeded variation instead of
  depending on asset packs/templates/premade kits; when engines/libraries
  are substrate vs hand-rolling mechanics; translating vague feedback
  ("more fun", "juicier", "harder but fair", "cozier") into concrete
  parameter/system changes; prototype → playtest criteria → tune loop.
- New skill `procedural-content-generation`: BSP dungeons,
  cellular-automata caves, wave function collapse, Markov-chain names,
  grammar-based quests/items, and loot/economy curves, with concrete
  seeded generator code and validation rules.
- `game-feel` strengthened with a math section: easing formulas,
  responsiveness windows (buffer/coyote/jump-cut/fall-gravity numbers),
  trauma-based shake formula, hit-stop frame table, FOV/speed-line/
  stretch math, combo pitch math.
- Skill count: six → eight. Validator now checks the expected skill set.

## 1.0.0

Initial release.

- Six skills: `game-balance`, `godot-development`, `unity-development`,
  `phaser-development`, `game-feel`, `playtesting`.
- Four commands: `/game-dev:balance`, `/game-dev:gdd`,
  `/game-dev:playtest`, `/game-dev:perf-audit`.
- Two agents: `game-designer`, `gameplay-programmer`.
- Marketplace manifest so the plugin installs with
  `/plugin marketplace add 6afe/claude-code-game-dev`.
- `scripts/validate.mjs` structural validation.
