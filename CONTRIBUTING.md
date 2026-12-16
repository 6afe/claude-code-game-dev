# Contributing

Thanks for helping make game developers' lives easier.

## What makes a good contribution

- **Patterns from shipped games.** Real architecture, balance numbers,
  and post-mortem lessons beat textbook advice.
- **Corrections.** Engine guidance ages fast; if Godot/Unity/Phaser
  changed something, a PR fixing the skill is gold.
- **New skills/commands** for workflows game developers repeat:
  level design, narrative/dialogue systems, multiplayer/netcode,
  shader work, build/release pipelines, store page/ASO.
- **Examples with numbers.** Balance and performance guidance should
  show its math.

## Conventions

- Skills live in `skills/<name>/SKILL.md` with YAML frontmatter
  (`name`, `description`). The description must say *when* to use the
  skill — it is how Claude decides to load it.
- Commands live in `commands/<name>.md` with `description` and
  `argument-hint` frontmatter; use `$ARGUMENTS` for user input.
- Agents live in `agents/<name>.md` with `name` and `description`
  frontmatter, followed by the system prompt.
- Keep guidance engine-version aware (Godot 4, current Unity LTS,
  Phaser 3) and note version-specific behaviour.
- No pay-to-win or dark-pattern advice. Fairness guardrails are part
  of this plugin's identity.
- Run `node scripts/validate.mjs` before opening a PR; it must pass.

## Pull requests

One topic per PR, describe the player/developer problem it solves, and
update `CHANGELOG.md` under an "Unreleased" heading.
