---
description: Analyze a loot table, economy, or progression curve with simulation-first balance checks
argument-hint: [loot table / economy description / file path]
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
| Simulation | Monte-Carlo >=10,000 runs, seeded, actually executed |
| Personas | casual/core/optimizer, median + p90/p99 reported |
| Horizon | faucet/sink net flow at 30 and 90 days |
| Changes | concrete values with simulated effect, never un-simulated advice |

### Numbered checklist (execute in order; do not reorder or merge)

1. [ ] State target experience + assumptions
2. [ ] Write and run the simulation, report distributions incl. worst plausible outcome
3. [ ] Table faucets/sinks per currency per persona
4. [ ] Audit fairness (free-vs-paid ratio, pity, power gap)
5. [ ] Rank problems with proving numbers
6. [ ] Recommend concrete values + simulated effect + telemetry + rollback criteria

### Anti-skip rules

1. State the filled defaults and every assumption up front; ask a
   question only when a required input has no safe default and guessing
   could lose data, spend currency, or copy protected design.
2. Check a box only with evidence: `file:line`, a computed number, a
   command/test output, or the produced artifact itself. "Done" with no
   evidence counts as unchecked.
3. `N/A` is allowed only for: Fairness paid rows only when nothing is purchasable (free progression audit still mandatory). Every other unchecked box makes
   the result **INCOMPLETE** — say so in the first line.
4. **GATE:** Recommendation without simulation/computation, averages without tails, or hidden pay-to-win = FAIL; simulation not run = INCOMPLETE, say what blocked it
5. End with a checklist status table (`Step | PASS/FAIL/N-A | Evidence`)
   plus an `Unverified:` line naming what never ran. If the gate fails,
   lead with FAIL/INCOMPLETE/BLOCKED and the next concrete fix; never
   call the work done, ready, or proven beyond the evidence.
6. Never substitute a summary for the artifact: code, tables, numbers,
   and file paths the checklist asks for must actually appear.

Analyze the game balance of: $ARGUMENTS

If the argument is a file path, read it first. If it is a description,
work from the numbers given and state any assumptions you must make.

Produce a balance report with these sections:

1. **Target experience check** — What outcome do these numbers produce
   for a casual, core, and optimizer player? State median and tail
   (p90/p99) time/effort to the key reward or milestone. If no target
   was specified, propose one and flag it as an assumption.
2. **Simulation** — Write and run a quick Monte-Carlo simulation
   (10k+ runs) of the core loop: drops, pulls, earnings, or XP pacing.
   Report distributions, not just averages, including the probability
   of the worst plausible outcome (e.g. no rare drop in 100 attempts).
3. **Faucets and sinks** — For each currency/resource, list sources and
   sinks, net flow per hour per persona, and inflation risk over
   30/90 days.
4. **Fairness audit** — Free-vs-paid time ratio for anything purchasable,
   pity/duplicate protection presence, power gap between new and
   veteran players. Call out pay-to-win risk plainly if present.
5. **Problems found** — Ranked by player impact, each with the numbers
   that prove it.
6. **Recommended changes** — Concrete new values (not "tune it down"),
   with the simulated effect of each change, plus what telemetry to
   watch after shipping and rollback criteria.

Follow the game-balance skill's workflow. Do not recommend changes you
have not simulated or computed.
