class_name SakuraFloralVFX
extends Node3D
## Original floral/sakura VFX for Godot 4 — GPUParticles3D implementation
## of the generation pipeline's worked example (see README.md in this
## folder for the full spec, tables, and theme-recipe mapping).
##
## Textures are drawn procedurally (roblox-vfx plugin:
## examples/generate_theme_textures.py --theme sakura) and imported as
## white+alpha PNGs; tint lives in the process material colour ramp.
## Assign the exported textures in the editor, or leave null to run with
## soft round particles (shape read drops — assign them).
##
## NOT runtime-tested in the editor yet: structurally checked only.
## First F5 checks are listed in README.md.

signal strike(effect: String, index: int)
signal sound_cue(cue: String)

@export var petal_texture: Texture2D
@export var leaf_texture: Texture2D
@export var blossom_texture: Texture2D
@export var glow_texture: Texture2D
@export var spark_texture: Texture2D
@export_range(0.2, 1.0) var quality: float = 0.85

# Palette roles (theme recipe "sakura"): core strike-only, rim identity,
# deep ground/afterglow, accent secondary tint.
const CORE := Color(1.0, 1.0, 1.0)
const RIM := Color(1.0, 0.59, 0.75)
const DEEP := Color(0.48, 0.14, 0.29)
const ACCENT := Color(1.0, 0.80, 0.88)

# Budget ledger (peak live particles, quality = 1): combo 52, finisher
# 76, shield 56 live, tornado 101, beam 91, thorn 76. Amounts below are
# the ledger numbers; quality scales them, floors keep the read.
const COMBO := [
	{"roll": -35.0, "scale": 1.0, "burst": 24, "petals": 18, "sparks": 10},
	{"roll": 40.0, "scale": 1.05, "burst": 24, "petals": 18, "sparks": 10},
	{"roll": -80.0, "scale": 1.12, "burst": 24, "petals": 18, "sparks": 10},
	{"roll": 75.0, "scale": 1.18, "burst": 24, "petals": 18, "sparks": 10},
	{"roll": 0.0, "scale": 1.45, "burst": 34, "petals": 28, "sparks": 14},
]

var _shield: GPUParticles3D
var _tornado: GPUParticles3D


func _scaled(n: int) -> int:
	return maxi(1, int(round(n * quality)))


## Colour script core -> rim -> accent -> deep as a GradientTexture1D.
func _color_ramp() -> GradientTexture1D:
	var gradient := Gradient.new()
	gradient.offsets = PackedFloat32Array([0.0, 0.18, 0.65, 1.0])
	gradient.colors = PackedColorArray([CORE, RIM, ACCENT, DEEP])
	var tex := GradientTexture1D.new()
	tex.gradient = gradient
	return tex


## Size-over-life curve: 0.55 -> 1.0 -> 0.7 of nominal (never constant).
func _size_curve() -> CurveTexture:
	var curve := Curve.new()
	curve.add_point(Vector2(0.0, 0.55))
	curve.add_point(Vector2(0.25, 1.0))
	curve.add_point(Vector2(1.0, 0.7))
	var tex := CurveTexture.new()
	tex.curve = curve
	return tex


## One GPUParticles3D layer. Draw pass is a billboarded quad; the process
## material carries direction/spread/gravity/drag/colour/size so the
## recipe numbers stay visible in one place.
func _layer(texture: Texture2D, amount: int, lifetime: float,
		speed_min: float, speed_max: float, spread: float,
		gravity_y: float, size: float, one_shot: bool) -> GPUParticles3D:
	var particles := GPUParticles3D.new()
	particles.amount = _scaled(amount)
	particles.lifetime = lifetime
	particles.one_shot = one_shot
	particles.explosiveness = 0.92 if one_shot else 0.0
	particles.local_coords = false
	var material := ParticleProcessMaterial.new()
	material.direction = Vector3(0, 1, 0)
	material.spread = spread
	material.initial_velocity_min = speed_min
	material.initial_velocity_max = speed_max
	material.gravity = Vector3(0, gravity_y, 0) # petals: -2.5, they settle
	material.damping_min = 1.2
	material.damping_max = 2.0 # petal flutter: fast launch, gentle settle
	material.angle_min = 0.0
	material.angle_max = 360.0
	material.angular_velocity_min = -160.0
	material.angular_velocity_max = 160.0
	material.scale_min = size * 0.8
	material.scale_max = size * 1.2
	material.color_ramp = _color_ramp()
	material.scale_curve = _size_curve()
	particles.process_material = material
	var quad := QuadMesh.new()
	quad.size = Vector2.ONE
	var quad_material := StandardMaterial3D.new()
	quad_material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	quad_material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	quad_material.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	quad_material.billboard_mode = BaseMaterial3D.BILLBOARD_PARTICLES
	quad_material.vertex_color_use_as_albedo = true
	if texture:
		quad_material.albedo_texture = texture
	quad.material = quad_material
	particles.draw_pass_1 = quad
	return particles


func _burst(at: Vector3, texture: Texture2D, amount: int, lifetime: float,
		speed_min: float, speed_max: float, spread: float, size: float) -> void:
	var layer := _layer(texture, amount, lifetime, speed_min, speed_max,
		spread, -2.5, size, true)
	layer.position = at
	add_child(layer)
	layer.emitting = true
	# Free after the longest-lived particle; no emitter left running.
	get_tree().create_timer(lifetime + 0.2).timeout.connect(layer.queue_free)


func _flash_light(at: Vector3, energy: float, range_m: float, life: float) -> void:
	var light := OmniLight3D.new()
	light.light_color = RIM
	light.light_energy = energy
	light.omni_range = range_m
	light.shadow_enabled = false
	light.position = at
	add_child(light)
	var tween := create_tween()
	tween.tween_property(light, "light_energy", 0.0, life)
	tween.tween_callback(light.queue_free)


## 5-hit combo: anticipation converge -> strike burst/petals/sparks ->
## afterglow rain. Arc mesh/trail belongs to the character rig; this
## node owns particles, flash light, and strike timing.
func play_combo_hit(index: int, hit_position: Vector3) -> void:
	var row: Dictionary = COMBO[clampi(index, 1, 5) - 1]
	sound_cue.emit("sakura_swing_%d" % index)
	_burst(global_position + Vector3.UP, petal_texture, 6, 0.4, 2.0, 4.0, 180.0, 0.85)
	var anticipation := 0.16 if index >= 5 else 0.09
	await get_tree().create_timer(anticipation).timeout
	_burst(hit_position, glow_texture, row.burst, 0.5, 9.0, 15.0, 180.0, 1.35)
	_burst(hit_position, petal_texture, row.petals, 1.3, 6.0, 11.0, 150.0, 0.85)
	_burst(hit_position, spark_texture, row.sparks, 0.35, 14.0, 22.0, 120.0, 0.9)
	_flash_light(hit_position, 2.2 * row.scale, 13.0, 0.35)
	strike.emit("combo", index)
	await get_tree().create_timer(0.22).timeout
	_burst(hit_position + Vector3.UP * 2.5, petal_texture, 10, 1.8, 1.0, 3.0, 180.0, 0.85)


## Shield dome: continuous petal shell (sphere emission) + motes.
## Live ledger 42 + 14 = 56. Call stop_shield() to close with a burst.
func play_shield() -> void:
	sound_cue.emit("sakura_shield_open")
	_shield = _layer(petal_texture, 42, 1.6, 3.0, 5.0, 180.0, -2.5, 0.85, false)
	var material := _shield.process_material as ParticleProcessMaterial
	material.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_SPHERE
	material.emission_sphere_radius = 2.6
	_shield.position = global_position + Vector3.UP * 1.2
	add_child(_shield)
	_shield.emitting = true
	_flash_light(global_position + Vector3.UP * 1.2, 2.2, 13.0, 0.4)
	strike.emit("shield", 0)


func stop_shield() -> void:
	if _shield == null:
		return
	sound_cue.emit("sakura_shield_close")
	_shield.emitting = false # rates die before the closing burst
	_burst(global_position + Vector3.UP * 1.2, petal_texture, 22, 1.1, 7.0, 12.0, 180.0, 0.85)
	var old := _shield
	_shield = null
	get_tree().create_timer(1.8).timeout.connect(old.queue_free)


## Petal tornado: cylinder emission, upward velocity, orbital swirl via
## angular velocity on the process material (orbit_velocity). Peak 101.
func play_tornado(at: Vector3) -> void:
	sound_cue.emit("sakura_tornado")
	_burst(at + Vector3.UP, petal_texture, 16, 0.5, 5.0, 8.0, 180.0, 0.85)
	await get_tree().create_timer(0.45).timeout # telegraph beat
	_tornado = _layer(petal_texture, 77, 1.4, 13.0, 18.0, 26.0, 4.0, 1.0, false)
	var material := _tornado.process_material as ParticleProcessMaterial
	material.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_RING
	material.emission_ring_axis = Vector3.UP
	material.emission_ring_radius = 2.2
	material.emission_ring_height = 1.0
	material.orbit_velocity_min = 0.6
	material.orbit_velocity_max = 1.0
	_tornado.position = at + Vector3.UP * 0.5
	add_child(_tornado)
	_tornado.emitting = true
	_burst(at + Vector3.UP * 2.0, petal_texture, 24, 1.2, 8.0, 13.0, 180.0, 0.85)
	_flash_light(at + Vector3.UP * 3.0, 2.6, 16.0, 0.5)
	strike.emit("tornado", 0)


func stop_tornado(at: Vector3) -> void:
	if _tornado == null:
		return
	_tornado.emitting = false
	_burst(at + Vector3.UP * 9.0, petal_texture, 20, 2.0, 1.0, 3.0, 180.0, 0.85)
	var old := _tornado
	_tornado = null
	get_tree().create_timer(1.6).timeout.connect(old.queue_free)


## Blossom beam: charge converge -> petal stream + impact burst.
## Stream is a stretched emission box aimed by look_at; peak 91.
func play_beam(target: Vector3) -> void:
	sound_cue.emit("sakura_beam_charge")
	var origin := global_position + Vector3.UP * 1.4
	_burst(origin, petal_texture, 14, 0.35, 3.0, 5.0, 180.0, 0.85)
	await get_tree().create_timer(0.28).timeout
	sound_cue.emit("sakura_beam_fire")
	var stream := _layer(petal_texture, 41, 0.9, 26.0, 34.0, 9.0, 0.0, 0.85, false)
	stream.position = origin
	add_child(stream)
	stream.look_at(target, Vector3.UP)
	stream.emitting = true
	_burst(target, petal_texture, 30, 1.1, 8.0, 14.0, 180.0, 0.95)
	_flash_light(target, 2.6, 16.0, 0.45)
	strike.emit("beam", 0)
	await get_tree().create_timer(0.65).timeout
	stream.emitting = false
	_burst(target + Vector3.UP * 2.0, petal_texture, 12, 1.9, 1.0, 3.0, 180.0, 0.85)
	get_tree().create_timer(1.1).timeout.connect(stream.queue_free)


## Thorn eruption: 450 ms telegraph, then burst + petals + leaves.
## Spike meshes belong to the level/ability scene; peak 76.
func play_thorn(at: Vector3) -> void:
	sound_cue.emit("sakura_thorn_telegraph")
	_burst(at + Vector3.UP * 0.6, leaf_texture, 14, 0.5, 3.0, 6.0, 180.0, 0.8)
	await get_tree().create_timer(0.45).timeout
	sound_cue.emit("sakura_thorn_erupt")
	_burst(at + Vector3.UP * 1.5, glow_texture, 26, 0.5, 10.0, 16.0, 160.0, 1.35)
	_burst(at + Vector3.UP * 2.5, petal_texture, 20, 1.3, 7.0, 12.0, 170.0, 0.85)
	_burst(at + Vector3.UP, leaf_texture, 14, 1.2, 6.0, 10.0, 170.0, 0.8)
	_flash_light(at + Vector3.UP * 2.0, 2.2, 13.0, 0.4)
	strike.emit("thorn", 0)
	await get_tree().create_timer(0.5).timeout
	_burst(at + Vector3.UP * 4.0, petal_texture, 16, 2.0, 1.0, 3.0, 180.0, 0.85)
