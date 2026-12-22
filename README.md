# game-dev 1.13.0

Trusted match session adapter and deterministic tower-defense economy, replay and strategy regression tests.

Read skills/game-balance/SKILL.md from this plugin first. Its 1.13.0 contract governs when older examples conflict. See CHANGES.md for the tested scope.

## Execution contract · 1.13.0

1. Define the one-minute loop, reward source, sink, losing state, recovery and run cap. Start with 30 server ticks/s, six immediate inputs and one additional input per eight ticks. Use session.cjs on a trusted host with authenticated actor identity. Accept intent only. Keep state behind snapshot copies. Never expose advance to clients.
2. Run node --test examples/tower-defense/session.test.mjs. Use the shipped logic for both strategies. Record 64 deterministic placement seeds, 14 waves, 9,000 ticks per wave maximum, one sale on wave three. Reconcile start + rewards + refunds − spending after each wave. Re-run the same seeds after changing one parameter.
3. Run node examples/balance-sim/simulate.mjs --check and node scripts/validate.mjs. Measure a real session at 30, 60 and 120 fps. Check input latency, currency recovery, death, restart and load. For different genres derive fresh pacing and cohort goals before changing gates.

Before handoff run `python scripts/evidence_gate.py --init run/evidence.json` in a fresh run directory. Replace the blanks with measured results, relative artifact filenames and SHA-256 digests. Set accepted only after the corresponding test and visual or listening review pass. Run `python scripts/evidence_gate.py run/evidence.json`. A missing row, pending value, changed file or failed review blocks release. This verifies evidence integrity only.

### Required evidence

| Check | Required result | Measured result | Artifact and run |
|---|---|---|---|
| Session boundary | authenticated player and server clock | pending | pending |
| Economy | zero ledger drift and replay differences | pending | pending |
| Difficulty | wave p05/p50/p95 and surviving seeds by policy | pending | pending |
| node --test examples/tower-defense/session.test.mjs | reject stale actions, invalid dt and injected gold drift | pending | pending |

Replace every pending cell. Blank, guessed, stale or unavailable evidence = STOP. Report the last measured failure and next repair. Keep predecessor runs. No release on a weighted average.


# game-dev — Claude Code Plugin for Game Developers

A [Claude Code](https://claude.com/claude-code) plugin that turns Claude
into a game development partner that **builds games from first
principles** — decomposing your description into primitives, rules, and
exposed parameters and generating systems/content procedurally instead
of leaning on asset packs, templates, or premade kits. It also covers
balance and economy design with simulation-first checks, engine
expertise for **Godot 4**, **Unity**, and **Phaser 3**, game feel
(juice) implementation guidance, and structured playtesting — plus
slash commands and specialist agents.

## Install

In Claude Code:

```
/plugin marketplace add 6afe/claude-code-game-dev
/plugin install game-dev
```

Then start a new session (or reload plugins) and the skills, commands,
and agents below become available. Skills activate automatically when
your request matches them; commands and agents are invoked explicitly.

## Skills

| Skill | What it covers |
|---|---|
| `first-principles-generation` | Build from a description: decompose into primitives/rules/parameters, generate instead of assembling kits, seeded variation, translating "more fun"/"cozier"/"harder but fair" into dials |
| `procedural-content-generation` | BSP dungeons, cellular-automata caves, wave function collapse, Markov names, grammar quests/items, loot/economy curves |
| `game-balance` | Economies, loot tables, drop-rate tails, pity systems, XP/progression curves, faucets & sinks, pay-to-win audits |
| `godot-development` | Godot 4 scene architecture, signals up/calls down, typed GDScript, Resources, state machines, performance, procedural VFX generation (GPUParticles3D theme recipes, generate→preview→iterate) |
| `unity-development` | ScriptableObject architecture, object pooling, GC discipline, events, profiling on device, procedural VFX generation (ParticleSystem theme recipes, clock/glyph drawing, slow-mo/rewind correctness) |
| `phaser-development` | Scene structure, atlases & loading, Arcade vs Matter, tilemaps, mobile web performance |
| `game-feel` | Input buffering, coyote time, hit-stop, trauma-based screen shake, easing, feedback hierarchy, accessibility — with concrete numbers/formulas |
| `game-quality-gate` | Hard gates + evidence-scored rubric (loop/feel/balance/performance/polish) and failure-mode catalogue with cause+fix; honest rung labels (built → locally checked → runtime-tested → playtested) |
| `playtesting` | Falsifiable test questions, session protocol, telemetry design, funnel analysis, feedback triage |
| `save-and-settings` | Versioned save envelopes, migration chains, corruption-proof loading, autosave throttling, validated accessibility/language settings |

## Examples (v1.11.0)

Complete templates with pure-JS logic cores tested headlessly, thin
renderers, and one balance simulation over all shipped constants:

| Example | What it is |
|---|---|
| `examples/arena-survivor-phaser/` | Phaser 3 (pinned CDN, no build step) over a pure-JS logic core: teach/build/spike/breather/climax phases, surge set-pieces, combo, **1-of-3 level-up choices + Shift dash**, **gold elites dropping heart/magnet pickups**, tutorial/settings/graded end screens, juice+sound+trails/slow-mo/milestones, **seeded modifier runs (M)**, **adaptive director run (D)**; 23 tests incl. bot |
| `examples/arena-survivor-godot/` | Godot 4 project: 5 scenes, 6 typed GDScript files (incl. AdaptiveDirector mirror), signals-up, pacing-phase banners + combo + shake toggle |
| `examples/godot-floral-vfx/` | Original sakura VFX for Godot 4: GPUParticles3D builder (5-hit combo, shield dome, tornado, beam, thorn) + full spec/budget tables; textures drawn procedurally, theme-recipe mapping for any element |
| `examples/unity-time-vfx/` | Original time-spells VFX for Unity: pulsing clock + spinning hands, golden-spark shockwave, warp/rewind/slow-mo; stroke-drawn Roman clock face, tick-grid timing, ParticleSystem ledger |
| `examples/platformer/` | Canvas platformer: coyote/buffer/jump-cut/asymmetric gravity, **3 handcrafted levels** (bot-completed campaign), one-way platforms, stomp/checkpoint, **springs + star + key/door + hearts + flyers per level**, level select, tutorial/settings/end grade, **seeded generated levels (G, audit+bot-proven)**, **pity assist (A)**; 25 tests |
| `examples/tower-defense/` | Canvas tower defense: BFS mazing (sealing rejected), **15 authored waves** (intent/tips, breathers before spikes, interleaved spike groups), wave preview, 5 targeting modes, upgrade/sell/interest, **meteor/frost-nova abilities**, **sniper tower + frost/cannon shatter synergy**, **seeded endless mode (E)**, **comeback grant (C)**; 22 tests incl. strategy bots |
| `examples/shared/` | Juice (trauma shake, hit-stop, slow-mo, afterimage trails, squash, pooled particles, feedback budget) + procedural audio (WebAudio synth, no assets) + game shell (tutorial, settings menu, screen flow, pacing curve, grading) + save/settings (**v3 records**: best score/grade, runs/wins) + **director/telemetry/replay** + **seeded loot/pity/audit**; 39 tests |
| `examples/balance-sim/` | Arena DPS/pressure/XP/loot/economy + platformer jump metrics + TD bots + pacing/level + agency/depth audits; 49 sanity assertions incl. §11 procedural + §12 director audits, generated `RESULTS.md` |
| `examples/perf-bench.mjs` | Headless logic-step bench at worst-case loads (arena cap, TD wave 15, platformer) with CI ceilings; caught a slower-than-brute-force spatial hash before it shipped |
| `examples/renderer-smoke.test.mjs` | Executes the real template pages headlessly (stubbed DOM/canvas/Phaser): title→play→settings-persist→pause→end screens; 3 tests |

Honest status: logic cores tested headlessly (112 tests), balance
simulated (49 checks), logic-step cost benched headlessly, renderer
pages smoke-executed against stubs — but **not yet runtime-tested in
a real browser/editor or played by a human**. Quality-gate scores
v1.10.0: arena 76 / platformer 76 / tower defense 76 (unchanged —
opt-in director/assist/comeback add audit evidence, not human
play evidence; see quality-gate worked example VII), all still
"playable prototype" — the
missing evidence is a human playing, hearing the sound, and profiling.
See `examples/README.md`.

## Commands

| Command | What it does |
|---|---|
| `/game-dev:balance [table or description]` | Simulation-backed balance report: distributions, faucets/sinks, fairness audit, concrete new values |
| `/game-dev:gdd [concept]` | Generates a `GDD.md` skeleton: core loop, systems, economy, scope tiers, milestones, risks |
| `/game-dev:playtest [feature]` | Ready-to-run playtest plan: questions, recruiting, session script, observation sheet, success criteria |
| `/game-dev:perf-audit [engine] [symptom]` | Codebase performance audit with findings table, top-5 fixes, and a profiling plan |

## Agents

| Agent | Role |
|---|---|
| `game-designer` | Senior designer: systems, balance, economy, progression, GDD critique, fairness guardrails |
| `gameplay-programmer` | Senior gameplay programmer: Godot/Unity/Phaser implementation, feel, architecture, performance |

## Example prompts

- "Our gacha has a 0.8% featured rate and players are furious. Analyze
  it and propose a pity system." → `game-balance` skill / `/game-dev:balance`
- "Structure my Godot platformer: player, enemies, checkpoints, save
  system." → `godot-development` skill
- "Unity build stutters every few seconds on Android. Here's the
  profiler screenshot description…" → `/game-dev:perf-audit unity`
- "Jumping feels floaty and hits feel weak in my Phaser game." →
  `game-feel` + `phaser-development` skills
- "We ship the tutorial next week. How do we know it works?" →
  `/game-dev:playtest tutorial`
- "Design a crafting economy for a cozy farming game." →
  `game-designer` agent
- "Make a tower defense where the towers are plants I have to water —
  no asset packs, build it from scratch." →
  `first-principles-generation` skill
- "Generate a new dungeon layout, enemy names, and side quests for
  every run from a seed." → `procedural-content-generation` skill
- "My save file corrupts when the game closes mid-write and old saves
  break every patch." → `save-and-settings` skill

## Effort guidance (medium is the design target)

Every command, skill, and agent in this plugin opens with a mandatory
**execution contract**: filled default parameters, a numbered checklist,
anti-skip rules, and a hard gate. That structure exists so **medium
effort cannot skip quality steps** — simulations actually run, saves
never throw, thresholds are pre-registered, at every effort level.
Effort changes depth, never which steps exist.

| Effort | Use for | Examples |
|---|---|---|
| **Medium** (default) | Single-system work, audits, plans, tuning | `/game-dev:balance` on one loot table, `/game-dev:playtest` plan, one mechanic, game-feel pass, settings menu |
| **High** | Cross-system design, economy/progression, engine ports | Full GDD, economy redesign, save migration chain, `/game-dev:perf-audit` on a shipping build, procedural generator with solvability proof |
| **Max** | Irreversible or launch-critical work | Live economy repricing, save-format break with player data at stake, monetization/fairness redesign, quality-gate verdict before release |

Escalation rule: if a hard gate fails twice at medium, or player data
/money is at stake, raise effort before retrying — do not lower the
gate to fit the effort.

## Design principles

- **Generate, don't assemble.** Mechanics and content are built from
  primitives, rules, and exposed parameters with seeded variation —
  asset packs and templates are not a crutch. Engines/libraries are
  substrate (rendering, physics solver, APIs); the game is yours.
- **Simulation before opinion.** Balance advice comes with distributions
  (median/p90/p99), not vibes.
- **Fairness is a feature.** No pay-to-win, no hidden odds on paid
  randomness, pity systems where RNG gates progress.
- **Feel is correctness.** Input buffering, coyote time, and proportional
  feedback are treated as requirements, not polish.
- **Evidence over anecdotes.** Playtesting and telemetry guidance
  separates observed behaviour from opinions.

## Repository layout

```
.claude-plugin/   plugin.json + marketplace.json
skills/           ten SKILL.md expert guides
examples/         arena/platformer/tower-defense templates + shared libs + balance sim
commands/         four slash commands
agents/           two specialist agents
scripts/          validate.mjs — structural validation
```

Run `node scripts/validate.mjs` (full, incl. executed example tests; `--quick` for structural only) and `node scripts/selftest.mjs` (mutation self-test) to verify plugin structure, JSON
validity, and frontmatter — it also checks the examples (Godot scene
paths, GDScript structure, tuning parity, canvas page wiring) and
actually runs all 108 tests (logic + shared + renderer smoke), the
49 balance-sim sanity checks, and the perf-bench ceilings.

## Contributing

Issues and pull requests are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md).
Especially valuable: engine-specific patterns from shipped games,
balance case studies with real numbers, and corrections where guidance
has aged.

## License

[MIT](LICENSE) © Mohammed Alshehri
