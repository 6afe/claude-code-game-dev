---
name: playtesting
description: Plan and run structured playtests — test plans, telemetry event design, funnel and retention analysis, feedback triage, and A/B tests. Use when preparing a playtest, deciding what to measure, analyzing player drop-off, or prioritizing player feedback.
---

Read skills/game-balance/SKILL.md from this plugin first. Its 1.12.0 contract governs when older examples conflict. Simulation policies are diagnostic. Confirm fun, fairness and accessibility through playtesting.

# Playtesting & Player Insight

## Execution contract (medium-effort proof) — mandatory, read first

This workflow is built to survive **medium effort**: effort changes how
deep each step goes, never which steps exist. A shorter answer that
skips a step is a failed answer, not an efficient one.

### Default parameters (fill before starting; user values override)

| Parameter | Default |
|---|---|
| Questions | falsifiable, mapped to metrics before recruiting |
| Thresholds | numeric pass/fail pre-registered |
| Observation | timestamped, verbatim quotes, severity |
| Triage | frequency x severity x fix cost, owner + deadline |

### Numbered checklist (execute in order; do not reorder or merge)

1. [ ] Write questions + metrics
2. [ ] Set session protocol (briefing, tasks, intervention)
3. [ ] Design telemetry + verify firing
4. [ ] Plan funnel analysis
5. [ ] Triage findings with scores
6. [ ] Decide A/B only with traffic math
7. [ ] Sweep pitfalls

### Anti-skip rules

1. State the filled defaults and every assumption up front; ask a
   question only when a required input has no safe default and guessing
   could lose data, spend currency, or copy protected design.
2. Check a box only with evidence: `file:line`, a computed number, a
   command/test output, or the produced artifact itself. "Done" with no
   evidence counts as unchecked.
3. `N/A` is allowed only for: A/B only when traffic math proves it impossible, number stated. Every other unchecked box makes
   the result **INCOMPLETE** — say so in the first line.
4. **GATE:** Leading questions, post-hoc thresholds, or findings without triage owner = FAIL
5. End with a checklist status table (`Step | PASS/FAIL/N-A | Evidence`)
   plus an `Unverified:` line naming what never ran. If the gate fails,
   lead with FAIL/INCOMPLETE/BLOCKED and the next concrete fix; never
   call the work done, ready, or proven beyond the evidence.
6. Never substitute a summary for the artifact: code, tables, numbers,
   and file paths the checklist asks for must actually appear.


A playtest without a question is just watching people play. Decide what
you need to learn, instrument for it, observe behaviour (not opinions),
and triage ruthlessly. Five well-observed testers beat five hundred
survey responses.

## When to use this skill

- Preparing a playtest for a feature, level, or first-time experience
- Designing telemetry/analytics events
- Analyzing funnels: where players quit, stall, or never convert
- Triaging feedback, reviews, or community complaints into actions

## Start with questions, not sessions

Write 3–5 questions the test must answer, in falsifiable form:

- Weak: "Is the tutorial good?"
- Strong: "Can a new player complete the first quest without help in
  under 3 minutes? Where do they first get stuck?"
- Strong: "Do players understand that the red bar is stamina? What do
  they say it is when asked after 5 minutes?"

Each question maps to an observation or a metric. If a question maps to
neither, cut it or redesign the test.

## Session protocol

1. **Recruit the right players.** Target audience, not friends and not
   other developers on the team. For usability problems, 5 testers find
   ~85% of issues; for balance/economy, you need telemetry at scale.
2. **Brief minimally.** Give the goal ("play as you normally would"),
   not instructions. Every hint you give invalidates the thing you were
   testing. If they are truly stuck, note the time and what unblocked
   them — that *is* the finding.
3. **Think-aloud for usability, silent for experience.** Asking players
   to narrate changes how they play; use narration when testing
   comprehension, silence when testing feel/fun, and interview after.
4. **Record screen + face/voice** (with consent). Timestamped notes:
   time, event, verbatim quote. "Player confused" is useless;
   "0:04:12 — opened inventory 3 times looking for the quest item,
   said 'where did it go?'" is a fix waiting to happen.
5. **Debrief with specifics.** "What was the most frustrating moment?"
   "What did you think this icon meant?" "Would you play again
   tomorrow? Why?" Avoid "did you like it?" — politeness corrupts it.
6. **Watch behaviour over opinions.** Players who say "too easy" while
   dying repeatedly, or "I love the grind" while quitting at the grind,
   are telling you the truth with their hands.

## Telemetry design

Instrument before you need the data; you cannot retroactively log last
month's funnel. Minimum viable event set:

| Category | Events |
|---|---|
| Session | session_start, session_end (duration), first_session flag |
| Funnel | tutorial_step(n), level_start, level_complete, level_fail, quit_point |
| Economy | currency_earn(source, amount), currency_spend(sink, amount), balance_snapshot |
| Progression | level_up, unlock(item), quest_complete |
| Combat/core loop | attempt, success, death(cause, location), build/loadout used |
| Monetization | store_view, purchase_start, purchase_complete, offer_shown |

Rules:

- Every event: timestamp, player ID (pseudonymous), build version,
  platform. Version everything or trend lines become fiction.
- Log the *denominator*: attempts as well as successes, offers shown
  as well as purchases. Rates need both sides.
- Respect privacy: no PII in events, honour consent/opt-out, comply
  with platform and regional rules (GDPR, COPPA where applicable).
- Build the dashboard for the questions, not for vanity: D1/D7
  retention, tutorial completion funnel, median session length,
  level fail-rate by attempt, economy net flow per persona.

## Funnel analysis

- Plot completion per step; the biggest *relative* drop is your
  priority, not the step with the most complaints.
- Segment before concluding: new vs returning, platform, input type,
  acquisition source. Aggregates hide the broken segment.
- A step where players quit is often not where the problem is — it is
  where accumulated confusion finally exceeded patience. Look one or
  two steps earlier.
- Compare cohorts over time after changes; a fix that lifts tutorial
  completion 60%→75% but tanks D7 moved the problem, not solved it.

## Feedback triage

Score each issue: **frequency × severity × (1 / fix cost)**, then sanity
check against your design goals.

- **Blockers**: crashes, soft-locks, data loss, payment failures —
  fix immediately regardless of frequency.
- **Friction**: confusion, unfair-feeling deaths, UI dead ends —
  fix if frequent; these are silent churn.
- **Balance complaints**: verify with telemetry before acting; the
  loudest build complaint is often the most popular build, not the
  strongest.
- **Feature requests**: extract the underlying need ("I want to play
  with my friend" ≠ "add guilds"). Log, don't promise.
- Close the loop: patch notes that name fixed player-reported issues
  build more trust than any roadmap post.

## A/B testing (when you have the traffic)

- One variable, pre-registered primary metric, minimum detectable
  effect computed *before* running. Peeking and stopping early on a
  lucky spike is how teams ship noise.
- Guardrail metrics: retention and revenue can trade off; decide in
  advance which losses are unacceptable.
- No traffic? Use playtests and telemetry cohorts instead of fake
  statistical rigour on 40 players.

## Pitfalls

- Testing with the team, friends, or existing fans and generalizing.
- Helping stuck testers, then reporting the tutorial "works".
- Collecting feedback with no triage owner or decision date.
- Changing five things between tests and attributing the result.
- Shipping telemetry after launch and guessing at the funnel.

## Checklist

- [ ] 3–5 falsifiable questions written before recruiting
- [ ] Right audience; 5+ testers for usability, telemetry for balance
- [ ] Minimal briefing; stuck points timed and quoted verbatim
- [ ] Events instrumented with version/platform/denominators
- [ ] Funnel segmented; biggest relative drop identified
- [ ] Issues scored frequency × severity × cost; blockers first
- [ ] Findings turned into dated decisions with owners

## Telemetry you can audit (v1.10)

`Director.createTelemetry(cap)` is a bounded ring (drops counted,
never a memory leak) with `funnel(steps)` conversion and
`percentile(type, p)`. Pre-register funnel steps before the
session (start → level2 → win), report fromFirst rates with n,
and pair with replay checksums so a reported bug carries a
reproducible seed + divergence frame, not a vibe.
