class_name ArenaBullet
extends Area2D
## Straight-line projectile. Collision layer "bullet", mask "enemy" only,
## so it can never hit the player or gems. Frees itself on hit or expiry.

const SPEED := 520.0
const LIFE_SEC := 1.2

var damage: float = 12.0
var _direction: Vector2 = Vector2.RIGHT
var _life: float = LIFE_SEC


func setup(from_position: Vector2, direction: Vector2, p_damage: float) -> void:
    position = from_position
    _direction = direction
    damage = p_damage
    rotation = direction.angle()


func _ready() -> void:
    body_entered.connect(_on_body_entered)


func _physics_process(delta: float) -> void:
    position += _direction * SPEED * delta
    _life -= delta
    if _life <= 0.0 or position.x < -20.0 or position.y < -20.0 \
            or position.x > 980.0 or position.y > 560.0:
        queue_free()


func _on_body_entered(body: Node2D) -> void:
    if body.is_in_group("enemies") and body.has_method("take_damage"):
        body.take_damage(damage, _direction)
        queue_free()
