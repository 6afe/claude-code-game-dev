---
name: unity-development
description: Build games with Unity and C# — ScriptableObject architecture, object pooling, event systems, and GC/performance optimization. Use when writing or reviewing Unity gameplay code, structuring a Unity project, fixing frame drops or GC spikes, or designing data-driven systems.
---

# Unity Development

## Execution contract (medium-effort proof) — mandatory, read first

This workflow is built to survive **medium effort**: effort changes how
deep each step goes, never which steps exist. A shorter answer that
skips a step is a failed answer, not an efficient one.

### Default parameters (fill before starting; user values override)

| Parameter | Default |
|---|---|
| Architecture | components communicate via events/interfaces, health does not know UI |
| Pooling | mandatory for churn objects |
| GC | no per-frame allocations/LINQ/closures in hot paths |
| Animation | no per-frame Animator.SetTrigger(string) |
| Saving | versioned envelope |

### Numbered checklist (execute in order; do not reorder or merge)

1. [ ] Set architecture boundaries
2. [ ] Implement object pooling
3. [ ] Apply GC/performance rules
4. [ ] Wire input intent layer
5. [ ] Build UI decoupled from gameplay
6. [ ] Wire saving
7. [ ] Sweep pitfalls
8. [ ] Complete checklist

### Anti-skip rules

1. State the filled defaults and every assumption up front; ask a
   question only when a required input has no safe default and guessing
   could lose data, spend currency, or copy protected design.
2. Check a box only with evidence: `file:line`, a computed number, a
   command/test output, or the produced artifact itself. "Done" with no
   evidence counts as unchecked.
3. `N/A` is allowed only for: Saving row only for provably session-only game, stated. Every other unchecked box makes
   the result **INCOMPLETE** — say so in the first line.
4. **GATE:** Per-frame allocations in hot paths, Instantiate/Destroy churn unpooled, or UI-coupled gameplay = FAIL
5. End with a checklist status table (`Step | PASS/FAIL/N-A | Evidence`)
   plus an `Unverified:` line naming what never ran. If the gate fails,
   lead with FAIL/INCOMPLETE/BLOCKED and the next concrete fix; never
   call the work done, ready, or proven beyond the evidence.
6. Never substitute a summary for the artifact: code, tables, numbers,
   and file paths the checklist asks for must actually appear.


Unity performance and maintainability problems are usually architecture
problems wearing a profiler costume: allocations in hot paths, singletons
reaching everywhere, and data hardcoded in MonoBehaviours. Fix the
architecture and most "optimization" becomes unnecessary.

## When to use this skill

- Writing/reviewing Unity C# gameplay systems
- Structuring projects: assemblies, ScriptableObjects, events
- Frame drops, GC spikes, draw-call or physics cost
- Pooling, spawning systems, save data design

## Architecture rules

1. **Data in ScriptableObjects.** Enemy stats, weapon definitions, wave
   configs, dialogue: ScriptableObject assets edited in the inspector.
   Runtime state (current HP) lives in components; definitions never
   mutate at runtime. If you must mutate, `Instantiate()` a copy.
2. **Events over direct references.** Systems communicate through C#
   events, UnityEvents (inspector wiring), or ScriptableObject event
   channels. A health component should not know the UI exists.
3. **One responsibility per component.** `PlayerMovement`,
   `PlayerHealth`, `PlayerAnimator` — composed on a GameObject, wired
   via serialized references. A 2,000-line `PlayerController` is a
   merge-conflict and testing nightmare.
4. **Assembly definitions** (`.asmdef`) per feature area. Compile times
   stay sane and dependencies stay honest: gameplay code cannot
   accidentally reference editor code.
5. **Serialize references, don't search.** Cache in `Awake`. `Find`,
   `FindObjectOfType`, and `GetComponent` in `Update` are banned;
   `Camera.main` in a loop is a classic hidden `Find`.

```csharp
[CreateAssetMenu(menuName = "Game/Enemy Definition")]
public class EnemyDefinition : ScriptableObject
{
    public int MaxHp = 30;
    public float Speed = 3.5f;
    public int Damage = 5;
    public GameObject Prefab;
    public LootEntry[] Loot;
}
```

## Object pooling

Anything spawned repeatedly — projectiles, particles, damage numbers,
enemies in waves — gets pooled. `Instantiate`/`Destroy` churn is the
top cause of GC spikes in shipped Unity games.

```csharp
public class Pool<T> where T : Component
{
    private readonly Queue<T> _idle = new();
    private readonly T _prefab;
    private readonly Transform _parent;

    public Pool(T prefab, Transform parent, int prewarm = 0)
    {
        _prefab = prefab; _parent = parent;
        for (int i = 0; i < prewarm; i++) Release(Create());
    }

    private T Create() => Object.Instantiate(_prefab, _parent);

    public T Get(Vector3 pos, Quaternion rot)
    {
        var item = _idle.Count > 0 ? _idle.Dequeue() : Create();
        item.transform.SetPositionAndRotation(pos, rot);
        item.gameObject.SetActive(true);
        return item;
    }

    public void Release(T item)
    {
        item.gameObject.SetActive(false);
        _idle.Enqueue(item);
    }
}
```

Reset pooled objects on `Get` (health, velocity, timers) — stale state
in reused objects is the pooling bug everyone ships once. Or use
Unity's built-in `ObjectPool<T>` (UnityEngine.Pool) with
`OnGet`/`OnRelease` callbacks.

## GC and performance

- **Zero allocations in hot paths.** No string concatenation, LINQ,
  `foreach` over interfaces, closures, or boxing in `Update`/physics
  callbacks. Use `StringBuilder` for HUD text, pre-allocated arrays,
  and `NonAlloc` physics APIs (`Physics.RaycastNonAlloc`).
- Profile with the Profiler + Memory Profiler on a **device build**,
  not the editor. Editor numbers lie in both directions.
- Physics: fixed timestep, simple colliders, layers matrix trimmed so
  things only collide with what they must. `Rigidbody` interpolation
  on for smooth rendering; never move rigidbodies via `transform`.
- Rendering: SRP Batcher / GPU instancing, shared materials (accessing
  `.material` clones it — use `.sharedMaterial` or MaterialPropertyBlock),
  texture atlases for UI/sprites, LODs and occlusion for 3D scenes.
- Animator: parameters hashed (`Animator.StringToHash`), avoid
  `Animator.SetTrigger(string)` per frame; for crowds use Playables or a
  simple state machine — per-agent Animator state machines are the
  default defect to remove.
- Coroutines allocate; for per-frame logic use `Update` with timers, or
  UniTask/async where the project already uses it. Never start a
  coroutine every frame.

## Input and movement

Use the Input System package with action maps; read input in `Update`,
apply physics movement in `FixedUpdate`. Buffer inputs (jump pressed
100ms before landing still counts) and add coyote time — see the
game-feel skill. CharacterController vs Rigidbody: controller for
precise platforming, rigidbody when physics interaction is the game.

## Saving

Plain serializable DTOs → JSON to `Application.persistentDataPath`.
Version the save (`"version": 1`), migrate on load, write atomically
(temp file + replace) so a crash mid-save cannot corrupt progress.
Never save ScriptableObject references by name without a stable ID
registry.

## UI

- Canvas splitting: static HUD and dynamic elements on separate
  canvases so one changing element does not rebuild everything.
- Avoid Layout Groups + ContentSizeFitter nesting on large lists;
  virtualize long lists (reuse item views).
- TextMeshPro over legacy Text; pre-size and reuse strings.

## Pitfalls

- Singleton `GameManager.Instance` referenced from everywhere —
  untestable and order-dependent. Prefer serialized references and
  events; if a singleton exists, keep it to genuinely global services.
- `Update` doing work that only needs to happen on change (polling
  health to update a bar). Push via events instead.
- Physics in `Update`, rendering logic in `FixedUpdate` — jitter.
- Forgetting `Time.timeScale` effects on `WaitForSeconds` and
  `deltaTime` in pause menus (use unscaled time where appropriate).
- Building only for the editor; IL2CPP/AOT issues (reflection,
  generics) surface late. Build to target early and often.

## Engine API currency

Verified against: Unity 2022 LTS → Unity 6 (6000.x) release notes as
known at authoring (2026-12-17). Docs lookup via Context7 was
unavailable this session (connect timeout), so re-verify names in the
Scripting API for the project's exact version. The shipped C# examples
are scanned by `scripts/validate.mjs` for the obsolete rows below; they
have never been compiled in a Unity editor.

| Old / wrong | Current | Since |
|---|---|---|
| `FindObjectOfType<T>()` | `FindFirstObjectByType<T>()` / `FindAnyObjectByType<T>()` (faster, unordered) | 2023.1 |
| `FindObjectsOfType<T>()` | `FindObjectsByType<T>(FindObjectsSortMode.None)` | 2023.1 |
| `Rigidbody.velocity` | `Rigidbody.linearVelocity` (`velocity` obsolete) | Unity 6 |
| `Rigidbody.drag` / `angularDrag` | `linearDamping` / `angularDamping` | Unity 6 |
| `Input.GetKey/GetAxis` (legacy Input Manager) | Input System package + action maps | 2019.x pkg; default in 6 |
| Hand-rolled pool queue | `UnityEngine.Pool.ObjectPool<T>` | 2021.1 |
| Coroutine for every async wait | `Awaitable` (`await Awaitable.NextFrameAsync()`) where C# async is acceptable | Unity 6 |
| URP `ScriptableRenderPass.Execute` | Render Graph `RecordRenderGraph` (Execute path only under Compatibility Mode) | Unity 6 |

Rules: name the Unity version up front and write only APIs it has;
Unity 6 obsoletion warnings are build-log evidence, so a project that
compiles with zero obsolete-API warnings is the proof, not this table.

## Checklist

- [ ] Definitions in ScriptableObjects; runtime state in components
- [ ] No Find/GetComponent/string building in hot paths
- [ ] Projectiles/particles/enemies pooled and reset on reuse
- [ ] Events decouple gameplay from UI/audio
- [ ] Profiler run on device build before/after changes
- [ ] Save format versioned and written atomically
- [ ] Assembly definitions keep compile times and deps sane

## Procedural VFX generation (any theme, drawn not assembled)

Pro-pack level without premade packs: decompose a reference into
primitives (motif, 2 allowed shapes, 1 banned, motion verb, palette
roles), draw textures by math (SDF/polar/stroke/noise generators — the
roblox-vfx plugin's `examples/generate_theme_textures.py` outputs
white+alpha PNGs Unity imports directly), then compose ParticleSystem
layers from a theme recipe. Worked example: `examples/unity-time-vfx/`
(time spells: pulsing clock, spinning hands, golden-spark shockwave,
warp, rewind, slow-mo).

- **Generate → preview → compare → iterate:** generator
  `--contact-sheet --preview`, judge the composite still against the
  reference's read, change one recipe parameter, regenerate; ≥2
  iterations for a new theme, logged. Never copy reference assets.
- **Clock/glyph drawing:** stroke-segment SDFs draw Roman numerals,
  runes, and line-art glyphs with no font; centre-pivot hand sprites
  rotate in code (quantised 6° steps + cubic settle = mechanism;
  smooth spin = fan). Tick-grid timing: beats on 125 ms multiples.
- **ParticleSystem layer recipe:** colour gradient core→rim→accent→deep
  (0/0.18/0.65/1), size curve 0.55→1→0.6, theme gravityModifier
  (golden filings 0.6, hanging slow-mo sparks 0.05), world simulation
  space, `maxParticles` = ledger amount + 8 hard cap. Ledger: clock
  58 live, pulse 64, warp 88, rewind 54, slow-mo 41 live.
- **Slow-mo correctness:** scale `Time.timeScale` and
  `Time.fixedDeltaTime` together; restore on every exit path including
  OnDisable; real-time UI/audio use unscaled time; multiplayer dilation
  is server-agreed or local presentation only.
- **Rewind:** snapshot history is presentation; the game/server owns
  authoritative position and moves the character via hook.
- **Warp distortion:** URP fullscreen/renderer feature or refraction
  sphere driven by the telegraph→sustain→collapse envelope; keep the
  signature glyph un-distorted. VFX Graph is the compute alternative
  with identical ledger numbers; ParticleSystem default for mobile.
- **Theme swap:** regenerate textures per theme, swap sprites/material
  textures + gradient + gravity + timing scale. Same topology, new
  identity.

## Seeded variety pattern (v1.9)

No Unity template ships yet (the time-VFX example is the Unity
reference), so apply the JS templates' pattern directly: modifiers as
a `ScriptableObject` table of multiplier pairs drawn from a seeded
`System.Random`, generated levels audited from their data alone
before instantiation, endless waves budget-driven with a count cap.
Audit every modifier pair's power/pressure ratio in an EditMode test
mirroring balance-sim §11 — seeded variety without a pair audit is a
seed lottery. Unverified in Unity until those tests run in-editor.

## Adaptive director mirror (v1.10)

`examples/unity-director/AdaptiveDirector.cs` mirrors
`shared/director.js` constants exactly (bounds [0.80, 1.25],
deadband, rate cap, countable adjustments). One dial only —
spawn interval OR enemy HP — or audit math stops meaning
anything. UNTESTED in-editor; see its README first-run checklist.
Show adaptation in HUD/settings: invisible difficulty reads as
rigging.
