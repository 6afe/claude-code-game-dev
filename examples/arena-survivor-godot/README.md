# Arena Survivor — Godot 4 template

The same complete 3-minute arena survivor as the Phaser template, as a
native Godot 4 project. WASD/arrows move, mouse aim, hold click or
Space to fire (Space alone auto-aims), collect XP gems, level up
(+15% damage → +8% fire rate → heal 25), survive escalating waves.
Win by surviving 3:00; lose at 0 HP. P pauses, R restarts, M toggles
screen shake. Pacing-phase banners (teach/build/spike/breather/climax)
and combo tracking mirror the Phaser template; surge set-pieces, the
full settings menu, v1.6's dash + 1-of-3 upgrade choice, and v1.7's
elites/pickups currently live only in the Phaser version (Godot
keeps the auto-upgrade cycle).
This divergence is deliberate and documented, not drift — port dash/
choice here before claiming parity again.

## Run it

Open this folder in Godot 4.x (`project.godot`) and press **F5**.
No addons, no imported assets — visuals are `Polygon2D` shapes in the
scene files, so the project runs as-is and you swap in real art later.

## Structure

```
project.godot          960x540, canvas_items stretch, named physics layers
scenes/
  main.tscn            Main (Node2D, process ALWAYS) + Camera2D + Player + HUD
  player.tscn          CharacterBody2D, layer "player"
  enemy.tscn           CharacterBody2D, layer "enemy", group "enemies"
  bullet.tscn          Area2D, layer "bullet", mask "enemy"
  gem.tscn             Area2D, layer "gem"
scripts/
  main.gd              state machine, spawning/difficulty, score/XP, HUD
  player.gd            movement, aim, firing cadence, HP/i-frames (signals up)
  enemy.gd             seek + knockback + hit flash, died signal
  bullet.gd            projectile, body_entered -> take_damage
  gem.gd               magnet (130px) + collect
```

Design notes worth stealing: signals up / calls down (player and
enemies never reach into Main); pause via `get_tree().paused` with
Main+HUD on `process_mode = ALWAYS` so pause/restart input still works;
contact damage checked by distance in Main so i-frames cap swarm DPS
exactly like the logic core; every constant/formula mirrors
`../arena-survivor-phaser/logic.js`, which is unit-tested in Node and
simulated in `../balance-sim/` — retune both templates together.

## Honest status

**Boots headless on Godot 4.8 (v1.11 evidence), gameplay still not played** — `godot --headless --path . --quit-after 900` ran 900 frames, exit 0, 0 ERROR/SCRIPT ERROR/WARNING lines in the log; `--import` registered all 6 classes. Nobody has played it: input, HUD layout and feel are unverified. Before v1.11 the author environment had no Godot binary. `scripts/validate.mjs`
checks scene/script paths, GDScript structure, and constant parity
with the logic core; it cannot catch a typing slip or layout issue
that only the editor/engine would surface. First things to verify on
F5: no parser errors in the Output panel, HUD labels positioned
sensibly, enemies spawning from edges, pause (P) freezing enemies but
not the overlay, and R restarting into a fresh run. Please report
what breaks — that is the missing evidence rung.
