/**
 * Tower Defense — pure game logic (no engine, no DOM, no dependencies).
 *
 * Systems in one headless-testable core:
 *  - Pathing: BFS shortest path on the grid, recomputed on every placement.
 *    A placement that would fully block spawn->base is REJECTED (mazing is
 *    allowed, sealing is not) and live enemies repath from their cell.
 *  - Waves: formula-generated composition + HP scaling (see waveSpec), so
 *    balance is a curve you can simulate, not 15 hand-typed tables.
 *  - Targeting: per-tower mode (first/last/strong/weak/close) resolved
 *    against path progress, HP, or distance.
 *  - Economy: kill rewards scale with wave, wave-clear bonus, capped
 *    interest on unspent gold, upgrade/sell with partial refund.
 *  - Combat: homing projectiles, splash (cannon), slow status (frost)
 *    that does not stack multiplicatively (strongest slow wins).
 *
 * Loads three ways: browser <script> (window.TowerDefenseLogic), Node
 * require(), Node ESM via createRequire. No import/export syntax.
 */
(function (global) {
  "use strict";

  var CONFIG = {
    grid: { cols: 16, rows: 10, tile: 48 },
    spawn: { col: 0, row: 4 },
    base: { col: 15, row: 4 },
    startGold: 180,
    startLives: 20,
    totalWaves: 15,
    interestRate: 0.05,     // on unspent gold at wave end...
    interestCap: 15,        // ...capped, so hoarding is a choice, not a strategy
    sellRefundRate: 0.7,
    // Player-triggered abilities (v1.6): the panic buttons. Long
    // cooldowns (30s/45s) make them decisions, not a second tower;
    // bots that never cast still win/lose exactly as before.
    abilities: {
      meteor:    { damage: 90, radius: 72, cooldownSec: 30 },
      frostNova: { slowFactor: 0.6, slowSec: 3, cooldownSec: 45 },
    },
    towers: {
      arrow:  { cost: 50,  range: 116, damage: 8,  fireIntervalSec: 0.5,
                projectileSpeed: 460, splashRadius: 0, slowFactor: 0, slowSec: 0 },
      cannon: { cost: 100, range: 104, damage: 24, fireIntervalSec: 1.6,
                projectileSpeed: 340, splashRadius: 46, slowFactor: 0, slowSec: 0 },
      frost:  { cost: 70,  range: 108, damage: 2,  fireIntervalSec: 0.7,
                projectileSpeed: 420, splashRadius: 0, slowFactor: 0.45, slowSec: 1.3 },
      // Sniper (v1.7): the anti-brute niche — longest range and biggest
      // single hit, worst DPS-per-gold. It answers "one huge enemy",
      // never "many small ones" (arrow/cannon keep those jobs; sim
      // section 10 audits the niche so it cannot become the default).
      sniper: { cost: 120, range: 176, damage: 55, fireIntervalSec: 2.4,
                projectileSpeed: 700, splashRadius: 0, slowFactor: 0, slowSec: 0 },
    },
    // Shatter synergy (v1.7): cannon splash deals bonus damage to
    // slowed enemies. Frost alone is weak, cannon alone is slow —
    // together they are a build, which is the decision this adds.
    // Bounded (x1.5, splash only) and bot-audited: no-upgrade and
    // bad-placement bots must still lose.
    shatterMultiplier: 1.5,
    upgrade: { maxLevel: 3, costMultipliers: [1.2, 2.0], // of base cost, per level-up
               damageMultiplier: 1.45, rangeMultiplier: 1.08 },
    enemies: {
      grunt:  { hp: 42,  speed: 40, reward: 5,  leak: 1, radius: 13 },
      runner: { hp: 20,  speed: 74, reward: 5,  leak: 1, radius: 11 },
      swarm:  { hp: 11,  speed: 52, reward: 3,  leak: 1, radius: 9 },
      brute:  { hp: 210, speed: 25, reward: 16, leak: 3, radius: 17 },
    },
  };

  var TARGETING_MODES = ["first", "last", "strong", "weak", "close"];

  function cellCenter(col, row) {
    return { x: (col + 0.5) * CONFIG.grid.tile, y: (row + 0.5) * CONFIG.grid.tile };
  }
  function cellOf(x, y) {
    return { col: Math.floor(x / CONFIG.grid.tile), row: Math.floor(y / CONFIG.grid.tile) };
  }
  function key(col, row) { return col + "," + row; }

  /**
   * BFS shortest path spawn->base avoiding `blocked` (Set of "col,row").
   * Returns array of cells including both ends, or null if sealed.
   * BFS (not A*) because the grid is tiny (160 cells) and uniform-cost;
   * reach for A* when tiles gain movement costs or the grid grows 10x.
   */
  function findPath(blocked, from) {
    var start = from || CONFIG.spawn;
    var goal = CONFIG.base;
    var queue = [start];
    var cameFrom = new Map();
    cameFrom.set(key(start.col, start.row), null);
    var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (var head = 0; head < queue.length; head++) {
      var cur = queue[head];
      if (cur.col === goal.col && cur.row === goal.row) {
        var path = [];
        var node = cur;
        while (node) {
          path.push(node);
          node = cameFrom.get(key(node.col, node.row));
        }
        return path.reverse();
      }
      for (var d = 0; d < 4; d++) {
        var nc = cur.col + dirs[d][0], nr = cur.row + dirs[d][1];
        if (nc < 0 || nr < 0 || nc >= CONFIG.grid.cols || nr >= CONFIG.grid.rows) continue;
        var k = key(nc, nr);
        if (cameFrom.has(k) || blocked.has(k)) continue;
        cameFrom.set(k, cur);
        queue.push({ col: nc, row: nr });
      }
    }
    return null;
  }

  /**
   * Wave composition as a formula. HP scale is linear + slight quadratic:
   * wave 15 enemies have ~7.0x base HP while rewards grow 1.56x — the gap
   * is closed by upgrades/mazing, which is the game. Composition unlocks:
   * runners w3, swarms w5, brutes w7 (one new decision every ~2 waves).
   */
  /**
   * Authored wave plan: the formula below owns counts/HP (balance), this
   * table owns pacing and teaching — name, intent, the tip shown in the
   * build phase, and how groups are sequenced. Spikes (5/10/15) are
   * preceded by breathers (4/9/14: same formula HP, longer gaps between
   * groups) so recovery and rebuilding are part of the design, not luck.
   */
  var WAVE_PLAN = [
    { name: "First contact", intent: "teach",    tip: "Build 2-3 arrow towers near the path, then press Space." },
    { name: "Warm-up",       intent: "teach",    tip: "Towers can maze the path - but never seal it." },
    { name: "Runners",       intent: "introduce", tip: "Fast runners: frost slow or arrow coverage on bends." },
    { name: "Breather",      intent: "breather", tip: "Quiet wave. Save gold for interest, or upgrade." },
    { name: "Swarm spike",   intent: "spike",    tip: "Swarms punish single-target towers. Cannon splash shines." },
    { name: "Pressure",      intent: "build",    tip: "Upgrade before you expand: level 2 is +45% damage." },
    { name: "Brutes",        intent: "introduce", tip: "Brutes leak 3 lives. Sniper (4) or cannon on 'strong'." },
    { name: "Crossfire",     intent: "build",    tip: "Frost + cannon = shatter: splash hits slowed enemies +50%." },
    { name: "Breather",      intent: "breather", tip: "Bank gold or max a tower before the spike." },
    { name: "Runner spike",  intent: "spike",    tip: "Runners in packs: slow them at the maze entrance." },
    { name: "Attrition",     intent: "build",    tip: "Check targeting modes - 'first' leaks fast enemies." },
    { name: "Heavy escort",  intent: "build",    tip: "Brutes escort swarms now. Splash + strong targeting." },
    { name: "The squeeze",   intent: "spike",    tip: "Everything at once. Spend the interest you banked." },
    { name: "Last breath",   intent: "breather", tip: "Final breather. Max your best towers." },
    { name: "The horde",     intent: "climax",   tip: "Survive this and the base is yours." },
  ];
  // Seconds of quiet between spawn groups, by intent: breathers drip,
  // spikes overlap. Counts/HP/rewards are untouched (bots re-verify).
  var GROUP_GAP_SEC = { teach: 1.5, introduce: 1.2, build: 1.0,
    breather: 2.5, spike: 0.4, climax: 0.3 };

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  /**
   * Endless waves (v1.9, opt-in): past the authored 15, composition is
   * seeded and budget-driven. HP scale grows 6%/wave from the wave-15
   * value (the authored quadratic would explode); counts grow slowly
   * and cap, so total HP growth per wave stays in a sim-audited band
   * (section 11) instead of spiking. Every 5th wave is a breather
   * (fewer, slower-spaced groups) — pacing survives endless mode.
   * waveSpec(wave) without {endless:true} still throws past 15.
   */
  var ENDLESS = { hpGrowth: 1.06, maxCount: 96, rewardGrowth: 1.03 };
  function endlessWaveSpec(wave, seed) {
    if (!Number.isInteger(wave) || wave <= CONFIG.totalWaves) {
      throw new Error("endless wave must be > " + CONFIG.totalWaves);
    }
    var over = wave - CONFIG.totalWaves;
    var rng = mulberry32((seed == null ? 1337 : seed) ^ (wave * 2654435761));
    var baseHpScale = 1 + 14 * 0.26 + 0.012 * 14 * 14; // wave-15 value
    var hpScale = baseHpScale * Math.pow(ENDLESS.hpGrowth, over);
    var rewardScale = (1 + 14 * 0.04) * Math.pow(ENDLESS.rewardGrowth, over);
    var breather = wave % 5 === 0;
    var spike = wave % 5 === 3;
    var intent = breather ? "breather" : spike ? "spike" : "build";
    var scale = breather ? 0.75 : spike ? 1.15 : 1;
    // Seeded mix jitter (+-20%) around a slowly growing base count.
    function count(base) {
      return Math.max(1, Math.round(base * scale * (0.95 + rng() * 0.15)));
    }
    // Base counts continue from wave 15 (20/17/34/5): endless must not
    // open softer than the climax it follows.
    var groups = [
      { type: "grunt", count: count(20 + over * 0.6), intervalSec: 0.8 },
      { type: "runner", count: count(17 + over * 0.5), intervalSec: 0.5 },
      { type: "swarm", count: count(34 + over), intervalSec: 0.3 },
      { type: "brute", count: count(5 + over / 3), intervalSec: 2.0 },
    ];
    var totalCount = groups.reduce(function (n, g) { return n + g.count; }, 0);
    if (totalCount > ENDLESS.maxCount) {
      // Cap is a perf gate: scale every group down proportionally
      // (trimming swarm alone stops working once counts outgrow it).
      var f = ENDLESS.maxCount / totalCount;
      totalCount = 0;
      groups.forEach(function (g) {
        g.count = Math.max(1, Math.floor(g.count * f));
        totalCount += g.count;
      });
    }
    var totalHp = 0, totalReward = 0;
    groups.forEach(function (g) {
      var base = CONFIG.enemies[g.type];
      totalHp += g.count * base.hp * hpScale;
      totalReward += g.count * Math.round(base.reward * rewardScale);
    });
    var dominant = groups.slice().sort(function (a, b) {
      return b.count * CONFIG.enemies[b.type].hp -
        a.count * CONFIG.enemies[a.type].hp;
    })[0].type;
    return { wave: wave, hpScale: hpScale, rewardScale: rewardScale,
      groups: groups, totalHp: Math.round(totalHp),
      totalReward: totalReward, totalCount: totalCount,
      clearBonus: 12 + wave * 2, endless: true,
      name: "Endless " + wave, intent: intent,
      tip: breather ? "Breather: bank interest or max a tower."
        : "Mostly " + dominant + "s by HP - check targeting/splash.",
      groupGapSec: GROUP_GAP_SEC[intent] };
  }

  function waveSpec(wave, options) {
    if (options && options.endless && wave > CONFIG.totalWaves) {
      return endlessWaveSpec(wave, options.seed);
    }
    if (!Number.isInteger(wave) || wave < 1 || wave > CONFIG.totalWaves) {
      throw new Error("wave must be 1.." + CONFIG.totalWaves);
    }
    var hpScale = 1 + (wave - 1) * 0.26 + 0.012 * (wave - 1) * (wave - 1);
    var rewardScale = 1 + (wave - 1) * 0.04;
    var groups = [];
    var grunts = 5 + wave;
    groups.push({ type: "grunt", count: grunts, intervalSec: 0.85 });
    if (wave >= 3) groups.push({ type: "runner", count: 2 + wave, intervalSec: 0.55 });
    if (wave >= 5) groups.push({ type: "swarm", count: 4 + wave * 2, intervalSec: 0.32 });
    if (wave >= 7) groups.push({ type: "brute", count: Math.floor((wave - 4) / 2), intervalSec: 2.2 });
    var totalHp = 0, totalReward = 0, totalCount = 0;
    groups.forEach(function (g) {
      var base = CONFIG.enemies[g.type];
      totalHp += g.count * base.hp * hpScale;
      totalReward += g.count * Math.round(base.reward * rewardScale);
      totalCount += g.count;
    });
    var plan = WAVE_PLAN[wave - 1];
    return { wave: wave, hpScale: hpScale, rewardScale: rewardScale,
      groups: groups, totalHp: Math.round(totalHp),
      totalReward: totalReward, totalCount: totalCount,
      clearBonus: 12 + wave * 2,
      name: plan.name, intent: plan.intent, tip: plan.tip,
      groupGapSec: GROUP_GAP_SEC[plan.intent] };
  }

  function towerStats(type, level) {
    var base = CONFIG.towers[type];
    if (!base) throw new Error("unknown tower type: " + type);
    var dmgMul = Math.pow(CONFIG.upgrade.damageMultiplier, level - 1);
    var rangeMul = Math.pow(CONFIG.upgrade.rangeMultiplier, level - 1);
    return {
      type: type, level: level, cost: base.cost,
      range: base.range * rangeMul,
      damage: base.damage * dmgMul,
      fireIntervalSec: base.fireIntervalSec,
      projectileSpeed: base.projectileSpeed,
      splashRadius: base.splashRadius * (level > 1 ? 1.15 : 1),
      slowFactor: base.slowFactor, slowSec: base.slowSec,
      dps: (base.damage * dmgMul) / base.fireIntervalSec,
    };
  }

  function upgradeCost(tower) {
    if (tower.level >= CONFIG.upgrade.maxLevel) return null;
    return Math.round(CONFIG.towers[tower.type].cost *
      CONFIG.upgrade.costMultipliers[tower.level - 1]);
  }

  function createGame(options) {
    options = options || {};
    var state = {
      status: "build", // build -> wave -> build ... -> victory | gameover
      wave: 0, // last completed/started wave number
      gold: options.startGold == null ? CONFIG.startGold : options.startGold,
      lives: options.startLives == null ? CONFIG.startLives : options.startLives,
      towers: [], enemies: [], projectiles: [],
      spawnQueue: [], spawnIndex: 0, spawnTimer: 0,
      kills: 0, leaks: 0, goldEarned: 0, goldSpent: 0,
      abilityCooldowns: { meteor: 0, frostNova: 0 }, abilitiesUsed: 0,
      endless: !!options.endless,
      // Comeback grant (v1.10, opt-in): capped gold at wave-clear when
      // lives are critical, scaled by leaks that wave. Anti-spiral,
      // not a faucet: max 40/wave and only while losing badly.
      comeback: !!options.comeback, leaksThisWave: 0,
      comebackGranted: 0, startLives: options.startLives == null
        ? CONFIG.startLives : options.startLives,
      seed: options.seed == null ? 1337 : options.seed,
      waveTotal: 0,
      time: 0, nextId: 1,
      path: null,
    };
    state.path = findPath(new Set());
    return state;
  }

  function blockedCells(state, extra) {
    var blocked = new Set();
    state.towers.forEach(function (t) { blocked.add(key(t.col, t.row)); });
    if (extra) blocked.add(key(extra.col, extra.row));
    return blocked;
  }

  function towerAt(state, col, row) {
    return state.towers.find(function (t) { return t.col === col && t.row === row; }) || null;
  }

  /**
   * Place a tower. Returns {ok:true, tower} or {ok:false, reason} with
   * reason in: out-of-bounds | spawn-or-base | occupied | unknown-type |
   * insufficient-gold | blocks-path. On success enemies repath.
   */
  function placeTower(state, type, col, row) {
    if (typeof type !== "string" || !Object.prototype.hasOwnProperty.call(CONFIG.towers,type)) return { ok: false, reason: "unknown-type" };
    if (!Number.isInteger(col) || !Number.isInteger(row) ||
        col < 0 || row < 0 || col >= CONFIG.grid.cols || row >= CONFIG.grid.rows) {
      return { ok: false, reason: "out-of-bounds" };
    }
    if ((col === CONFIG.spawn.col && row === CONFIG.spawn.row) ||
        (col === CONFIG.base.col && row === CONFIG.base.row)) {
      return { ok: false, reason: "spawn-or-base" };
    }
    if (towerAt(state, col, row)) return { ok: false, reason: "occupied" };
    var cost = CONFIG.towers[type].cost;
    if (state.gold < cost) return { ok: false, reason: "insufficient-gold" };
    var newPath = findPath(blockedCells(state, { col: col, row: row }));
    if (!newPath) return { ok: false, reason: "blocks-path" };

    state.gold -= cost;
    state.goldSpent += cost;
    var center = cellCenter(col, row);
    var tower = { id: state.nextId++, type: type, col: col, row: row,
      x: center.x, y: center.y, level: 1, invested: cost,
      cooldown: 0, targeting: "first", kills: 0 };
    state.towers.push(tower);
    state.path = newPath;
    repathEnemies(state);
    return { ok: true, tower: tower };
  }

  function upgradeTower(state, towerId) {
    var tower = state.towers.find(function (t) { return t.id === towerId; });
    if (!tower) return { ok: false, reason: "no-such-tower" };
    var cost = upgradeCost(tower);
    if (cost == null) return { ok: false, reason: "max-level" };
    if (state.gold < cost) return { ok: false, reason: "insufficient-gold" };
    state.gold -= cost;
    state.goldSpent += cost;
    tower.invested += cost;
    tower.level += 1;
    return { ok: true, tower: tower, cost: cost };
  }

  function sellTower(state, towerId) {
    var idx = state.towers.findIndex(function (t) { return t.id === towerId; });
    if (idx < 0) return { ok: false, reason: "no-such-tower" };
    var tower = state.towers[idx];
    var refund = Math.floor(tower.invested * CONFIG.sellRefundRate);
    state.towers.splice(idx, 1);
    state.gold += refund;
    state.path = findPath(blockedCells(state));
    repathEnemies(state);
    return { ok: true, refund: refund };
  }

  function setTargeting(state, towerId, mode) {
    if (TARGETING_MODES.indexOf(mode) < 0) return { ok: false, reason: "unknown-mode" };
    var tower = state.towers.find(function (t) { return t.id === towerId; });
    if (!tower) return { ok: false, reason: "no-such-tower" };
    tower.targeting = mode;
    return { ok: true };
  }

  /** Give every live enemy a fresh route from its current cell. */
  function repathEnemies(state) {
    var blocked = blockedCells(state);
    state.enemies.forEach(function (e) {
      var cell = cellOf(e.x, e.y);
      // Enemy standing on a just-placed tower cell: path from spawn route.
      var path = blocked.has(key(cell.col, cell.row))
        ? null : findPath(blocked, cell);
      e.path = path || state.path;
      e.waypoint = path ? Math.min(1, path.length - 1) : nearestWaypoint(e, state.path);
    });
  }

  function nearestWaypoint(e, path) {
    var best = 1, bestDist = Infinity;
    for (var i = 1; i < path.length; i++) {
      var c = cellCenter(path[i].col, path[i].row);
      var d = (c.x - e.x) * (c.x - e.x) + (c.y - e.y) * (c.y - e.y);
      if (d < bestDist) { bestDist = d; best = i; }
    }
    return best;
  }

  function startWave(state) {
    if (state.status !== "build") return { ok: false, reason: "not-in-build-phase" };
    if (!state.endless && state.wave >= CONFIG.totalWaves) {
      return { ok: false, reason: "no-waves-left" };
    }
    state.wave += 1;
    state.leaksThisWave = 0;
    var spec = waveSpec(state.wave,
      { endless: state.endless, seed: state.seed });
    state.spawnQueue = [];
    var push = function (g, delayBeforeSec) {
      state.spawnQueue.push({ type: g.type, intervalSec: g.intervalSec,
        delayBeforeSec: delayBeforeSec || 0,
        hpScale: spec.hpScale, rewardScale: spec.rewardScale });
    };
    if (spec.intent === "spike" || spec.intent === "climax") {
      // Interleave groups round-robin: mixed pressure from the first
      // second instead of one type at a time (which one tower type solves).
      var remaining = spec.groups.map(function (g) {
        return { type: g.type, intervalSec: g.intervalSec, left: g.count };
      });
      var first = true;
      while (remaining.some(function (g) { return g.left > 0; })) {
        remaining.forEach(function (g) {
          if (g.left <= 0) return;
          g.left--;
          push(g, first ? 0 : 0);
          first = false;
        });
      }
    } else {
      spec.groups.forEach(function (g, gi) {
        for (var i = 0; i < g.count; i++) {
          push(g, i === 0 && gi > 0 ? spec.groupGapSec : 0);
        }
      });
    }
    state.spawnTimer = 0;
    state.spawnIndex = 0;
    state.waveTotal = state.spawnQueue.length;
    state.groupGapSec = spec.groupGapSec;
    state.status = "wave";
    return { ok: true, spec: spec };
  }

  function spawnEnemy(state, entry, events) {
    var base = CONFIG.enemies[entry.type];
    var center = cellCenter(CONFIG.spawn.col, CONFIG.spawn.row);
    var enemy = {
      id: state.nextId++, type: entry.type,
      x: center.x, y: center.y, radius: base.radius,
      hp: Math.round(base.hp * entry.hpScale),
      maxHp: Math.round(base.hp * entry.hpScale),
      speed: base.speed,
      reward: Math.round(base.reward * entry.rewardScale),
      leak: base.leak,
      path: state.path, waypoint: 1,
      progress: 0, // px travelled along route; drives first/last targeting
      slowFactor: 0, slowTimer: 0, flash: 0, alive: true,
    };
    state.enemies.push(enemy);
    events.push({ type: "spawn", enemyId: enemy.id, enemyType: entry.type });
    return enemy;
  }

  /** Pick a tower's target by mode among in-range enemies, or null. */
  function pickTarget(state, tower, stats) {
    stats = stats || towerStats(tower.type, tower.level);
    var best = null, bestScore = null;
    for (var i = 0; i < state.enemies.length; i++) {
      var e = state.enemies[i];
      if (!e.alive) continue;
      var dx = e.x - tower.x, dy = e.y - tower.y;
      // Squared distances (v1.7): no sqrt in the hot targeting loop;
      // -distSq orders identically to -dist for "close" mode.
      var distSq = dx * dx + dy * dy;
      var reach = stats.range + e.radius;
      if (distSq > reach * reach) continue;
      var score;
      switch (tower.targeting) {
        case "first": score = e.progress; break;
        case "last": score = -e.progress; break;
        case "strong": score = e.hp; break;
        case "weak": score = -e.hp; break;
        case "close": score = -distSq; break;
        default: score = e.progress;
      }
      if (best === null || score > bestScore) { best = e; bestScore = score; }
    }
    return best;
  }

  function damageEnemy(state, enemy, damage, source, events) {
    if (!enemy.alive) return;
    enemy.hp -= damage;
    enemy.flash = 0.09;
    if (enemy.hp <= 0) {
      enemy.alive = false;
      state.kills += 1;
      if (source) source.kills += 1;
      state.gold += enemy.reward;
      state.goldEarned += enemy.reward;
      events.push({ type: "kill", enemyId: enemy.id, enemyType: enemy.type,
        reward: enemy.reward, x: enemy.x, y: enemy.y });
    }
  }

  /**
   * Cast a player ability. Returns {ok:true, ability, hits, events} or
   * {ok:false, reason} with reason in unknown-ability | game-over |
   * on-cooldown (with remainingSec) | needs-target. A failed cast never
   * consumes the cooldown. Meteor is targeted AoE; frostNova slows
   * every live enemy (strongest slow wins, same rule as frost towers).
   */
  function castAbility(state, id, x, y) {
    var spec = typeof id === "string" && Object.prototype.hasOwnProperty.call(CONFIG.abilities,id) && CONFIG.abilities[id];
    if (!spec) return { ok: false, reason: "unknown-ability" };
    if (state.status === "victory" || state.status === "gameover") {
      return { ok: false, reason: "game-over" };
    }
    if (state.abilityCooldowns[id] > 0) {
      return { ok: false, reason: "on-cooldown",
        remainingSec: state.abilityCooldowns[id] };
    }
    if (id === "meteor" && (!Number.isFinite(x) || !Number.isFinite(y))) {
      return { ok: false, reason: "needs-target" };
    }
    var events = [], hits = 0;
    if (id === "meteor") {
      events.push({ type: "ability", ability: id, x: x, y: y,
        radius: spec.radius });
      state.enemies.slice().forEach(function (e) {
        if (e.alive && Math.hypot(e.x - x, e.y - y) <= spec.radius + e.radius) {
          hits++;
          damageEnemy(state, e, spec.damage, null, events);
        }
      });
      state.enemies = state.enemies.filter(function (e) { return e.alive; });
    } else { // frostNova
      events.push({ type: "ability", ability: id });
      state.enemies.forEach(function (e) {
        if (!e.alive) return;
        hits++;
        if (spec.slowFactor >= e.slowFactor) {
          e.slowFactor = spec.slowFactor;
          e.slowTimer = Math.max(e.slowTimer, spec.slowSec);
        }
      });
    }
    state.abilityCooldowns[id] = spec.cooldownSec;
    state.abilitiesUsed += 1;
    return { ok: true, ability: id, hits: hits, events: events };
  }

  /** Remaining-work readout for the HUD: queued + alive vs wave total. */
  function queuedCount(state) {
    return state.spawnQueue.length - (state.spawnIndex || 0);
  }

  function waveProgress(state) {
    var remaining = queuedCount(state) +
      state.enemies.filter(function (e) { return e.alive; }).length;
    return {
      wave: state.wave, status: state.status,
      queued: queuedCount(state),
      alive: state.enemies.filter(function (e) { return e.alive; }).length,
      remaining: remaining, total: state.waveTotal,
      fractionRemaining: state.waveTotal > 0 ? remaining / state.waveTotal : 0,
    };
  }

  /** What upgrading this tower would buy (renderer preview, no mutation). */
  function upgradePreview(state, towerId) {
    var tower = state.towers.find(function (tw) { return tw.id === towerId; });
    if (!tower) return { ok: false, reason: "no-such-tower" };
    var cost = upgradeCost(tower);
    return {
      ok: true, tower: tower, cost: cost,
      current: towerStats(tower.type, tower.level),
      next: cost == null ? null : towerStats(tower.type, tower.level + 1),
      affordable: cost != null && state.gold >= cost,
      sellRefund: Math.floor(tower.invested * CONFIG.sellRefundRate),
    };
  }

  /**
   * Advance the simulation. Returns events (spawn/shoot/hit/kill/leak/
   * wave-clear/victory/gameover) for renderer feedback.
   */
  function step(state, dt) {
    if (!Number.isFinite(dt) || dt < 0) throw new RangeError("invalid dt")
    var events = [];
    if (state.status === "victory" || state.status === "gameover") return events;
    dt = Math.min(dt, 0.05);
    state.time += dt;
    for (var ab in state.abilityCooldowns) {
      state.abilityCooldowns[ab] =
        Math.max(0, state.abilityCooldowns[ab] - dt);
    }

    // --- spawning (index pointer, not shift(): O(1) per spawn, v1.7)
    if (queuedCount(state) > 0) {
      state.spawnTimer -= dt;
      if (state.spawnTimer <= 0) {
        var entry = state.spawnQueue[state.spawnIndex];
        if (entry.delayBeforeSec > 0) {
          // Authored quiet between groups; consume the delay in place.
          entry.delayBeforeSec = 0;
          state.spawnTimer = state.groupGapSec || 1;
        } else {
          state.spawnIndex += 1;
          spawnEnemy(state, entry, events);
          state.spawnTimer = entry.intervalSec;
        }
      }
    }

    // --- enemies follow waypoints; slow status decays
    for (var i = state.enemies.length - 1; i >= 0; i--) {
      var e = state.enemies[i];
      if (!e.alive) { state.enemies.splice(i, 1); continue; }
      e.flash = Math.max(0, e.flash - dt);
      if (e.slowTimer > 0) {
        e.slowTimer -= dt;
        if (e.slowTimer <= 0) e.slowFactor = 0;
      }
      var speed = e.speed * (1 - e.slowFactor);
      var remaining = speed * dt;
      while (remaining > 0 && e.waypoint < e.path.length) {
        var wp = cellCenter(e.path[e.waypoint].col, e.path[e.waypoint].row);
        var dx = wp.x - e.x, dy = wp.y - e.y;
        var dist = Math.hypot(dx, dy);
        if (dist <= remaining) {
          e.x = wp.x; e.y = wp.y;
          e.progress += dist;
          remaining -= dist;
          e.waypoint += 1;
        } else {
          e.x += (dx / dist) * remaining;
          e.y += (dy / dist) * remaining;
          e.progress += remaining;
          remaining = 0;
        }
      }
      if (e.waypoint >= e.path.length) {
        // Reached the base.
        state.enemies.splice(i, 1);
        state.lives -= e.leak;
        state.leaks += 1;
        state.leaksThisWave += 1;
        events.push({ type: "leak", enemyId: e.id, enemyType: e.type,
          leak: e.leak, lives: state.lives, x: e.x, y: e.y });
        if (state.lives <= 0) {
          state.lives = 0;
          state.status = "gameover";
          events.push({ type: "gameover", wave: state.wave, kills: state.kills });
          return events;
        }
      }
    }

    // --- towers acquire + fire
    state.towers.forEach(function (tower) {
      tower.cooldown = Math.max(0, tower.cooldown - dt);
      if (tower.cooldown > 0) return;
      var stats = towerStats(tower.type, tower.level);
      var target = pickTarget(state, tower, stats);
      if (!target) return;
      state.projectiles.push({
        id: state.nextId++, x: tower.x, y: tower.y,
        targetId: target.id, speed: stats.projectileSpeed,
        damage: stats.damage, splashRadius: stats.splashRadius,
        slowFactor: stats.slowFactor, slowSec: stats.slowSec,
        source: tower, towerType: tower.type,
      });
      tower.cooldown = stats.fireIntervalSec;
      events.push({ type: "shoot", towerId: tower.id, towerType: tower.type,
        targetId: target.id, x: tower.x, y: tower.y });
    });

    // --- projectiles home; dead target = fizzle (no retargeting magic)
    // Enemy lookup by id map (v1.7): O(enemies + projectiles) per step
    // instead of O(enemies * projectiles) linear finds.
    var enemyById = new Map();
    state.enemies.forEach(function (en) { if (en.alive) enemyById.set(en.id, en); });
    for (var p = state.projectiles.length - 1; p >= 0; p--) {
      var proj = state.projectiles[p];
      var tgt = enemyById.get(proj.targetId);
      if (tgt && !tgt.alive) tgt = null;
      if (!tgt) { state.projectiles.splice(p, 1); continue; }
      var pdx = tgt.x - proj.x, pdy = tgt.y - proj.y;
      var pdist = Math.hypot(pdx, pdy);
      var travel = proj.speed * dt;
      if (pdist <= travel + tgt.radius * 0.5) {
        state.projectiles.splice(p, 1);
        if (proj.splashRadius > 0) {
          events.push({ type: "splash", x: tgt.x, y: tgt.y, radius: proj.splashRadius });
          state.enemies.slice().forEach(function (en) {
            if (en.alive && Math.hypot(en.x - tgt.x, en.y - tgt.y) <= proj.splashRadius + en.radius) {
              var shattered = en.slowFactor > 0;
              var dmg = proj.damage *
                (shattered ? CONFIG.shatterMultiplier : 1);
              if (shattered) events.push({ type: "shatter",
                enemyId: en.id, damage: dmg, x: en.x, y: en.y });
              damageEnemy(state, en, dmg, proj.source, events);
            }
          });
        } else {
          if (proj.slowFactor > 0) {
            // Strongest slow wins; refresh duration, never multiply.
            if (proj.slowFactor >= tgt.slowFactor) {
              tgt.slowFactor = proj.slowFactor;
              tgt.slowTimer = Math.max(tgt.slowTimer, proj.slowSec);
            }
            events.push({ type: "slow", enemyId: tgt.id, factor: tgt.slowFactor });
          }
          damageEnemy(state, tgt, proj.damage, proj.source, events);
        }
      } else {
        proj.x += (pdx / pdist) * travel;
        proj.y += (pdy / pdist) * travel;
      }
    }
    // Sweep kills made by projectiles this step.
    state.enemies = state.enemies.filter(function (en) { return en.alive; });

    // --- wave end: economy settlement, then build phase / victory
    if (state.status === "wave" && queuedCount(state) === 0 &&
        state.enemies.length === 0) {
      var spec = waveSpec(state.wave,
        { endless: state.endless, seed: state.seed });
      var interest = Math.min(CONFIG.interestCap,
        Math.floor(state.gold * CONFIG.interestRate));
      var comebackGrant = 0;
      if (state.comeback && state.lives <= state.startLives / 3 &&
          state.leaksThisWave > 0) {
        comebackGrant = Math.min(40, state.leaksThisWave * 8);
      }
      state.gold += spec.clearBonus + interest + comebackGrant;
      state.goldEarned += spec.clearBonus + interest + comebackGrant;
      state.comebackGranted += comebackGrant;
      events.push({ type: "wave-clear", wave: state.wave,
        bonus: spec.clearBonus, interest: interest,
        comebackGrant: comebackGrant, gold: state.gold });
      if (!state.endless && state.wave >= CONFIG.totalWaves) {
        state.status = "victory";
        events.push({ type: "victory", lives: state.lives, kills: state.kills,
          gold: state.gold });
      } else {
        state.status = "build";
      }
    }
    return events;
  }

  /** Build-phase preview: what is coming, in player language. */
  function wavePreview(wave, options) {
    var spec = waveSpec(wave, options);
    return {
      wave: wave, name: spec.name, intent: spec.intent, tip: spec.tip,
      totalCount: spec.totalCount, totalHp: spec.totalHp,
      composition: spec.groups.map(function (g) {
        return { type: g.type, count: g.count };
      }),
    };
  }

  function summary(state) {
    return {
      won: state.status === "victory", endless: !!state.endless,
      score: state.kills * 10 + state.lives * 100 +
        (state.endless ? Math.max(0, state.wave - CONFIG.totalWaves) * 250 : 0),
      parScore: 2200, kills: state.kills, wave: state.wave,
      abilitiesUsed: state.abilitiesUsed,
      lives: state.lives, timeSec: state.time,
      comebackGranted: state.comebackGranted || 0,
    };
  }

  var api = {
    CONFIG: CONFIG, TARGETING_MODES: TARGETING_MODES, WAVE_PLAN: WAVE_PLAN,
    wavePreview: wavePreview, summary: summary,
    cellCenter: cellCenter, cellOf: cellOf, findPath: findPath,
    waveSpec: waveSpec, endlessWaveSpec: endlessWaveSpec, ENDLESS: ENDLESS,
    mulberry32: mulberry32, towerStats: towerStats, upgradeCost: upgradeCost,
    createGame: createGame, placeTower: placeTower,
    upgradeTower: upgradeTower, sellTower: sellTower,
    setTargeting: setTargeting, towerAt: towerAt,
    startWave: startWave, pickTarget: pickTarget, step: step,
    castAbility: castAbility, waveProgress: waveProgress,
    upgradePreview: upgradePreview,
  };
  global.TowerDefenseLogic = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
