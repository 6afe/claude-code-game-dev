---
name: procedural-content-generation
description: Generate game content from rules instead of hand-making or downloading it — BSP dungeons, cellular-automata caves, wave function collapse, Markov chains for names, grammar-based quests/items, and loot/economy curves, all seeded and tunable. Use when building levels, dungeons, maps, names, quests, items, or loot procedurally, or when content must scale beyond hand-authoring.
---

# Procedural Content Generation (PCG)

## Execution contract (medium-effort proof) — mandatory, read first

This workflow is built to survive **medium effort**: effort changes how
deep each step goes, never which steps exist. A shorter answer that
skips a step is a failed answer, not an efficient one.

### Default parameters (fill before starting; user values override)

| Parameter | Default |
|---|---|
| Seed | explicit + reproducible |
| Validation | every generator proves solvability/reachability or rejects and reseeds |
| Hand-authored | bosses/key beats authored, filler generated (never the reverse by accident) |
| Parameters | dials with ranges in config |

### Numbered checklist (execute in order; do not reorder or merge)

1. [ ] Apply ground rules (seed, validation, caps)
2. [ ] Choose algorithm per content type (BSP/cellular/WFC/Markov/grammar) with reason
3. [ ] Generate + validate output
4. [ ] Expose parameters
5. [ ] Test edge seeds + failure seeds
6. [ ] Sweep pitfalls

### Anti-skip rules

1. State the filled defaults and every assumption up front; ask a
   question only when a required input has no safe default and guessing
   could lose data, spend currency, or copy protected design.
2. Check a box only with evidence: `file:line`, a computed number, a
   command/test output, or the produced artifact itself. "Done" with no
   evidence counts as unchecked.
3. `N/A` is allowed only for: Algorithm rows only for content types not being generated. Every other unchecked box makes
   the result **INCOMPLETE** — say so in the first line.
4. **GATE:** Generator that can emit unsolvable content without detection, or unseeded output = FAIL
5. End with a checklist status table (`Step | PASS/FAIL/N-A | Evidence`)
   plus an `Unverified:` line naming what never ran. If the gate fails,
   lead with FAIL/INCOMPLETE/BLOCKED and the next concrete fix; never
   call the work done, ready, or proven beyond the evidence.
6. Never substitute a summary for the artifact: code, tables, numbers,
   and file paths the checklist asks for must actually appear.


Generate content from **rules + parameters + a seed**, not from asset
packs or endless hand-authoring. Good PCG is authored structure with
controlled randomness inside it: the designer writes the grammar, the
generator writes the instances, and every instance is reproducible
from its seed. This skill is the algorithmic companion to
`first-principles-generation` (mindset/decomposition) and
`game-balance` (whether the numbers the generator emits are fair).

## When to use this skill

- Levels/dungeons/maps that must vary per run or scale in count
- Names, quests, items, enemies, or loot generated from parts/rules
- "Infinite"/replayable content, daily seeds, roguelike runs
- Filling a world (decoration, ambient NPCs, loot placement) at density
  no one will hand-place

## Ground rules (apply to every generator)

1. **Seeded RNG only.** One RNG instance threaded through generation;
   same seed → identical content. Never `Math.random()` inside a
   generator. (Seeded RNG snippet: `first-principles-generation`.)
2. **Parameters exposed.** Room count, cave fill %, name length, rarity
   weights — named config, not literals, so "more open caves" is a dial.
3. **Generate, then validate, then repair or reject.** Check
   connectivity, reachability of exit/loot, difficulty budget. Regenerate
   with `seed + attempt` or fix up; never ship an unwinnable instance.
4. **Constraints create quality.** Pure uniform randomness is noise.
   Weights, grammars, adjacency rules, and budgets are the design.
5. **Deterministic across platforms** if seeds are shared: integer math
   RNG, no float-order dependence, sort before iterating sets/maps.

## BSP dungeons (rooms + corridors)

Binary space partitioning: recursively split a rectangle, place a room
in each leaf, connect sibling subtrees with corridors. Guarantees
non-overlapping rooms and (with sibling connection) full connectivity.
Best for structured dungeons, buildings, city blocks.

```js
function generateBSP(w, h, rng, { minLeaf = 12, maxDepth = 5 } = {}) {
  const grid = Array.from({ length: h }, () => Array(w).fill('#'));
  const leaves = [];
  (function split(x, y, lw, lh, depth) {
    const canSplit = depth < maxDepth && (lw > minLeaf * 2 || lh > minLeaf * 2);
    if (!canSplit) { leaves.push({ x, y, w: lw, h: lh }); return; }
    const vertical = lw > lh ? true : lh > lw ? false : rng() < 0.5;
    if (vertical && lw > minLeaf * 2) {
      const cut = minLeaf + Math.floor(rng() * (lw - minLeaf * 2));
      split(x, y, cut, lh, depth + 1); split(x + cut, y, lw - cut, lh, depth + 1);
    } else if (!vertical && lh > minLeaf * 2) {
      const cut = minLeaf + Math.floor(rng() * (lh - minLeaf * 2));
      split(x, y, lw, cut, depth + 1); split(x, y + cut, lw, lh - cut, depth + 1);
    } else leaves.push({ x, y, w: lw, h: lh });
  })(0, 0, w, h, 0);

  const centers = leaves.map((leaf) => {
    const rw = 4 + Math.floor(rng() * (leaf.w - 5));
    const rh = 4 + Math.floor(rng() * (leaf.h - 5));
    const rx = leaf.x + 1 + Math.floor(rng() * (leaf.w - rw - 1));
    const ry = leaf.y + 1 + Math.floor(rng() * (leaf.h - rh - 1));
    for (let j = ry; j < ry + rh; j++)
      for (let i = rx; i < rx + rw; i++) grid[j][i] = '.';
    return { x: rx + (rw >> 1), y: ry + (rh >> 1) };
  });

  // Connect centers in order (L-shaped corridors) — simple and connected.
  // For loops/shortcuts, add a few extra random connections afterwards.
  for (let k = 1; k < centers.length; k++) {
    let { x, y } = centers[k - 1];
    const t = centers[k];
    while (x !== t.x) { grid[y][x] = '.'; x += Math.sign(t.x - x); }
    while (y !== t.y) { grid[y][x] = '.'; y += Math.sign(t.y - y); }
    grid[y][x] = '.';
  }
  return grid;
}
```

Tuning dials: `minLeaf` (room size/density), `maxDepth` (room count),
extra loop corridors (0 = tree/maze-like, 2–4 = navigable), room
padding. Place start in first room, exit/boss in the room farthest by
path distance (BFS), loot weighted toward dead ends.

## Cellular automata caves (organic caverns)

Fill randomly (~45% walls), then smooth: a cell becomes wall if ≥5 of
its 3×3 neighbourhood are walls (or ≥4 with a second wider rule).
4–6 iterations turn noise into cave systems. Best for caves, islands,
organic blobs. Always flood-fill afterwards: keep the largest open
region, fill or connect the rest.

```js
function generateCave(w, h, rng, { fill = 0.45, iterations = 5 } = {}) {
  let g = Array.from({ length: h }, (_, y) =>
    Array.from({ length: w }, (_, x) =>
      x === 0 || y === 0 || x === w - 1 || y === h - 1 || rng() < fill ? 1 : 0));
  for (let it = 0; it < iterations; it++) {
    g = g.map((row, y) => row.map((_, x) => {
      let walls = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h || g[ny][nx]) walls++;
      }
      return walls >= 5 ? 1 : 0;
    }));
  }
  return g; // 1 = wall, 0 = open; flood-fill to keep largest region
}
```

Dials: `fill` 0.40 = open caverns, 0.50 = tight tunnels; iterations
more = smoother. Combine with BSP (rooms carved into cave) for
"ruins in a cavern" hybrids.

## Wave function collapse (tile maps with adjacency rules)

WFC: each cell starts as all possible tiles; repeatedly collapse the
lowest-entropy cell to one tile (weighted), then propagate adjacency
constraints to neighbours. Produces locally-consistent maps (coasts,
roads, pipes, building facades) from a small tileset *you* define —
no asset pack needed, tiles can be drawn primitives.

```js
// Simplified WFC core. tiles: [{ id, weight, neighbors: {N:[ids],E,S,W} }]
function wfc(w, h, tiles, rng) {
  const dirs = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };
  const opp = { N: 'S', E: 'W', S: 'N', W: 'E' };
  const cells = Array.from({ length: w * h }, () => new Set(tiles.map(t => t.id)));
  const at = (x, y) => cells[y * w + x];

  function propagate(sx, sy) {
    const stack = [[sx, sy]];
    while (stack.length) {
      const [x, y] = stack.pop();
      for (const [d, [dx, dy]] of Object.entries(dirs)) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const allowed = new Set();
        for (const id of at(x, y))
          for (const n of tiles[id].neighbors[d]) allowed.add(n);
        const before = at(nx, ny).size;
        for (const id of [...at(nx, ny)])
          if (!allowed.has(id)) at(nx, ny).delete(id);
        if (at(nx, ny).size === 0) return false; // contradiction
        if (at(nx, ny).size !== before) stack.push([nx, ny]);
      }
    }
    return true;
  }

  while (true) {
    // Pick lowest-entropy uncollapsed cell (ties broken by rng).
    let best = null, bestSize = Infinity;
    cells.forEach((c, i) => {
      if (c.size > 1 && c.size < bestSize) { bestSize = c.size; best = i; }
    });
    if (best === null) return cells.map(c => [...c][0]); // done
    const options = [...cells[best]];
    const total = options.reduce((s, id) => s + tiles[id].weight, 0);
    let roll = rng() * total, chosen = options[0];
    for (const id of options) { roll -= tiles[id].weight; if (roll <= 0) { chosen = id; break; } }
    cells[best] = new Set([chosen]);
    if (!propagate(best % w, Math.floor(best / w))) return null; // retry new seed
  }
}
```

Rules: define adjacency symmetrically (if A allows B east, B must
allow A west); weights steer frequency (mostly grass, rare castle);
on contradiction, restart with `seed + attempt` (cap attempts, then
loosen rules). WFC guarantees local consistency, not global structure
— overlay authored landmarks/paths first, then let WFC fill around
them by pre-collapsing those cells.

## Markov chains (names, places, incantations)

Train on a word list *you* choose (your world's flavour), generate new
words with the same phonetic texture. Order 2 (pairs of letters) is
the sweet spot; order 1 is mush, order 3+ parrots the training set.

```js
function trainMarkov(words, order = 2) {
  const model = new Map(); // context -> [nextChar, ...] (duplicates = weight)
  for (const word of words) {
    const padded = '^'.repeat(order) + word.toLowerCase() + '$';
    for (let i = 0; i + order < padded.length; i++) {
      const ctx = padded.slice(i, i + order);
      if (!model.has(ctx)) model.set(ctx, []);
      model.get(ctx).push(padded[i + order]);
    }
  }
  return model;
}
function markovWord(model, rng, { order = 2, min = 4, max = 10 } = {}) {
  for (let attempt = 0; attempt < 50; attempt++) {
    let ctx = '^'.repeat(order), out = '';
    while (out.length < max) {
      const nexts = model.get(ctx);
      if (!nexts) break;
      const ch = nexts[Math.floor(rng() * nexts.length)];
      if (ch === '$') break;
      out += ch; ctx = (ctx + ch).slice(-order);
    }
    if (out.length >= min) return out[0].toUpperCase() + out.slice(1);
  }
  return 'Nameless'; // fallback after repeated rejects
}
// trainMarkov(['kael','thor','mira','dain','selene','orin','veska']) etc.
```

Filter outputs: reject training-set copies, profanity/blocklist,
unpronounceable clusters (no vowel in 4+ chars). Combine with grammar
below: `markovWord() + ' the ' + pick(['Ashen','Silent','Broken'])`.

## Grammar-based quests and items

A tiny recursive grammar (Tracery-style) generates structured variety
from authored fragments. The design lives in the fragments and weights.

```js
const GRAMMAR = {
  quest: ['#verb# #count# #target# in #place#', '#verb# the #adjective# #target#',
          'Escort #npc# to #place#', 'Recover #item# from #place#'],
  verb: ['Slay', 'Gather', 'Scout', 'Cleanse', 'Defend'],
  count: ['3', '5', '8', '12'],
  target: ['goblins', 'herbs', 'runes', 'wolves', 'relics'],
  adjective: ['ashen', 'sunken', 'whispering', 'iron', 'forgotten'],
  place: ['the #adjective# caves', '#name# Hollow', 'the old mill'],
  npc: ['#name# the #adjective#', 'a nervous merchant'],
  item: ['the #adjective# #weapon#', '#name#\'s locket'],
  weapon: ['blade', 'bow', 'staff', 'hammer'],
  name: ['Kael', 'Mira', 'Thorn', 'Sela', 'Orin'],
};
function expand(rule, rng, depth = 0) {
  if (depth > 12) return ''; // recursion guard
  const options = GRAMMAR[rule];
  const text = options[Math.floor(rng() * options.length)];
  return text.replace(/#(\w+)#/g, (_, r) => expand(r, rng, depth + 1));
}
// expand('quest', rng) -> "Recover the whispering blade from the sunken caves"
```

Make generated quests *real*: bind fragments to game state (target =
an enemy type that exists in that place; count scaled to level;
reward from the loot curve below). A quest generator that emits text
the game cannot fulfil is a bug generator. Same pattern for items:
`prefix + base + suffix` with stat modifiers attached to each part
("Ember" +2 fire, "of the Fox" +crit), so names describe mechanics.

## Loot and economy curves

Generated rewards follow curves, not vibes (full method: `game-balance`).

- **Rarity weights**: e.g. common 60 / uncommon 25 / rare 10 / epic 4 /
  legendary 1 — roll rarity first, then item within rarity. Show odds
  where randomness is paid; add pity (guarantee rare within N rolls)
  wherever RNG gates progress.
- **Power curve**: item power ≈ `base * (1 + level * growth)` with
  ±10% variance; growth ~3–8%/level for steady feel, exponential only
  if enemies scale to match. Check time-to-kill at median/p90 gear.
- **Currency**: faucets (kills, quests, sales) vs sinks (repairs,
  upgrades, consumables) simulated per persona; inflation = faucets
  without sinks. Price sinks as % of hourly income, not flat numbers.
- **XP curve**: `xp(level) = round(base * level^exponent)`, exponent
  1.5–2.0 typical; verify session pacing (levels/hour) by simulation.

```js
const RARITIES = [
  { name: 'common', weight: 60, powerMul: 1.0 },
  { name: 'uncommon', weight: 25, powerMul: 1.25 },
  { name: 'rare', weight: 10, powerMul: 1.6 },
  { name: 'epic', weight: 4, powerMul: 2.1 },
  { name: 'legendary', weight: 1, powerMul: 3.0 },
];
function rollLoot(level, rng, pityCounter = 0) {
  let pool = RARITIES;
  if (pityCounter >= 30) pool = RARITIES.slice(2); // pity: rare or better
  const total = pool.reduce((s, r) => s + r.weight, 0);
  let roll = rng() * total, rarity = pool[0];
  for (const r of pool) { roll -= r.weight; if (roll <= 0) { rarity = r; break; } }
  const variance = 0.9 + rng() * 0.2; // ±10%
  const power = Math.round(10 * (1 + level * 0.06) * rarity.powerMul * variance);
  return { rarity: rarity.name, power };
}
```

## Choosing a technique

| Need | Technique | Watch out for |
|---|---|---|
| Structured dungeon/building | BSP | Corridor monotony — add loops, varied room shapes |
| Organic caves/islands | Cellular automata | Disconnected pockets — flood-fill validation |
| Consistent tile worlds | WFC | Contradictions, no global structure — pre-place landmarks |
| Names/flavour words | Markov (order 2) | Copies of training data, unpronounceable rejects |
| Quests/items/dialogue | Grammar | Text the game can't fulfil — bind to real state |
| Rewards/progression | Weighted tables + curves | Tails (p99) and pity; simulate before shipping |
| Terrain heightmaps | Value/Perlin noise + falloff | Featureless mush — layer octaves, carve features |

Mix freely: BSP layout + CA texture inside rooms + WFC decoration +
grammar quests + Markov names is one coherent generator stack, all
from one seed (derive sub-seeds: `seed ^ 0x9e3779b9` per subsystem so
changing loot doesn't reshuffle the map).

## Validation and playtest criteria

- [ ] 1,000 seeds generated headlessly: zero unwinnable/disconnected
- [ ] Exit, key loot, and quest targets reachable (BFS/flood-fill)
- [ ] Difficulty budget per level within ±20% of target curve
- [ ] Same seed → byte-identical output on re-run (determinism test)
- [ ] Distribution checks: rarity rates, name lengths, room counts
      match design weights within tolerance
- [ ] Worst seed inspected by eye — generators fail at the extremes

## Pitfalls

- **Unseeded or shared-stream RNG**: changing one system reshuffles
  everything; derive per-subsystem sub-seeds.
- **No validation**: the one seed in 500 with a sealed exit is the one
  a player screenshots.
- **Uniform randomness everywhere**: noise, not variety. Weight it.
- **Generator as content dump**: 10,000 generated quests nobody can
  distinguish. Variety must change decisions, not just nouns.
- **Hand-authoring what should be generated** (and vice versa): bosses
  and tutorials authored; filler, variants, and layouts generated.
- **Tuning by anecdote**: one generated level looked fine. Simulate
  distributions; inspect p5/p95 instances, not just the median.

## Checklist

- [ ] One seeded RNG; per-subsystem sub-seeds; seed shareable with player
- [ ] All generator parameters exposed as named, ranged dials
- [ ] Technique matched to content type (table above)
- [ ] Validate → repair/reject loop; connectivity/reachability proven
- [ ] Weights/curves simulated (median/p90/p99), pity where RNG gates progress
- [ ] Generated text bound to real game state (quests, item names = stats)
- [ ] 1,000-seed headless test passes; determinism verified

## Seeded runs: modifiers, generated levels, endless (v1.9 reference)

The shipped templates (`examples/`) implement three seeded-variety
patterns; copy the audit discipline, not just the generator:

- **Run modifiers (arena):** draw 2 distinct trade-off modifiers from
  the run seed (`modifiersForSeed`). Every modifier pairs a gain with a
  cost, and ALL pairs are audited (power/pressure ratio 0.64–1.27 in
  balance-sim §11) so no seed rolls a strictly-better run. Default
  runs without modifiers must stay byte-identical to the base game.
- **Generated levels (platformer):** solvable by construction (gaps
  ≤ safe jump limit from `jumpMetrics()`, key before door before goal,
  obstacles early in their segment so the clearing arc lands on ground,
  spring after the key with a safe landing segment), then re-audited
  from the ASCII alone by `auditLevel()` — the audit must not trust
  the generator. Evidence bar: 200 seeds × 3 difficulties audited,
  sampled seeds bot-completed. The bot found four placement bugs
  (spring-over-key, hazard-then-pit, key under the gap arc, spring
  landing on a patroller) that the audit alone could not see: audit
  proves structure, a bot proves traversal. You need both.
- **Endless waves (tower defense):** past the authored content, seeded
  budget-driven composition with a count cap (perf gate), gentler HP
  growth than the authored curve (6%/wave vs the quadratic), and the
  pacing rhythm preserved (breather every 5th wave). Audit total-HP
  growth per 5 waves, not per wave — breathers must dip.

Seed hygiene: same seed ⇒ same content (shareable runs), seed stored
in state/summary, unknown/duplicate modifier ids throw, generated
content that fails its audit throws at create time — never ship a
level the audit rejected and hope.

## Replay-verified generation (v1.10)

Seeded generation is only reproducible if you can prove it:
`Director.checksum(values)` (FNV-1a over quantized floats/strings)
fingerprints a frame/run state, `verifyReplay(expected, actual)`
pinpoints the first divergent frame instead of "something drifted".
Record checksum trails in bot audits of generated content; a
generator change that alters output for a fixed seed then fails
loudly at the exact frame, and shared seeds stay shareable.
