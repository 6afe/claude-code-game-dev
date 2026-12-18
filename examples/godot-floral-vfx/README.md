# Godot floral / sakura VFX — GPUParticles3D spec (original)

Godot 4 adaptation of the procedural generation pipeline's worked
example. Inspiration was a floral VFX pack reel for Godot (effect list +
quality bar only); no assets, code, shapes, or parameters are copied.
Textures are drawn by math (roblox-vfx plugin,
`examples/generate_theme_textures.py --theme sakura`) and imported as
white+alpha PNGs; `sakura_floral_vfx.gd` in this folder is the builder.

**Status: built + structurally checked, NOT runtime-tested in the
editor.** First F5 checks at the bottom.

## Setup
1. Generate textures: `python3 generate_theme_textures.py --theme sakura
   --out <project>/assets/vfx/sakura --contact-sheet --preview`
   (petal, leaf, blossom, thorn, slash_arc, ring_shockwave, spark,
   smoke, glow). Judge `_preview.png` before importing — that is the
   generate → preview → compare → iterate gate.
2. Import settings: filter Linear Mipmap, mipmaps on, fix alpha border
   off (generator already zeroes the border), compression Lossless for
   glyphs (blossom), VRAM Compressed for particles on mobile.
3. Add `SakuraFloralVFX` node to the character scene, assign the five
   exported textures, connect `strike` / `sound_cue` signals. API:
   `play_combo_hit(index, hit_position)`, `play_shield()` /
   `stop_shield()`, `play_tornado(at)` / `stop_tornado(at)`,
   `play_beam(target)`, `play_thorn(at)`.

## GPUParticles3D spec per effect
Common layer recipe (`_layer()` in the script): billboarded QuadMesh
draw pass, unshaded additive material, `BILLBOARD_PARTICLES`,
vertex-colour-as-albedo, ParticleProcessMaterial with colour ramp
(core → rim → accent → deep at 0 / 0.18 / 0.65 / 1), scale curve
0.55 → 1.0 → 0.7, gravity −2.5 (petals settle), damping 1.2–2.0
(flutter), angle 0–360 + angular velocity ±160°/s, `local_coords =
false` so petals stay in world space. One-shot layers use
`explosiveness 0.92` and free themselves after lifetime + 0.2 s.

| Effect | Nodes / emission shape | Amount (ledger) | Lifetime | Velocity | Spread | Beats |
|---|---|---|---|---|---|---|
| Combo hit 1–4 | 3 one-shot bursts (glow/petal/spark) | 24/18/10 = 52 | 0.5/1.3/0.35 s | 9–15 / 6–11 / 14–22 | 180/150/120° | anticipation 90 ms → strike → afterglow +220 ms |
| Combo finisher | same, scaled | 34/28/14 = 76 | same | same | same | anticipation 160 ms, blossom glyph decal + shockwave ring mesh in scene |
| Shield dome | continuous, EMISSION_SHAPE_SPHERE r2.6 | 42 live (+14 motes in full spec) = 56 | 1.6 s | 3–5 | 180° | open flash, close burst 22 after emitting=false |
| Tornado | continuous, EMISSION_SHAPE_RING r2.2 + orbit_velocity 0.6–1.0 | 77 live + 24 opening = 101 peak | 1.4 s | 13–18 up | 26° | telegraph 450 ms → column → afterglow rain |
| Beam | continuous stream aimed with look_at + impact burst | 41 stream + 30 impact (+20 core sparks full spec) = 91 | 0.9 s stream | 26–34 | 9° | charge 280 ms → sustain 650 ms → afterglow |
| Thorn | 3 one-shot bursts (glow/petal/leaf) | 26/20/14 = 76 with motes | 0.5/1.3/1.2 s | 10–16 / 7–12 / 6–10 | 160–170° | telegraph 450 ms → eruption → afterglow +500 ms |

Units: Godot metres. Sizes in the script are quad scale (petal 0.85,
burst 1.35); multiply by your character height / 1.8 if the rig is not
human-scale. OmniLight3D flash: energy 2.2–2.6, range 13–16,
shadow disabled, tweened to 0 — one light per effect peak, never per
particle.

## Theme-recipe mapping (any theme, same topology)
The recipe row (motif / 2 allowed shapes / 1 banned / motion verb /
palette roles / timingScale / gravity / drag) maps 1:1:
palette → colour ramp stops; gravity/drag → process material gravity +
damping; timingScale → every `create_timer` beat; motif texture →
draw-pass albedo; banned shape → audit list. Regenerate textures with
`--theme ember|frost|storm|void|tide|time`, swap the five exported
textures + ramp colours + gravity, and the kit re-skins. Time theme in
Godot: clock_face on a Sprite3D/Decal, clock_hand sprites rotating
around centre pivot, golden spark layers with gravity −6.

## Performance notes
- `amount` is the ledger; `quality` export scales every layer
  (0.2–1.0). Mobile target: keep total live GPUParticles3D particles
  under ~450 on screen across casters; shed afterglow first, then
  debris, never the strike burst or telegraph.
- Sub-emitters (`sub_emitter` + collision) are for ground-hit petals
  only; they double bookkeeping — budget them in the ledger.
- Trails: use a ribbon Trail3D-style mesh or `GPUParticles3D` with
  `trail_enabled` on the blade arc; keep trail lifetime ≤0.25 s.
- Soft particles need depth texture (Forward+); on Mobile renderer,
  fake with lower alpha near ground via the colour ramp tail.

## First F5 checks (UNTESTED until done)
- [ ] Petal notch + blossom glyph read at gameplay camera distance
- [ ] Shield sphere emission reads as a dome, not a ball of confetti
- [ ] Tornado orbit direction + ring radius vs character scale
- [ ] Beam stream aims at target (look_at axis vs emission direction)
- [ ] No emitter left emitting after stop_*; no leaked nodes in remote tree
- [ ] Frame time on target device with combo + tornado + beam together
