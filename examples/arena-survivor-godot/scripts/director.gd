class_name AdaptiveDirector
extends RefCounted
## Bounded adaptive pressure (v1.10 mirror of shared/director.js).
## Fairness contract: multiplier stays in [0.80, 1.25], deadbanded,
## rate-capped, and every adjustment is countable for the HUD.
## UNTESTED in-editor: structurally checked only (see README).

const MIN_MUL := 0.80
const MAX_MUL := 1.25
const TARGET := 0.55
const DEADBAND := 0.07
const GAIN := 0.9
const MAX_RATE_PER_SEC := 0.012
const EMA_TAU_SEC := 4.0

var multiplier: float = 1.0
var ema: float = TARGET
var adjustments: int = 0


func update(performance: float, dt: float) -> float:
	var step_dt := clampf(dt, 0.0, 1.0)
	var alpha := 1.0 - exp(-step_dt / EMA_TAU_SEC)
	ema += (clampf(performance, 0.0, 1.0) - ema) * alpha
	var error := ema - TARGET
	if absf(error) <= DEADBAND:
		return multiplier
	var desired := clampf(1.0 + error * GAIN, MIN_MUL, MAX_MUL)
	var delta := clampf(desired - multiplier,
		-MAX_RATE_PER_SEC * step_dt, MAX_RATE_PER_SEC * step_dt)
	if delta != 0.0:
		multiplier = clampf(multiplier + delta, MIN_MUL, MAX_MUL)
		adjustments += 1
	return multiplier


func snapshot() -> Dictionary:
	return {"multiplier": multiplier, "ema": ema,
		"adjustments": adjustments, "bounds": [MIN_MUL, MAX_MUL]}
