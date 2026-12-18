class_name ArenaPlayer
extends CharacterBody2D
## Player controller: WASD/arrows movement, mouse aim, hold click or Space
## to fire (Space alone auto-aims via Main supplying the nearest enemy).
## Rules mirror examples/arena-survivor-phaser/logic.js CONFIG.player.
## Main owns score/XP/state; this node owns movement, HP, and firing cadence
## and reports upward with signals (signals up, calls down).

signal shoot(from_position: Vector2, direction: Vector2)
signal health_changed(hp: float, max_hp: float)
signal died

const ARENA_SIZE := Vector2(960.0, 540.0)
const RADIUS := 14.0
const INVULN_SEC := 0.6

var active: bool = false
var speed: float = 220.0
var max_hp: float = 100.0
var hp: float = 100.0
var damage: float = 12.0
var fire_interval_sec: float = 0.22
## Set by Main each frame when auto-aim should be used (Space held).
var auto_aim_target: Vector2 = Vector2.ZERO
var has_auto_aim_target: bool = false

var _fire_cooldown: float = 0.0
var _invuln: float = 0.0

@onready var _visual: Polygon2D = $Visual


func _physics_process(delta: float) -> void:
    _invuln = maxf(0.0, _invuln - delta)
    _fire_cooldown = maxf(0.0, _fire_cooldown - delta)
    if not active:
        velocity = Vector2.ZERO
        return

    var move := Vector2(
        (1.0 if _key(KEY_D) or _key(KEY_RIGHT) else 0.0)
        - (1.0 if _key(KEY_A) or _key(KEY_LEFT) else 0.0),
        (1.0 if _key(KEY_S) or _key(KEY_DOWN) else 0.0)
        - (1.0 if _key(KEY_W) or _key(KEY_UP) else 0.0))
    # normalized(): diagonal must not be sqrt(2)x faster (logic.js parity).
    velocity = move.normalized() * speed if move != Vector2.ZERO else Vector2.ZERO
    move_and_slide()
    position = position.clamp(
        Vector2(RADIUS, RADIUS), ARENA_SIZE - Vector2(RADIUS, RADIUS))

    var aim_point := get_global_mouse_position()
    var mouse_firing := Input.is_mouse_button_pressed(MOUSE_BUTTON_LEFT)
    if not mouse_firing and has_auto_aim_target:
        aim_point = auto_aim_target
    if aim_point != position:
        rotation = (aim_point - position).angle()

    var firing := mouse_firing or _key(KEY_SPACE)
    if firing and _fire_cooldown <= 0.0 and aim_point != position:
        shoot.emit(position, (aim_point - position).normalized())
        _fire_cooldown = fire_interval_sec

    # Blink during i-frames so invulnerability is readable, not a mystery.
    _visual.modulate.a = 0.35 if _invuln > 0.0 and int(Time.get_ticks_msec() / 70) % 2 == 0 else 1.0


func _key(code: Key) -> bool:
    return Input.is_physical_key_pressed(code)


func is_invulnerable() -> bool:
    return _invuln > 0.0


## Returns true if the hit landed (false while i-frames are active).
func take_damage(amount: float) -> bool:
    if _invuln > 0.0 or hp <= 0.0:
        return false
    hp = maxf(0.0, hp - amount)
    _invuln = INVULN_SEC
    health_changed.emit(hp, max_hp)
    if hp <= 0.0:
        died.emit()
    return true


func heal(amount: float) -> void:
    hp = minf(max_hp, hp + amount)
    health_changed.emit(hp, max_hp)
