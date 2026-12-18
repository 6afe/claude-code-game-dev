---
name: phaser-development
description: Build HTML5 games with Phaser 3 — scene architecture, Arcade/Matter physics, asset loading, tilemaps, and mobile web performance. Use when writing or reviewing Phaser games, structuring scenes, fixing physics or loading issues, or optimizing for mobile browsers.
---

# Phaser 3 Development

## Execution contract (medium-effort proof) — mandatory, read first

This workflow is built to survive **medium effort**: effort changes how
deep each step goes, never which steps exist. A shorter answer that
skips a step is a failed answer, not an efficient one.

### Default parameters (fill before starting; user values override)

| Parameter | Default |
|---|---|
| Pooling | mandatory for projectiles/particles/enemies/UI churn |
| Input | intent layer separate from gameplay |
| Assets | atlased + compressed to a stated VRAM/download budget |
| Mobile web | GC + shader-compile hitches budgeted |
| Saving | versioned envelope |

### Numbered checklist (execute in order; do not reorder or merge)

1. [ ] Set scene architecture
2. [ ] Load assets under budget
3. [ ] Choose Arcade vs Matter with reason
4. [ ] Pool spawned objects
5. [ ] Separate input intent from gameplay
6. [ ] Apply mobile-web performance rules
7. [ ] Wire saving

### Anti-skip rules

1. State the filled defaults and every assumption up front; ask a
   question only when a required input has no safe default and guessing
   could lose data, spend currency, or copy protected design.
2. Check a box only with evidence: `file:line`, a computed number, a
   command/test output, or the produced artifact itself. "Done" with no
   evidence counts as unchecked.
3. `N/A` is allowed only for: Physics-choice row only for a provably physics-free game, stated. Every other unchecked box makes
   the result **INCOMPLETE** — say so in the first line.
4. **GATE:** Unpooled per-second churn, gameplay reading raw keys, or assets over stated budget = FAIL; budget unstated = INCOMPLETE
5. End with a checklist status table (`Step | PASS/FAIL/N-A | Evidence`)
   plus an `Unverified:` line naming what never ran. If the gate fails,
   lead with FAIL/INCOMPLETE/BLOCKED and the next concrete fix; never
   call the work done, ready, or proven beyond the evidence.
6. Never substitute a summary for the artifact: code, tables, numbers,
   and file paths the checklist asks for must actually appear.


Phaser games live or die on three things: scene organization, asset
loading strategy, and mobile performance discipline. The framework gives
you everything; your job is to not load it all at once or update it all
every frame.

## When to use this skill

- Structuring a Phaser 3 game (scenes, registry, events)
- Arcade vs Matter physics decisions, tilemaps, animations
- Loading screens, texture atlases, audio unlock on mobile
- Performance on low-end Android / Safari

## Scene architecture

Split by responsibility, run HUD in parallel:

```
BootScene      -> minimal assets, loading bar
PreloadScene   -> atlases/audio for the game (or per-level packs)
MenuScene      -> title, settings
GameScene      -> gameplay
UIScene        -> HUD, launched in parallel over GameScene
PauseScene     -> overlay, pauses GameScene
```

- Communicate between scenes with the registry (`this.registry.set`)
  for shared state and a global event emitter for notifications.
  Direct scene references (`this.scene.get('GameScene').player`) create
  coupling that breaks the moment scenes restart.
- Restarting a scene does not reset class fields automatically if you
  stored state on the scene instance — initialize in `init()`/`create()`,
  every time.
- `this.scene.launch('UIScene')` for overlays; `pause`/`resume`/`sleep`
  deliberately. Know which scenes are awake at any moment.

```js
class GameScene extends Phaser.Scene {
  constructor() { super('GameScene'); }

  create() {
    this.events.on('shutdown', this.shutdown, this);
    this.scene.launch('UIScene');
    this.player = this.physics.add.sprite(100, 100, 'atlas', 'player/idle');
  }

  shutdown() {
    this.scene.stop('UIScene');
    // remove timers/tweens/listeners created outside Phaser's systems
  }
}
```

## Asset loading

- **Texture atlases, always.** Individual images mean individual draw
  calls and slow loads. Pack sprites with TexturePacker/free-tex-packer
  into atlases; reference frames by name.
- Load per-level or per-mode asset packs instead of everything upfront;
  show a real progress bar (`this.load.on('progress')`) — perceived
  loading time is a retention metric on web.
- Audio: provide `.ogg` + `.mp3` fallbacks; audio context unlocks on
  first user gesture — design the title screen tap to be that gesture.
  Use audio sprites for SFX to cut requests.
- Cache busting: version asset URLs in production builds so updates
  actually reach players behind CDNs.

```js
preload() {
  const bar = this.add.rectangle(0, 0, 0, 8, 0xffffff).setOrigin(0);
  this.load.on('progress', (v) => { bar.width = this.scale.width * v; });
  this.load.atlas('atlas', 'assets/atlas.png', 'assets/atlas.json');
  this.load.audio('jump', ['assets/jump.ogg', 'assets/jump.mp3']);
}
```

## Physics: Arcade vs Matter

- **Arcade** (default): AABB/circle bodies, fast, predictable. Right
  for platformers, top-down, shmups — 90% of 2D games.
- **Matter**: rotation, stacking, constraints, realistic collision.
  Right when physics *is* the mechanic. Costs more CPU and tuning time.
- Arcade specifics: set `body.setSize`/`setOffset` to match the sprite's
  feet, not the whole frame; use `collide` for solid, `overlap` for
  triggers; groups with `runChildUpdate` only when children need it.
- Tilemaps: `setCollisionByProperty({ collides: true })` or exclusion
  lists; convert static layers to physics bodies once, not per tile
  objects. For large maps, cull or use chunked layers.

```js
this.physics.world.setBounds(0, 0, map.widthInPixels, map.heightInPixels);
const ground = map.createLayer('Ground', tileset);
ground.setCollisionByProperty({ collides: true });
this.physics.add.collider(this.player, ground);
this.cameras.main.startFollow(this.player, true, 0.1, 0.1);
```

## Game objects and pooling

- Groups as pools: `group.get(x, y)` with `maxSize`, kill-and-hide on
  despawn (`disableBody(true, true)`), revive on reuse. Bullets,
  particles, enemies, damage numbers.
- Particles: `this.add.particles` with emitters you start/stop, not
  new emitter per explosion.
- Text objects are expensive to update; bitmap fonts for HUD numbers
  that change every frame, regular Text for static labels.
- Avoid creating/destroying objects in `update()`; pre-allocate vectors
  (`Phaser.Math.Vector2` reuse) in hot code.

## Input

- Pointer + keyboard + gamepad through one input abstraction that
  outputs intent ("move left", "jump pressed") — gameplay code must
  not care which device produced it.
- Virtual joystick/buttons for mobile with generous hit areas; test
  with thumbs, not a mouse.
- Buffer jump/action inputs and add coyote time (see game-feel skill).

## Mobile web performance

- Scale manager: `Phaser.Scale.FIT` with `autoCenter`, design at a
  fixed internal resolution, and test aspect ratios from 4:3 to 21:9.
- Cap FPS expectations: design for 60, degrade gracefully at 30.
  Use delta-time-based movement everywhere (`update(time, delta)`),
  never per-frame constants.
- Texture size discipline: 2048px atlases max for broad device support;
  compress every atlas to the stated format/budget; watch total VRAM,
  not just download size. An uncompressed atlas needs a written reason.
- Reduce overdraw: full-screen transparent layers and giant particle
  counts murder mobile GPUs. Profile with the browser's performance
  tools on a real low-end device, not your desktop.
- `powerPreference: 'high-performance'`, `antialias` off for pixel art
  (`pixelArt: true`), `roundPixels` where appropriate.

## Saving and state

`localStorage` for settings/progress (versioned JSON), with try/catch —
private browsing and quota errors are real. Never trust stored values;
validate and clamp on load.

## Pitfalls

- Loading everything in BootScene: 30-second white screen, players gone.
- Scene state leaking across restarts (timers, listeners, registry).
- Physics bodies sized to sprite frames instead of gameplay shapes.
- `setInterval`/raw `requestAnimationFrame` instead of Phaser timers
  and tweens — they ignore pause and scene shutdown.
- Testing only on desktop Chrome; Safari and low-end Android are where
  web games go to die.

## Checklist

- [ ] Scenes split by responsibility; HUD parallel; clean shutdown
- [ ] Atlases + per-level packs; real loading progress
- [ ] Arcade unless Matter is the mechanic; bodies sized deliberately
- [ ] Pools for bullets/particles/enemies; no allocs in update
- [ ] Delta-time movement; input abstraction incl. touch
- [ ] Tested on low-end Android + Safari, multiple aspect ratios
- [ ] Versioned localStorage saves with validation

## Worked template

`examples/arena-survivor-phaser/` is a complete playable game built
the way this skill prescribes, with one deliberate twist: all rules
live in a pure-JS `logic.js` (no Phaser imports) that is unit-tested
headlessly in Node, and the Phaser scene only renders state and
forwards input. Steal that split for any game whose rules matter
more than its sprites.

## Seeded modifier runs in the template (v1.9)

`examples/arena-survivor-phaser/`: press M on title/end screens for a
seeded modifier run — logic draws two trade-off modifiers from the
seed, HUD names them, summary records them, R restarts with modifiers
kept. The pattern to copy: modifiers live in the pure logic core
(multipliers applied at create/spawn), the Phaser scene only displays
labels. Never implement run rules in the scene; that is what keeps
the headless tests and balance sim authoritative.

## Adaptive director wiring (v1.10)

Arena template: D on title/end toggles a director run
(`createGame({director:true})`, logic-core sampled every 5s from
HP/kill-rate/crowding, spawn interval divided by the bounded
multiplier, `director-adjust` events for HUD/banner). Default
off — authored pacing remains the balance claim; director runs
are the opt-in variant, audited in balance-sim §12.
