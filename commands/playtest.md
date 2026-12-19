---
description: Create a structured playtest plan and checklist for a feature, level, or build
argument-hint: [feature / level / build to test]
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
| Questions | 3-5 falsifiable, each mapped to observation/metric |
| Success thresholds | numeric, decided before the session |
| Briefing | minimal scripted wording, no hints |
| Telemetry | verified firing before real players arrive |

### Numbered checklist (execute in order; do not reorder or merge)

1. [ ] Write falsifiable questions + metrics
2. [ ] Define recruit profile, count with justification, exclusions
3. [ ] Write session script + intervention rules
4. [ ] Build timestamped observation sheet with watch-moments
5. [ ] List telemetry events + pre-flight verification
6. [ ] Write non-leading debrief questions
7. [ ] Set numeric pass/fail + consequence per failure
8. [ ] Define triage scoring, owner, deadline

### Anti-skip rules

1. State the filled defaults and every assumption up front; ask a
   question only when a required input has no safe default and guessing
   could lose data, spend currency, or copy protected design.
2. Check a box only with evidence: `file:line`, a computed number, a
   command/test output, or the produced artifact itself. "Done" with no
   evidence counts as unchecked.
3. `N/A` is allowed only for: A/B row only when traffic provably cannot support it (say the number needed). Every other unchecked box makes
   the result **INCOMPLETE** — say so in the first line.
4. **GATE:** Leading questions, thresholds invented after seeing results, or unverified telemetry = FAIL; plan not executable by one person = INCOMPLETE
5. End with a checklist status table (`Step | PASS/FAIL/N-A | Evidence`)
   plus an `Unverified:` line naming what never ran. If the gate fails,
   lead with FAIL/INCOMPLETE/BLOCKED and the next concrete fix; never
   call the work done, ready, or proven beyond the evidence.
6. Never substitute a summary for the artifact: code, tables, numbers,
   and file paths the checklist asks for must actually appear.

Create a structured playtest plan for: $ARGUMENTS

Produce a ready-to-run plan with:

1. **Questions to answer** — 3–5 falsifiable questions this test must
   resolve (comprehension, difficulty, fun, pacing), each mapped to an
   observation or metric.
2. **Who to recruit** — Audience profile, experience level, how many
   testers (justify: usability vs balance vs first-time experience),
   and who to exclude (team, friends, existing experts if testing FTUE).
3. **Session script** — Exact briefing wording (minimal, no hints),
   tasks/goals given to the player, think-aloud vs silent observation,
   session length, and when the facilitator may intervene.
4. **Observation sheet** — Timestamped note template: time, event,
   verbatim quote, severity. Include the specific moments to watch
   (first stuck point, first death/failure, first reward, quit point).
5. **Telemetry to verify** — Events that must fire during the test
   (funnel steps, attempts/successes, economy flows), how to confirm
   they are logging correctly before real players arrive.
6. **Debrief questions** — Specific, non-leading questions; no
   "did you like it?"
7. **Success criteria** — Numeric pass/fail thresholds decided in
   advance (e.g. "≥80% complete tutorial unaided in <3 min"), and what
   happens if each fails.
8. **Triage plan** — How findings get scored (frequency × severity ×
   fix cost), who owns decisions, and by when.

Follow the playtesting skill. Keep the plan executable by one person
with a laptop and a notebook.
