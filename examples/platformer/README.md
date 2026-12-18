# Platformer template

A complete three-level platformer campaign: run, jump (variable
height), stomp patrolling enemies, collect coins, hit checkpoints,
reach each goal. Pure-JS logic core + canvas renderer + shared
juice/audio/shell/save libraries. No build step, no dependencies.
Title screen with level select (unlocked levels), event-driven
tutorial, settings menu (O), pause, level-clear and graded victory
screens, procedural sound, hit-stop/shake/particles/flash on events,
v3 records save. Springs launch ~9 tiles; one optional ★ (+500) per
level for completionists. Every level has a **key/door** pair (locked
door is solid; the parser rejects a door with no key), levels 2-3 add
**hearts** (+1 HP, not consumed at full health) and sine-patrol
**flyers** guarding the air routes.

```
open index.html                                  # play (serve folder if file:// blocks scripts)
node --test logic.test.mjs                       # 24 headless logic tests
```

Controls: ←/→ or A/D move · Space/Z jump (hold = higher, ↓+jump drops
through one-way platforms) · P pause · O settings · R restart · Enter
start · title 1/2/3 select unlocked level.

## The movement model is the template

Every feel number is a named dial in `logic.js` `CONFIG`, tuned per the
`game-feel` skill's platformer table and proven by tests:

| Dial | Value | Why |
|---|---|---|
| Coyote time | 100ms | Jump pressed just after a ledge still fires |
| Input buffer | 120ms | Jump pressed just before landing fires on touchdown |
| Fall gravity | 1.8× rise | Kills the floaty jump; apex hang (0.55×) keeps air control |
| Jump cut | vy ×0.45 on release | Variable height without gravity hacks |
| Ground friction | stop in ~13px | No skating; air accel is lower for steering |
| Jump height | 128px = 4.0 tiles | `jumpMetrics()` derives design limits from constants |

`jumpMetrics()` is the level-design contract: safe ledge ≤3 tiles, safe
gap ≤3 tiles (physical max 5.86), air time 0.72s. The balance sim
(`../balance-sim/`, §6) checks these bounds so a retune that breaks
level geometry fails CI instead of playtest.

## Three handcrafted levels

1. **First Steps** (par 35s) — teaches move/jump/coin/stomp/checkpoint
   in order; one enemy, one gap, key/door before the goal.
2. **Coin Ridge** (par 50s) — two gaps, hazards, platform routes, first flyer + heart.
   (v1.3's ridge sat over the second pit and cut the jump short; the
   completion bot caught it and the level was rebuilt to safe limits.)
3. **The Gauntlet** (par 65s) — three gaps, four enemies, two checkpoints.

A scripted bot (probe tiles ahead, jump gaps/hazards/enemies) completes
the whole campaign with **0 deaths** in tests — traversability is
proven, though perfect-input bot time (~20s) is not a human par.
Goal on levels 1–2 → `level-complete` → `advanceLevel()` keeps
cumulative score/coins/deaths/time; final goal → victory + grade.

## Levels are ASCII

`#` solid · `=` one-way · `^` hazard · `o` coin · `C` checkpoint ·
`G` goal · `P` spawn · `E` enemy · `S` spring · `*` star · `K` key ·
`D` locked door · `H` heart · `F` flyer. A level is a string array you can
diff in git; the parser rejects missing/duplicate spawn/goal and
unknown characters instead of failing mysteriously at runtime.
Collision is axis-separated AABB vs tiles (move X, resolve, move Y,
resolve); enemies patrol and turn at walls *and* ledges.

## Honest status

Logic core tested headlessly (24 tests: feel model, springs/stars,
key/door/heart/flyer, activation culling, campaign bot, level-
complete flow incl. hearts surviving transitions). Canvas page smoke-executed against stubbed DOM
(`../renderer-smoke.test.mjs`), **not runtime-tested in a browser or
played by a human**. First runtime risks: `file://` script loading,
key-repeat edges, HUD glyphs (♥/★), synth sound quality. Progress, unlocks,
stars, and records save to localStorage slot 1; settings (incl.
difficulty = hearts, mute, high contrast) apply from the O menu.
Quality-gate score: **76/100**
playable prototype (was 74; balance 3.5 → 4 on v1.9 generated-level
evidence: 600 levels ASCII-audited, sampled seeds bot-completed).
Press G on title for a seeded generated level; R retries the same seed.
