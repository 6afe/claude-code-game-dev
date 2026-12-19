---
name: save-and-settings
description: Design save systems and settings that never crash the boot or wipe progress — versioned envelopes, migration chains, corruption handling, autosave throttling, cloud conflicts, and validated accessibility/language settings. Use when implementing saves, checkpoints, settings menus, or migrating player data between versions.
---

Read skills/game-balance/SKILL.md from this plugin first. Its 1.12.0 contract governs when older examples conflict. Simulation policies are diagnostic. Confirm fun, fairness and accessibility through playtesting.

# Save Systems & Settings

## Execution contract (medium-effort proof) — mandatory, read first

This workflow is built to survive **medium effort**: effort changes how
deep each step goes, never which steps exist. A shorter answer that
skips a step is a failed answer, not an efficient one.

### Default parameters (fill before starting; user values override)

| Parameter | Default |
|---|---|
| Envelope | version + checksum + payload, always |
| Load | never throws, corrupt save falls back safely |
| Migrations | chain of steps, never edit old migration |
| Settings | untrusted input, validated/clamped |
| Autosave | no frame hitch, atomic write |

### Numbered checklist (execute in order; do not reorder or merge)

1. [ ] Implement envelope + checksum
2. [ ] Implement never-throw load + fallback
3. [ ] Build migration chain + old-save tests
4. [ ] Validate/clamp settings
5. [ ] Wire autosave atomically
6. [ ] Handle slots/export/cloud per scope
7. [ ] Apply engine notes
8. [ ] Complete checklist

### Anti-skip rules

1. State the filled defaults and every assumption up front; ask a
   question only when a required input has no safe default and guessing
   could lose data, spend currency, or copy protected design.
2. Check a box only with evidence: `file:line`, a computed number, a
   command/test output, or the produced artifact itself. "Done" with no
   evidence counts as unchecked.
3. `N/A` is allowed only for: Cloud/export rows only when provably out of scope, stated. Every other unchecked box makes
   the result **INCOMPLETE** — say so in the first line.
4. **GATE:** Load that throws, migration edited in place, unvalidated settings, or non-atomic write = FAIL
5. End with a checklist status table (`Step | PASS/FAIL/N-A | Evidence`)
   plus an `Unverified:` line naming what never ran. If the gate fails,
   lead with FAIL/INCOMPLETE/BLOCKED and the next concrete fix; never
   call the work done, ready, or proven beyond the evidence.
6. Never substitute a summary for the artifact: code, tables, numbers,
   and file paths the checklist asks for must actually appear.


A save system has one job: the player's progress survives your patches,
their crashes, and their curiosity. Most save bugs are not exotic —
they are a JSON parse throwing on boot, a schema change wiping a
profile, or settings values reaching the game unclamped. This skill is
the checklist that prevents all three. Runnable reference:
`examples/shared/save-settings.js` (17 headless tests).

## The envelope: version + checksum + payload

Never store a bare payload. Store:

```json
{ "version": 3, "savedAt": 1735689600000, "checksum": "9f3ac21e", "payload": { } }
```

- **Version** lets you migrate instead of wipe (below).
- **Checksum** (FNV-1a is fine) detects truncation/tampering/corruption
  before you trust the data. It is **not** encryption and **not**
  anti-cheat — never claim otherwise to players or stakeholders.
- **savedAt** powers slot menus ("Level 12 · 2h ago") and cloud
  conflict resolution.

## Loading never throws

The #1 save failure mode is crashing on boot because of bad data.
Loading returns a result, never an exception:

| Situation | Result | Game response |
|---|---|---|
| No save | `{ok:false, error:"empty"}` | New game flow |
| Truncated/corrupt JSON | `corrupt-json` | Offer fresh start; keep the bad file for support |
| Checksum mismatch | `checksum-mismatch` | Same; do not silently "repair" progress |
| Save from a newer build | `newer-version` | Refuse — an old build must not mangle a newer save |
| Storage read failure | `storage-read-failed` | Retry once, then fresh start with warning |

Distinguish **programmer errors** (slot 9 of 3 — throw, fix the code)
from **environment errors** (quota full, disk error — return, inform
the player). Conflating them hides bugs or crashes on full disks.

## Migrations: a chain, never an edit

```js
const MIGRATIONS = {
  1: (p) => ({ profile: {name: p.name ?? "Player"},
               progress: {level: p.level ?? 1, gold: p.gold ?? 0},
               settings: validateSettings(p.settings), playtimeSec: 0 }),
  // 2: (p) => ... when v3 ships
};
```

Rules: one step per version bump; never edit an old step (players in
the wild still hold that version); every field gets a default, because
old payloads are untrusted input; test migration with a fixture of
each historical version. Re-validate settings *inside* migrated saves
too — a v1 save with `masterVolume: 42` must not reach the audio mixer.

## Settings are untrusted input

Validate and clamp on the way in **and** out; drop unknown keys:

- Volumes, shake, flash: clamp 0–1. Non-numbers fall back to defaults.
- Enums (difficulty, quality): whitelist, else default.
- Booleans: only literal `true` enables (a stored `"false"` string is
  truthy — a classic settings bug).
- Language: validate the tag shape; know your RTL set (`ar`, `he`,
  `fa`, `ur`) and flip layout, not just strings. Arabic text also
  needs shaping/bidi handling in the renderer — storing `"ar"` is the
  easy 5%.
- Corrupt settings → defaults, silently. Settings must never block boot.

Accessibility settings (shake intensity, flash intensity,
reduce-motion) are settings like any other: persisted, clamped, and
actually wired into the feedback systems — see `game-feel` and
`examples/shared/juice.js` `feedbackFor`, where flash alpha is
hard-capped regardless of settings.

## When to save: autosave without hitches

- Save on **meaningful boundaries**: checkpoint, level end, purchase,
  pause, quit. Not per coin, not per frame.
- **Throttle**: mark dirty on change, write at most every ~10s, force
  `flush()` on pause/quit/checkpoint. Bounds progress loss to the
  interval without I/O hitches in the hot loop.
- **Atomicity**: where the platform allows, write to a temp key/file
  then swap, so a crash mid-write leaves the previous save intact.
  At minimum, keep the previous envelope as a `.bak` slot.
- Saving must not block gameplay: serialize small payloads
  synchronously, large ones off the frame path.

## Slots, export, cloud

- **3 slots** is the genre default; list summaries (level, savedAt)
  without loading full payloads into the menu.
- **Export/import** (backup string/file) must validate fully *before*
  overwriting a slot; a failed import keeps the old save.
- **Cloud sync conflicts**: last-write-wins by `savedAt` loses
  progress silently. Prefer: if both sides changed since last sync,
  keep both (cloud copy becomes a backup slot) and let the player
  pick. Never merge progress fields automatically.
- Never store secrets, tokens, or PII in a save payload. Saves get
  shared, uploaded, and pasted into bug reports.

## Engine notes

- **Web/Phaser**: `localStorage` is synchronous and ~5MB — fine for
  envelopes, not for replays/screenshots (IndexedDB then). Wrap quota
  errors; private-mode browsers throw on write.
- **Godot**: `user://` + `FileAccess`; store JSON text, not binary
  Variants, so saves survive engine upgrades and are debuggable.
- **Unity**: `Application.persistentDataPath` + JSON; `PlayerPrefs`
  is for settings-sized data only, never progress — it has no
  versioning, no checksum, and platform-specific quirks.

## Checklist

- [ ] Envelope has version, savedAt, checksum
- [ ] Load path returns errors; boot survives corrupt/missing/newer saves
- [ ] Migration fixture test per historical version
- [ ] Settings clamped/whitelisted both directions; corrupt → defaults
- [ ] Autosave throttled + flush on pause/quit; write is atomic or backed up
- [ ] Export validates before overwrite; cloud conflict keeps both copies
- [ ] No secrets/PII in payload; checksum not marketed as anti-cheat
