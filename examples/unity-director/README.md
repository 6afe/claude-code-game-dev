# Unity adaptive director (v1.10)

`AdaptiveDirector.cs` mirrors `examples/shared/director.js`: bounded
[0.80, 1.25] pressure multiplier, EMA performance estimate, deadband,
rate cap, countable adjustments. Feed it a 0–1 performance signal
(HP kept, kill rate, objective pace) each frame; multiply spawn
interval by `1 / Multiplier` or enemy HP by `Multiplier` — one dial
only, or the audit math stops meaning anything.

Status: **UNTESTED** in the Unity editor — structurally checked by
`scripts/validate.mjs` (markers + brace balance), same honest rung as
`unity-time-vfx`. First-run checklist: drop into a project, log
`Snapshot()` once per second for a full run, confirm the multiplier
never leaves bounds and adjustments are visible in your HUD/telemetry
before shipping it to players. Adaptation the player cannot see or
opt out of reads as rigging; show it or make it a settings toggle.
