# Tower defense template

A complete 15-wave tower defense: build arrow/cannon/frost/sniper towers,
maze the path, upgrade, set targeting modes, drop a meteor or frost
nova when a wave breaks through, survive authored waves. Frost +
cannon is a build: **shatter** deals +50% splash to slowed enemies.
Pure-JS logic core + canvas renderer + shared juice/audio/shell/save
libraries. No build step, no dependencies. Title screen, tutorial
(build → wave → upgrade), wave preview with tips, settings menu (O),
pause, graded victory/game-over screens, procedural sound.

```
open index.html                                  # play (serve folder if file:// blocks scripts)
node --test logic.test.mjs                       # 21 headless logic tests (incl. strategy bots)
```

Controls: 1/2/3/4 choose tower (4 = sniper) · click cell to build · click tower to
select, U upgrade (HUD previews DPS now→next + affordability), X sell
(70% refund), T cycle targeting · Q meteor at cursor (30s) · W frost
nova (45s) · Space start wave · F speed 1×/2×/3× · P pause · O
settings · R restart.

## Systems

- **Pathing** — BFS shortest path on the 16×10 grid, recomputed on
  every placement; live enemies repath from their current cell.
  Mazing is allowed, sealing spawn→base is rejected
  (`{ok:false, reason:"blocks-path"}`, gold not charged). BFS over A*
  because the grid is 160 uniform-cost cells; the code says when to switch.
- **Waves** — formula counts/HP (`waveSpec`: unlocks runners w3,
  swarms w5, brutes w7; HP 1×→6.99×, rewards 1.56×) wrapped in an
  **authored plan** (`WAVE_PLAN`): every wave named with intent + tip,
  breathers (4/9/14, long group gaps) before spikes (5/10/15, groups
  interleaved round-robin so one tower type can't solve them),
  `wavePreview()` shown in the build phase. Pacing changes timing,
  never counts — bots re-verify balance after the change.
- **Targeting** — per-tower `first/last/strong/weak/close`, resolved
  against path progress, HP, or distance.
- **Economy** — kill rewards, wave-clear bonus, 5% interest on unspent
  gold capped at 15 (hoarding is a choice, not a strategy), upgrade
  costs 1.2×/2.0× base, sell refunds 70% of total invested.
- **Combat** — homing projectiles (dead target = fizzle, no magic
  retargeting), cannon splash, frost slow where the strongest slow
  wins and never stacks multiplicatively.
- **Sniper + shatter (v1.7)** — sniper is the anti-brute niche
  (range 176, 55 dmg/2.4s, worst DPS-per-gold; sim §10 audits that it
  cannot become the default tower). Shatter: cannon splash ×1.5 vs
  slowed enemies, so frost is a damage multiplier, not just a delay.
- **Abilities** — `castAbility()` meteor/frost-nova panic buttons with
  long cooldowns; failed casts (cooldown/target/game-over) never
  consume the cooldown. Sim §9 checks meteor stays <40% of a wave-15
  grunt's HP, so abilities rescue leaks, not replace towers.

## Balance is executed, not asserted

Strategy bots play the real logic headlessly (tests + balance sim §7):

| Bot | Result |
|---|---|
| Sensible build + upgrades | **Victory**, 18 lives, 566 gold left (12% of earned) |
| Same spots, never upgrade | Game over wave 13 |
| Arrows only + upgrades | Victory, 12 lives (composition helps, not mandatory) |
| Towers far from path | Game over wave 3 |

An earlier tuning pass had the winning bot finish with 4,267 unspent
gold — the sim caught the economy faucet dwarfing the sink, and
rewards/upgrade costs were retuned until leftover dropped to 12%.

## Honest status

Logic core tested headlessly (21 tests incl. wave plan, abilities,
sniper/shatter, bots).
Canvas page smoke-executed vs stubbed DOM, **not browser-tested or
human-played**. First runtime risks: click scaling on hiDPI, `file://`
loading, HUD overlap, synth sound quality. Wave progress + v3 records
save to localStorage; difficulty setting adjusts starting gold/lives.
Quality-gate score: **76/100** playable prototype (unchanged in
v1.9: seeded endless mode via E, growth/count bounds in §11).
