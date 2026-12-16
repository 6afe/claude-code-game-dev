---
description: Audit a game codebase for performance problems and produce a prioritized fix plan
argument-hint: [engine: godot|unity|phaser] [optional path or symptom]
---

Run a game performance audit. Arguments: $ARGUMENTS

First detect the engine from the project files if not specified
(project.godot → Godot, Assets/ + .csproj → Unity, package.json with
phaser → Phaser). Then inspect the codebase — do not guess from the
symptom alone.

Audit these areas, citing concrete files/lines for every finding:

1. **Hot-path allocations** — Per-frame string building, LINQ/closures,
   object creation in update loops, physics queries without NonAlloc/
   reuse, GetComponent/Find/get_node in loops.
2. **Update discipline** — Work in per-frame callbacks that only needs
   to happen on change; polling instead of events; too many active
   updaters; missing sleep/disable for off-screen actors.
3. **Spawning** — Instantiate/Destroy (or instantiate/queue_free, or
   add/destroy) churn for projectiles, particles, enemies, UI items
   that should be pooled.
4. **Rendering** — Draw-call risks: unique materials, unbatched
   sprites, missing atlases, overdraw (full-screen transparencies),
   text objects updated per frame, layout rebuilds.
5. **Physics** — Collider complexity, layer matrix, tick rate,
   rigidbodies moved by transform, continuous collision where discrete
   would do.
6. **Assets** — Texture sizes/formats, audio formats, loading strategy
   (everything upfront vs streamed/packed), memory footprint risks.
7. **Platform risks** — Mobile/web specifics for the target: GC,
   shader compile hitches, audio unlock, resolution scaling.

Output:

- **Findings table**: severity (critical/high/medium/low), location,
  evidence, estimated impact, fix.
- **Top 5 fixes** in priority order with concrete code changes.
- **Profiling plan**: exactly what to measure, on what device/build,
  before and after — editor numbers do not count.
- **What is already fine**: patterns in the codebase that are correct
  and should be kept, so the audit is not pure criticism.

Apply the relevant engine skill (godot-development, unity-development,
or phaser-development) for engine-specific checks. Do not recommend
micro-optimizations without evidence they matter for this game.
