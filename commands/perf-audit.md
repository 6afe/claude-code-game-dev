---
description: Audit a game codebase for performance problems and produce a prioritized fix plan
argument-hint: [engine: godot|unity|phaser] [optional path or symptom]
---

Read skills/game-balance/SKILL.md from this plugin first. Its 1.12.0 contract governs when older examples conflict. 

Session boundary must be established before implementation. Finish with the evidence table and actual file paths. Run node --test examples/tower-defense/session.test.mjs. STOP on missing results.

Simulation policies are diagnostic. Confirm fun, fairness and accessibility through playtesting.

## Execution contract (medium-effort proof) — mandatory, read first

This workflow is built to survive **medium effort**: effort changes how
deep each step goes, never which steps exist. A shorter answer that
skips a step is a failed answer, not an efficient one.

### Default parameters (fill before starting; user values override)

| Parameter | Default |
|---|---|
| Engine | detected from project files when unspecified (project.godot / Assets+.csproj / package.json+phaser) |
| Evidence | file:line per finding, no symptom-only guessing |
| Output | findings table + top 5 fixes + profiling plan + what-is-fine, all four |
| Micro-optimizations | only with evidence they matter |

### Numbered checklist (execute in order; do not reorder or merge)

1. [ ] Detect engine + inspect codebase structure
2. [ ] Audit hot-path allocations
3. [ ] Audit update discipline
4. [ ] Audit spawning/pooling
5. [ ] Audit rendering (draw calls, atlases, overdraw, layout)
6. [ ] Audit physics
7. [ ] Audit assets/memory
8. [ ] Audit platform risks
9. [ ] Emit findings table, top 5 concrete fixes, before/after profiling plan on device/build, and keep-list

### Anti-skip rules

1. State the filled defaults and every assumption up front; ask a
   question only when a required input has no safe default and guessing
   could lose data, spend currency, or copy protected design.
2. Check a box only with evidence: `file:line`, a computed number, a
   command/test output, or the produced artifact itself. "Done" with no
   evidence counts as unchecked.
3. `N/A` is allowed only for: An area only when provably absent (e.g. no physics), stated with the search. Every other unchecked box makes
   the result **INCOMPLETE** — say so in the first line.
4. **GATE:** Finding without file:line evidence, editor-only profiling plan, or an unaudited area = INCOMPLETE; recommending micro-opts without impact evidence = FAIL
5. End with a checklist status table (`Step | PASS/FAIL/N-A | Evidence`)
   plus an `Unverified:` line naming what never ran. If the gate fails,
   lead with FAIL/INCOMPLETE/BLOCKED and the next concrete fix; never
   call the work done, ready, or proven beyond the evidence.
6. Never substitute a summary for the artifact: code, tables, numbers,
   and file paths the checklist asks for must actually appear.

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
