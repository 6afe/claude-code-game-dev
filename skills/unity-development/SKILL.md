---
name: unity-development
description: Build games with Unity and C# — ScriptableObject architecture, object pooling, event systems, and GC/performance optimization. Use when writing or reviewing Unity gameplay code, structuring a Unity project, fixing frame drops or GC spikes, or designing data-driven systems.
---

# Unity Development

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
  `Animator.SetTrigger(string)` per frame; consider Playables or simple
  state machines for crowds.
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

## Checklist

- [ ] Definitions in ScriptableObjects; runtime state in components
- [ ] No Find/GetComponent/string building in hot paths
- [ ] Projectiles/particles/enemies pooled and reset on reuse
- [ ] Events decouple gameplay from UI/audio
- [ ] Profiler run on device build before/after changes
- [ ] Save format versioned and written atomically
- [ ] Assembly definitions keep compile times and deps sane
