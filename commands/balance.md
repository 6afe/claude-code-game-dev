---
description: Analyze a loot table, economy, or progression curve with simulation-first balance checks
argument-hint: [loot table / economy description / file path]
---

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
