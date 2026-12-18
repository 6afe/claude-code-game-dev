class_name ArenaGem
extends Area2D
## XP gem: magnetizes toward the player inside 130px (tuned up from 90px
## after the Phaser bot test showed leveling starving), collects on touch.

signal collected(xp_value: int)

const MAGNET_RADIUS := 130.0
const MAGNET_SPEED := 380.0
const COLLECT_RADIUS := 21.0 # player radius 14 + gem radius 7

var xp_value: int = 1
var target: Node2D = null
var _collected: bool = false


func setup(p_xp_value: int, p_target: Node2D) -> void:
    xp_value = p_xp_value
    target = p_target


func _physics_process(delta: float) -> void:
    if _collected or target == null:
        return
    var to_target := target.position - position
    var dist := to_target.length()
    if dist <= COLLECT_RADIUS:
        _collected = true
        collected.emit(xp_value)
        queue_free()
    elif dist < MAGNET_RADIUS:
        position += to_target.normalized() * MAGNET_SPEED * delta
