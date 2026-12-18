extends Node2D
## Arena Survivor — game director: state machine, spawning/difficulty,
## scoring, XP/levels, HUD, game over / victory / restart.
##
## Every constant and formula mirrors the Phaser template's logic.js
## (CONFIG, difficultyAt, enemyStats, xpForLevel, upgrade cycle), which is
## unit-tested headlessly in Node. If you retune one template, retune the
## other and re-run examples/balance-sim/simulate.mjs.
##
## process_mode is ALWAYS (set in main.tscn) so pause/restart input works
## while the tree is paused; gameplay children stay pausable.

enum State { MENU, PLAYING, PAUSED, GAME_OVER, VICTORY }

const DURATION_SEC := 180.0
const MAX_ENEMIES_ALIVE := 60
const ARENA_SIZE := Vector2(960.0, 540.0)
const ENEMY_BASE := {
    "chaser": {"radius": 14.0, "hp": 24.0, "speed": 95.0, "contact_damage": 10.0, "score": 100, "xp": 1},
    "fast": {"radius": 11.0, "hp": 16.0, "speed": 165.0, "contact_damage": 8.0, "score": 150, "xp": 2},
    "tank": {"radius": 24.0, "hp": 110.0, "speed": 55.0, "contact_damage": 20.0, "score": 400, "xp": 5},
}

const EnemyScene: PackedScene = preload("res://scenes/enemy.tscn")
const BulletScene: PackedScene = preload("res://scenes/bullet.tscn")
const GemScene: PackedScene = preload("res://scenes/gem.tscn")

static var auto_start: bool = false # survives reload_current_scene() for R-restart

var state: State = State.MENU
var time_sec: float = 0.0
var score: float = 0.0
var kills: int = 0
var level: int = 1
var xp: int = 0
var xp_next: int = 7

# Pacing phases mirror logic.js PHASES (fractions of the run): teach ->
# build -> spike -> breather -> climax, announced as banners. Surges and
# the full settings menu live in the Phaser template; here M toggles
# screen shake (accessibility) and combo is tracked for the end screen.
const PHASES := [
    [0.0, "teach", "Move with WASD - hold Space to fire"],
    [0.17, "build", "Collect gems to level up"],
    [0.42, "spike", "Surge incoming!"],
    [0.58, "breather", "Breathe. Grab the gems."],
    [0.75, "climax", "Final stretch - survive!"],
]
var _phase_index: int = 0
var _shake_enabled: bool = true
var _combo: int = 0
var _combo_timer: float = 0.0
var _best_combo: int = 0
var _spawn_timer: float = 0.5
var _trauma: float = 0.0
var _banner_until_msec: int = 0
var _rng := RandomNumberGenerator.new()

@onready var player: ArenaPlayer = $Player
@onready var camera: Camera2D = $Camera2D
@onready var hud_label: Label = $HUD/TopLabel
@onready var overlay_label: Label = $HUD/OverlayLabel
@onready var banner_label: Label = $HUD/BannerLabel


func _ready() -> void:
    _rng.randomize()
    player.shoot.connect(_on_player_shoot)
    player.died.connect(_on_player_died)
    if auto_start:
        auto_start = false
        _start_game()
    _update_hud()


func _draw() -> void:
    draw_rect(Rect2(Vector2.ZERO, ARENA_SIZE), Color(0.09, 0.11, 0.157))
    var grid_color := Color(0.137, 0.169, 0.247)
    for x in range(0, 961, 60):
        draw_line(Vector2(x, 0), Vector2(x, ARENA_SIZE.y), grid_color)
    for y in range(0, 541, 60):
        draw_line(Vector2(0, y), Vector2(ARENA_SIZE.x, y), grid_color)


func _unhandled_input(event: InputEvent) -> void:
    if event is InputEventMouseButton and event.pressed \
            and event.button_index == MOUSE_BUTTON_LEFT:
        _confirm()
    if event is InputEventKey and event.pressed and not event.echo:
        match event.keycode:
            KEY_SPACE:
                _confirm()
            KEY_P:
                _toggle_pause()
            KEY_M:
                _shake_enabled = not _shake_enabled
                banner_label.text = "Screen shake " + ("on" if _shake_enabled else "off")
                _banner_until_msec = Time.get_ticks_msec() + 1200
            KEY_R:
                auto_start = true
                get_tree().paused = false
                get_tree().reload_current_scene()


func _confirm() -> void:
    match state:
        State.MENU:
            _start_game()
        State.GAME_OVER, State.VICTORY:
            auto_start = true
            get_tree().reload_current_scene()


func _start_game() -> void:
    state = State.PLAYING
    player.active = true
    _update_hud()


func _toggle_pause() -> void:
    if state == State.PLAYING:
        state = State.PAUSED
        get_tree().paused = true
    elif state == State.PAUSED:
        state = State.PLAYING
        get_tree().paused = false
    _update_hud()


func _process(delta: float) -> void:
    if state == State.PLAYING:
        time_sec += delta
        score += 10.0 * delta # survival score, logic.js parity
        if _combo_timer > 0.0:
            _combo_timer -= delta
            if _combo_timer <= 0.0:
                _combo = 0
        while _phase_index + 1 < PHASES.size() and \
                time_sec >= PHASES[_phase_index + 1][0] * DURATION_SEC:
            _phase_index += 1
            banner_label.text = PHASES[_phase_index][2]
            _banner_until_msec = Time.get_ticks_msec() + 2200
        if time_sec >= DURATION_SEC:
            _end_game(State.VICTORY)
        else:
            _spawn_timer -= delta
            if _spawn_timer <= 0.0:
                _spawn_enemy()
                _spawn_timer = _difficulty()["spawn_interval"]
            _update_auto_aim()
    _update_shake(delta)
    _update_hud()


func _physics_process(_delta: float) -> void:
    if state != State.PLAYING:
        return
    _separate_enemies()
    _check_contact_damage()


# --- difficulty: exact mirror of logic.js difficultyAt()/enemyStats() ---

func _difficulty() -> Dictionary:
    var minute := time_sec / 60.0
    return {
        "spawn_interval": maxf(0.65, 1.4 - time_sec * 0.004),
        "hp_scale": 1.0 + minute * 0.3,
        "speed_scale": 1.0 + minf(0.25, minute * 0.06),
        "weights": {
            "chaser": maxf(0.55, 0.75 - minute * 0.07),
            "fast": minf(0.3, 0.2 + minute * 0.035),
            "tank": minf(0.15, 0.05 + minute * 0.035),
        },
    }


func _enemy_stats(enemy_type: String) -> Dictionary:
    var base: Dictionary = ENEMY_BASE[enemy_type]
    var d := _difficulty()
    return {
        "radius": base["radius"],
        "hp": roundf(base["hp"] * d["hp_scale"]),
        "speed": base["speed"] * d["speed_scale"],
        "contact_damage": base["contact_damage"],
        "score": base["score"],
        "xp": base["xp"],
    }


func _spawn_enemy() -> void:
    if get_tree().get_nodes_in_group("enemies").size() >= MAX_ENEMIES_ALIVE:
        return
    var weights: Dictionary = _difficulty()["weights"]
    var total: float = weights["chaser"] + weights["fast"] + weights["tank"]
    var roll := _rng.randf() * total
    var enemy_type := "tank"
    if roll < weights["chaser"]:
        enemy_type = "chaser"
    elif roll < weights["chaser"] + weights["fast"]:
        enemy_type = "fast"
    var stats := _enemy_stats(enemy_type)
    var enemy: ArenaEnemy = EnemyScene.instantiate()
    enemy.setup(enemy_type, stats, player)
    # Random edge, at least 220px from the player: a spawn is never an
    # unavoidable instant hit.
    var pos := Vector2.ZERO
    for attempt in 8:
        var u := _rng.randf()
        match _rng.randi_range(0, 3):
            0: pos = Vector2(u * ARENA_SIZE.x, -stats["radius"])
            1: pos = Vector2(u * ARENA_SIZE.x, ARENA_SIZE.y + stats["radius"])
            2: pos = Vector2(-stats["radius"], u * ARENA_SIZE.y)
            3: pos = Vector2(ARENA_SIZE.x + stats["radius"], u * ARENA_SIZE.y)
        if pos.distance_to(player.position) >= 220.0:
            break
    enemy.position = pos
    enemy.died.connect(_on_enemy_died)
    add_child(enemy)


func _separate_enemies() -> void:
    # O(n^2) with n capped at 60 (<= 1770 pairs). Past ~200 actors use a
    # spatial hash instead — see the game-quality-gate skill.
    var enemies := get_tree().get_nodes_in_group("enemies")
    for i in enemies.size():
        for j in range(i + 1, enemies.size()):
            var a: ArenaEnemy = enemies[i]
            var b: ArenaEnemy = enemies[j]
            var offset := b.position - a.position
            var min_dist := a.radius + b.radius
            var dist := offset.length()
            if dist > 0.0 and dist < min_dist:
                var push := offset / dist * (min_dist - dist) * 0.5
                a.position -= push
                b.position += push


func _check_contact_damage() -> void:
    if player.is_invulnerable():
        return
    for node in get_tree().get_nodes_in_group("enemies"):
        var enemy: ArenaEnemy = node
        if enemy.position.distance_to(player.position) <= enemy.radius + ArenaPlayer.RADIUS:
            if player.take_damage(enemy.contact_damage):
                _trauma = minf(1.0, _trauma + 0.45)
                var away := (enemy.position - player.position).normalized()
                enemy.apply_knockback(away * 260.0)
            break


func _update_auto_aim() -> void:
    var nearest: ArenaEnemy = null
    var best := INF
    for node in get_tree().get_nodes_in_group("enemies"):
        var enemy: ArenaEnemy = node
        var dist := enemy.position.distance_squared_to(player.position)
        if dist < best:
            best = dist
            nearest = enemy
    player.has_auto_aim_target = nearest != null
    if nearest != null:
        player.auto_aim_target = nearest.position


# --- combat / progression callbacks ---

func _on_player_shoot(from_position: Vector2, direction: Vector2) -> void:
    var bullet: ArenaBullet = BulletScene.instantiate()
    bullet.setup(from_position, direction, player.damage)
    add_child(bullet)


func _on_enemy_died(enemy: ArenaEnemy) -> void:
    kills += 1
    score += enemy.score_value
    _combo = _combo + 1 if _combo_timer > 0.0 else 1
    _combo_timer = 2.5
    _best_combo = maxi(_best_combo, _combo)
    if enemy.enemy_type == "tank":
        _trauma = minf(1.0, _trauma + 0.25)
    var gem: ArenaGem = GemScene.instantiate()
    gem.setup(enemy.xp_value, player)
    gem.position = enemy.position
    gem.collected.connect(_on_gem_collected)
    add_child(gem)


func _on_gem_collected(xp_value: int) -> void:
    xp += xp_value
    while xp >= xp_next:
        xp -= xp_next
        _level_up()


func _level_up() -> void:
    level += 1
    xp_next = 7 + (level - 1) * 5 # logic.js xpForLevel()
    var label := ""
    match (level - 2) % 3: # upgrade cycle, logic.js parity
        0:
            player.damage *= 1.15
            label = "+15% damage"
        1:
            player.fire_interval_sec *= 0.92
            label = "+8% fire rate"
        2:
            player.heal(25.0)
            label = "heal 25"
    banner_label.text = "Level %d — %s" % [level, label]
    _banner_until_msec = Time.get_ticks_msec() + 1800


func _on_player_died() -> void:
    _end_game(State.GAME_OVER)


func _end_game(end_state: State) -> void:
    state = end_state
    player.active = false
    _update_hud()


# --- presentation ---

func _update_shake(delta: float) -> void:
    # Trauma model: shake = trauma^2, linear decay, smooth sine offsets.
    _trauma = maxf(0.0, _trauma - delta * 1.4)
    var shake := _trauma * _trauma if _shake_enabled else 0.0
    var t := Time.get_ticks_msec() / 1000.0
    camera.offset = Vector2(
        18.0 * shake * sin(t * 47.3),
        18.0 * shake * sin(t * 39.1 + 1.7))


func _update_hud() -> void:
    var remain := maxf(0.0, DURATION_SEC - time_sec)
    hud_label.text = "HP %d/%d   Lv %d (XP %d/%d)   Kills %d   Score %d   Survive %d:%02d" % [
        int(ceil(player.hp)), int(player.max_hp), level, xp, xp_next,
        kills, int(score), int(remain) / 60, int(remain) % 60]
    if Time.get_ticks_msec() > _banner_until_msec:
        banner_label.text = ""
    match state:
        State.MENU:
            overlay_label.text = "ARENA SURVIVOR\nSurvive 3:00 - WASD move, Space fire, collect gems\nClick or press Space to start - M toggles shake"
        State.PAUSED:
            overlay_label.text = "PAUSED\nP to resume - R restart - M toggles shake"
        State.GAME_OVER:
            overlay_label.text = "GAME OVER\nScore %d · Kills %d · Level %d · Best combo x%d\nClick or R to retry" % [int(score), kills, level, _best_combo]
        State.VICTORY:
            overlay_label.text = "YOU SURVIVED!\nScore %d · Kills %d · Level %d · Best combo x%d\nClick or R to play again" % [int(score), kills, level, _best_combo]
        State.PLAYING:
            overlay_label.text = ""
