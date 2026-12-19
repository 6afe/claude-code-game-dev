---
name: game-quality-gate
description: Judge whether a game build is actually good enough to ship or show — hard gates, a scored rubric with evidence rules, and a failure-mode catalogue (floaty jump, sponge enemies, economy inflation, and more) with cause and fix. Use before calling any game, template, or prototype done, ready, or polished, and when reviewing someone else's build honestly.
---

Read skills/game-balance/SKILL.md from this plugin first. Its 1.12.0 contract governs when older examples conflict. Simulation policies are diagnostic. Confirm fun, fairness and accessibility through playtesting.

# Game Quality Gate

## Execution contract (medium-effort proof) — mandatory, read first

This workflow is built to survive **medium effort**: effort changes how
deep each step goes, never which steps exist. A shorter answer that
skips a step is a failed answer, not an efficient one.

### Default parameters (fill before starting; user values override)

| Parameter | Default |
|---|---|
| Evidence | score only what ran/was measured |
| 'should work' | 2 |
| Hard gates | any failure = not shippable regardless of rubric |
| Reporting | built vs locally checked vs playtested kept distinct |

### Numbered checklist (execute in order; do not reorder or merge)

1. [ ] Gather evidence inventory first
2. [ ] Run hard gates row by row
3. [ ] Score rubric 0-5 with evidence per dimension
4. [ ] Walk failure-mode catalogue for present systems
5. [ ] Emit verdict + blockers + unverified list

### Anti-skip rules

1. State the filled defaults and every assumption up front; ask a
   question only when a required input has no safe default and guessing
   could lose data, spend currency, or copy protected design.
2. Check a box only with evidence: `file:line`, a computed number, a
   command/test output, or the produced artifact itself. "Done" with no
   evidence counts as unchecked.
3. `N/A` is allowed only for: Catalogue rows only for provably absent systems, reason per row. Every other unchecked box makes
   the result **INCOMPLETE** — say so in the first line.
4. **GATE:** Hard-gate failure overridden by rubric average, or score >2 without pointed evidence = gate violation, verdict FAIL
5. End with a checklist status table (`Step | PASS/FAIL/N-A | Evidence`)
   plus an `Unverified:` line naming what never ran. If the gate fails,
   lead with FAIL/INCOMPLETE/BLOCKED and the next concrete fix; never
   call the work done, ready, or proven beyond the evidence.
6. Never substitute a summary for the artifact: code, tables, numbers,
   and file paths the checklist asks for must actually appear.


"Done" is a claim, and claims need evidence. This skill is the gate a
build must pass before anyone calls it ready, polished, or respectable —
including your own work, especially your own work. It exists because
feature lists lie: a game can have menus, enemies, and a score and still
not be a game.

## The honesty rule (applies to every score below)

- **No evidence, no points.** A criterion scores above 2/5 only with
  evidence you can point at: a test that ran, a simulation table, a
  playtest note, a profiler capture, a recording. "It should work" is a 2.
- **Label what was proven where.** Logic tested headlessly ≠ rendered in
  the engine ≠ played by a human ≠ shipped. Say which rung you are on:
  `built` → `locally checked` → `runtime-tested in engine` →
  `playtested` → `shipped`. Never skip rungs in wording.
- **Score the build in front of you**, not the design doc, the roadmap,
  or the version you intend to write next.

## Hard gates (any failure = not shippable, regardless of rubric score)

A build that fails a hard gate is not "mostly done". It is not done.

1. **Complete loop.** A new player can start, play, reach a win or lose
   state, and restart — without a developer, a console, or a workaround.
   No dead-end screens, no soft-locks, no "restart by reloading" unless
   that is the documented, working restart.
2. **Output matches the ask.** What was requested is what exists: the
   genre, controls, and scope that were specified, not a nearby easier
   thing. Extra features do not compensate for a missing requested one.
3. **No placeholder in the critical path.** Grey boxes are fine in a
   prototype labelled as one; a "finished" build with placeholder art,
   lorem text, or TODO mechanics in the main loop fails.
4. **First 60 seconds teach the game.** A new player performs the core
   verb successfully within a minute, unaided. If they need the README,
   the gate fails (the README is for developers, not players).
5. **Performance floor.** Holds target frame rate on the target device
   class, measured, not assumed. Hitches on spawn/death/level-up count.
6. **Failure is recoverable.** Death, pause, resize, tab-switch, and
   restart all behave. Losing progress to a crash is a gate failure,
   not a bug for later.

## Rubric (score each 0–5, evidence required above 2)

| Criterion | Weight | 5 looks like | 0 looks like |
|---|---|---|---|
| Playable loop completeness | 25% | Start→play→win/lose→restart, difficulty arc, reason to replay | Demo scene, no end state |
| Game feel | 20% | Buffering/coyote/i-frames tuned per genre table, feedback hierarchy, proportional juice | Input lag, flat hits, shake on everything |
| Balance | 20% | Simulation-backed numbers, pressure/TTK/economy curves reviewed, tails checked | Numbers by vibes, sponge or trivial enemies |
| Performance | 15% | Profiled on target hardware, pools/caps where counts grow, no per-frame allocs in hot paths | Untested, hitches, unbounded spawning |
| Polish & clarity | 20% | Readable states (HP, danger, invulnerability), HUD answers "what now?", accessibility settings for shake/flash | Mystery damage, color-only signals, dead UI |

Weighted score = Σ(score × weight) / 5 × 100.

- **≥ 80 and all hard gates pass:** ship / show it.
- **60–79:** playable, name the two weakest criteria and fix those first.
- **< 60 or any hard-gate failure:** prototype. Say so plainly; do not
  dress it up with adjectives.

Worked example (the arena-survivor templates in `examples/`, scored at
build time): loop 4 (complete, bot-verified, not human-playtested),
feel 3 (trauma shake/hit-stop/i-frames in, no sound yet), balance 4
(simulated pressure 0.47→1.21, TTK/economy checked), performance 3
(capped actors, O(n²) separation bounded, not profiled in engine),
polish 3 (readable HUD/states, generated shapes, no audio) →
(4·25+3·20+4·20+3·15+3·20)/5 = **69/100, playable prototype** — honest,
because neither engine build had been runtime-tested by a human yet.
That is what honest scoring looks like: the number goes up when the
evidence does, not when the adjectives do.

Worked example II (platformer + tower-defense templates, v1.3.0):
platformer — loop 3 (complete level, mechanics unit-tested, but no
full-level completion bot and no human run yet), feel 3 (coyote/buffer/
jump-cut/asymmetric gravity tested, juice library wired, no audio),
balance 3 (jump metrics simulated and asserted, one level only),
performance 3 (tile collision O(1) per axis, substepped, not profiled),
polish 3 (HUD/checkpoint/save-on-victory, generated shapes, no audio)
→ (3·25+3·20+3·20+3·15+3·20)/5 = **60/100, playable prototype**.
Tower defense — loop 4 (15 waves, win/lose, bot-verified end to end),
feel 3 (trauma/particles/floaters wired, no audio), balance 4 (wave
curve + four strategy bots executed; good play wins, two failure modes
lose), performance 3 (BFS on 160 cells, projectile counts bounded by
tower count, not profiled in browser), polish 3 (path preview, range
rings, targeting UI, generated shapes) → (4·25+3·20+4·20+3·15+3·20)/5 =
**69/100, playable prototype**. Neither canvas renderer has been
runtime-tested in a browser by the author, so neither scores above the
60s no matter how green the headless tests are — the missing rung is a
human pressing play, and the score says so.

Worked example III (same templates, v1.4.0 polish round): juice is now
wired into every template event (shake/hit-stop/particles/flash +
procedural sound hooks), each game has a title screen, event-driven
tutorial, in-game settings menu, pause, and a graded end screen;
platformer grew to three handcrafted levels a bot completes with zero
deaths, TD waves are authored by intent (breathers before spikes,
interleaved spike groups), arena runs teach/build/spike/breather/climax
phases with surge set-pieces. Evidence: 73 headless tests (incl. 3
renderer smoke tests executing the real pages against stubbed
DOM/canvas/Phaser) + 26 balance-sim checks. Scores — arena: loop 4,
feel 3.5 (wired + smoke-executed, never heard/seen by a human),
balance 4, performance 3 (pools/caps, still unprofiled), polish 3.5
(screens/settings/grade, generated shapes, no music) → **73/100**.
Platformer: loop 4 (campaign bot-verified), feel 3.5, balance 3.5,
performance 3, polish 3.5 → **71/100**. Tower defense: loop 4, feel
3.5, balance 4 (bots re-verified after pacing change: good build wins
with 15 lives), performance 3, polish 3.5 → **73/100**. All three
remain "playable prototype": hard gates 4 (first-60-seconds teaching)
and 5 (measured performance) cannot pass on headless evidence, and no
score crosses 80 until a human plays, hears, and profiles them. The
smoke tests did catch a real bug (settings unreachable from playing —
illegal screen transition), which is exactly their job; it is not the
same job as a playtest.

Worked example IV (same templates, v1.6.0 agency round): arena gained
1-of-3 level-up choices + dash, platformer springs/stars/level-select,
TD meteor/frost-nova abilities, shared save v3 records, mute/high-
contrast settings, blur auto-pause. Evidence: 81 headless tests (smoke
now drives dash, choice overlay, abilities, blur pause; it caught the
choice overlay wired into the key handler instead of the HUD) + 30
balance-sim checks incl. an agency audit (greedy-build ceiling 7.98x
swarm DPS capped by stacks, dash i-frame uptime 10%, meteor <40% of a
wave-15 grunt). Scores — arena: loop 4, feel 3.5 (new verbs wired +
smoke-executed, still never felt by a human), balance 4, performance
3, polish 4 (choice overlay, records, dash readiness) → **75/100**.
Platformer: loop 4, feel 3.5, balance 3.5, performance 3, polish 4
(level select, records, star tracking) → **73/100**. Tower defense:
loop 4, feel 3.5, balance 4, performance 3, polish 4 (ability
cooldowns, wave progress, upgrade preview) → **75/100**. Polish rose
on evidence; feel and performance did not, because their evidence did
not change. All three remain "playable prototype" until a human
plays, hears, and profiles them — adding agency does not buy the
missing rung.

Worked example V (same templates, v1.7.0 depth round): arena gained
deterministic gold elites + heart/magnet pickups, platformer key/door
pairs + hearts + flyers, TD a sniper tower + frost/cannon shatter
synergy, shared juice afterimage trails + graded slow-mo. Evidence:
91 headless tests + 37 balance-sim checks (section 10 depth audit:
elite uplift 8.9%, sniper niche, shatter bound) + a new headless
perf bench at worst-case loads. The bench caught the first spatial
hash measuring slower than brute force at the 60-enemy cap
(2.0ms/step); the shipped single-hash version measures ~0.2-0.45ms/step
arena, ~0.01-0.05ms TD/platformer in Node. Scores — arena: loop 4,
feel 3.5, balance 4, performance 3.5 (benched logic, still no browser
frame profile), polish 4 → **76/100**. Platformer: loop 4, feel 3.5,
balance 3.5, performance 3.5, polish 4 → **74/100**. Tower defense:
loop 4, feel 3.5, balance 4, performance 3.5, polish 4 → **76/100**.
Only performance rose, because only its evidence changed; depth alone
does not buy feel or polish points nobody has felt or seen. All three
remain "playable prototype" until a human plays, hears, and profiles
them in a real browser/editor.

Worked example VI (same templates, v1.9.0 procedural round): arena
gained seeded trade-off modifier runs (M), platformer seeded generated
levels (G; audit + bot), TD seeded endless waves (E), shared juice
combo milestones + reduce-motion floaters. Evidence: 99 headless tests
+ 42 balance-sim checks (section 11: modifier pairs 0.64-1.27,
600/600 generated levels pass ASCII audit, endless growth bounded,
count capped). The generator bot found and fixed four placement bugs
before shipping. Scores — arena: loop 4, feel 3.5, balance 4,
performance 3.5, polish 4 -> **76/100** (unchanged: replayability is
not a rubric criterion and buys no points). Platformer: loop 4,
feel 3.5, balance 3.5 -> 4 (600-level audit + bot-completed seeds is
balance evidence, not just jump math), performance 3.5, polish 4 ->
**76/100**. Tower defense: loop 4, feel 3.5, balance 4, performance
3.5, polish 4 -> **76/100** (unchanged). All three remain "playable
prototype" until a human plays, hears, and profiles them in a real
browser/editor; procedural depth does not buy the missing rung.

## Failure-mode catalogue (symptom → cause → fix → verify)

| Symptom | Usual cause | Fix | Verify by |
|---|---|---|---|
| Floaty jump | Symmetric gravity, no jump cut | Fall gravity 1.5–2.5× rise, release cuts upward velocity ×0.4–0.5 | Apex/landing timing vs genre table |
| Unresponsive controls | No input buffer; anticipation delays physics | Buffer 100–150ms, coyote 80–120ms, effect starts frame 1 | Press jump just before landing/after ledge |
| Sponge enemies | HP scaled, player DPS not; TTK never computed | Compute TTK per enemy/level; basic enemy 2–4 hits early | Balance sim TTK table |
| Trivial enemies / no threat | Pressure ratio < 0.4 all game; contact damage trivial vs i-frames | Raise spawn rate/mix before HP; check incoming DPS vs player HP pool | Pressure-ratio curve |
| Economy inflation | Faucet grows, sink flat | Sinks scale (tiers ×1.5+), diminishing best faucet, simulate 90 days/persona | Faucet/sink sim, optimizer persona |
| Grind wall | XP/cost curve steeper than income curve | Plot time-per-level, not XP-per-level; front-load rewards | Time-to-level table |
| RNG misery | Flat low rate, no pity, mean quoted instead of tail | Pity past the median, dupe conversion, publish odds | p50/p90/p99 Monte-Carlo |
| Feedback inflation | Every event max shake/flash/particles | Feedback budget by event importance; quiet moments | Play muted + eyes-only pass |
| Mystery damage | No i-frame read, no direction indicator, spawn on player | Blink/vignette, spawn distance floor, damage direction cue | Die on purpose; can you say what killed you? |
| Hitch on spawn/death | Instantiate/free in hot path, first-use shader/texture compile | Pools, warm-up spawns, caps on alive count | Profiler during peak wave |
| Difficulty cliff | One variable (HP) scaled exponentially, no new decisions | Scale mix/behaviour/constraints; pressure ratio crosses 1.0 late, briefly | Pressure curve + playtest success by attempt |
| Soft-lock / dead end | State machine missing transition (pause during game over, restart from victory) | Enumerate states × inputs; test every transition | State-machine test (headless if logic is separable) |

## How to run the gate

1. List hard gates, pass/fail each, with the evidence (or its absence).
2. Score the rubric; attach evidence per criterion or cap at 2.
3. Name the top failure modes present, with cause and fix — not a
   generic wishlist.
4. Verdict in one sentence using the rung labels: e.g. "Locally checked
   prototype, 69/100, hard gates pass except human playtest pending."
5. If asked to improve it: fix hard gates first, then weakest rubric
   criteria, one variable at a time, re-run the evidence.

## Pitfalls

- Scoring the intention ("the full game will have…") instead of the build.
- Averaging away a hard-gate failure with polish points.
- Calling headless logic tests "the game works" — they prove rules, not
  rendering, input feel, or fun.
- Adding content to raise the score when the loop itself is weak. Depth
  in one genre beats shallow coverage of five.

## Worked example VII: v1.10 director round (no score change)

Arena/platformer/TD stay 76/76/76. The director/assist/comeback
systems add balance evidence (sim §12: convergence, noise swing
0.012, caps) and replay/telemetry tooling, but they are opt-in
variants no human has played, and adaptation *feel* (fair vs
rigged) is exactly the evidence headless tests cannot supply.
Scores move when a human plays with D/A/C toggles and reports —
not when the audit table grows.
