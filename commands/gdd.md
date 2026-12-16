---
description: Generate a game design document skeleton for a game concept
argument-hint: [game concept in a sentence or two]
---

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
