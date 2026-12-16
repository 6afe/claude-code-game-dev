---
name: godot-development
description: Build games with Godot 4 and GDScript — scene architecture, signals, state machines, resources, and performance. Use when writing or reviewing Godot scenes/scripts, structuring a Godot project, debugging signal or physics issues, or optimizing a Godot game.
---

# Godot 4 Development

Godot rewards composition: small scenes, clear ownership, signals up and
calls down. Most Godot pain comes from fighting that model — giant
scripts, deep node-path lookups, and state smeared across the tree.

## When to use this skill

- Structuring a new Godot 4 project or refactoring scenes
- Writing GDScript gameplay code (movement, combat, UI, saving)
- Signal wiring, autoload decisions, resource-driven data
- Performance problems: frame drops, physics cost, draw calls

## Architecture rules

1. **Scenes are prefabs.** Anything that appears more than once, or has
   its own behaviour, is its own scene with its own script. The main
   scene composes; it does not implement.
2. **Signals up, calls down.** A child emits signals ("died", "picked_up");
   it never reaches into its parent. A parent calls methods on children
   it owns. Siblings communicate through their common parent or a signal
   bus — never by `get_node("../Sibling")` chains.
3. **Autoloads are for true globals only**: save system, audio manager,
   scene transitions, settings. Gameplay state belongs in the scene that
   owns it. If everything is an autoload, nothing is testable.
4. **Data in Resources.** Enemy stats, item definitions, dialogue lines,
   wave tables: custom `Resource` classes with exported properties,
   edited in the inspector, loaded with `preload`. Designers tune data
   without touching code.
5. **Type your GDScript.** Static typing (`var hp: int`, typed arrays,
   typed signals) catches errors at parse time and speeds up execution.
   Untyped GDScript in a large project is technical debt with interest.

```gdscript
class_name EnemyStats
extends Resource

@export var max_hp: int = 30
@export var speed: float = 120.0
@export var damage: int = 5
@export var loot_table: Array[LootEntry] = []
```

## GDScript patterns

### State machines

Use a simple enum + match for most actors; reach for a node-based FSM
only when states have their own scenes/behaviour.

```gdscript
enum State { IDLE, CHASE, ATTACK, STUNNED }
var state: State = State.IDLE

func _physics_process(delta: float) -> void:
    match state:
        State.IDLE: _state_idle(delta)
        State.CHASE: _state_chase(delta)
        State.ATTACK: _state_attack(delta)
        State.STUNNED: pass # timer returns us to IDLE

func set_state(next: State) -> void:
    if state == next: return
    state = next
    state_changed.emit(state)
```

### Signals with payloads

```gdscript
signal health_changed(current: int, maximum: int)
signal died(source: Node)

func take_damage(amount: int, source: Node) -> void:
    hp = maxi(hp - amount, 0)
    health_changed.emit(hp, stats.max_hp)
    if hp == 0:
        died.emit(source)
        queue_free()
```

Connect in code when the relationship is dynamic (spawned enemies),
in the editor when it is static (UI buttons). Always disconnect or use
`CONNECT_ONE_SHOT` for one-time listeners on long-lived objects.

### Movement

- `CharacterBody2D/3D` + `move_and_slide()` for player/enemy controllers.
  Set `velocity`, call in `_physics_process`, use `is_on_floor()`.
- `RigidBody` only when physics simulation is the point (crates,
  ragdolls). Do not fight a rigid body to make a platformer character.
- Areas (`Area2D/3D`) for triggers, hitboxes, pickups. Put hitboxes and
  hurtboxes on dedicated physics layers and name the layers in Project
  Settings — layer numbers without names become unreadable in a month.

### Timers and tweens

Prefer `Timer` nodes or `get_tree().create_timer()` over accumulating
delta by hand. Use `create_tween()` for UI motion, hit flashes, and
knockback decay — and kill tweens when their target is freed
(`tween.bind_node(self)` handles this).

```gdscript
func flash() -> void:
    var tween := create_tween().bind_node(self)
    modulate = Color(3, 3, 3)
    tween.tween_property(self, "modulate", Color.WHITE, 0.12)
```

## Saving

Serialize plain dictionaries to JSON or use `ConfigFile`; version your
save format from day one (`"version": 1`) and write a migration stub.
Save to `user://`, never `res://` (read-only in exports). Save on
meaningful events (level complete, checkpoint), not every frame.

## Performance

- Profile before optimizing: Debugger → Profiler + Monitors. Guesswork
  optimization in Godot usually optimizes the wrong thing.
- `_process` on hundreds of nodes is the classic cost. Use
  `set_process(false)` when idle, timers for periodic checks, and
  distance-based activation for off-screen actors.
- Physics: keep collision shapes simple (circles/boxes), reduce physics
  tick rate if the game allows, and sleep rigid bodies.
- Rendering: watch draw calls (Monitor: render/draw_calls). Batch with
  `MultiMeshInstance` for crowds/particles/tiles; reuse materials —
  every unique material breaks batching.
- Avoid allocations in hot loops: reuse arrays, avoid string building
  per frame, cache node references in `_ready()` with `@onready`.
- `queue_free()` is deferred; spawning/despawning hundreds of nodes per
  second causes hitches — pool projectiles and particles.

## Project structure

```
project/
  scenes/        # .tscn, grouped by feature (player/, enemies/, ui/)
  scripts/       # .gd mirroring scenes, plus autoloads/
  resources/     # .tres data (stats, items, waves)
  assets/        # art, audio, fonts
  addons/        # third-party plugins
```

## Pitfalls

- `get_node()` with long paths everywhere — use `@export var target: Node`
  or unique-name access (`%HealthBar`) within a scene.
- Logic in `_process` that belongs in `_physics_process` (movement,
  physics queries) — frame-rate-dependent behaviour.
- Forgetting `class_name` collisions and cyclic preloads; use
  `load()` lazily or restructure when scripts reference each other.
- Editing exported scenes' children from another scene and being
  surprised when the base scene changes underneath.
- Testing only in the editor: export early (especially web/mobile) to
  catch platform issues while they are cheap.

## Checklist

- [ ] Each actor is its own scene; signals up, calls down
- [ ] Data in Resources, not hardcoded in scripts
- [ ] Typed GDScript throughout new code
- [ ] Physics layers named; hitbox/hurtbox separation
- [ ] Save format versioned, stored in `user://`
- [ ] Profiler checked before/after performance changes
- [ ] Export build tested on target platform
