# Balance simulation — worked example with real numbers

```
node simulate.mjs            # print tables + sanity checks
node simulate.mjs --write    # also regenerate RESULTS.md
node simulate.mjs --check    # assertions only (CI-friendly)
```

Imports the arena, platformer, and tower-defense logic cores, so every
number is the shipped
number. Deterministic (seeded Monte-Carlo): if `RESULTS.md` changes in
review, balance really changed. Exits non-zero when a sanity bound
breaks — wire it next to the logic tests.

Sections: (1) DPS/TTK by level, (2) wave pressure ratio (incoming
enemy HP/min vs effective kill capacity, efficiency assumption stated),
(3) XP pacing / time-to-level, (4) loot tails at 1% with/without pity
(100k players), (5) meta-economy faucet vs sink, (6) platformer jump
metrics as level-design limits, (7) tower-defense wave curve, economy,
and four strategy bots executed against the real logic, (8) pacing
curves + handcrafted-level audit (phase/surge counts, breather-before-
spike, per-level gap widths vs safe jump limit), (9) agency audit,
(10) depth audit (elite uplift, sniper niche, shatter bound,
key/door pairs). How to read and
adjust each table is documented in the `game-balance` skill
("Worked simulation" section). Current headline numbers: pressure
0.47 → 1.21 across the 3-minute run, level 10 by the end, pity at 90
caps the 1% tail (worst 1187 → 90) at mean 99.9 → 59.5; platformer
safe ledge/gap ≤3 tiles; TD good build wins with 18 lives and 12%
gold leftover while no-upgrade (wave 13) / bad-placement (wave 3)
bots lose. §9 audits agency (greedy upgrade ceiling, dash/ability
uptime, spring height); §10 audits v1.7 depth (elite uplift 8.9%,
sniper niche, shatter bound) and §11 procedural audit (modifier
pairs, 600 generated levels, endless growth). 42 sanity assertions total.
