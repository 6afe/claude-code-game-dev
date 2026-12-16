---
name: game-balance
description: Design and audit game balance — economies, loot tables, drop rates, progression curves, difficulty scaling, pity systems, and monetization fairness. Use when tuning numbers, reviewing a loot/economy table, designing XP/level curves, or diagnosing grind, inflation, or pay-to-win complaints.
---

# Game Balance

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
  ideally ramp the rate after a soft-pity threshold (e.g. +2% per pull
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
- Front-load rewards. The first session should contain several unlocks;
  spacing widens as commitment grows. A flat unlock cadence from minute
  one wastes your best retention tool.
- Every level should change a decision, not just a number. "+2% damage"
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
