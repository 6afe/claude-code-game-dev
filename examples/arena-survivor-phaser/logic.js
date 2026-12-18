/**
 * Arena Survivor — pure game logic (no engine, no DOM, no dependencies).
 *
 * This module is the single source of truth for the game rules. The Phaser
 * page (index.html) renders this state and feeds it input; the Node test
 * (logic.test.mjs) steps it headlessly. The Godot template mirrors these
 * constants and formulas in GDScript, and the balance simulation imports
 * CONFIG / difficultyAt / enemyStats from here — so tuning a number here
 * changes the game, the tests' expectations, and the sim together.
 *
 * Loads three ways: browser <script> (window.ArenaLogic), Node require(),
 * and Node ESM via createRequire. Keep it that way: no import/export syntax.
 */
(function (global) {
  "use strict";

  var CONFIG = {
    arena: { width: 960, height: 540 },
    durationSec: 180, // survive this long to win
    maxEnemiesAlive: 60,
    player: {
      radius: 14, speed: 220, maxHp: 100,
      damage: 12, fireIntervalSec: 0.22, invulnSec: 0.6, // i-frames after a hit
      // Dash: short burst + brief i-frames on a real cooldown. It is an
      // escape verb, not a second movement speed — cooldown >> duration.
      dashSpeed: 640, dashSec: 0.16, dashCooldownSec: 2.2, dashInvulnSec: 0.22,
    },
    bullet: { radius: 4, speed: 520, lifeSec: 1.2, knockback: 150 },
    enemies: {
      chaser: { radius: 14, hp: 24, speed: 95, contactDamage: 10, score: 100, xp: 1 },
      fast:   { radius: 11, hp: 16, speed: 165, contactDamage: 8, score: 150, xp: 2 },
      tank:   { radius: 24, hp: 110, speed: 55, contactDamage: 20, score: 400, xp: 5 },
    },
    gem: { radius: 7, magnetRadius: 130, magnetSpeed: 380 },
    // Elites (v1.7): every Nth regular spawn after the teach phase is a
    // gold-ringed variant — tankier, knockback-resistant, worth 3x, and
    // it drops a pickup. Deterministic (spawn count, not RNG) so the
    // pressure uplift is auditable in the balance sim (section 10).
    elite: { every: 18, minTimeSec: 45, hpMul: 2.6, radiusBonus: 5,
             scoreMul: 3, xpMul: 3, knockbackResist: 0.65 },
    // Elite drops: heart heals (not consumed at full HP — save it),
    // magnet vacuums every gem on the field. Both expire, so detouring
    // for one is a decision with a clock, not free loot.
    pickup: { radius: 11, lifeSec: 14, heartHeal: 22 },
    survivalScorePerSec: 10,
  };

  /** Deterministic RNG (mulberry32). Same seed => same spawns, every run. */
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

  function circlesOverlap(ax, ay, ar, bx, by, br) {
    var dx = ax - bx, dy = ay - by, r = ar + br;
    return dx * dx + dy * dy <= r * r;
  }

  /**
   * Uniform spatial hash (v1.7 optimization): separation and bullet
   * collision were O(n^2)/O(bullets*enemies). At the 60-enemy cap that
   * was fine, but templates get forked past their caps — this keeps
   * neighbour queries near O(1) per entity. queryCircle returns items
   * whose CENTRE is within r + item.radius of (x, y) candidates from
   * the overlapped cells; callers still do the exact circle test, so
   * results are identical to brute force, only cheaper. Iteration
   * order is cell order; step() uses enemy indices where order
   * affects outcomes, preserving determinism.
   */
  function createSpatialHash(cellSize) {
    var size = cellSize || 64;
    var cells = new Map();
    function cellKey(cx, cy) { return cx + "," + cy; }
    return {
      cellSize: size,
      clear: function () { cells.clear(); },
      insert: function (item) {
        var k = cellKey(Math.floor(item.x / size), Math.floor(item.y / size));
        var bucket = cells.get(k);
        if (!bucket) { bucket = []; cells.set(k, bucket); }
        bucket.push(item);
      },
      queryCircle: function (x, y, r, out) {
        out = out || [];
        var minCx = Math.floor((x - r) / size), maxCx = Math.floor((x + r) / size);
        var minCy = Math.floor((y - r) / size), maxCy = Math.floor((y + r) / size);
        for (var cx = minCx; cx <= maxCx; cx++) {
          for (var cy = minCy; cy <= maxCy; cy++) {
            var bucket = cells.get(cellKey(cx, cy));
            if (bucket) for (var i = 0; i < bucket.length; i++) out.push(bucket[i]);
          }
        }
        return out;
      },
      get cellCount() { return cells.size; },
    };
  }

  /** Is regular spawn #count (1-based) at time t an elite? Pure + auditable. */
  function isEliteSpawn(count, t) {
    return t >= CONFIG.elite.minTimeSec && count > 0 &&
      count % CONFIG.elite.every === 0;
  }

  function xpForLevel(level) {
    // XP needed to go from `level` to level+1: 7, 12, 17, 22, ...
    // (Balance sim §3: this lands a full run at level ~10; the steeper
    // 8 + 7/level curve ended runs at level 8 and starved late upgrades.)
    return 7 + (level - 1) * 5;
  }

  /**
   * Difficulty at elapsed time t (seconds). One place, used by the game,
   * the tests, and the balance sim. Pressure ratio (incoming enemy HP per
   * minute vs player kill capacity) ramps ~0.47 -> ~1.22 over the run:
   * comfortable early, deliberately overwhelming in the final stretch,
   * where winning means surviving, not clearing the arena.
   */
  function difficultyAt(t) {
    var minute = t / 60;
    return {
      spawnIntervalSec: Math.max(0.65, 1.4 - t * 0.004),
      hpScale: 1 + minute * 0.3,
      speedScale: 1 + Math.min(0.25, minute * 0.06),
      weights: { // type mix shifts toward fast/tank over time
        chaser: Math.max(0.55, 0.75 - minute * 0.07),
        fast: Math.min(0.3, 0.2 + minute * 0.035),
        tank: Math.min(0.15, 0.05 + minute * 0.035),
      },
    };
  }

  function enemyStats(type, t) {
    var base = CONFIG.enemies[type];
    var d = difficultyAt(t);
    return {
      type: type, radius: base.radius,
      hp: Math.round(base.hp * d.hpScale),
      speed: base.speed * d.speedScale,
      contactDamage: base.contactDamage, score: base.score, xp: base.xp,
    };
  }

  /**
   * Player power under the BALANCED rotation (damage/fire-rate/heal):
   * the balance-sim baseline. Since v1.6 the player CHOOSES 1 of 3
   * upgrades per level (see UPGRADES), so a real build can beat this
   * DPS line (all-damage/multishot) or trade it for utility/survival.
   * The sim checks both the baseline and the greedy ceiling.
   */
  function playerStatsAtLevel(level) {
    var damage = CONFIG.player.damage;
    var fireIntervalSec = CONFIG.player.fireIntervalSec;
    for (var l = 2; l <= level; l++) {
      var pick = (l - 2) % 3;
      if (pick === 0) damage *= 1.15;
      else if (pick === 1) fireIntervalSec *= 0.92;
      // pick === 2 is a heal; no DPS change
    }
    return { damage: damage, fireIntervalSec: fireIntervalSec, dps: damage / fireIntervalSec };
  }

  /**
   * Authored pacing phases over the 180s run (fractions of duration, so
   * shorter test runs keep the shape). A flat linear ramp teaches nothing
   * and never lets the player breathe: teach -> build -> spike ->
   * breather -> climax, with telegraphed surge bursts at phase peaks.
   * difficultyAt() still owns the numeric ramp (balance sim §2); phases
   * own the *shape* — banners, surges, and what the player is learning.
   */
  var PHASES = [
    { at: 0.00, name: "teach",    banner: "Move with WASD - hold Space to fire" },
    { at: 0.17, name: "build",    banner: "Collect gems to level up" },
    { at: 0.42, name: "spike",    banner: "Surge incoming!" },
    { at: 0.58, name: "breather", banner: "Breathe. Grab the gems." },
    { at: 0.75, name: "climax",   banner: "Final stretch - survive!" },
  ];
  // Surge bursts: authored set-pieces, not RNG. Ring = chasers around the
  // player at fair distance; pack = fast flankers; escort = tank + guards.
  var SURGES = [
    { at: 0.50, kind: "ring",   count: 8 },
    { at: 0.72, kind: "pack",   count: 6 },
    { at: 0.92, kind: "escort", count: 5 },
  ];
  function phaseAt(t, durationSec) {
    var f = durationSec > 0 ? t / durationSec : 0, current = PHASES[0];
    for (var i = 0; i < PHASES.length; i++) {
      if (f >= PHASES[i].at) current = PHASES[i];
    }
    return current;
  }

  /**
   * Upgrade pool for the level-up choice (v1.6). Agency was the missing
   * verb: auto-rotation meant level-ups happened TO the player. Each
   * level offers 3 distinct eligible upgrades (seeded shuffle, caps
   * enforced, heal only when hurt); the world freezes in step() until
   * chooseUpgrade() resolves it, so the choice is a decision, not a
   * reflex test. options.autoUpgrade restores the old rotation for
   * bots/headless runs that cannot choose.
   */
  var UPGRADES = [
    { id: "damage",    label: "+15% damage",        desc: "Kill faster",        maxStacks: 99 },
    { id: "firerate",  label: "+8% fire rate",      desc: "Shoot faster",       maxStacks: 8 },
    { id: "multishot", label: "+1 projectile",      desc: "Spread shot",        maxStacks: 2 },
    { id: "pierce",    label: "Bullets pierce +1",  desc: "Hit through lines",  maxStacks: 2 },
    { id: "speed",     label: "+8% move speed",     desc: "Kite better",        maxStacks: 5 },
    { id: "magnet",    label: "+45% gem magnet",    desc: "Level faster",       maxStacks: 4 },
    { id: "maxhp",     label: "+20 max HP, heal 20", desc: "Survive longer",    maxStacks: 5 },
    { id: "heal",      label: "Heal 35",            desc: "Recover now",        maxStacks: 99 },
  ];
  function upgradeById(id) {
    for (var i = 0; i < UPGRADES.length; i++) {
      if (UPGRADES[i].id === id) return UPGRADES[i];
    }
    return null;
  }
  function eligibleUpgrades(state) {
    return UPGRADES.filter(function (u) {
      if ((state.upgradeCounts[u.id] || 0) >= u.maxStacks) return false;
      if (u.id === "heal" && state.player.hp >= state.player.maxHp) return false;
      return true;
    });
  }
  function rollOffers(state) {
    var pool = eligibleUpgrades(state).slice();
    // Seeded Fisher-Yates: same seed + same choices => same offers.
    for (var i = pool.length - 1; i > 0; i--) {
      var j = Math.floor(state.rng() * (i + 1));
      var tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
    }
    state.currentOffers = pool.slice(0, 3).map(function (u) { return u.id; });
    return state.currentOffers;
  }
  function applyUpgrade(state, id) {
    var p = state.player;
    if (id === "damage") p.damage *= 1.15;
    else if (id === "firerate") p.fireIntervalSec *= 0.92;
    else if (id === "multishot") p.projectiles += 1;
    else if (id === "pierce") p.pierce += 1;
    else if (id === "speed") p.speed *= 1.08;
    else if (id === "magnet") p.magnetRadius *= 1.45;
    else if (id === "maxhp") { p.maxHp += 20; p.hp = Math.min(p.maxHp, p.hp + 20); }
    else if (id === "heal") p.hp = Math.min(p.maxHp, p.hp + 35);
    state.upgradeCounts[id] = (state.upgradeCounts[id] || 0) + 1;
  }
  /**
   * Resolve one pending level-up choice. Returns {ok:true, upgrade,
   * label, pending, offers} or {ok:false, reason} with reason in
   * no-pending-choice | not-offered. Invalid choices never consume
   * the pending level-up.
   */
  function chooseUpgrade(state, id) {
    if (!state.pendingChoices) return { ok: false, reason: "no-pending-choice" };
    if (state.currentOffers.indexOf(id) < 0) {
      return { ok: false, reason: "not-offered", offers: state.currentOffers.slice() };
    }
    applyUpgrade(state, id);
    state.upgradesChosen += 1;
    state.pendingChoices -= 1;
    if (state.pendingChoices > 0) rollOffers(state);
    else state.currentOffers = [];
    return { ok: true, upgrade: id, label: upgradeById(id).label,
      pending: state.pendingChoices, offers: state.currentOffers.slice() };
  }

  /**
   * Seeded run modifiers (v1.9): opt-in replay variety. Two distinct
   * modifiers are drawn from the run seed (or named explicitly); every
   * modifier is a trade (a gain paired with a cost) and the combined
   * multipliers are bounded — balance sim section 11 audits all pairs
   * so no seed can roll a strictly-better or impossible run. Default
   * runs (no options.modifiers) are byte-for-byte the v1.8 game.
   */
  var MODIFIERS = [
    { id: "glass-cannon", label: "Glass Cannon", desc: "+30% damage, -25% max HP",
      mul: { playerDamage: 1.3, playerHp: 0.75 } },
    { id: "swarm", label: "Swarm Season", desc: "Spawns 25% faster, +25% XP",
      mul: { spawnInterval: 0.8, xp: 1.25 } },
    { id: "sturdy", label: "Sturdy Horde", desc: "Enemies +25% HP, +30% score",
      mul: { enemyHp: 1.25, score: 1.3 } },
    { id: "swift", label: "Swift Feet", desc: "+15% move speed, enemies +10% speed",
      mul: { playerSpeed: 1.15, enemySpeed: 1.1 } },
    { id: "bounty", label: "Bounty", desc: "+50% score, spawns 15% faster",
      mul: { score: 1.5, spawnInterval: 0.87 } },
    { id: "scholar", label: "Scholar", desc: "+40% XP, -15% damage",
      mul: { xp: 1.4, playerDamage: 0.85 } },
    { id: "tank-plating", label: "Tank Plating", desc: "+35% max HP, -10% move speed",
      mul: { playerHp: 1.35, playerSpeed: 0.9 } },
    { id: "frenzy", label: "Frenzy", desc: "Enemies +15% speed, +20% damage",
      mul: { enemySpeed: 1.15, playerDamage: 1.2 } },
  ];
  function modifierById(id) {
    for (var i = 0; i < MODIFIERS.length; i++) {
      if (MODIFIERS[i].id === id) return MODIFIERS[i];
    }
    return null;
  }
  /** Deterministic pair for a seed: same seed => same run, shareable. */
  function modifiersForSeed(seed) {
    var rng = mulberry32((seed == null ? 1337 : seed) ^ 0x9e3779b9);
    var pool = MODIFIERS.slice();
    for (var i = pool.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
    }
    return pool.slice(0, 2).map(function (m) { return m.id; });
  }
  function resolveModifiers(options) {
    if (!options.modifiers) return { ids: [], mul: {} };
    var ids = options.modifiers === true
      ? modifiersForSeed(options.seed) : options.modifiers;
    if (!Array.isArray(ids) || ids.length > 2) {
      throw new Error("modifiers must be true or an array of <=2 ids");
    }
    var mul = {}, seen = {};
    ids.forEach(function (id) {
      var m = modifierById(id);
      if (!m) throw new Error("unknown modifier: " + id);
      if (seen[id]) throw new Error("duplicate modifier: " + id);
      seen[id] = true;
      Object.keys(m.mul).forEach(function (k) {
        mul[k] = (mul[k] == null ? 1 : mul[k]) * m.mul[k];
      });
    });
    return { ids: ids.slice(), mul: mul };
  }

  function createGame(options) {
    options = options || {};
    var mods = resolveModifiers(options);
    var mm = mods.mul;
    var maxHp = Math.round(CONFIG.player.maxHp * (mm.playerHp || 1));
    return {
      status: "menu", // menu -> playing <-> paused -> gameover | victory
      time: 0,
      durationSec: options.durationSec || CONFIG.durationSec,
      score: 0, kills: 0, level: 1, xp: 0, xpNext: xpForLevel(1),
      player: {
        x: CONFIG.arena.width / 2, y: CONFIG.arena.height / 2,
        radius: CONFIG.player.radius,
        speed: CONFIG.player.speed * (mm.playerSpeed || 1),
        hp: maxHp, maxHp: maxHp,
        damage: CONFIG.player.damage * (mm.playerDamage || 1),
        fireIntervalSec: CONFIG.player.fireIntervalSec,
        fireCooldown: 0, invuln: 0, facing: 0,
        projectiles: 1, pierce: 0, magnetRadius: CONFIG.gem.magnetRadius,
        dashCooldown: 0, dashTimer: 0, dashDirX: 1, dashDirY: 0,
      },
      autoUpgrade: !!(options && options.autoUpgrade),
      seed: options.seed == null ? 1337 : options.seed,
      modifiers: mods.ids, modifierMul: mm,
      pendingChoices: 0, currentOffers: [],
      upgradeCounts: {}, upgradesChosen: 0,
      enemies: [], bullets: [], gems: [], pickups: [],
      spawnTimer: 0.5, nextId: 1, spawnCount: 0,
      elitesKilled: 0, pickupsTaken: 0,
      phase: "teach", surgesFired: 0,
      combo: 0, comboTimer: 0, bestCombo: 0,
      rng: mulberry32(options.seed == null ? 1337 : options.seed),
      // Adaptive director (v1.10, opt-in): bounded 0.80-1.25 spawn
      // pressure, sampled every 5s, moves <=0.06/sample, deadbanded.
      // Default off: authored pacing is the shipped balance claim.
      director: { enabled: !!options.director, multiplier: 1, ema: 0.55,
        sampleTimer: 5, killsAtSample: 0, adjustments: 0,
        minSeen: 1, maxSeen: 1 },
    };
  }

  function startGame(state) {
    if (state.status === "menu") state.status = "playing";
    return state;
  }

  function togglePause(state) {
    if (state.status === "playing") state.status = "paused";
    else if (state.status === "paused") state.status = "playing";
    return state;
  }

  function pickType(state, t) {
    var w = difficultyAt(t).weights;
    var roll = state.rng() * (w.chaser + w.fast + w.tank);
    if (roll < w.chaser) return "chaser";
    if (roll < w.chaser + w.fast) return "fast";
    return "tank";
  }

  function makeEnemy(state, type, x, y, elite) {
    var stats = enemyStats(type, state.time);
    var e = CONFIG.elite, mm = state.modifierMul || {};
    var hp = Math.round(stats.hp * (elite ? e.hpMul : 1) * (mm.enemyHp || 1));
    return {
      id: state.nextId++, type: type, x: x, y: y, elite: !!elite,
      radius: stats.radius + (elite ? e.radiusBonus : 0),
      hp: hp, maxHp: hp,
      speed: stats.speed * (mm.enemySpeed || 1),
      contactDamage: stats.contactDamage,
      score: Math.round(stats.score * (elite ? e.scoreMul : 1) * (mm.score || 1)),
      xp: Math.max(1, Math.round(stats.xp * (elite ? e.xpMul : 1) * (mm.xp || 1))),
      knockX: 0, knockY: 0, flash: 0,
    };
  }

  function spawnEnemy(state, events) {
    if (state.enemies.length >= CONFIG.maxEnemiesAlive) return;
    state.spawnCount += 1;
    var elite = isEliteSpawn(state.spawnCount, state.time);
    var type = pickType(state, state.time);
    var stats = enemyStats(type, state.time);
    // Spawn on a random arena edge, at least 220px from the player so a
    // spawn is never an unavoidable instant hit.
    var x = 0, y = 0;
    for (var attempt = 0; attempt < 8; attempt++) {
      var edge = Math.floor(state.rng() * 4);
      var u = state.rng();
      if (edge === 0) { x = u * CONFIG.arena.width; y = -stats.radius; }
      else if (edge === 1) { x = u * CONFIG.arena.width; y = CONFIG.arena.height + stats.radius; }
      else if (edge === 2) { x = -stats.radius; y = u * CONFIG.arena.height; }
      else { x = CONFIG.arena.width + stats.radius; y = u * CONFIG.arena.height; }
      var dx = x - state.player.x, dy = y - state.player.y;
      if (dx * dx + dy * dy >= 220 * 220) break;
    }
    var enemy = makeEnemy(state, type, x, y, elite);
    state.enemies.push(enemy);
    events.push({ type: "spawn", enemyId: enemy.id, enemyType: type,
      elite: elite, x: x, y: y });
    if (elite) events.push({ type: "elite-spawn", enemyId: enemy.id,
      enemyType: type, x: x, y: y });
  }

  function spawnAt(state, type, x, y, events) {
    // Surge set-pieces are authored compositions: never elite, and they
    // do not advance the elite counter (regular spawns own that clock).
    if (state.enemies.length >= CONFIG.maxEnemiesAlive) return null;
    var enemy = makeEnemy(state, type, x, y, false);
    state.enemies.push(enemy);
    events.push({ type: "spawn", enemyId: enemy.id, enemyType: type, x: x, y: y });
    return enemy;
  }

  function fireSurge(state, surge, events) {
    var p = state.player, i, angle;
    if (surge.kind === "ring") {
      for (i = 0; i < surge.count; i++) {
        angle = (i / surge.count) * Math.PI * 2;
        spawnAt(state, "chaser",
          p.x + Math.cos(angle) * 300, p.y + Math.sin(angle) * 300, events);
      }
    } else if (surge.kind === "pack") {
      var side = state.rng() < 0.5 ? -1 : 1;
      for (i = 0; i < surge.count; i++) {
        spawnAt(state, "fast",
          p.x + side * 380, 60 + i * ((CONFIG.arena.height - 120) / Math.max(1, surge.count - 1)),
          events);
      }
    } else { // escort: one tank, chaser guards around it
      var tx = p.x < CONFIG.arena.width / 2 ? CONFIG.arena.width - 40 : 40;
      spawnAt(state, "tank", tx, CONFIG.arena.height / 2, events);
      for (i = 0; i < surge.count - 1; i++) {
        angle = (i / (surge.count - 1)) * Math.PI * 2;
        spawnAt(state, "chaser",
          tx + Math.cos(angle) * 70, CONFIG.arena.height / 2 + Math.sin(angle) * 70, events);
      }
    }
    events.push({ type: "surge", kind: surge.kind, count: surge.count });
  }

  /** End-screen verdict data (renderer grades via shared/shell.js). */
  function summary(state) {
    return {
      won: state.status === "victory", score: Math.floor(state.score),
      parScore: 12000, kills: state.kills, level: state.level,
      bestCombo: state.bestCombo, upgradesChosen: state.upgradesChosen,
      elitesKilled: state.elitesKilled, pickupsTaken: state.pickupsTaken,
      modifiers: (state.modifiers || []).slice(), seed: state.seed,
      directorMultiplier: state.director ? state.director.multiplier : 1,
      directorAdjustments: state.director ? state.director.adjustments : 0,
      timeSec: state.time,
      parTimeSec: state.durationSec,
    };
  }

  function levelUp(state, events) {
    state.level += 1;
    state.xpNext = xpForLevel(state.level);
    if (state.autoUpgrade) {
      // Headless/bot mode: the balanced rotation playerStatsAtLevel models.
      var pick = (state.level - 2) % 3;
      var id = pick === 0 ? "damage" : pick === 1 ? "firerate" : "heal";
      if (id === "heal") {
        state.player.hp = Math.min(state.player.maxHp, state.player.hp + 25);
        state.upgradeCounts.heal = (state.upgradeCounts.heal || 0) + 1;
      } else applyUpgrade(state, id);
      state.upgradesChosen += 1;
      events.push({ type: "levelup", level: state.level,
        upgrade: upgradeById(id).label, offers: null });
      return;
    }
    state.pendingChoices += 1;
    if (state.currentOffers.length === 0) rollOffers(state);
    events.push({ type: "levelup", level: state.level, upgrade: null,
      offers: state.currentOffers.slice(), pending: state.pendingChoices });
  }

  /**
   * Advance the simulation. input = { moveX, moveY, aimX, aimY, firing,
   * dashPressed }
   * with move components in [-1, 1]; aimX/aimY may be null for auto-aim at
   * the nearest enemy. Returns events that happened this step
   * (spawn/shoot/hit/kill/hurt/levelup/gameover/victory) so the renderer
   * can play feedback without re-deriving rules.
   */
  function step(state, input, dt) {
    var events = [];
    if (state.status !== "playing") return events;
    // A pending upgrade choice freezes the world (decision, not reflex).
    // Callers that cannot choose must pass {autoUpgrade:true} at create.
    if (state.pendingChoices > 0) return events;
    dt = Math.min(dt, 0.05); // clamp tab-switch spikes; caller loops if needed
    input = input || {};
    var p = state.player;
    state.time += dt;
    state.score += CONFIG.survivalScorePerSec * dt;
    if (state.comboTimer > 0) {
      state.comboTimer -= dt;
      if (state.comboTimer <= 0) state.combo = 0;
    }
    var phase = phaseAt(state.time, state.durationSec);
    if (phase.name !== state.phase) {
      state.phase = phase.name;
      events.push({ type: "phase", phase: phase.name, banner: phase.banner });
    }
    while (state.surgesFired < SURGES.length &&
        state.time >= SURGES[state.surgesFired].at * state.durationSec) {
      fireSurge(state, SURGES[state.surgesFired], events);
      state.surgesFired += 1;
    }

    if (state.time >= state.durationSec) {
      state.status = "victory";
      events.push({ type: "victory", score: Math.floor(state.score) });
      return events;
    }

    // --- player movement (diagonal normalized: no sqrt(2) speed exploit)
    var mx = input.moveX || 0, my = input.moveY || 0;
    var mLen = Math.hypot(mx, my);
    if (mLen > 1) { mx /= mLen; my /= mLen; }
    p.dashCooldown = Math.max(0, p.dashCooldown - dt);
    p.dashTimer = Math.max(0, p.dashTimer - dt);
    if (input.dashPressed && p.dashCooldown <= 0) {
      var dLen = Math.hypot(mx, my);
      if (dLen > 0.01) { p.dashDirX = mx / dLen; p.dashDirY = my / dLen; }
      else { p.dashDirX = Math.cos(p.facing); p.dashDirY = Math.sin(p.facing); }
      p.dashTimer = CONFIG.player.dashSec;
      p.dashCooldown = CONFIG.player.dashCooldownSec;
      p.invuln = Math.max(p.invuln, CONFIG.player.dashInvulnSec);
      events.push({ type: "dash", x: p.x, y: p.y,
        dirX: p.dashDirX, dirY: p.dashDirY });
    }
    if (p.dashTimer > 0) {
      p.x += p.dashDirX * CONFIG.player.dashSpeed * dt;
      p.y += p.dashDirY * CONFIG.player.dashSpeed * dt;
    } else {
      p.x += mx * p.speed * dt;
      p.y += my * p.speed * dt;
    }
    p.x = Math.max(p.radius, Math.min(CONFIG.arena.width - p.radius, p.x));
    p.y = Math.max(p.radius, Math.min(CONFIG.arena.height - p.radius, p.y));
    p.invuln = Math.max(0, p.invuln - dt);
    p.fireCooldown = Math.max(0, p.fireCooldown - dt);

    // --- firing
    if (input.firing && p.fireCooldown <= 0) {
      var aimX = input.aimX, aimY = input.aimY;
      if (aimX == null || aimY == null) {
        var nearest = null, best = Infinity;
        for (var i = 0; i < state.enemies.length; i++) {
          var e0 = state.enemies[i];
          var d0 = (e0.x - p.x) * (e0.x - p.x) + (e0.y - p.y) * (e0.y - p.y);
          if (d0 < best) { best = d0; nearest = e0; }
        }
        if (nearest) { aimX = nearest.x; aimY = nearest.y; }
      }
      if (aimX != null) {
        var adx = aimX - p.x, ady = aimY - p.y;
        var aLen = Math.hypot(adx, ady) || 1;
        p.facing = Math.atan2(ady, adx);
        for (var shot = 0; shot < p.projectiles; shot++) {
          var spread = (shot - (p.projectiles - 1) / 2) * 0.14;
          var ang = p.facing + spread;
          state.bullets.push({
            id: state.nextId++, x: p.x, y: p.y, radius: CONFIG.bullet.radius,
            vx: Math.cos(ang) * CONFIG.bullet.speed,
            vy: Math.sin(ang) * CONFIG.bullet.speed,
            life: CONFIG.bullet.lifeSec, pierce: p.pierce, hitIds: [],
          });
        }
        p.fireCooldown = p.fireIntervalSec;
        events.push({ type: "shoot", x: p.x, y: p.y, angle: p.facing });
      }
    }

    // --- adaptive director sample (v1.10): performance from HP kept,
    // kill rate, and field crowding. Deterministic: same seed+inputs
    // => same adjustments (replay-safe, see shared/director.js).
    if (state.director && state.director.enabled) {
      var dir = state.director;
      dir.sampleTimer -= dt;
      if (dir.sampleTimer <= 0) {
        dir.sampleTimer = 5;
        var killRate = Math.min(1, (state.kills - dir.killsAtSample) / 25);
        dir.killsAtSample = state.kills;
        var perf = Math.max(0, Math.min(1,
          0.65 * (p.hp / p.maxHp) + 0.35 * killRate -
          0.25 * (state.enemies.length / CONFIG.maxEnemiesAlive)));
        dir.ema += (perf - dir.ema) * 0.5;
        var err = dir.ema - 0.55;
        if (Math.abs(err) > 0.07) {
          var desired = Math.max(0.8, Math.min(1.25, 1 + err * 0.9));
          var delta = Math.max(-0.06, Math.min(0.06,
            desired - dir.multiplier));
          if (Math.abs(delta) >= 0.01) {
            dir.multiplier += delta;
            dir.adjustments += 1;
            dir.minSeen = Math.min(dir.minSeen, dir.multiplier);
            dir.maxSeen = Math.max(dir.maxSeen, dir.multiplier);
            events.push({ type: "director-adjust",
              multiplier: dir.multiplier, performance: perf });
          }
        }
      }
    }

    // --- spawning
    state.spawnTimer -= dt;
    if (state.spawnTimer <= 0) {
      spawnEnemy(state, events);
      state.spawnTimer = difficultyAt(state.time).spawnIntervalSec *
        ((state.modifierMul && state.modifierMul.spawnInterval) || 1) /
        (state.director && state.director.enabled
          ? state.director.multiplier : 1);
    }

    // --- enemies: seek player + knockback decay + light separation
    var i, j, e;
    for (i = 0; i < state.enemies.length; i++) {
      e = state.enemies[i];
      var dx = p.x - e.x, dy = p.y - e.y;
      var len = Math.hypot(dx, dy) || 1;
      e.x += ((dx / len) * e.speed + e.knockX) * dt;
      e.y += ((dy / len) * e.speed + e.knockY) * dt;
      var decay = Math.exp(-8 * dt);
      e.knockX *= decay; e.knockY *= decay;
      e.flash = Math.max(0, e.flash - dt);
    }
    // Separation + bullet collision via ONE spatial hash (v1.7).
    // Bench note (examples/perf-bench.mjs): the first version built two
    // hashes and sorted candidate pairs — slower than the O(n^2) pass
    // it replaced at the 60-enemy cap. This version allocates one hash,
    // resolves pairs in place (each enemy lives in exactly one cell,
    // so _idx ordering dedupes pairs with no Set), and reuses the same
    // hash for bullets: separation moves enemies by <1px, far inside
    // the bullet query radius, and exact circle tests decide hits.
    var hash = createSpatialHash(64);
    for (i = 0; i < state.enemies.length; i++) {
      state.enemies[i]._idx = i;
      hash.insert(state.enemies[i]);
    }
    var near = [];
    for (i = 0; i < state.enemies.length; i++) {
      var a = state.enemies[i];
      near.length = 0;
      hash.queryCircle(a.x, a.y, a.radius + 32, near);
      for (j = 0; j < near.length; j++) {
        var b = near[j];
        if (b._idx <= i) continue;
        var sx = b.x - a.x, sy = b.y - a.y;
        var minDist = a.radius + b.radius;
        var distSq = sx * sx + sy * sy;
        if (distSq > 0 && distSq < minDist * minDist) {
          var dist = Math.sqrt(distSq);
          var push = ((minDist - dist) / dist) * 0.5;
          a.x -= sx * push; a.y -= sy * push;
          b.x += sx * push; b.y += sy * push;
        }
      }
    }

    // --- bullets vs enemies: highest-index overlapping candidate wins
    // (same hit choice as the old reverse linear scan, no sorting).
    for (i = state.bullets.length - 1; i >= 0; i--) {
      var bullet = state.bullets[i];
      bullet.x += bullet.vx * dt;
      bullet.y += bullet.vy * dt;
      bullet.life -= dt;
      var consumed = bullet.life <= 0 ||
        bullet.x < -20 || bullet.y < -20 ||
        bullet.x > CONFIG.arena.width + 20 || bullet.y > CONFIG.arena.height + 20;
      if (!consumed) {
        near.length = 0;
        hash.queryCircle(bullet.x, bullet.y, bullet.radius + 40, near);
        e = null;
        for (j = 0; j < near.length; j++) {
          var cand = near[j];
          if (cand.dead) continue;
          if (e && cand._idx <= e._idx) continue;
          if (!circlesOverlap(bullet.x, bullet.y, bullet.radius,
              cand.x, cand.y, cand.radius)) continue;
          if (bullet.hitIds && bullet.hitIds.indexOf(cand.id) >= 0) continue;
          e = cand;
        }
        if (e) {
          if (bullet.hitIds) bullet.hitIds.push(e.id);
          consumed = !(bullet.pierce > 0);
          if (bullet.pierce > 0) bullet.pierce -= 1;
          e.hp -= p.damage;
          e.flash = 0.09;
          var bl = Math.hypot(bullet.vx, bullet.vy) || 1;
          var kb = CONFIG.bullet.knockback *
            (e.elite ? 1 - CONFIG.elite.knockbackResist : 1);
          e.knockX += (bullet.vx / bl) * kb;
          e.knockY += (bullet.vy / bl) * kb;
          events.push({ type: "hit", enemyId: e.id, damage: p.damage, x: e.x, y: e.y });
          if (e.hp <= 0) {
            e.dead = true;
            state.enemies.splice(state.enemies.indexOf(e), 1);
            state.kills += 1;
            state.score += e.score;
            state.gems.push({ id: state.nextId++, x: e.x, y: e.y, xp: e.xp });
            state.combo = state.comboTimer > 0 ? state.combo + 1 : 1;
            state.comboTimer = 2.5;
            state.bestCombo = Math.max(state.bestCombo, state.combo);
            events.push({ type: "kill", enemyId: e.id, enemyType: e.type,
              elite: !!e.elite,
              score: e.score, x: e.x, y: e.y, combo: state.combo });
            if (e.elite) {
              state.elitesKilled += 1;
              var kind = state.rng() < 0.5 ? "heart" : "magnet";
              var drop = { id: state.nextId++, kind: kind, x: e.x, y: e.y,
                life: CONFIG.pickup.lifeSec };
              state.pickups.push(drop);
              events.push({ type: "pickup-drop", kind: kind,
                x: e.x, y: e.y });
            }
          }
        }
      }
      if (consumed) state.bullets.splice(i, 1);
    }

    // --- contact damage, gated by i-frames so a swarm is not instant death
    if (p.invuln <= 0) {
      for (i = 0; i < state.enemies.length; i++) {
        e = state.enemies[i];
        if (circlesOverlap(p.x, p.y, p.radius, e.x, e.y, e.radius)) {
          p.hp -= e.contactDamage;
          p.invuln = CONFIG.player.invulnSec;
          var kx = e.x - p.x, ky = e.y - p.y;
          var kl = Math.hypot(kx, ky) || 1;
          var ckb = 260 * (e.elite ? 1 - CONFIG.elite.knockbackResist : 1);
          e.knockX += (kx / kl) * ckb;
          e.knockY += (ky / kl) * ckb;
          events.push({ type: "hurt", damage: e.contactDamage, hp: p.hp, x: p.x, y: p.y });
          if (p.hp <= 0) {
            p.hp = 0;
            state.status = "gameover";
            events.push({ type: "gameover", score: Math.floor(state.score) });
          }
          break;
        }
      }
    }

    // --- gems: magnet toward player, collect on touch, level up
    for (i = state.gems.length - 1; i >= 0; i--) {
      var gem = state.gems[i];
      var gx = p.x - gem.x, gy = p.y - gem.y;
      var gDist = Math.hypot(gx, gy);
      if (gDist < p.magnetRadius && gDist > 0) {
        gem.x += (gx / gDist) * CONFIG.gem.magnetSpeed * dt;
        gem.y += (gy / gDist) * CONFIG.gem.magnetSpeed * dt;
      }
      if (circlesOverlap(p.x, p.y, p.radius, gem.x, gem.y, CONFIG.gem.radius)) {
        state.gems.splice(i, 1);
        state.xp += gem.xp;
        events.push({ type: "gem", xp: gem.xp, x: p.x, y: p.y });
        while (state.xp >= state.xpNext) {
          state.xp -= state.xpNext;
          levelUp(state, events);
        }
      }
    }

    // --- pickups: expire on a clock; heart waits if HP is full
    for (i = state.pickups.length - 1; i >= 0; i--) {
      var pk2 = state.pickups[i];
      pk2.life -= dt;
      if (pk2.life <= 0) {
        state.pickups.splice(i, 1);
        events.push({ type: "pickup-expired", kind: pk2.kind, x: pk2.x, y: pk2.y });
        continue;
      }
      if (!circlesOverlap(p.x, p.y, p.radius, pk2.x, pk2.y,
          CONFIG.pickup.radius)) continue;
      if (pk2.kind === "heart" && p.hp >= p.maxHp) continue; // save it
      state.pickups.splice(i, 1);
      state.pickupsTaken += 1;
      if (pk2.kind === "heart") {
        var healed = Math.min(CONFIG.pickup.heartHeal, p.maxHp - p.hp);
        p.hp += healed;
        events.push({ type: "pickup", kind: "heart", healed: healed,
          hp: p.hp, x: pk2.x, y: pk2.y });
      } else { // magnet: vacuum every gem on the field
        var vacuumed = state.gems.length, xpGain = 0;
        state.gems.forEach(function (g) { xpGain += g.xp; });
        state.gems = [];
        state.xp += xpGain;
        events.push({ type: "pickup", kind: "magnet", gems: vacuumed,
          xp: xpGain, x: pk2.x, y: pk2.y });
        while (state.xp >= state.xpNext) {
          state.xp -= state.xpNext;
          levelUp(state, events);
        }
      }
    }

    return events;
  }

  var api = {
    CONFIG: CONFIG, mulberry32: mulberry32, circlesOverlap: circlesOverlap,
    xpForLevel: xpForLevel, difficultyAt: difficultyAt, enemyStats: enemyStats,
    playerStatsAtLevel: playerStatsAtLevel,
    PHASES: PHASES, SURGES: SURGES, phaseAt: phaseAt, summary: summary,
    UPGRADES: UPGRADES, upgradeById: upgradeById,
    eligibleUpgrades: eligibleUpgrades, chooseUpgrade: chooseUpgrade,
    createSpatialHash: createSpatialHash, isEliteSpawn: isEliteSpawn,
    MODIFIERS: MODIFIERS, modifierById: modifierById,
    modifiersForSeed: modifiersForSeed,
    createGame: createGame, startGame: startGame, togglePause: togglePause,
    step: step,
  };
  global.ArenaLogic = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
