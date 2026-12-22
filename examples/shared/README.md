# Shared libraries — juice + audio + shell + save/settings

Engine-agnostic pure-JS modules used by the platformer and
tower-defense templates (and portable to Phaser/Godot/Unity logic
layers). No DOM, no dependencies; load via `<script>`, `require()`,
or ESM `createRequire`.

```
node --test shared.test.mjs    # 39 headless tests
```

## `juice.js` — game feel as state machines

- **Trauma shake** — events add trauma, amplitude = trauma², smooth
  sine-octave offsets, settings-scaled, reduce-motion zeroes it.
- **Hit-stop** — freeze-frame time scale; overlapping triggers take
  the max, never stack into mud.
- **Squash & stretch** — volume-preserving (`sx·sy = 1`), spring recovery.
- **Particles** — fixed-capacity pool, zero allocation after
  construction, oldest recycled on overflow.
- **Floating text** — rise + ease-out-back pop + fade (damage numbers).
- **Combo pitch** — +1 semitone per step, capped at an octave.
- **Feedback budget** — `feedbackFor(event, settings)` maps events to
  proportional effects (pickup never shakes, boss death does), flash
  alpha hard-capped at 0.35 for photosensitivity.
- **Trails + slow-mo (v1.7)** — pooled afterimage ghosts (rate-limited
  so refresh rate cannot change density; reduce-motion refuses) and
  graded slow-motion that eases in/out and never multiplies on
  overlapping triggers.
- Easings, frame-rate-independent `damp`, scalar spring for UI pops.

Tuning rationale: `skills/game-feel`. Accessibility is built in:
shake/flash multipliers and reduce-motion come from settings, and
hit-stop (timing, not motion) survives motion settings.

## `save-settings.js` — saves that never crash the boot

- **Versioned envelope + checksum** per slot (3 slots). Loading never
  throws on bad data: corrupt JSON, tampering, and saves from a newer
  build return `{ok:false, error}` so the game offers "start fresh"
  instead of dying. The checksum detects corruption; it is not
  encryption or anti-cheat, and the code says so.
- **Migration chain** — v1 flat payload → v2 profile/progress/settings
  → v3 records (best score/grade, runs/wins, seeded from v2 bestScore);
  add a step per version, never edit an old step. `recordRun()` folds
  a finished run into records without mutating its input.
- **Settings validation** — volumes/shake/flash clamped 0–1, difficulty
  and language enum-checked (Arabic/RTL aware), mute/high-contrast
  literal-boolean only, unknown keys dropped.
  Corrupt settings fall back to defaults; boot never blocks.
- **Storage adapter** — any `{getItem,setItem,removeItem}` (localStorage
  shape); in-memory adapter included for tests. Storage failures
  (quota) return errors, programmer errors (bad slot) throw.
- **Export/import** — portable backup string, fully validated before
  it can overwrite a slot. **Autosaver** — throttled writes with
  `flush()` for pause/quit/checkpoint.

Design guidance: `skills/save-and-settings`.

## `audio.js` — procedural sound, no assets

Every sound is an oscillator/noise envelope described as data
(`SOUNDS`): coin = sine ping gliding up, hurt = sawtooth falling,
land = filtered noise thud. Lazy unlock on user gesture (autoplay
policy), volume from settings (master × sfx, mute), per-sound
anti-fatigue throttling + 12-voice cap, combo pitch (+1 semitone/step).
The AudioContext factory is injectable, so tests assert what *would*
sound against a fake context. Nobody has heard these yet — tuning the
table by ear is the human step.

## `shell.js` — screens and pacing around the game

- **Tutorial** — ordered steps completed by doing the verb (event or
  state check), never on a timer; doing step 3 early doesn't skip 1.
- **Settings menu** — keyboard rows (sliders/toggles/cycles) over the
  validated settings shape; cannot produce out-of-range values.
- **Screen flow** — title/playing/paused/settings/gameover/victory
  with illegal transitions rejected (no pause-during-game-over
  soft-lock); settings returns to wherever it was opened from.
- **Pacing curve** — authored beats teach→build→spike→breather→climax
  interpolated over run fraction; the breather dip is the design.
- **Grading** — S/A/B/C/D from score vs par (a loss caps at C) plus
  stat lines for end screens.

## `director.js` — adaptive director, telemetry, replay (v1.10)

- **Director** — bounded [0.80, 1.25] pressure multiplier from a
  0–1 performance signal: EMA (tau 4s), deadband 0.07, rate cap
  0.012/s, adjustments counted. Fairness contract: slow, bounded,
  visible, opt-out-able.
- **Assist** — `assistForFails`: pity level per 2 fails, cap 3
  (coyote +45ms max, damage taken x0.85 min).
- **Telemetry** — bounded ring with drop count, funnel conversion,
  percentiles. **Replay** — quantized FNV checksums +
  first-divergence pinpointing.
- Mirrors: Godot `arena-survivor-godot/scripts/director.gd`, Unity
  `unity-director/AdaptiveDirector.cs` (both UNTESTED in-editor).

## `loot.js` — seeded loot tables with a pity guarantee (v1.13)

Weighted entries, exact `odds()`/`expectedValue()` from the
weights, optional pity (`{id, maxDry}` = hard cap on dry
streaks, not a vague boost), and `audit(n, seed)` Monte-Carlo
checking realised rates against pity-adjusted exact odds on a
fresh table (live sequence untouched). Same seed = same drops
on every platform, so a bad-luck streak is replayable. Invalid
tables (empty, zero/NaN weight, duplicate id, pity id missing)
throw at construction.
