# 1.12.0 · Isolated project copy

See CHANGES.md for changed files, reasons, executed checks and remaining engine verification.

# Changes by other AI (Sonnet 5.5 session, 2026-12-17) — for Muse's review

Version 1.10.0 -> 1.11.0. Nothing published/uploaded. Folder: this plugin only.

| File | Change | Why | Evidence |
|---|---|---|---|
| scripts/gdcheck.mjs (new) | engine-free Godot 4 static checker | Godot template never ran in-engine; text-provable faults were only partly checked | clean on template; see tests |
| scripts/gdcheck.test.mjs (new) | 12 fault-injection tests | prove the checker catches faults, not just passes | `node --test`: pass 12 fail 0 |
| scripts/validate.mjs | wires gdcheck + tests, C# obsolete-API scan, skill-section check | keep it enforced | validator all green |
| skills/godot-development/SKILL.md | + Engine API currency table; MultiMeshInstance2D/3D fix | outdated/wrong names | Verified-against line; Context7 unavailable |
| skills/unity-development/SKILL.md | + Engine API currency table (Unity 6) | FindObjectOfType/velocity/drag etc. obsolete | same |
| .claude-plugin/plugin.json, marketplace.json | 1.10.0 -> 1.11.0 | release | validator manifests agree |
| README.md, CHANGELOG.md | version + entry | release | - |

Godot 4.8 installed via winget with Mohammed's OK ("نصّبه"). Headless proof on
examples/arena-survivor-godot: `--import --quit` clean (6 classes registered);
`--headless --quit-after 900` -> exit 0, 0 matches of ERROR|SCRIPT ERROR|WARNING.
Added scripts/*.gd.uid (Godot 4.4+ sidecars); removed .godot cache.
Not done: gameplay never played; Unity untouched in-engine.
API tables not cross-checked against live docs (Context7 timed out).

Validator run (exit 0):
```
✓ godot static check clean (scenes, paths, $nodes, layers, Godot-3 leftovers)
✓ gdcheck fault-injection tests pass (12)
✓ C# examples free of obsolete Unity APIs
✓ v1.11 engine API-currency sections present
All checks passed (10 skills).
```
