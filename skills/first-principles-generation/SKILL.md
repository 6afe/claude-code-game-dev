---
name: first-principles-generation
description: Build games, mechanics, and content from first principles instead of leaning on asset packs, templates, or premade kits — decompose a description into primitives, rules, and exposed parameters, then generate systems procedurally with seeded variation. Use when starting a game or mechanic from a description, when the user asks to create something original rather than assemble ready-made parts, or when translating vague feedback like "more fun", "juicier", "harder but fair", or "cozier" into concrete changes.
---

# First-Principles Game Generation

## Execution contract (medium-effort proof) — mandatory, read first

This workflow is built to survive **medium effort**: effort changes how
deep each step goes, never which steps exist. A shorter answer that
skips a step is a failed answer, not an efficient one.

### Default parameters (fill before starting; user values override)

| Parameter | Default |
|---|---|
| Seed | explicit, same seed = same content |
| Parameters | every dial named, ranged, defaulted, direction stated |
| Libraries | engine/infrastructure substrate only, gameplay hand-rolled |
| Iteration | inspect-refine against stated criteria |

### Numbered checklist (execute in order; do not reorder or merge)

1. [ ] Decompose into primitives
2. [ ] Generate from rules/math, not asset packs
3. [ ] Expose parameters + seed everything
4. [ ] Record library judgment decision
5. [ ] Translate vague feedback into parameter deltas
6. [ ] Run refinement loop with inspection
7. [ ] Sweep pitfalls

### Anti-skip rules

1. State the filled defaults and every assumption up front; ask a
   question only when a required input has no safe default and guessing
   could lose data, spend currency, or copy protected design.
2. Check a box only with evidence: `file:line`, a computed number, a
   command/test output, or the produced artifact itself. "Done" with no
   evidence counts as unchecked.
3. `N/A` is allowed only for: Library row only with zero external dependencies, stated. Every other unchecked box makes
   the result **INCOMPLETE** — say so in the first line.
4. **GATE:** Unseeded generation, asset-pack gameplay identity, or first output shipped uninspected = FAIL/INCOMPLETE
5. End with a checklist status table (`Step | PASS/FAIL/N-A | Evidence`)
   plus an `Unverified:` line naming what never ran. If the gate fails,
   lead with FAIL/INCOMPLETE/BLOCKED and the next concrete fix; never
   call the work done, ready, or proven beyond the evidence.
6. Never substitute a summary for the artifact: code, tables, numbers,
   and file paths the checklist asks for must actually appear.


The core philosophy: **know how to generate and build things, don't
depend on ready-made libraries, asset packs, templates, or premade
kits as a crutch.** Given a user's description, decompose it into
primitives, rules, and parameters, then build the system yourself —
procedurally where content repeats, parametrically where feel matters,
and always with the tuning knobs exposed so the user can steer it.

This is not "never use a library". It is "never let a library decide
what the game is". Engines, physics solvers, and rendering APIs are
substrate; mechanics, content, balance, and feel are yours to generate.

## When to use this skill

- "Make me a game where…" / "Build a mechanic that…" from a description
- The user wants something original, not a reskin of a template/kit
- No suitable asset pack exists, or licensing/style makes one wrong
- Feedback is vague: "more fun", "juicier", "harder but fair", "cozier",
  "floaty", "clunky", "empty", "too random"
- Content must scale (levels, enemies, items, quests) beyond hand-making

Pair with `procedural-content-generation` for generator algorithms,
`game-feel` for juice math, `game-balance` for curves/economies, and
the engine skills (`godot-development`, `unity-development`,
`phaser-development`) for idiomatic implementation.

## Step 1: Decompose the description into primitives

Never jump from description to code. First extract four layers:

1. **Fantasy / verb**: what the player *does* and feels. "A cozy game
   about restoring a lighthouse" → verbs: gather, repair, tend, watch.
2. **Primitives**: the smallest nouns the system manipulates — tiles,
   nodes, agents, resources, timers, projectiles, cards, rooms.
3. **Rules**: how primitives interact — movement, collision, spawning,
   damage, decay, growth, win/lose conditions, state transitions.
4. **Parameters**: every number a rule needs — speeds, rates, radii,
   probabilities, curves. If a number is buried in code, it is not yet
   a parameter; lift it out.

Worked decomposition — "a tower defense where towers are plants that
grow stronger but need watering":

| Layer | Content |
|---|---|
| Fantasy | Gardener-general; nurture vs. defend tension |
| Primitives | Grid cells, plant towers (species, growth stage, hydration), pests (path followers), water (resource), sun (income) |
| Rules | Plants attack in radius; damage scales with growth stage; hydration decays, at 0 the plant wilts (no attack); watering costs water + player time; pests follow path, eat plants on contact |
| Parameters | `growth_time`, `hydration_decay_per_sec`, `damage_by_stage[]`, `range_by_stage[]`, `water_cost`, `pest_speed`, `sun_per_second` |

If you cannot fill this table, ask one targeted question about the
missing layer — do not fill gaps with a template's defaults.

## Step 2: Generate, don't assemble

For each primitive type, decide how instances come to exist:

- **Hand-authored** when count is small and each is iconic (bosses,
  tutorial levels, hero characters).
- **Parametric** when instances differ by numbers (enemy variants from
  a stat block + behaviour flags; weapons from damage/rate/spread).
- **Procedural** when instances differ by structure (levels, dungeons,
  names, quests, loot) — see `procedural-content-generation`.
- **Composed** when variety comes from combining parts you generated:
  body + head + palette + behaviour, all from your own primitives
  (shapes, gradients, synthesized sounds), not a downloaded pack.

Generating your own art/audio primitives is usually enough to prototype
and often enough to ship a stylized game: vector shapes with palette
rules, layered gradients, noise-based textures, WebAudio/engine synth
blips with pitch envelopes. Style comes from consistent rules
(palette, proportions, timing), not asset count.

## Step 3: Expose parameters and seed everything

Two non-negotiables for generated systems:

1. **Every tuning value is named, grouped, and editable** — exported
   properties (Godot `@export`, Unity `[SerializeField]`/ScriptableObject,
   a `CONFIG` object in Phaser/JS). Name by intent: `coyote_time`,
   not `0.1` in three files.
2. **All randomness flows through one seeded RNG.** Same seed → same
   world. This makes bugs reproducible, lets players share seeds, and
   lets you A/B parameter changes on identical content.

```js
// Seeded RNG (mulberry32) — one instance threaded through generators.
// Never call Math.random() inside a generator.
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(1337);
const randRange = (min, max) => min + rng() * (max - min);
const pick = (arr) => arr[Math.floor(rng() * arr.length)];
```

```gdscript
# Godot: a dedicated RandomNumberGenerator, seeded once per run/level.
var rng := RandomNumberGenerator.new()

func _ready() -> void:
	rng.seed = hash(level_id)  # stable per level; or a user-shared seed

@export var enemy_speed: float = 120.0
@export var spawn_interval: float = 1.5
@export var aggression: float = 0.6  # 0..1, steers several behaviours
```

```csharp
// Unity: parameters on a ScriptableObject so designers tune without code.
[CreateAssetMenu(menuName = "Game/Tuning")]
public class Tuning : ScriptableObject {
    [Header("Movement")] public float moveSpeed = 6f;
    public float coyoteTime = 0.10f;
    [Header("Generation")] public int worldSeed = 1337;
    [Range(0f, 1f)] public float aggression = 0.6f;
}
// var rng = new System.Random(tuning.worldSeed); // seeded, not Random.value
```

Design parameters as **dials with direction**: each must have an
obvious "more of this = more X" meaning, a sane range, and one
master dial (`aggression`, `coziness`, `chaos`) that scales several
sub-parameters so the user can steer with one word.

## Step 4: When libraries/engines are appropriate vs hand-rolling

Use the engine/library for substrate; hand-roll the game.

| Use the platform | Hand-roll it yourself |
|---|---|
| Rendering, input, audio playback, windowing | Movement feel (accel curves, coyote time, buffering) |
| Physics solver (Godot Physics, Unity PhysX, Matter) when stacking/joints/ragdolls are the mechanic | Simple AABB/tile collision, custom gravity, knockback, projectiles |
| Pathfinding substrate (A* implementation, navmesh) | What agents *decide*: targeting, fleeing, flocking weights |
| Engine APIs: scenes, signals/events, pooling, save IO | Spawning logic, difficulty curves, loot/economy rules |
| Mature formats/codecs (JSON, PNG, OGG) | Content generation: levels, names, quests, items |

Rules of thumb:

- If the library **is** the mechanic's identity (a physics sandbox),
  use a real physics engine — hand-rolling a solver is months of pain.
- If a kit/template would dictate your game's structure, verbs, or
  look, reject it and build the primitive yourself; borrow *ideas*,
  not architecture.
- If hand-rolling is < ~200 lines and gives exact control of feel,
  hand-roll. Character controllers almost always qualify: engine
  physics characters feel like the engine, yours feels like your game.
- Every dependency must earn its place: what breaks if it disappears,
  is it maintained, does its licence fit, can you read its source?

## Step 5: Translate vague descriptions into parameter changes

Vague feedback is a direction, not a spec. Convert it into named
parameter/system changes, state your interpretation, and make the
change reversible (one dial, one commit-sized step).

| User says | Likely meaning | Concrete changes (pick 2–4, expose as dials) |
|---|---|---|
| "More fun" | Decisions/rewards too sparse or too slow | Shorten time-to-first-reward; add a verb or combo; raise feedback per action (see `game-feel`); increase meaningful choice frequency |
| "Juicier" | Feedback too weak/flat | Hit-stop 30–90ms, trauma shake, flash, particles, pitch-varied sound, ease-out-back on rewards |
| "Harder but fair" | Challenge from execution/decisions, not randomness or HP inflation | Faster/telegraphed enemies, tighter windows, clearer tells; keep damage numbers, add counterplay, remove unavoidable hits |
| "Cozier" | Low pressure, warmth, tending | Remove/soften timers and fail states, warm palette, slower decay rates, generous rewards, ambient audio, no punishment for idling |
| "Floaty" | Air control/gravity wrong | Raise gravity on fall (fall multiplier 1.5–2.5×), cut jump velocity on release (×0.5), raise ground friction, snap accel |
| "Clunky / unresponsive" | Latency between intent and effect | Input buffering 100–150ms, coyote time 80–120ms, remove anticipation delay from physics, instant accel |
| "Empty / boring world" | Density/variety of primitives too low | Raise spawn/decoration density, add landmarks, vary palettes/silhouettes, add ambient agents |
| "Too random" | Variance without agency | Seed + pity/guarantee systems, narrower distributions, telegraph outcomes, let player influence odds |
| "Too easy / too hard" | Curve mismatch, not one number | Adjust scaling curve slope, enemy composition mix, resource income — check median/p90 outcomes (see `game-balance`) |

Always report back in the user's language of intent *and* the dials:
"Made it cozier: removed the wilt timer penalty, hydration decay
0.8→0.35/s, warmer palette — `coziness` dial in Tuning controls all
three." That teaches the user the vocabulary to steer precisely.

## Step 6: The iterative refinement loop

Generated systems are never right first try; the loop is the method.

1. **Prototype the verb** in the smallest playable slice (one room, one
   enemy type, greybox primitives). No menus, no meta-progression.
2. **State playtest criteria before playing**: "Jump clears a 3-tile
   gap at full speed; a new player reaches the first reward in <60s;
   death feels like my fault." Falsifiable, per `playtesting`.
3. **Play / simulate**: run it, or simulate distributions headlessly
   for economies/loot. Observe, don't assume.
4. **Tune one dial at a time** (or one master dial), re-check criteria.
   Changing five numbers at once teaches you nothing.
5. **Lock, then widen**: once the core verb feels right, generate
   content breadth (more levels/enemies/items) from the same rules.
6. Repeat per system; keep a tuning log (parameter, old → new, why,
   observed effect) so changes are reversible and explainable.

```js
// A master dial scaling sub-parameters — one word from the user
// ("cozier") becomes one number, everything else derives from it.
const TUNING = {
  coziness: 0.7, // 0 = harsh survival, 1 = pure tending
  get hydrationDecay() { return 1.2 - 0.9 * this.coziness; }, // /s
  get wiltPenalty()    { return this.coziness > 0.5 ? 0 : 1; },
  get sunPerSecond()   { return 0.6 + 0.8 * this.coziness; },
};
```

## Pitfalls

- **Template gravity**: starting from a kit "to save time", then
  spending longer fighting its assumptions than building would take.
- **Buried magic numbers**: generation code full of literals nobody
  can tune; the user asks for "a bit harder" and you grep for `0.8`.
- **Unseeded randomness**: `Math.random()`/`randf()` scattered through
  generators — bugs unreproducible, seeds unshareable, tests flaky.
- **Generating breadth before the verb works**: 100 procedural levels
  of a jump that feels bad is 100 levels of bad.
- **Parameter explosion**: 80 dials, no master dials, no sane ranges —
  tuning becomes archaeology. Group, range, and document each.
- **Random ≠ varied**: uniform random content reads as noise; variety
  needs constraints, weights, and authored structure (see
  `procedural-content-generation`).
- **Hand-rolling substrate**: writing your own physics solver,
  renderer, or audio mixer when the engine's is battle-tested.
- **Silent interpretation**: acting on "more fun" without saying what
  you changed, so the user can't steer the next iteration.

## Checklist

- [ ] Description decomposed: fantasy/verb, primitives, rules, parameters
- [ ] Each primitive type assigned: hand-authored / parametric /
      procedural / composed — no asset-pack or template dependency
- [ ] All tuning values named, grouped, ranged, and editable in one place
- [ ] One seeded RNG threaded through all generation; seed is shareable
- [ ] Master dial(s) exist for the game's key feel axes
- [ ] Library/engine use justified per system (substrate vs identity)
- [ ] Vague feedback translated to named parameter changes, reported back
- [ ] Playtest criteria stated before tuning; one dial changed at a time
- [ ] Tuning log kept (parameter, old → new, reason, observed effect)
