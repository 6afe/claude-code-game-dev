# game-dev · 1.11.0 → 1.12.0

Absent from the attachment. Used your desktop project under MOHAMMED PROJECTS/01-claude-plugins-PRIVATE as the source. Work took place in an isolated copy. No publishing or installation was performed.

## Test this first

Run node --test examples/tower-defense/session.test.mjs and play the tower-defense example using three and four early placement attempts per wave. Compare those games with the high-attempt policy. Change one cost or wave parameter and rerun the same seeds.

## Implementation

Added a trusted match adapter to the tower-defense template. It guards actor identity, command revision, action budget, terminal state and read-only snapshots. It advances game logic at a fixed tick. Blocked bad deltas and inherited configuration keys. Added live-logic balance tests to the main validator with one deliberate ledger drift and a repeatable sale.

The updated skill, commands and agent require an evidence table. Run python scripts/evidence_gate.py --self-test to verify that missing, blank, rejected and altered evidence fails. A digest protects against stale files. It cannot authenticate a person's visual judgment.

## Results and limits

3/3 session tests passed. The 64-seed deterministic replay matched every run. Survival through wave 14 was 0, 0, 1, 15 and 64 of 64 for 1, 2, 3, 4 and 8 random arrow placement attempts per wave. The single-attempt strategy lost by wave four. This is a steep difficulty gap and calls for human playtesting. No production balance rating is implied. The existing logic, renderer smoke and simulation checks passed. Unity and Godot were not run. The trusted host adapter requires a real authenticated transport.

Claude Code accepted the manifest locally. Listing warnings about icons, licenses or private metadata do not prove installation or privacy. Keep this project local. Validation transcripts are in evidence. Earlier measurements quoted in inherited notes are historical.

## Changed paths

The list compares this build with the restored working baseline. Generated evidence is tracked separately in the archive digest list.

- .claude-plugin/marketplace.json
- .claude-plugin/plugin.json
- agents/game-designer.md
- agents/gameplay-programmer.md
- CHANGELOG.md
- commands/balance.md
- commands/gdd.md
- commands/perf-audit.md
- commands/playtest.md
- examples/tower-defense/logic.js
- examples/tower-defense/session.cjs
- examples/tower-defense/session.test.mjs
- README.md
- scripts/evidence_gate.py
- scripts/validate.mjs
- skills/game-balance/SKILL.md
- skills/game-quality-gate/SKILL.md
- skills/playtesting/SKILL.md
- skills/save-and-settings/SKILL.md
