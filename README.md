# game-dev — Claude Code Plugin for Game Developers

A [Claude Code](https://claude.com/claude-code) plugin that turns Claude
into a game development partner: balance and economy design with
simulation-first checks, engine expertise for **Godot 4**, **Unity**, and
**Phaser 3**, game feel (juice) implementation guidance, and structured
playtesting — plus slash commands and specialist agents.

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
| `game-balance` | Economies, loot tables, drop-rate tails, pity systems, XP/progression curves, faucets & sinks, pay-to-win audits |
| `godot-development` | Godot 4 scene architecture, signals up/calls down, typed GDScript, Resources, state machines, performance |
| `unity-development` | ScriptableObject architecture, object pooling, GC discipline, events, profiling on device |
| `phaser-development` | Scene structure, atlases & loading, Arcade vs Matter, tilemaps, mobile web performance |
| `game-feel` | Input buffering, coyote time, hit-stop, trauma-based screen shake, easing, feedback hierarchy, accessibility |
| `playtesting` | Falsifiable test questions, session protocol, telemetry design, funnel analysis, feedback triage |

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

## Design principles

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
skills/           six SKILL.md expert guides
commands/         four slash commands
agents/           two specialist agents
scripts/          validate.mjs — structural validation
```

Run `node scripts/validate.mjs` to verify plugin structure, JSON
validity, and frontmatter.

## Contributing

Issues and pull requests are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md).
Especially valuable: engine-specific patterns from shipped games,
balance case studies with real numbers, and corrections where guidance
has aged.

## License

[MIT](LICENSE) © Mohammed Alshehri
