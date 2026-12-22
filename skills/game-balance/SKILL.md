---
name: game-balance
description: Design and audit game balance — economies, loot tables, drop rates, progression curves, difficulty scaling, pity systems, and monetization fairness. Use when tuning numbers, reviewing a loot/economy table, designing XP/level curves, or diagnosing grind, inflation, or pay-to-win complaints.
---

## Execution contract · 1.12.0

1. Define the one-minute loop, reward source, sink, losing state, recovery and run cap. Start with 30 server ticks/s, six immediate inputs and one additional input per eight ticks. Use session.cjs on a trusted host with authenticated actor identity. Accept intent only. Keep state behind snapshot copies. Never expose advance to clients.
2. Run node --test examples/tower-defense/session.test.mjs. Use the shipped logic for both strategies. Record 64 deterministic placement seeds, 14 waves, 9,000 ticks per wave maximum, one sale on wave three. Reconcile start + rewards + refunds − spending after each wave. Re-run the same seeds after changing one parameter.
3. Run node examples/balance-sim/simulate.mjs --check and node scripts/validate.mjs. Measure a real session at 30, 60 and 120 fps. Check input latency, currency recovery, death, restart and load. For different genres derive fresh pacing and cohort goals before changing gates.

Before handoff run `python scripts/evidence_gate.py --init run/evidence.json` in a fresh run directory. Replace the blanks with measured results, relative artifact filenames and SHA-256 digests. Set accepted only after the corresponding test and visual or listening review pass. Run `python scripts/evidence_gate.py run/evidence.json`. A missing row, pending value, changed file or failed review blocks release. This verifies evidence integrity only.

### Required evidence

| Check | Required result | Measured result | Artifact and run |
|---|---|---|---|
| Session boundary | authenticated player and server clock | pending | pending |
| Economy | zero ledger drift and replay differences | pending | pending |
| Difficulty | wave p05/p50/p95 and surviving seeds by policy | pending | pending |
| node --test examples/tower-defense/session.test.mjs | reject stale actions, invalid dt and injected gold drift | pending | pending |

Replace every pending cell. Blank, guessed, stale or unavailable evidence = STOP. Report the last measured failure and next repair. Keep predecessor runs. No release on a weighted average.


# Game Balance

## Execution contract (medium-effort proof) — mandatory, read first

This workflow is built to survive **medium effort**: effort changes how
deep each step goes, never which steps exist. A shorter answer that
skips a step is a failed answer, not an efficient one.

### Default parameters (fill before starting; user values override)

| Parameter | Default |
|---|---|
| Simulation | >=10k seeded runs before recommending values |
| Reporting | median/p90/p99 + worst plausible outcome |
| Pity | mandatory where paid RNG gates progress, odds disclosed |
| First session | several unlocks front-loaded |
| Level change | must change a decision, not only +2% |

### Numbered checklist (execute in order; do not reorder or merge)

1. [ ] State target experience per persona
2. [ ] Simulate core loop distributions
3. [ ] Table faucets/sinks + inflation horizon
4. [ ] Design loot/progression/economy curves with numbers
5. [ ] Audit fairness + pity
6. [ ] Complete checklist with telemetry + rollback criteria

### Anti-skip rules

1. State the filled defaults and every assumption up front; ask a
   question only when a required input has no safe default and guessing
   could lose data, spend currency, or copy protected design.
2. Check a box only with evidence: `file:line`, a computed number, a
   command/test output, or the produced artifact itself. "Done" with no
   evidence counts as unchecked.
3. `N/A` is allowed only for: Paid rows only when nothing is purchasable, stated. Every other unchecked box makes
   the result **INCOMPLETE** — say so in the first line.
4. **GATE:** Un-simulated recommendation, hidden odds, no pity on paid progress RNG, or pay-to-win gap unstated = FAIL
5. End with a checklist status table (`Step | PASS/FAIL/N-A | Evidence`)
   plus an `Unverified:` line naming what never ran. If the gate fails,
   lead with FAIL/INCOMPLETE/BLOCKED and the next concrete fix; never
   call the work done, ready, or proven beyond the evidence.
6. Never substitute a summary for the artifact: code, tables, numbers,
   and file paths the checklist asks for must actually appear.


Balance is not a spreadsheet you finish; it is a set of hypotheses about
player behaviour that you test with simulation first and telemetry second.
Never tune by gut feeling alone when a five-minute simulation can answer
the question.

## When to use this skill

- Designing or reviewing loot tables, drop rates, gacha/pull systems
- XP curves, level pacing, unlock schedules, difficulty scaling
- Currency faucets/sinks, shop pricing, crafting costs
- Diagnosing: "too grindy", "economy is inflated", "whales dominate",
  "everyone runs the same build", "players quit at level X"

## Core workflow

1. **State the target experience in numbers.** Before touching a table,
   write the intended outcome: "a free player earns the featured item in
   ~14 days of 30-minute sessions", "median time-to-level-20 is 6 hours",
   "a new player wins ~45% of matches in week one". If you cannot state
   the target, you cannot balance toward it.
2. **Model the loop.** List every faucet (source) and sink for each
   currency/resource. Compute net flow per hour for at least three
   personas: casual, core, and optimizer/whale. Optimizers find the best
   faucet within days; balance for them, not for the average.
3. **Simulate.** Monte-Carlo the system (10k+ runs) before shipping.
   Report distributions, not averages: median, p90, p99, worst case.
   Averages hide the unlucky player who opens 200 boxes with nothing.
4. **Check the tails.** Explicitly compute: probability of the worst
   plausible outcome, time for the unluckiest 1% to progress, and what a
   player who gets everything immediately does next (content exhaustion).
5. **Instrument, then tune.** Ship with telemetry events (see the
   playtesting skill), compare actuals to targets weekly, adjust one
   variable at a time, and record why in a balance changelog.

## Loot tables and drop rates

- Express rates as expected attempts: a 1% drop means a median of ~69
  attempts and 37% of players still empty-handed after 100 attempts
  (`P(no drop in n) = (1-p)^n`). Say this out loud before shipping it.
- Prefer **weighted tables with visible pity** over pure RNG for anything
  players care about: guarantee the rare outcome by attempt N, and
  ramp the rate after a soft-pity threshold (default +2% per pull
  after pull 60, hard guarantee at 80).
- Duplicate protection matters more than headline rates. A dupe that
  converts to useful currency at a fair rate feels 10x better than a
  dupe that is worthless.
- Never sell power that cannot be earned, and never make the earn rate
  so slow that "earnable" is a legal fiction. If a free player needs
  6 months for what money buys instantly, players will call it
  pay-to-win — because it is.
- Publish the odds in-game where required (and everywhere, ethically).
  Hidden rates plus paid pulls is a regulatory and trust landmine.

Quick simulation skeleton (adapt to the project language):

```js
function simulatePulls(rate, pityAt, runs = 100_000) {
  const attempts = [];
  for (let r = 0; r < runs; r++) {
    let n = 0;
    do { n++; } while (Math.random() >= rate && n < pityAt);
    attempts.push(n);
  }
  attempts.sort((a, b) => a - b);
  const q = (p) => attempts[Math.floor(p * runs)];
  return { median: q(0.5), p90: q(0.9), p99: q(0.99), max: attempts.at(-1) };
}
```

## Progression curves

- XP curves are usually polynomial: `xp(level) = base * level^exponent`
  with exponent 1.5–2.5. Check *time per level*, not XP per level: if
  XP income also grows, effective pacing may be flat when you wanted a
  ramp, or a wall when you wanted flat.
- Front-load rewards. The first session must contain several unlocks;
  spacing widens as commitment grows. A flat unlock cadence from minute
  one wastes your best retention tool.
- Every level must change a decision, not just a number. "+2% damage"
  twenty times is a spreadsheet, not progression. Alternate stat gains
  with new verbs, slots, or build choices.
- Cap the power gap between new and veteran players in any shared
  space (matchmaking brackets, normalized stats, catch-up mechanics),
  or new players become content for veterans and churn.

## Economy design

- Each currency needs a job: soft currency = moment-to-moment spending,
  hard currency = time skipping/cosmetics, materials = targeted goals.
  If two currencies do the same job, delete one.
- Sinks must scale with income. Flat repair costs against exponential
  income guarantee inflation; percentage-based or tier-based sinks
  (upgrades, prestige, cosmetics, housing) absorb late-game wealth.
- Watch the exchange rates between currencies and real money. Players
  will compute them; obfuscation reads as manipulation.
- Inflation test: simulate 90 days for each persona. If the optimizer
  ends with 100x the casual player's balance and nothing to buy, add
  sinks or diminishing returns on the best faucet — do not nerf the
  casual player's income to fix an optimizer problem.

## Difficulty scaling

- Scale decisions, not just HP. Enemies that only get tankier make
  fights longer, not harder. Add behaviours, combinations, and
  constraints as players gain tools.
- Rubber-banding must be invisible or framed as a feature. Players who
  detect hidden assistance feel cheated; players offered an explicit
  "assist mode" feel respected.
- Track success rate by attempt number. Healthy: first-attempt success
  40–70% for normal content, rising steeply by attempt 3. If attempt 5
  looks like attempt 1, the encounter is not teaching anything.

## Pitfalls

- Balancing around the loudest forum poster instead of telemetry.
- Tuning drop rates without computing the unlucky tail.
- Adding a new currency to fix a problem an existing sink would solve.
- Nerfing fun because it is efficient; buff alternatives instead, or
  make the efficient path the intended path and design around it.
- Shipping balance changes without a changelog entry and rollback plan.

## Checklist

- [ ] Target experience stated in numbers (median + tail)
- [ ] Faucets/sinks listed; net flow per persona computed
- [ ] Monte-Carlo simulation run; p50/p90/p99 reviewed
- [ ] Pity/duplicate protection decided explicitly
- [ ] Free-vs-paid time ratio computed and defensible
- [ ] Telemetry events defined before shipping
- [ ] Change recorded with rationale and rollback criteria

## Worked simulation: arena survivor (real numbers, re-runnable)

`examples/balance-sim/simulate.mjs` runs this analysis against the
shipped template constants and writes `RESULTS.md`. Steal the method:

1. **TTK table first.** Player DPS by level vs enemy HP at run start/end.
   Shipped values: level 1 DPS 54.5 (12 dmg / 0.22s), chaser 24 HP =
   2 shots = 0.44s pessimistic TTK; tank 110 HP = 2.20s, rising to
   209 HP / 3.96s at t=180 if fought at level 1 — but by then the
   player is ~level 10 (DPS 106.5, tank TTK 2.06s). Read: TTK stays in
   band because both sides scale; if either curve is retuned alone,
   this table is where it shows.
2. **Pressure ratio for waves.** Incoming enemy HP/min ÷ (effective
   player DPS × 60), with an explicit efficiency factor (75% of raw DPS
   for a human kiting; perfect auto-aim bot = 100% upper bound).
   Shipped curve: 0.47 (0s) → 0.56 (60s) → 0.87 (120s) → 1.21 (180s).
   Read: <0.6 breathing room, 0.6–1.0 tense but clearing, >1.0 falling
   behind. Design target was crossing 1.0 only in the final minute;
   the table proves it does. To adjust: spawn interval moves the whole
   curve, HP scale tilts the late game, type mix changes shape without
   changing totals much.
3. **Time-to-level, not XP-per-level.** Stepped model (kills/min ×
   XP/kill × 85% gem collection): level 2 at 10s, 5 at 60s, 10 at 180s.
   This caught a real bug: the first XP curve (8 + 7/level) ended runs
   at level 8 and starved late upgrades; 7 + 5/level lands at 10.
   Bot cross-check: the headless bot reached level 5 at 60s, matching
   the model — when model and bot disagree, believe the bot and fix
   the model's assumptions.
4. **Loot tails with pity placement.** 1% flat: median 69, mean 99.9,
   p99 461, worst in 100k players 1187; 36.6% get nothing in 100
   attempts. Hard pity at 90: median 70, mean 59.5, worst 90. Pity at
   50 would cut the mean to ~39 — that is not insurance, it is a 61%
   generosity increase. Place pity past the median, price it by the
   mean shift, and say the "nothing in N attempts" sentence out loud.
5. **Economy sanity checks as assertions.** Faucet 420 gold/run vs
   upgrade sink 300/540/972/1750/3150 (×1.8 tiers): first upgrade in
   0.71 runs (hook ≤ 2), full tree 16.0 runs ≈ 2.3 weeks at 1 run/day.
   The sim asserts these bounds and exits non-zero on violation, so a
   retune that breaks pacing fails CI instead of shipping quietly.

Reading/adjusting rules of thumb:

- Change one curve at a time; re-run the sim; the diff in `RESULTS.md`
  is your balance changelog.
- State assumptions in the sim header (efficiency, collection rate,
  persona). An unstated assumption is a future argument.
- Sanity-check bounds, not exact values: assertions like "opening
  pressure < 0.65" survive retunes; "pressure == 0.47" does not.
- If the sim says fine and playtesters say sponge/melt, your efficiency
  or collection assumption is wrong — measure it, don't argue.

## Worked simulation II: platformer + tower defense

The same sim (`examples/balance-sim/`, §6–7) covers the other templates:

6. **Jump metrics as level-design limits.** Platformer constants derive
   analytic limits: jump height 128px (4.0 tiles), air time 0.72s, max
   gap 5.86 tiles → safe design ledge ≤3 tiles, gap ≤3 tiles. Assert
   the bounds; a gravity retune that makes shipped levels impossible
   fails the sim, not the player. Measured in-simulation jump height is
   cross-checked against the analytic value in the logic tests.
7. **Strategy bots as balance evidence (tower defense).** Wave HP grows
   252 → 18,207 (1×→6.99× scale) while rewards grow only 1.56×, so
   upgrades/mazing must close the gap. Bots execute the real logic:
   sensible build + upgrades wins (18 lives, 12% gold leftover);
   same spots without upgrades loses at wave 13; towers far from the
   path lose at wave 3; arrows-only wins leakier (12 lives). That
   spread — not a single win — is the balance claim: decisions decide.
   The first tuning pass finished with 4,267 unspent gold (faucet ≫
   sink); rewards and upgrade costs were retuned until leftover was
   566. When a bot wins rich, your economy is broken even if it "feels
   generous". Bot policy caveat: bots build instantly mid-wave and
   never misclick, so treat bot margin as an upper bound on human ease.

## Worked simulation III: procedural bounds (v1.9, balance-sim §11)

Seeded variety is balance surface. Three audits, all re-runnable via
`node examples/balance-sim/simulate.mjs`:

- **Modifier pairs:** 8 trade-off modifiers, 28 pairs, power/pressure
  (damage×HP×speed vs enemyHP×enemySpeed/spawnInterval) must stay in
  0.55–1.6; shipped range 0.64–1.27. A pair outside the band is a
  seed lottery, not a build choice.
- **Generated levels:** 600 levels (200 seeds × 3 difficulties)
  audited from ASCII: max gap 3 tiles = safe limit, key<door<goal,
  checkpoint/star/spring present. 600/600 pass.
- **Endless TD:** total HP w15 18,207 → w16 21,560 (opens harder than
  the climax) → w20 breather dip → w30 ~3.1× w15; 5-wave growth
  1.56×/1.60× (< 2.2× gate); enemy count capped at 96 to wave 60.
  Endless must eventually win — the audit bounds the slope, it does
  not promise survival.

## Worked simulation IV: adaptive director bounds (v1.10, balance-sim §12)

Adaptation is balance surface with a fairness contract: bounded
[0.80, 1.25], deadbanded, rate-capped (0.012/s), visible
(adjustments counted, HUD/telemetry), opt-out-able. Audit it like
authored content: convergence table over performance 0→1
(0.80 → 0.80 → 1.00 → 1.22 → 1.25 after 180s), noise swing
(sinusoidal performance: 0.012 — EMA + deadband refuse to chase),
and the real logic core under a seeded bot (arena: 12 adjustments,
range inside bounds). Pity/comeback caps sit below one meaningful
purchase (TD grant ≤40g < 50g arrow tower) so help cannot become a
faucet. If your director can leave its band, players are right to
call it rigging.

## Loot tables: exact odds, pity, audit (v1.13.0)

Author drops with `examples/shared/loot.js`, not by feel:
weights give exact odds and expected value; pity is a hard
dry-streak cap whose long-run rate lift `audit()` measures
(99:1 table + pity 40 realises ~2.98% legendary, not the raw
1% — price the economy on the realised rate). Compare non-pity
rates against pity-adjusted share, never raw odds. Seeded RNG
makes any player's streak replayable for support/balance.
