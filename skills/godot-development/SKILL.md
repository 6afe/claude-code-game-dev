---
name: godot-development
description: Build games with Godot 4 and GDScript — scene architecture, signals, state machines, resources, and performance. Use when writing or reviewing Godot scenes/scripts, structuring a Godot project, debugging signal or physics issues, or optimizing a Godot game.
---

# Godot 4 Development

## Execution contract (medium-effort proof) — mandatory, read first

This workflow is built to survive **medium effort**: effort changes how
deep each step goes, never which steps exist. A shorter answer that
skips a step is a failed answer, not an efficient one.

### Default parameters (fill before starting; user values override)

| Parameter | Default |
|---|---|
| Architecture | signals up / calls down, scenes own their children |
| Saving | versioned envelope, load never throws |
| Performance | no per-frame get_node/allocations in hot paths |
| Structure | project layout per skill, autoloads minimal and named |

### Numbered checklist (execute in order; do not reorder or merge)

1. [ ] Set architecture + scene boundaries
2. [ ] Apply GDScript patterns
3. [ ] Wire saving via envelope
4. [ ] Apply performance rules
5. [ ] Lay out project structure
6. [ ] Sweep pitfalls
7. [ ] Complete checklist

### Anti-skip rules

1. State the filled defaults and every assumption up front; ask a
   question only when a required input has no safe default and guessing
   could lose data, spend currency, or copy protected design.
2. Check a box only with evidence: `file:line`, a computed number, a
   command/test output, or the produced artifact itself. "Done" with no
   evidence counts as unchecked.
3. `N/A` is allowed only for: Saving row only for a provably session-only game, stated. Every other unchecked box makes
   the result **INCOMPLETE** — say so in the first line.
4. **GATE:** Save that can throw/corrupt on load, per-frame node lookups in hot loops, or autoload soup = FAIL
5. End with a checklist status table (`Step | PASS/FAIL/N-A | Evidence`)
   plus an `Unverified:` line naming what never ran. If the gate fails,
   lead with FAIL/INCOMPLETE/BLOCKED and the next concrete fix; never
   call the work done, ready, or proven beyond the evidence.
6. Never substitute a summary for the artifact: code, tables, numbers,
   and file paths the checklist asks for must actually appear.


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
  `MultiMeshInstance2D/3D` for crowds/particles/tiles; reuse materials —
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

## Engine API currency

Verified against: Godot 4.2 → 4.5 release notes as known at authoring
(2026-12-17). Docs lookup via Context7 was unavailable this session
(connect timeout), so re-verify names in the live class reference before
relying on a row. The shipped template targets `4.2` features and is
checked by `scripts/gdcheck.mjs` (no engine needed; it is NOT a parser).

| Old / wrong | Current (Godot 4) | Since |
|---|---|---|
| `yield(obj, "sig")` | `await obj.sig` | 4.0 |
| `export var` / `onready var` | `@export var` / `@onready var` | 4.0 |
| `obj.connect("sig", self, "m")` | `obj.sig.connect(m)` (Callable) | 4.0 |
| `KinematicBody2D`, `move_and_slide(vel)` | `CharacterBody2D`, set `velocity`, `move_and_slide()` | 4.0 |
| `scene.instance()` | `scene.instantiate()` | 4.0 |
| `rand_range`, `stepify`, `deg2rad` | `randf_range`, `snappedf`, `deg_to_rad` | 4.0 |
| `change_scene(path)` | `change_scene_to_file(path)` / `change_scene_to_packed` | 4.0 |
| `MultiMeshInstance` | `MultiMeshInstance2D` / `MultiMeshInstance3D` | 4.0 |
| `TileMap` node | `TileMapLayer` (one node per layer; `TileMap` deprecated) | 4.3 |
| Hand-rolled render smoothing | Physics interpolation (2D 4.3, 3D 4.4) | 4.3/4.4 |
| `Array` of untyped dicts | typed `Dictionary[K, V]` | 4.4 |
| Scripts without ids | `.uid` sidecar files — commit them with the scripts | 4.4 |

Rules: pin the minimum engine version in `config/features` and write
only APIs available there; run `node scripts/gdcheck.mjs <project>`
before claiming "structurally clean"; a clean static check says nothing
about parse errors, typing, or layout — those need
`godot --headless --path <project> --quit-after 5` (first-run command;
exit code 0 and no `SCRIPT ERROR` lines in the log is the evidence).

## Checklist

- [ ] Each actor is its own scene; signals up, calls down
- [ ] Data in Resources, not hardcoded in scripts
- [ ] Typed GDScript throughout new code
- [ ] Physics layers named; hitbox/hurtbox separation
- [ ] Save format versioned, stored in `user://`
- [ ] Profiler checked before/after performance changes
- [ ] Export build tested on target platform

## Worked template

`examples/arena-survivor-godot/` is a complete Godot 4 project
(5 scenes, typed GDScript, signals up / calls down, named physics
layers, pause via process_mode) mirroring the Phaser template's
tested constants. Structurally validated; not yet runtime-tested in
the editor by the author — see its README for first checks on F5.

## Procedural VFX generation (any theme, drawn not assembled)

Pro-pack level without premade packs: decompose a reference into
primitives (motif, 2 allowed shapes, 1 banned, motion verb, palette
roles), draw textures by math (SDF/polar/stroke/noise generators — the
roblox-vfx plugin's `examples/generate_theme_textures.py` outputs
white+alpha PNGs Godot imports directly), then compose GPUParticles3D
layers from a theme recipe. Worked example: `examples/godot-floral-vfx/`
(sakura: 5-hit combo, shield dome, tornado, beam, thorn).

- **Generate → preview → compare → iterate:** run the generator with
  `--contact-sheet --preview`, judge the layered composite still against
  the reference's read (silhouette/palette/layer count), change one
  recipe parameter, regenerate. Minimum 2 iterations for a new theme;
  log parameter + score change. Never copy reference assets/shapes.
- **GPUParticles3D layer recipe:** billboarded QuadMesh draw pass,
  unshaded additive material, `BILLBOARD_PARTICLES`,
  vertex-colour-as-albedo; ParticleProcessMaterial carries the recipe:
  colour ramp core→rim→accent→deep (0/0.18/0.65/1), scale curve
  0.55→1→0.7, theme gravity/damping (petals −2.5/high damping, golden
  sparks −6/low), angle 0–360 + angular velocity. `local_coords=false`
  for world-space petals/sparks.
- **Emission shapes by slot:** sphere for shield domes, ring +
  `orbit_velocity` for tornadoes, aimed stream (`look_at`) for beams,
  one-shot `explosiveness 0.92` bursts for strikes. Amount = budget
  ledger number (combo 52, finisher 76, shield 56 live, tornado 101,
  beam 91, thorn 76); quality export scales amounts 0.2–1.0.
- **Timing beats:** anticipation 90–450 ms (telegraphs longest) →
  strike burst + OmniLight3D flash (shadow off, tweened out) →
  afterglow rain. One light per effect peak.
- **Cleanup:** one-shot layers free after lifetime + 0.2 s; continuous
  layers set `emitting=false` before the closing burst (no emitter
  left running, no resurrection after stop).
- **Mobile budget:** total live particles on screen ≤ ~450 across
  casters; shed afterglow, then debris, never telegraphs/strike.
  Soft particles need Forward+ depth; on Mobile renderer fake with
  ramp-tail alpha. Sub-emitters and trails (`trail_enabled`, ≤0.25 s)
  enter the ledger like any layer.
- **Theme swap:** regenerate textures `--theme <name>`, swap exported
  textures + ramp colours + gravity/damping + timing scale. Same
  topology, new identity; if it still reads as the old theme, the
  recipe ban/motion did not change.

## Parity note: seeded variety (v1.9)

The JS templates gained seeded modifiers (arena), generated levels
(platformer), and endless waves (TD). The Godot arena mirror does NOT
have modifiers yet — documented divergence, like dash/choice/elites
before them. To port: draw the pair from a seeded `RandomNumberGenerator`
with the same trade-off table, apply multipliers at spawn, show labels
in the HUD, and re-run the pair audit (balance-sim §11) against the
GDScript constants before claiming parity. Do not claim the mirror is
current until that audit passes in-engine.

## Adaptive director mirror (v1.10)

`examples/arena-survivor-godot/scripts/director.gd`
(`AdaptiveDirector`, RefCounted) mirrors `shared/director.js`
constants exactly: bounds [0.80, 1.25], target 0.55, deadband
0.07, rate cap 0.012/s, EMA tau 4s. Feed performance 0–1, divide
spawn interval by `multiplier`, surface `adjustments` in HUD.
UNTESTED in-editor — structurally checked; first-run: log
`snapshot()` per second for one run before trusting it.
