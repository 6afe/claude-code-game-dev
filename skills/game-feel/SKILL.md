---
name: game-feel
description: Add juice and polish to games — screen shake, hit-stop, easing, squash and stretch, particles, sound feedback, input buffering, and coyote time. Use when a game feels flat, unresponsive, or unsatisfying, or when implementing combat/movement feedback.
---

# Game Feel (Juice)

Game feel is the difference between a mechanic that works and a mechanic
players describe as "tight", "crunchy", or "satisfying". It is mostly
feedback: every action should produce immediate, proportional,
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

A hit should register in **sight, sound, and motion** simultaneously:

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
  fast movement. Particles should communicate (direction, material,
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
