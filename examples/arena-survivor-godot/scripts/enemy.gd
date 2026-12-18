class_name ArenaEnemy
extends CharacterBody2D
## One enemy: seeks the player, takes knockback, flashes on hit, shrinks as
## it weakens (readable damage state), emits `died` for Main to score/drop.
## Stats come from Main.enemy_stats(), mirroring logic.js CONFIG.enemies.

signal died(enemy: ArenaEnemy)

const COLORS := {
    "chaser": Color(0.878, 0.322, 0.322),
    "fast": Color(0.949, 0.651, 0.255),
    "tank": Color(0.608, 0.365, 0.898),
}

var enemy_type: String = "chaser"
var radius: float = 14.0
var max_hp: float = 24.0
var hp: float = 24.0
var speed: float = 95.0
var contact_damage: float = 10.0
var score_value: int = 100
var xp_value: int = 1
var target: Node2D = null

var _knockback: Vector2 = Vector2.ZERO
var _flash: float = 0.0
var _dead: bool = false

@onready var _visual: Polygon2D = $Visual
@onready var _shape: CollisionShape2D = $CollisionShape2D


## Call before add_child(); _ready() applies visuals from these values.
func setup(p_type: String, stats: Dictionary, p_target: Node2D) -> void:
    enemy_type = p_type
    radius = stats["radius"]
    max_hp = stats["hp"]
    hp = max_hp
    speed = stats["speed"]
    contact_damage = stats["contact_damage"]
    score_value = stats["score"]
    xp_value = stats["xp"]
    target = p_target


func _ready() -> void:
    add_to_group("enemies")
    var circle := CircleShape2D.new()
    circle.radius = radius
    _shape.shape = circle
    # Unit polygon in the .tscn, scaled to this type's radius.
    _visual.scale = Vector2.ONE * (radius / 14.0)
    _visual.color = COLORS.get(enemy_type, Color.WHITE)


func _physics_process(delta: float) -> void:
    if _dead or target == null:
        return
    var to_target := target.position - position
    var direction := to_target.normalized() if to_target != Vector2.ZERO else Vector2.ZERO
    velocity = direction * speed + _knockback
    move_and_slide()
    _knockback *= exp(-8.0 * delta)
    _flash = maxf(0.0, _flash - delta)
    var base_color: Color = COLORS.get(enemy_type, Color.WHITE)
    _visual.color = Color.WHITE if _flash > 0.0 else base_color
    var hp_frac := clampf(hp / max_hp, 0.0, 1.0)
    _visual.scale = Vector2.ONE * (radius / 14.0) * (0.75 + 0.25 * hp_frac)


func take_damage(amount: float, knock_direction: Vector2) -> void:
    if _dead:
        return
    hp -= amount
    _flash = 0.09
    _knockback += knock_direction * 150.0
    if hp <= 0.0:
        _dead = true
        died.emit(self)
        queue_free()


func apply_knockback(impulse: Vector2) -> void:
    _knockback += impulse
