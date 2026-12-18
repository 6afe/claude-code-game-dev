---
name: game-feel
description: Add juice and polish to games — screen shake, hit-stop, easing, squash and stretch, particles, sound feedback, input buffering, and coyote time. Use when a game feels flat, unresponsive, or unsatisfying, or when implementing combat/movement feedback.
---

# Game Feel (Juice)

## Execution contract (medium-effort proof) — mandatory, read first

This workflow is built to survive **medium effort**: effort changes how
deep each step goes, never which steps exist. A shorter answer that
skips a step is a failed answer, not an efficient one.

### Default parameters (fill before starting; user values override)

| Parameter | Default |
|---|---|
| Feedback | every important event hits >=3 channels (sight/sound/motion) |
| Input | buffering + coyote time are requirements, defaults stated in ms/frames |
| Proportionality | feedback scales with event importance |
| Accessibility | reduce-motion/shake/flash settings mandatory, persisted |

### Numbered checklist (execute in order; do not reorder or merge)

1. [ ] Set responsiveness defaults (buffer/coyote/latency) with numbers
2. [ ] Wire multi-channel feedback per event
3. [ ] Apply proportionality hierarchy
4. [ ] Tune camera feel
5. [ ] Tune UI feel
6. [ ] Wire accessibility settings
7. [ ] Verify with the math (frame/ms budgets)

### Anti-skip rules

1. State the filled defaults and every assumption up front; ask a
   question only when a required input has no safe default and guessing
   could lose data, spend currency, or copy protected design.
2. Check a box only with evidence: `file:line`, a computed number, a
   command/test output, or the produced artifact itself. "Done" with no
   evidence counts as unchecked.
3. `N/A` is allowed only for: Camera row only for a provably static-camera game, stated. Every other unchecked box makes
   the result **INCOMPLETE** — say so in the first line.
4. **GATE:** Important event with <3 feedback channels, hit-stop breaking input buffering, or missing accessibility toggles = FAIL; feel claims without numbers = INCOMPLETE
5. End with a checklist status table (`Step | PASS/FAIL/N-A | Evidence`)
   plus an `Unverified:` line naming what never ran. If the gate fails,
   lead with FAIL/INCOMPLETE/BLOCKED and the next concrete fix; never
   call the work done, ready, or proven beyond the evidence.
6. Never substitute a summary for the artifact: code, tables, numbers,
   and file paths the checklist asks for must actually appear.


Game feel is the difference between a mechanic that works and a mechanic
players describe as "tight", "crunchy", or "satisfying". It is mostly
feedback: every action must produce immediate, proportional,
multi-sensory confirmation. The rules below apply in any engine.

## When to use this skill

- "The game works but feels flat / floaty / unresponsive"
- Combat hits that don't land, jumps that feel wrong, UI that feels dead
- Implementing feedback for damage, pickups, deaths, rewards
- Accessibility pass on shake/flash/motion effects

## First principle: responsiveness before spectacle

Juice cannot fix latency. Before adding particles, verify:

1. **Input latency**: action begins the frame the button is pressed.
   Animation anticipation that delays the effect (wind-up before the
   jump actually moves) reads as lag. Anticipation belongs in the
   visual, not in the physics.
2. **Input buffering**: remember a press for ~100–150ms and execute it
   the moment it becomes legal (landing, cooldown end). This single
   change makes platformers and action games feel twice as responsive.
3. **Coyote time**: allow jumping for ~80–120ms after leaving a ledge.
   Players press jump "at" the edge, which is usually just past it.
4. **Variable jump height**: release early = short hop. Cut upward
   velocity on release (multiply by ~0.5) rather than gravity hacks.
5. **Acceleration curves**: near-instant ground acceleration with
   slightly slower air control; high friction when stopping. Skating
   characters feel broken even with perfect animation.

```js
// Input buffering + coyote time (engine-agnostic pseudocode)
const BUFFER = 0.12, COYOTE = 0.10;
let jumpBuffer = 0, coyoteTimer = 0;

function update(dt) {
  jumpBuffer = Math.max(0, jumpBuffer - dt);
  coyoteTimer = grounded ? COYOTE : Math.max(0, coyoteTimer - dt);
  if (jumpPressedThisFrame) jumpBuffer = BUFFER;
  if (jumpBuffer > 0 && coyoteTimer > 0) {
    doJump();
    jumpBuffer = 0; coyoteTimer = 0;
  }
}
```

## Feedback channels (use at least three per important event)

A hit must register in **sight, sound, and motion** simultaneously:

- **Hit-stop / freeze frames**: pause the action 30–90ms on impact
  (scale with damage). The single most effective "crunch" tool.
  Implement via time scale, but keep UI and particles running.
- **Screen shake**: trauma-based — add trauma on impact, shake =
  trauma², decay trauma over time; offset with smooth noise, not
  random jitter. Small rotation adds a lot. Always offer a settings
  slider (0–100%) and respect it.
- **Flash**: target flashes white/red for 60–120ms; damage numbers
  pop with scale overshoot and fade. Directional knockback sells force.
- **Particles**: burst on impact, dust on landing/running, trails on
  fast movement. Particles must communicate (direction, material,
  magnitude), not just decorate.
- **Sound**: layered (impact + body + sweetener), pitch-varied ±5–10%
  so repeats don't fatigue, ducked under important cues. A silent hit
  feels like a miss.
- **Squash and stretch**: landing squash, jump stretch, anticipation
  crouch. Preserve volume roughly; 10–25% deformation is plenty.
- **Easing**: nothing moves linearly. UI and rewards use ease-out-back
  (overshoot) or elastic sparingly; camera uses critically damped
  smoothing. Linear motion is the #1 "programmer art" tell.

## Proportionality and hierarchy

Feedback magnitude must map to event importance. If picking up a coin
shakes the screen like a boss death, nothing feels important. Build a
feedback budget:

| Event | Hit-stop | Shake | Sound | Particles |
|---|---|---|---|---|
| Footstep | – | – | soft, varied | dust puff |
| Coin pickup | – | – | bright blip, rising pitch combo | sparkle |
| Enemy hit | 30ms | tiny | thock | impact burst |
| Enemy death | 60ms | small | pop + thud | explosion of parts |
| Player hurt | 90ms | medium + vignette | alarm sting | red flash |
| Boss death | 150ms + slow-mo | large | layered boom | everything |

Rising pitch on combo pickups (coin chains, hit counters) is nearly
free and players love it: pitch += semitone per consecutive pickup,
reset after a gap.

## Camera feel

- Lookahead in facing/movement direction; dead zone so small movements
  don't drag the camera; smooth with damping, not lerp-to-target with
  fixed factor (frame-rate dependent).
- FOV kick or slight zoom on speed/dash; settle back smoothly.
- Never shake during precision aiming without a setting to disable it.

## UI feel

- Buttons: hover/press states with scale 0.95→1.0 ease-out-back,
  sound on press, immediate visual response before the action completes.
- Rewards: count-up animations, items flying to the currency counter,
  confetti for milestones — celebration proportional to achievement.
- Menus: transitions under 300ms; players perceive longer as lag.

## Accessibility (non-negotiable)

- Settings for screen shake intensity, flash reduction, and motion
  effects. Photosensitivity: no full-screen flashing above 3/sec,
  avoid saturated red flashes.
- Feedback must not be color-only: pair color with shape, icon, sound,
  or motion so colorblind players get the same information.
- Hit-stop and slow-mo should not break input buffering — buffered
  inputs during freeze frames must still execute.

## The math (concrete numbers and formulas)

Feel is numbers. Starting points to tune from — expose each as a
parameter (see `first-principles-generation`), never bury as literals.

### Easing curves

Nothing moves linearly. `t` is normalized progress 0→1.

```js
const easeOutCubic  = t => 1 - Math.pow(1 - t, 3);            // UI entrances, camera settle
const easeOutBack   = t => { const c = 1.70158;               // rewards, popups (overshoot)
  return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
const easeOutElastic = t => t === 0 || t === 1 ? t            // sparingly: big celebrations
  : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * (2 * Math.PI / 3)) + 1;
const easeInQuad    = t => t * t;                             // exits, falling, charging
// Frame-rate-independent damping (camera, followers): never fixed-factor lerp.
// k ≈ 8–12 for camera, 15–25 for snappy UI. pos += (target-pos)*(1-exp(-k*dt))
const damp = (cur, target, k, dt) => cur + (target - cur) * (1 - Math.exp(-k * dt));
```

### Responsiveness windows

| Parameter | Starting value | Notes |
|---|---|---|
| Input buffer | 100–150ms (6–9 frames @60fps) | Longer for fighting-game combos (200ms+) |
| Coyote time | 80–120ms (5–7 frames) | Scale down for precision platformers, never to 0 |
| Jump-cut multiplier | ×0.4–0.5 upward velocity on release | Variable jump height |
| Fall gravity multiplier | 1.5–2.5× rise gravity | Kills floatiness; apex hang ~×0.5 gravity near peak for hang-time |
| Ground accel / friction | Reach full speed in 60–100ms; stop in 50–80ms | Air accel ≈ 40–60% of ground accel |

Acceleration as approach-to-target, not instant set, but fast:
`vel = moveToward(vel, targetSpeed, accel * dt)` with
`accel = maxSpeed / timeToFullSpeed`.

### Screen shake: trauma model

```js
let trauma = 0;                       // 0..1, add on impact, decay linearly
const MAX_OFFSET = 24, MAX_ROT = 0.03; // px, radians — tune per game
function addShake(amount) { trauma = Math.min(1, trauma + amount); }
function updateShake(dt, time) {
  trauma = Math.max(0, trauma - dt * 1.2);        // full decay ≈ 0.83s
  const shake = trauma * trauma;                  // quadratic: small hits stay subtle
  // Smooth noise (sin sums), NOT Math.random() jitter:
  const ox = MAX_OFFSET * shake * Math.sin(time * 47.3);
  const oy = MAX_OFFSET * shake * Math.sin(time * 39.1 + 1.7);
  const rot = MAX_ROT * shake * Math.sin(time * 43.7 + 4.1);
  return { ox, oy, rot };
}
```

Trauma amounts: coin 0, enemy hit 0.15, enemy death 0.3, player hurt
0.5, boss death 0.8–1.0. Multiply final shake by the user's settings
slider (0–100%).

### Hit-stop (freeze frames)

Scale with damage/importance; keep UI, particles, and input buffering
running during the freeze.

| Event | Hit-stop | Frames @60fps |
|---|---|---|
| Light hit | 30–50ms | 2–3 |
| Heavy hit / enemy death | 60–90ms | 4–5 |
| Player hurt | 80–120ms | 5–7 |
| Boss death / parry | 120–180ms + brief slow-mo (timeScale 0.2, 200ms) | 7–11 |

Implement as `timeScale = 0` (or 0.05 for near-freeze) for the
duration on the gameplay clock only; queue, don't stack — a new
hit-stop replaces or extends to the max remaining, never sums.

### Speed feel: FOV, lines, stretch

- **FOV kick**: `fov = baseFov + speedRatio * 6–10°`, damped in/out
  (k≈6). Dash/sprint only; constant wide FOV just looks distorted.
- **Speed lines / vignette**: opacity ∝ `clamp((speed - threshold) /
  (maxSpeed - threshold))`, capped ~0.35 alpha; radial, edges only.
- **Stretch along velocity**: scale = `1 + speedRatio * 0.15` along
  motion, `1 - speedRatio * 0.08` across (roughly preserve volume).
- **Landing squash**: `squash = clamp(fallSpeed / maxFall, 0, 1) *
  0.25`, recover with easeOutElastic over 150–250ms.

### Pitch and combo math

Repeated sounds: pitch × `1 ± 0.05–0.10` random per play. Combo
pickups: pitch multiplier `2^(semitones/12)`, +1 semitone per
consecutive pickup (cap +12), reset after 1.5–2s gap.

## Pitfalls

- Juice before responsiveness: particles on a laggy jump still feel bad.
- Every effect at maximum: feedback inflation destroys hierarchy.
- Random shake jitter instead of smooth noise — looks like a bug.
- Sound without pitch variation: machine-gun repetition fatigue.
- Forgetting the negative space: quiet moments make loud moments land.

## Checklist

- [ ] Input buffering + coyote time implemented and tuned
- [ ] Important events hit 3+ feedback channels
- [ ] Feedback magnitudes follow a hierarchy/budget
- [ ] Trauma-based shake with settings slider
- [ ] Easing on all UI/reward motion; no linear tweens
- [ ] Pitch variation on repeated sounds; combo pitch ramps
- [ ] Flash/shake accessibility settings present

## Per-genre tuning tables (starting values, with rationale)

One set of numbers does not fit every genre: a precision platformer and
a brawler want opposite things from the same parameter. Start from the
row for your genre, expose every value as a named parameter, then tune
one variable at a time in ±20% steps and playtest the extremes. Values
are milliseconds unless stated. "—" means the parameter does not apply;
the substitute that carries the same feel job is noted.

| Parameter | Precision platformer | Action platformer / metroidvania | Arena survivor / twin-stick | Melee action / brawler | Fighting game |
|---|---|---|---|---|---|
| Coyote time | 60–80 | 100–120 | — (no ledges) | 80–100 (ledge grabs) | — |
| Input buffer | 80–100 | 120–150 | 100 (dash/ability) | 150–200 (combo chains) | 100–200 (links need the long end) |
| Jump-cut multiplier | ×0.45 | ×0.5 | — | ×0.5 | — (fixed jump arcs are a feature) |
| Fall gravity multiplier | 2.0–2.5× | 1.6–2.0× | — | 1.5× | 1.3× (float is readable air time) |
| Hit-stop, light hit | — | 30–40 | 0 (too many hits; reserve for elites) | 40–60 | 30–50 (hitstop is frame data) |
| Hit-stop, heavy/kill | 60 (stomp) | 70–90 | 40–60 on elite/boss kill only | 80–120 | 80–120 on KO/counter |
| Trauma added, player hurt | 0.3 | 0.45 | 0.45 | 0.5 | 0.2 (never shake during precision) |
| Trauma decay (per sec) | 1.6 | 1.4 | 1.4 | 1.2 | 2.0 (back to readable fast) |
| Max shake offset | 10–14px | 16–20px | 18px | 22–28px | 8px |
| Knockback, enemy hit | 120 px/s | 180 px/s | 150 px/s, decay exp(-8t) | 260 px/s + launch arc | Pushback in character-widths, not px |
| I-frames after player hurt | 800–1000 | 800 | 600 | 600–800 | — (hitstun/blockstun instead) |
| Dash i-frames | 150–200 | 200–250 | 250 | 200 | — |

Rationale, parameter by parameter:

- **Coyote/buffer scale with forgiveness.** Precision games shorten both
  so mastery is real, but never to zero: human press timing error is
  ~50ms on a good day, and zero-window inputs read as dropped inputs.
  Combo genres lengthen the buffer because the next input is decided
  during the current animation, not after it.
- **Hit-stop scales with hit frequency, inversely.** A brawler lands a
  hit per second and can freeze for 100ms; an arena survivor lands ten
  per second and freezing on each one turns the game into a slideshow.
  Budget total freeze time per second, not per hit.
- **Trauma decay is the real shake parameter.** Peak offset gets the
  attention, but decay decides whether shake is punctuation (fast decay,
  fighting/precision) or atmosphere (slow decay, brawler). Shake =
  trauma² keeps small hits subtle at any decay.
- **Knockback must beat enemy approach speed.** If knockback velocity is
  below the enemy's chase speed, hits feel like they do nothing even
  when damage is fine. Arena template: 150 px/s knockback vs 95 px/s
  chaser, decaying exp(-8t) — a visible shove, not a launch.
- **I-frames are a DPS cap in disguise.** Player hurt i-frames of 600ms
  cap contact DPS at damage/0.6 no matter how big the swarm is; balance
  contact damage against that cap, not against raw enemy count. Shorter
  than ~400ms in a swarm game reads as instant melt; longer than 1s
  makes positioning mistakes free.

Tuning procedure: change one value, play the same 60-second slice,
write down better/worse/same before touching the next. If you cannot
feel a ±20% change, the parameter is not load-bearing — stop tuning it
and find the one that is. Ship the shake/flash settings slider with
whatever you land on; tuned-for-you is not tuned-for-everyone.

## Runnable reference: examples/shared/ (juice + audio + shell)

The numbers above are implemented as dependency-free libraries
(`examples/shared/juice.js` + `audio.js` + `shell.js`, 24 headless
tests in `shared.test.mjs`):
trauma shake (amplitude = trauma², sine-octave offsets), hit-stop
(overlaps take max, never stack), volume-preserving squash, pooled
particles (zero allocation after construction), floating text, combo
pitch (+1 semitone/step, octave cap), and a feedback budget table —
`feedbackFor("playerHurt", settings)` returns proportional
hit-stop/trauma/flash/particles with flash alpha hard-capped at 0.35
and shake/flash scaled by accessibility settings. The platformer
template wires it to real events (land squash + dust, stomp trauma,
coin floaters); copy that wiring, then tune the dials. A library you
can test beats pseudocode you cannot: shake decay, particle caps, and
settings scaling are all asserted headlessly. `audio.js` is the sound
half: procedural WebAudio envelopes as data (no assets), lazy unlock on
user gesture, settings-driven volume, per-sound anti-fatigue throttling
and a voice cap, combo pitch — testable against a fake AudioContext.
`shell.js` is the screens around the game: event-driven tutorial steps
(complete by doing the verb, never on a timer), a keyboard settings
menu that cannot produce out-of-range values, a screen-flow machine
that rejects illegal transitions (pause-during-game-over soft-locks),
an authored pacing curve (teach/build/spike/breather/climax), and
graded end-screen verdicts. All three templates wire all three
libraries to every logic event; copy that wiring, not just the tables.

## Milestones and calmer floaters (v1.9)

- **Combo milestones, not combo spam:** celebrate only thresholds
  (5/10/15/25/40/60 via `Juice.comboMilestone`) with the `milestone`
  feedback row (hit-stop 0.05, trauma 0.12, flash 0.1, 34 particles)
  + a named floater ("RAMPAGE x15") + the `milestone` synth sound.
  A floater on every kill at combo ≥5 is feedback inflation; rarity
  is what makes the celebration read.
- **Reduce-motion floaters:** `createFloaters(cap, {reduceMotion})`
  keeps the text (information) and removes the rise (motion). Wire
  the getter to live settings so toggling mid-run takes effect.
  Accessibility that deletes information is not accessibility.

## Intensity-scaled feedback (v1.10)

`Juice.feedbackForScaled(event, settings, intensity)` scales
trauma/particles/hit-stop by intensity clamped to [0.5, 1.5]
(director pressure, combo tier), but accessibility is applied
first: reduce-motion still zeroes trauma/particles, flash alpha
stays hard-capped at 0.35, hit-stop at 0.18s. Intensity may
celebrate louder; it may never blind or freeze longer.
