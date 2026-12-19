---
description: Generate a game design document skeleton for a game concept
argument-hint: [game concept in a sentence or two]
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
| Questions | at most 3, only if concept unusable |
| otherwise defaults marked [ASSUMPTION] |  |
| Output | GDD.md, ask before overwriting |
| Numbers | starter values in progression/economy, never 'TBD' for core loop |
| Exit criteria | playable criterion per milestone |

### Numbered checklist (execute in order; do not reorder or merge)

1. [ ] Write high concept + differentiation
2. [ ] Define 30s/5min/session loops
3. [ ] Specify mechanics/systems interactions
4. [ ] Specify progression/economy with starter numbers
5. [ ] Plan content scope tiers
6. [ ] Set art/audio + UI/UX + onboarding
7. [ ] Set technical plan + risks
8. [ ] State monetization fairness guardrails or none
9. [ ] Set milestones with playable exits
10. [ ] List open questions/risks + 3 riskiest assumptions with cheapest prototype each

### Anti-skip rules

1. State the filled defaults and every assumption up front; ask a
   question only when a required input has no safe default and guessing
   could lose data, spend currency, or copy protected design.
2. Check a box only with evidence: `file:line`, a computed number, a
   command/test output, or the produced artifact itself. "Done" with no
   evidence counts as unchecked.
3. `N/A` is allowed only for: Monetization section only when the game provably has none (state 'none' + why). Every other unchecked box makes
   the result **INCOMPLETE** — say so in the first line.
4. **GATE:** Core loop without numbers, milestone without playable exit criterion, or monetization without free-player path = INCOMPLETE; overwriting GDD.md without asking = FAIL
5. End with a checklist status table (`Step | PASS/FAIL/N-A | Evidence`)
   plus an `Unverified:` line naming what never ran. If the gate fails,
   lead with FAIL/INCOMPLETE/BLOCKED and the next concrete fix; never
   call the work done, ready, or proven beyond the evidence.
6. Never substitute a summary for the artifact: code, tables, numbers,
   and file paths the checklist asks for must actually appear.

Create a game design document (GDD) skeleton for: $ARGUMENTS

Ask at most three clarifying questions only if the concept is too vague
to proceed; otherwise make reasonable choices, mark them as
`[ASSUMPTION]`, and keep moving. A GDD is a living document — produce a
useful first draft, not a novel.

Write the GDD to `GDD.md` in the current directory (ask before
overwriting an existing one) with these sections:

1. **High concept** — One sentence, genre, platform, target audience,
   comparable games and how this differs.
2. **Core loop** — The 30-second, 5-minute, and session-length loops.
   What the player does, why it is fun, what makes them do it again.
3. **Mechanics** — Player verbs, systems, win/lose conditions. For each
   system: purpose, rules, and how it interacts with the others.
4. **Progression & economy** — Currencies, faucets/sinks, unlock
   cadence, difficulty curve shape, with starter numbers.
5. **Content plan** — Levels/modes/items at launch vs later; scope
   tiers (must-have / should-have / cut list) with rough effort.
6. **Art & audio direction** — Style references, palette, readability
   rules, music/SFX approach.
7. **UI/UX** — Screen list, HUD elements, onboarding plan for the
   first five minutes.
8. **Technical plan** — Engine choice and why, architecture sketch,
   save system, platform constraints, biggest technical risks.
9. **Monetization** (if any) — Model, what is sold, fairness guardrails
   (nothing pay-to-win; state the free-player path explicitly).
10. **Milestones** — Prototype → vertical slice → alpha → beta →
    launch, each with a playable exit criterion.
11. **Open questions & risks** — Design unknowns to prototype first,
    ordered by how much they could invalidate the concept.

End with a short summary of the three riskiest assumptions and the
cheapest prototype that would test each.
