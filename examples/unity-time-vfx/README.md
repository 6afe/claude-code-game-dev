# Unity time-spells VFX — spec (original)

Unity adaptation of the generation pipeline's second worked example.
Inspiration was a realistic time-spells pack (effect list + quality bar
only); no assets, code, shapes, or parameters are copied. The clock face
is drawn by math, hands rotate in code, golden sparks are configured
ParticleSystems. `TimeSpellsVFX.cs` in this folder is the builder.

**Status: built + structurally checked, NOT runtime-tested in the
editor.** First Play-mode checks at the bottom.

## Setup
1. Generate textures: `python3 generate_theme_textures.py --theme time
   --out <project>/Assets/VFX/Time --contact-sheet --preview`
   (clock_face, clock_hand, gear, spark, ring_shockwave, slash_arc,
   smoke, glow) from the roblox-vfx plugin. Judge `_preview.png` first —
   the generate → preview → compare → iterate gate.
2. Import: Texture Type Sprite (2D and UI) for clock_face / clock_hand /
   gear (pivot centre — the generator guarantees it), Default for
   particle textures; Alpha Is Transparency on; mipmaps on; compression
   None for the dial (numerals), Normal Quality for particles.
3. Add `TimeSpellsVFX` to the character, assign textures, subscribe to
   `OnStrike` / `OnSoundCue` / `OnTimeScale` / `OnRewindTo`.

## Effect spec (tick grid: every beat a multiple of 125 ms)
| Effect | Mechanism | Particles (ledger) | Timing |
|---|---|---|---|
| Clock summon | SpriteRenderer dial Ø3.2 m + hour/minute hand sprites, minute hand quantised 6° steps with cubic settle counter-clockwise, dial pulse scale 1→1.07 on 500 ms beats, tick burst + cue per beat | sparks rate 24/s × 1.1 s + tick bursts = 58 live | anticipation 250 ms, duration param, dismiss burst |
| Pulse | golden spark burst + glow ring burst + point light | 36 + 18 = 64 peak with debris layer in scene | charge 250 ms → strike |
| Warp rift | dial Ø2.7 m, minute hand 540°/s, gear sprite counter-rotating 45°/s, spiral sparks | rate 40/s × 0.9 s + burst 32 + motes 20 = 88 peak | telegraph 500 ms → sustain 1000 ms → collapse + afterglow |
| Rewind | snapshots every 100 ms (3 s), capsule ghost silhouettes newest-first every 50 ms, arrival burst, `OnRewindTo` hook (game moves character) | ghost sparks 30 + arrival 24 = 54 peak | ghosts 750 ms total |
| Slow-mo | `Time.timeScale` + `fixedDeltaTime` scaled together, always restored (incl. OnDisable), stretched tick cue every 500/scale ms, hanging sparks gravity 0.05 | rate 18/s × 1.6 s = 41 live | duration + scale params, snap-back burst |

Colour script on every ParticleSystem: gradient core → gold rim →
accent → deep at 0 / 0.18 / 0.65 / 1, alpha 0.95 → 0.7 → 0; size curve
0.55 → 1 → 0.6; gravityModifier 0.6 (filings fall); world simulation
space; maxParticles = ledger amount + 8 (hard cap, no runaway).

## Warp distortion + VFX Graph notes
- Distortion: URP renderer feature / fullscreen pass or a transparent
  sphere with a refraction shader sampling `_CameraOpaqueTexture`;
  drive strength from the same 500 ms telegraph → 1000 ms sustain →
  collapse envelope. Keep the dial/hands un-distorted (they are the
  read); distort the background ring only.
- VFX Graph alternative for sparks: same numbers — capacity = ledger
  amount, spawn rate = rate column, lifetime/speed/size curves as
  above, flipbook not required (single spark texture). ParticleSystem
  stays the default for mobile; VFX Graph needs compute support checks
  per target device.
- Shockwave ring: mesh with expanding scale + fading rim shader, or a
  ring_shockwave-textured quad; drive from the pulse tick beat.

## Performance / correctness rules
- One point light per effect peak, shadows off, faded in code.
- Slow-mo: never scale `timeScale` without `fixedDeltaTime`; restore
  on every exit path; UI/audio that must stay real-time use unscaled
  time. Multiplayer: slow-mo is local presentation or server-agreed —
  never client-only gameplay dilation.
- Rewind: snapshots are presentation history; authoritative position
  stays server/game owned. Gate the ability when history < 0.5 s.
- Quality field scales every burst/rate (0.2–1.0); shed afterglow
  first, never telegraphs or strike bursts.

## First Play-mode checks (UNTESTED until done)
- [ ] Dial numerals legible at gameplay camera; hands pivot exactly centred
- [ ] Minute hand steps read as mechanism, not stutter
- [ ] Warp gear counter-rotation direction vs dial
- [ ] Slow-mo restores timescale after disable/destroy mid-field
- [ ] Rewind ghosts align with actual path; arrival hook position correct
- [ ] Particle counts in Frame Debugger match ledger at quality 1
