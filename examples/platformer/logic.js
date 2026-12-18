/**
 * Platformer — pure game logic (no engine, no DOM, no dependencies).
 *
 * The movement model is the point of this template; every number is a
 * named dial with a reason (see skills/game-feel genre table):
 *  - asymmetric gravity (fall 1.8x rise) + apex hang => no floaty jump
 *  - coyote time 100ms + input buffer 120ms => presses always register
 *  - jump cut on release => variable height without gravity hacks
 *  - ground accel/friction >> air control => tight stops, floaty steering
 * Collision is axis-separated AABB vs a tile grid (move X, resolve, move
 * Y, resolve) with one-way platforms and drop-through. Levels are ASCII
 * maps, so a level is a string a designer can diff in git.
 *
 * Loads three ways: browser <script> (window.PlatformerLogic), Node
 * require(), Node ESM via createRequire. No import/export syntax.
 */
(function (global) {
  "use strict";

  var CONFIG = {
    tile: 32,
    player: { w: 24, h: 28, maxHp: 3, invulnSec: 1.0 },
    move: {
      runSpeed: 260,        // px/s top speed (~8 tiles/s)
      groundAccel: 3000,    // reaches top speed in ~87ms: responsive
      airAccel: 2000,       // steering, not teleporting
      groundFriction: 2600, // stops in ~100ms / ~13px: no skating
    },
    jump: {
      velocity: 620,        // px/s up; height = v^2/(2g) = 128px = 4 tiles
      gravityRise: 1500,
      fallMultiplier: 1.8,  // snappy descent, kills floatiness
      apexGravityScale: 0.55, // hang time near apex for air control
      apexThreshold: 60,    // |vy| below this counts as apex
      maxFallSpeed: 780,
      cutMultiplier: 0.45,  // release early: vy *= 0.45 (short hop)
      coyoteSec: 0.10,
      bufferSec: 0.12,
      stompBounce: 430,
    },
    enemy: { w: 26, h: 22, speed: 55 },
    // Flyer (v1.7): sine-patrol enemy guarding air routes (springs,
    // stars). No gravity, no tile collision — its path is authored by
    // placement, so it can never fall into a pit or block a corridor.
    flyer: { w: 26, h: 20, rangePx: 72, periodSec: 2.6, bobPx: 14 },
    heartHeal: 1, // hearts are scarce: +1, never consumed at full HP
    // Optimization (v1.7): patrollers farther than this from the player
    // skip their update. Levels are ~2000px wide, the view is 960 — a
    // frozen patrol off-screen is invisible, and it keeps long levels
    // O(visible enemies), not O(level enemies), per step.
    activationRadiusPx: 760,
    coinScore: 100,
    starScore: 500,       // one optional star per level: completionist verb
    springVelocity: 940,  // ~9 tiles: springs are set-pieces, not jumps
    camera: { deadzoneX: 90, deadzoneY: 60, lookahead: 64, lambda: 6 },
  };

  /**
   * Analytic jump metrics for level design + balance sim. If a gap is
   * wider than maxGapTiles or a ledge higher than maxLedgeTiles, the level
   * is impossible — check with math, not by dying in playtest.
   */
  function jumpMetrics() {
    var j = CONFIG.jump;
    var height = (j.velocity * j.velocity) / (2 * j.gravityRise);
    var timeUp = j.velocity / j.gravityRise;
    var timeDown = Math.sqrt((2 * height) / (j.gravityRise * j.fallMultiplier));
    var airTime = timeUp + timeDown;
    return {
      heightPx: height,
      heightTiles: height / CONFIG.tile,
      timeToApexSec: timeUp,
      airTimeSec: airTime,
      maxGapPx: CONFIG.move.runSpeed * airTime,
      maxGapTiles: (CONFIG.move.runSpeed * airTime) / CONFIG.tile,
      // Leave a tile of margin: design to these, not the physical limit.
      safeLedgeTiles: Math.floor(height / CONFIG.tile) - 1,
      safeGapTiles: Math.floor((CONFIG.move.runSpeed * airTime) / CONFIG.tile) - 2,
    };
  }

  // Default level. Legend: # solid, = one-way, ^ hazard, o coin,
  // C checkpoint, G goal, P spawn, E patrolling enemy, S spring,
  // * star (one optional per level), K key, D locked door (solid until
  // the key is collected), H heart (+1 HP), F flyer, . empty.
  // Design rules honored (jumpMetrics): ledges <=3 tiles, gaps <=3 tiles
  // (the SAFE limits, not the 5.86-tile physical max), and no ceiling
  // over a gap jump — v1.3's ridge sat over the second pit and cut the
  // jump short; the completion bot caught it, so the level was rebuilt.
  var DEFAULT_LEVEL = [
    "................................................................",
    "................................................................",
    "................................................................",
    "............................*...................................",
    "..........................Soo...................................",
    "..........ooo............=====........F.........ooo.............",
    ".........=====..ooo................ooo.........=====............",
    ".....oooo............oooo........H........oooo...........ooo....",
    "..P.........E...K.........E..^^........C..........E....^..D..G..",
    "################...################...##########################",
    "################...################...##########################",
    "................^^^................^^^..........................",
    "................................................................",
  ];

  /**
   * Handcrafted campaign: three levels, one new idea at a time, pacing
   * teach -> build -> gauntlet. Every gap is <=3 tiles and every ledge
   * <=3 (jumpMetrics safe limits), coins arc over gaps to teach the jump
   * line, checkpoints sit just after each new hazard. A scripted bot in
   * the tests completes all three — traversability is proven, not hoped.
   * Level 2 is the original DEFAULT_LEVEL.
   */
  var LEVELS = [
    { name: "First Steps", parTimeSec: 35,
      teach: "Arrows/AD move - Space jumps - grab the key, open the door",
      rows: [
        "....................................................",
        "....................................................",
        "....................................................",
        "....................................................",
        "..............*.....................................",
        "............Sooo.............................oo.....",
        "............=====...ooo.....................====....",
        "......oooo..............................oooo........",
        "..P.............K.........C...E.....^^........D..G..",
        "####################...#############################",
        "####################...#############################",
        "....................^^^.............................",
        "....................................................",
      ] },
    { name: "Coin Ridge", parTimeSec: 50,
      teach: "Stomp enemies - key opens the door - flyers guard the air",
      rows: DEFAULT_LEVEL },
    { name: "The Gauntlet", parTimeSec: 65,
      teach: "Everything at once. Key, door, flyers - checkpoints help.",
      rows: [
        "................................................................",
        "................................................................",
        "................................................................",
        "............................*...................................",
        "..........................Soo...................................",
        "...........oo............=====........F.....ooo.................",
        "..........====.ooo..............ooo........=====.ooo............",
        ".....oooo...........ooo......H........ooo.............ooo.......",
        "..P.......E....K...C....E..^^.......C.....E..^...........ED..G..",
        "###############...##############...##############...############",
        "###############...##############...##############...############",
        "...............^^^..............^^^..............^^^............",
        "................................................................",
      ] },
  ];

  function parseLevel(rows) {
    if (!Array.isArray(rows) || rows.length === 0) {
      throw new Error("level must be a non-empty array of strings");
    }
    var height = rows.length;
    var width = Math.max.apply(null, rows.map(function (r) { return r.length; }));
    var tiles = [], coins = [], enemies = [], springs = [], stars = [];
    var keys = [], doors = [], hearts = [];
    var spawn = null, goal = null, checkpoints = [];
    for (var y = 0; y < height; y++) {
      var row = [];
      for (var x = 0; x < width; x++) {
        var ch = rows[y][x] || ".";
        var px = x * CONFIG.tile, py = y * CONFIG.tile;
        if (ch === "#" || ch === "=" || ch === "^" || ch === "D") {
          row.push(ch);
          if (ch === "D") doors.push({ x: px, y: py, open: false });
        }
        else {
          row.push(".");
          if (ch === "P") {
            if (spawn) throw new Error("level has more than one spawn (P)");
            spawn = { x: px + 4, y: py + CONFIG.tile - CONFIG.player.h };
          } else if (ch === "G") {
            if (goal) throw new Error("level has more than one goal (G)");
            goal = { x: px, y: py, w: CONFIG.tile, h: CONFIG.tile };
          } else if (ch === "o") {
            coins.push({ id: coins.length, x: px + CONFIG.tile / 2, y: py + CONFIG.tile / 2, taken: false });
          } else if (ch === "S") {
            springs.push({ id: springs.length, x: px, y: py,
              w: CONFIG.tile, h: CONFIG.tile, cooldown: 0 });
          } else if (ch === "*") {
            stars.push({ id: stars.length, x: px + CONFIG.tile / 2,
              y: py + CONFIG.tile / 2, taken: false });
          } else if (ch === "K") {
            keys.push({ id: keys.length, x: px + CONFIG.tile / 2,
              y: py + CONFIG.tile / 2, taken: false });
          } else if (ch === "H") {
            hearts.push({ id: hearts.length, x: px + CONFIG.tile / 2,
              y: py + CONFIG.tile / 2, taken: false });
          } else if (ch === "F") {
            enemies.push({
              id: enemies.length, kind: "flyer",
              x: px + 3, y: py + 6, baseX: px + 3, baseY: py + 6,
              w: CONFIG.flyer.w, h: CONFIG.flyer.h,
              vx: 0, vy: 0, alive: true, phase: (x % 7) * 0.9,
            });
          } else if (ch === "C") {
            checkpoints.push({ x: px, y: py, active: false });
          } else if (ch === "E") {
            enemies.push({
              id: enemies.length, kind: "patrol",
              x: px + 3, y: py + CONFIG.tile - CONFIG.enemy.h,
              w: CONFIG.enemy.w, h: CONFIG.enemy.h,
              vx: -CONFIG.enemy.speed, vy: 0, alive: true,
            });
          } else if (ch !== "." && ch !== " ") {
            throw new Error("unknown level character: " + JSON.stringify(ch));
          }
        }
      }
      tiles.push(row);
    }
    if (!spawn) throw new Error("level has no spawn (P)");
    if (!goal) throw new Error("level has no goal (G)");
    // A door with no key is an unwinnable level: reject at parse time,
    // not after a player has run the whole map (level-design guard).
    if (doors.length > 0 && keys.length === 0) {
      throw new Error("level has a locked door (D) but no key (K)");
    }
    return { width: width, height: height, tiles: tiles, coins: coins,
      enemies: enemies, springs: springs, stars: stars,
      keys: keys, doors: doors, hearts: hearts, doorOpen: false,
      spawn: spawn, goal: goal, checkpoints: checkpoints };
  }

  function tileAt(level, tx, ty) {
    if (tx < 0 || tx >= level.width) return "#"; // world walls
    if (ty < 0 || ty >= level.height) return ".";
    return level.tiles[ty][tx];
  }
  function isSolid(level, tx, ty) {
    var cell = tileAt(level, tx, ty);
    // Locked doors are solid; collecting the key opens every door in
    // the level (one key, one gate per level by design).
    return cell === "#" || (cell === "D" && !level.doorOpen);
  }

  // ------------------------------------------------- procedural levels
  // Seeded generator (v1.9), solvable BY CONSTRUCTION, then audited:
  // ground segments are separated only by gaps <= safeGapTiles, the key
  // always precedes the door precedes the goal, hazards/enemies sit on
  // flat ground a jump clears, and the star is spring-reachable. The
  // audit below re-derives those facts from the ASCII alone (it does
  // not trust the generator), and the tests bot-complete sampled seeds
  // while the balance sim audits 200 seeds. Handcrafted campaign is
  // untouched; generated levels are opt-in (title key G / options).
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
  var GEN_NAMES = ["Seedling", "Driftwood", "Ember", "Tidepool", "Cinder",
    "Meadow", "Quarry", "Lantern", "Thicket", "Summit"];
  function generateLevel(seed, difficulty) {
    seed = seed == null ? 1 : seed;
    var diff = difficulty === "hard" ? 2 : difficulty === "easy" ? 0 : 1;
    var rng = mulberry32(seed ^ 0x51ab);
    var width = 56 + diff * 6 + Math.floor(rng() * 6);
    var height = 13, groundRow = 9;
    var grid = [];
    for (var y = 0; y < height; y++) grid.push(new Array(width).fill("."));
    function set(x, yy, ch) {
      if (x >= 0 && x < width && yy >= 0 && yy < height) grid[yy][x] = ch;
    }
    // Ground segments: start flat, then gap/flat chunks, end flat.
    var segments = [], x = 0;
    var endFlatStart = width - 9;
    while (x < endFlatStart) {
      var flat = x === 0 ? 9 : 6 + Math.floor(rng() * 5);
      flat = Math.min(flat, endFlatStart - x);
      segments.push({ from: x, to: x + flat - 1 });
      x += flat;
      if (x >= endFlatStart) break;
      var gap = 2 + (rng() < 0.35 + diff * 0.2 ? 1 : 0); // 2..3 = safe
      // Coins arc over the gap: they teach the jump line.
      for (var gx = x; gx < x + gap; gx++) {
        set(gx, groundRow - 2, "o");
        set(gx, groundRow + 2, "^"); // pit floor hazard: falling costs
      }
      x += gap;
    }
    segments.push({ from: endFlatStart, to: width - 1 });
    segments.forEach(function (seg) {
      for (var sx = seg.from; sx <= seg.to; sx++) {
        set(sx, groundRow, "#"); set(sx, groundRow + 1, "#");
      }
    });
    // Decorate middle segments: one idea each, never on spawn/end flats.
    var mid = segments.slice(1, -1);
    // Key segment is chosen FIRST and the spring only after it: a spring
    // before the key launches a rushing player clean over it to a locked
    // door (bot-found in v1.9 dev). The key must be unavoidable.
    var keyIdx = Math.max(0, Math.floor(mid.length * 0.4));
    var cpIdx = Math.floor(mid.length / 2);
    // Spring also needs a buffer segment before the end flat, or it
    // launches the player over the door/goal (bot-found, seed 23).
    var springPool = mid.slice(keyIdx + 1, -1);
    if (!springPool.length) springPool = mid.slice(keyIdx + 1);
    var springSeg = springPool.length
      ? springPool[Math.floor(rng() * springPool.length)] : null;
    var springIdx = springSeg ? mid.indexOf(springSeg) : -1;
    mid.forEach(function (seg, i) {
      var len = seg.to - seg.from + 1, cx = seg.from + Math.floor(len / 2);
      var roll = rng();
      if (seg === springSeg) {
        set(cx, groundRow - 1, "S");
        set(cx + 2, 3, "*"); // spring apex route (optional star)
        set(cx + 1, 6, "o"); set(cx + 2, 5, "o");
      } else if (roll < 0.4 && len >= 6 && i !== keyIdx && i !== cpIdx && i !== springIdx + 1) {
        // No enemy/hazard on key/checkpoint segments, nor in the
        // spring landing zone (next segment): launching into a
        // patroller is a death the player cannot read in advance.: guarding the key
        // with a patroller makes the bot (and a rushing human) jump
        // clean over it. Key/checkpoint segments stay readable.
        // Obstacles sit EARLY in their segment (from+2): centred
        // obstacles make the clearing jump arc land in the next pit.
        set(seg.from + 2, groundRow - 1, "E"); // patroller on flat ground
        set(cx - 2, groundRow - 3, "o"); set(cx, groundRow - 4, "o");
        set(cx + 2, groundRow - 3, "o");
      } else if (roll < 0.65 && len >= 8 && i !== keyIdx && i !== cpIdx &&
          i !== springIdx + 1) {
        // Hazards sit left-of-centre with landing room before the next
        // gap: hazard-then-pit in one jump arc is a bot/human death loop.
        var hz = 1 + (rng() < 0.5 ? 1 : 0);
        for (var hx = 0; hx < hz; hx++) set(seg.from + 2 + hx, groundRow - 1, "^");
        set(cx, groundRow - 3, "o"); set(cx + 1, groundRow - 3, "o");
      } else {
        // One-way platform with coins (optional high route).
        for (var px2 = cx - 2; px2 <= cx + 2; px2++) {
          set(px2, groundRow - 4, "=");
          set(px2, groundRow - 5, "o");
        }
        if (diff === 2 && i % 3 === 2) set(cx, groundRow - 7, "F");
      }
    });
    set(2, groundRow - 1, "P");
    // Key/checkpoint placed last, on a CLEAR cell near their target
    // offset: decoration (spring/enemy) must never overwrite them, nor
    // they it. Key sits past the gap-jump landing arc (from+4): at
    // from+2 the arc over the preceding gap flies clean over it.
    var keySeg = mid[keyIdx] || segments[0];
    function placeClear(seg, target, ch) {
      for (var d = 0; d <= seg.to - seg.from; d++) {
        var cand = [target + d, target - d];
        for (var c = 0; c < 2; c++) {
          var xx = cand[c];
          if (xx >= seg.from && xx <= seg.to &&
              grid[groundRow - 1][xx] === ".") {
            set(xx, groundRow - 1, ch); return xx;
          }
        }
      }
      return -1;
    }
    if (mid[cpIdx]) placeClear(mid[cpIdx], mid[cpIdx].from + 3, "C");
    placeClear(keySeg, Math.min(keySeg.to - 1, keySeg.from + 4), "K");
    set(width - 8, groundRow - 1, "H");
    set(width - 5, groundRow - 1, "D");
    set(width - 3, groundRow - 1, "G");
    var rows = grid.map(function (r) { return r.join(""); });
    var name = GEN_NAMES[Math.abs(seed) % GEN_NAMES.length] + " #" +
      (Math.abs(seed) % 100000);
    var level = { name: name, seed: seed,
      difficulty: ["easy", "normal", "hard"][diff],
      parTimeSec: Math.round(width * 0.55),
      teach: "Generated level " + name + " - grab the key, open the door",
      rows: rows };
    level.audit = auditLevel(rows);
    return level;
  }
  /** Re-derive solvability facts from ASCII alone; never throws. */
  function auditLevel(rows) {
    var problems = [], parsed = null;
    try { parsed = parseLevel(rows); }
    catch (e) { return { ok: false, problems: [String(e.message || e)] }; }
    var m = jumpMetrics(), groundRow = 9, maxGap = 0, run = 0, seenGround = false;
    for (var x = 0; x < parsed.width; x++) {
      if (parsed.tiles[groundRow] && parsed.tiles[groundRow][x] === "#") {
        if (seenGround) maxGap = Math.max(maxGap, run);
        seenGround = true; run = 0;
      } else if (seenGround) run++;
    }
    if (maxGap > m.safeGapTiles) problems.push("gap " + maxGap + " > safe " + m.safeGapTiles);
    var keyX = parsed.keys.length ? parsed.keys[0].x : null;
    var doorX = parsed.doors.length ? parsed.doors[0].x : null;
    if (parsed.keys.length !== 1) problems.push("keys=" + parsed.keys.length);
    if (parsed.doors.length !== 1) problems.push("doors=" + parsed.doors.length);
    if (keyX != null && doorX != null && !(keyX < doorX)) problems.push("key not before door");
    if (doorX != null && !(doorX < parsed.goal.x)) problems.push("door not before goal");
    if (parsed.checkpoints.length < 1) problems.push("no checkpoint");
    if (parsed.stars.length !== 1) problems.push("stars=" + parsed.stars.length);
    if (parsed.springs.length !== 1) problems.push("springs=" + parsed.springs.length);
    return { ok: problems.length === 0, problems: problems, maxGapTiles: maxGap,
      safeGapTiles: m.safeGapTiles, coins: parsed.coins.length,
      enemies: parsed.enemies.length, width: parsed.width };
  }

  function createGame(options) {
    options = options || {};
    // Generated level (v1.9): single level, victory at goal, seed kept
    // in state so a run is shareable/reproducible.
    var generated = options.generated
      ? generateLevel(options.generated.seed, options.generated.difficulty)
      : null;
    if (generated && !generated.audit.ok) {
      throw new Error("generated level failed audit: " +
        generated.audit.problems.join("; "));
    }
    // Custom rows = single level (victory at goal). Otherwise campaign:
    // start at options.levelIndex (default 0), goal advances levels.
    var campaign = !options.level && !generated;
    var levelIndex = campaign
      ? Math.max(0, Math.min(LEVELS.length - 1, options.levelIndex || 0)) : -1;
    var meta = generated || (campaign ? LEVELS[levelIndex] : null);
    var level = parseLevel(options.level || meta.rows);
    return {
      status: "menu", // menu -> playing <-> paused -> level-complete -> ... -> victory
      time: 0, levelTime: 0, score: 0, coinsCollected: 0, deaths: 0,
      starsCollected: 0, hasKey: false, keysCollected: 0, heartsCollected: 0,
      campaign: campaign, levelIndex: levelIndex,
      generatedSeed: generated ? generated.seed : null,
      assist: !!options.assist, // v1.10 pity: see assistLevel()
      totalCoins: level.coins.length,
      levelName: meta ? meta.name : "Custom level",
      teach: meta ? meta.teach : "",
      parTimeSec: meta ? meta.parTimeSec : null,
      level: level,
      player: {
        x: level.spawn.x, y: level.spawn.y,
        w: CONFIG.player.w, h: CONFIG.player.h,
        vx: 0, vy: 0, facing: 1, grounded: false,
        coyote: 0, jumpBuffer: 0, dropTimer: 0,
        hp: CONFIG.player.maxHp, maxHp: CONFIG.player.maxHp, invuln: 0,
      },
      respawn: { x: level.spawn.x, y: level.spawn.y },
      camera: { x: 0, y: 0 },
      view: options.view || { w: 960, h: 540 },
    };
  }

  /** Advance after "level-complete": fresh level, cumulative totals kept. */
  function advanceLevel(state) {
    if (state.status !== "level-complete" || !state.campaign) return false;
    var next = createGame({ levelIndex: state.levelIndex + 1, view: state.view });
    next.status = "playing";
    next.time = state.time; next.score = state.score;
    next.coinsCollected = state.coinsCollected; next.deaths = state.deaths;
    next.starsCollected = state.starsCollected;
    next.keysCollected = state.keysCollected;
    next.heartsCollected = state.heartsCollected;
    next.assist = state.assist;
    // hasKey resets: each level has its own key/door pair.
    // Difficulty hearts must survive the level transition (renderer set
    // maxHp on the first level only; resetting to 3 here was a bug).
    next.player.maxHp = state.player.maxHp;
    next.player.hp = Math.min(state.player.maxHp,
      Math.max(1, state.player.hp));
    Object.assign(state, next);
    return true;
  }

  /** Pity assist (v1.10, opt-in): +1 level per 2 deaths, cap 3.
   * Widens coyote/buffer windows only — jump physics unchanged, so
   * audited levels stay audited; help is timing, not new geometry. */
  function assistLevel(state) {
    if (!state.assist) return 0;
    return Math.min(3, Math.floor(state.deaths / 2));
  }

  function summary(state) {
    var parCoins = LEVELS.reduce(function (n, l) {
      return n + parseLevel(l.rows).coins.length;
    }, 0);
    var generated = state.generatedSeed != null;
    return {
      won: state.status === "victory", generatedSeed: state.generatedSeed,
      score: state.score,
      parScore: generated
        ? Math.max(1, state.totalCoins) * CONFIG.coinScore * 0.6
        : parCoins * CONFIG.coinScore * 0.6,
      coins: state.coinsCollected, deaths: state.deaths,
      stars: state.starsCollected, parStars: LEVELS.length,
      keys: state.keysCollected, hearts: state.heartsCollected,
      assistLevel: assistLevel(state),
      timeSec: state.time,
      parTimeSec: generated ? state.parTimeSec
        : LEVELS.reduce(function (n, l) { return n + l.parTimeSec; }, 0),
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

  function overlaps(a, bx, by, bw, bh) {
    return a.x < bx + bw && a.x + a.w > bx && a.y < by + bh && a.y + a.h > by;
  }

  /** Move an AABB body horizontally, resolving against solid tiles. */
  function moveX(level, body, dt) {
    body.x += body.vx * dt;
    var t = CONFIG.tile;
    var top = Math.floor(body.y / t), bottom = Math.floor((body.y + body.h - 1) / t);
    if (body.vx > 0) {
      var tx = Math.floor((body.x + body.w) / t);
      for (var ty = top; ty <= bottom; ty++) {
        if (isSolid(level, tx, ty)) { body.x = tx * t - body.w; body.vx = 0; body.hitWall = true; break; }
      }
    } else if (body.vx < 0) {
      var tx2 = Math.floor(body.x / t);
      for (var ty2 = top; ty2 <= bottom; ty2++) {
        if (isSolid(level, tx2, ty2)) { body.x = (tx2 + 1) * t; body.vx = 0; body.hitWall = true; break; }
      }
    }
  }

  /**
   * Move vertically. One-way platforms (=) collide only when falling onto
   * them from above and not dropping through — jump up through, land on top.
   * Returns true if the body landed this step.
   */
  function moveY(level, body, dt, dropThrough) {
    var prevBottom = body.y + body.h;
    body.y += body.vy * dt;
    var t = CONFIG.tile;
    var left = Math.floor(body.x / t), right = Math.floor((body.x + body.w - 1) / t);
    var landed = false;
    if (body.vy > 0) {
      var ty = Math.floor((body.y + body.h) / t);
      for (var tx = left; tx <= right; tx++) {
        var cell = tileAt(level, tx, ty);
        var oneWayLanding = cell === "=" && !dropThrough &&
          prevBottom <= ty * t + 1;
        if (isSolid(level, tx, ty) || oneWayLanding) {
          body.y = ty * t - body.h; body.vy = 0; landed = true; break;
        }
      }
    } else if (body.vy < 0) {
      var ty2 = Math.floor(body.y / t);
      for (var tx2 = left; tx2 <= right; tx2++) {
        if (isSolid(level, tx2, ty2)) { body.y = (ty2 + 1) * t; body.vy = 0; break; }
      }
    }
    return landed;
  }

  function hurtPlayer(state, events, cause) {
    var p = state.player;
    if (p.invuln > 0) return;
    p.hp -= 1;
    p.invuln = CONFIG.player.invulnSec;
    events.push({ type: "hurt", cause: cause, hp: p.hp, x: p.x + p.w / 2, y: p.y });
    if (p.hp <= 0) respawnPlayer(state, events, cause);
  }

  function respawnPlayer(state, events, cause) {
    var p = state.player;
    state.deaths += 1;
    p.hp = p.maxHp;
    p.x = state.respawn.x; p.y = state.respawn.y;
    p.vx = 0; p.vy = 0; p.invuln = CONFIG.player.invulnSec;
    events.push({ type: "respawn", cause: cause, deaths: state.deaths });
  }

  function updateEnemy(state, e, dt) {
    if (!e.alive) return;
    if (e.kind === "flyer") {
      // Deterministic sine patrol around the authored anchor: position
      // is a pure function of level time, so activation culling can
      // never desync it and replays stay exact.
      var f = CONFIG.flyer;
      var t = state.levelTime * (Math.PI * 2 / f.periodSec) + e.phase;
      e.x = e.baseX + Math.sin(t) * f.rangePx;
      e.y = e.baseY + Math.sin(t * 2) * f.bobPx;
      e.vx = Math.cos(t) * f.rangePx * (Math.PI * 2 / f.periodSec);
      return;
    }
    var level = state.level, t = CONFIG.tile;
    e.hitWall = false;
    var dirBefore = e.vx >= 0 ? 1 : -1;
    e.vy = Math.min(CONFIG.jump.maxFallSpeed,
      e.vy + CONFIG.jump.gravityRise * CONFIG.jump.fallMultiplier * dt);
    moveX(level, e, dt);
    var landed = moveY(level, e, dt, false);
    if (e.hitWall) e.vx = -dirBefore * CONFIG.enemy.speed;
    if (landed) {
      // Turn at ledges: no solid/one-way tile ahead-below means turn around
      // (patrols guard a platform instead of walking off it).
      var dir = e.vx >= 0 ? 1 : -1;
      var aheadX = Math.floor((dir > 0 ? e.x + e.w + 2 : e.x - 2) / t);
      var belowY = Math.floor((e.y + e.h + 2) / t);
      var ground = tileAt(level, aheadX, belowY);
      if (ground !== "#" && ground !== "=") {
        e.vx = -dir * CONFIG.enemy.speed;
      } else if (e.vx === 0) {
        e.vx = dir * CONFIG.enemy.speed;
      }
    }
    if (e.y > level.height * t + 64) e.alive = false; // fell out of world
  }

  function updateCamera(state, dt) {
    var p = state.player, cam = state.camera, view = state.view;
    var cfg = CONFIG.camera;
    var targetX = p.x + p.w / 2 + p.facing * cfg.lookahead - view.w / 2;
    var targetY = p.y + p.h / 2 - view.h / 2;
    // Deadzone: only chase once the player leaves the central box.
    var dx = targetX - cam.x, dy = targetY - cam.y;
    if (Math.abs(dx) > cfg.deadzoneX) {
      targetX = cam.x + dx - Math.sign(dx) * cfg.deadzoneX;
    } else targetX = cam.x;
    if (Math.abs(dy) > cfg.deadzoneY) {
      targetY = cam.y + dy - Math.sign(dy) * cfg.deadzoneY;
    } else targetY = cam.y;
    var k = 1 - Math.exp(-cfg.lambda * dt); // frame-rate independent
    cam.x += (targetX - cam.x) * k;
    cam.y += (targetY - cam.y) * k;
    var maxX = Math.max(0, state.level.width * CONFIG.tile - view.w);
    var maxY = Math.max(0, state.level.height * CONFIG.tile - view.h);
    cam.x = Math.max(0, Math.min(maxX, cam.x));
    cam.y = Math.max(0, Math.min(maxY, cam.y));
  }

  /**
   * Advance the simulation. input = {left, right, jumpPressed (edge),
   * jumpHeld, down}. Returns events (jump/land/coin/checkpoint/stomp/
   * hurt/respawn/victory) so the renderer plays feedback from facts.
   */
  function step(state, input, dt) {
    var events = [];
    if (state.status !== "playing") return events;
    dt = Math.min(dt, 1 / 30); // clamp spikes; caller substeps if needed
    input = input || {};
    var p = state.player, level = state.level;
    var mv = CONFIG.move, jp = CONFIG.jump;
    state.time += dt;
    state.levelTime += dt;
    p.invuln = Math.max(0, p.invuln - dt);
    p.dropTimer = Math.max(0, p.dropTimer - dt);

    // --- timers first: buffer/coyote are what make controls feel fair
    var assist = assistLevel(state);
    if (input.jumpPressed) p.jumpBuffer = jp.bufferSec + assist * 0.01;
    else p.jumpBuffer = Math.max(0, p.jumpBuffer - dt);
    if (p.grounded) p.coyote = jp.coyoteSec + assist * 0.015;
    else p.coyote = Math.max(0, p.coyote - dt);

    // --- horizontal: accelerate toward input, friction when none (ground)
    var dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    if (dir !== 0) {
      p.facing = dir;
      var accel = p.grounded ? mv.groundAccel : mv.airAccel;
      p.vx += dir * accel * dt;
      p.vx = Math.max(-mv.runSpeed, Math.min(mv.runSpeed, p.vx));
    } else if (p.grounded) {
      var decel = mv.groundFriction * dt;
      p.vx = Math.abs(p.vx) <= decel ? 0 : p.vx - Math.sign(p.vx) * decel;
    }
    p.hitWall = false;
    moveX(level, p, dt);

    // --- jump: buffered press + (grounded or coyote) fires exactly once
    var wantsDrop = input.down && input.jumpPressed && p.grounded;
    if (wantsDrop) {
      p.dropTimer = 0.22; // fall through one-way platforms briefly
      p.jumpBuffer = 0;
      p.grounded = false;
    } else if (p.jumpBuffer > 0 && (p.grounded || p.coyote > 0)) {
      p.vy = -jp.velocity;
      p.grounded = false;
      p.coyote = 0;
      p.jumpBuffer = 0;
      events.push({ type: "jump" });
    }

    // --- gravity: rise / apex hang / fast fall, jump cut on release
    var gravity = jp.gravityRise;
    if (p.vy > 0) gravity *= jp.fallMultiplier;
    else if (Math.abs(p.vy) < jp.apexThreshold) gravity *= jp.apexGravityScale;
    var wasFalling = p.vy > 0;
    p.vy = Math.min(jp.maxFallSpeed, p.vy + gravity * dt);
    if (!input.jumpHeld && p.vy < 0 && !p.jumpCutApplied) {
      // Only cut once per jump, and only while rising from a real jump.
      if (p.vy < -jp.velocity * 0.35) {
        p.vy *= jp.cutMultiplier;
        p.jumpCutApplied = true;
      }
    }
    if (p.grounded) p.jumpCutApplied = false;

    var fallSpeedBeforeLand = p.vy;
    var landed = moveY(level, p, dt, p.dropTimer > 0);
    if (landed && !p.grounded && wasFalling) {
      events.push({ type: "land", fallSpeed: fallSpeedBeforeLand, x: p.x + p.w / 2, y: p.y + p.h });
    }
    p.grounded = landed;
    if (landed) p.jumpCutApplied = false;

    // Buffered jump fires the frame we land (press slightly early = jump).
    if (landed && p.jumpBuffer > 0) {
      p.vy = -jp.velocity;
      p.grounded = false;
      p.jumpBuffer = 0;
      events.push({ type: "jump", buffered: true });
    }

    // --- hazards + falling out of the world
    var t = CONFIG.tile;
    var cx = Math.floor((p.x + p.w / 2) / t), cy = Math.floor((p.y + p.h - 4) / t);
    if (tileAt(level, cx, cy) === "^") {
      hurtPlayer(state, events, "hazard");
      if (state.player.hp > 0) { p.vy = -jp.stompBounce; p.grounded = false; }
    }
    if (p.y > level.height * t + 32) respawnPlayer(state, events, "fall");

    // --- enemies: patrol, stomp vs hurt
    for (var i = 0; i < level.enemies.length; i++) {
      var e = level.enemies[i];
      // Activation culling: far patrollers freeze off-screen (flyers
      // are time-functions, so they are always exact when reached).
      if (Math.abs(e.x - p.x) <= CONFIG.activationRadiusPx) {
        updateEnemy(state, e, dt);
      }
      if (!e.alive || !overlaps(p, e.x, e.y, e.w, e.h)) continue;
      var stomping = p.vy > 60 && (p.y + p.h) - e.y < e.h * 0.7;
      if (stomping) {
        e.alive = false;
        p.vy = input.jumpHeld ? -jp.velocity * 0.92 : -jp.stompBounce;
        p.jumpCutApplied = true; // bounce height is fixed, not cut
        state.score += 200;
        events.push({ type: "stomp", enemyId: e.id, x: e.x + e.w / 2, y: e.y });
      } else if (p.invuln <= 0) {
        hurtPlayer(state, events, "enemy");
        p.vx = (p.x < e.x ? -1 : 1) * 200;
        p.vy = -260;
      }
    }

    // --- pickups, checkpoints, goal
    for (var c = 0; c < level.coins.length; c++) {
      var coin = level.coins[c];
      if (!coin.taken && overlaps(p, coin.x - 9, coin.y - 9, 18, 18)) {
        coin.taken = true;
        state.coinsCollected += 1;
        state.score += CONFIG.coinScore;
        events.push({ type: "coin", collected: state.coinsCollected,
          total: level.coins.length, x: coin.x, y: coin.y });
      }
    }
    // --- springs: launch on contact from above/side, never while rising
    // through them; per-spring cooldown stops retrigger inside the tile.
    for (var sp = 0; sp < level.springs.length; sp++) {
      var spring = level.springs[sp];
      spring.cooldown = Math.max(0, spring.cooldown - dt);
      if (spring.cooldown <= 0 && p.vy > -100 &&
          overlaps(p, spring.x, spring.y + 14, spring.w, spring.h - 14)) {
        p.vy = -CONFIG.springVelocity;
        p.grounded = false;
        p.jumpCutApplied = true; // spring height is fixed, not cut by release
        spring.cooldown = 0.3;
        events.push({ type: "spring", x: spring.x + t / 2, y: spring.y });
      }
    }
    for (var st = 0; st < level.stars.length; st++) {
      var star = level.stars[st];
      if (!star.taken && overlaps(p, star.x - 11, star.y - 11, 22, 22)) {
        star.taken = true;
        state.starsCollected += 1;
        state.score += CONFIG.starScore;
        events.push({ type: "star", collected: state.starsCollected,
          x: star.x, y: star.y });
      }
    }
    for (var kk = 0; kk < level.keys.length; kk++) {
      var keyItem = level.keys[kk];
      if (!keyItem.taken && overlaps(p, keyItem.x - 10, keyItem.y - 10, 20, 20)) {
        keyItem.taken = true;
        state.hasKey = true;
        state.keysCollected += 1;
        events.push({ type: "key", x: keyItem.x, y: keyItem.y });
        if (level.doors.length > 0 && !level.doorOpen) {
          level.doorOpen = true;
          level.doors.forEach(function (d) { d.open = true; });
          events.push({ type: "door-open", x: level.doors[0].x + t / 2,
            y: level.doors[0].y });
        }
      }
    }
    for (var hh = 0; hh < level.hearts.length; hh++) {
      var heart = level.hearts[hh];
      // Not consumed at full HP: a heart you walk past healthy is a
      // heart waiting for the trip back (same rule as arena pickups).
      if (!heart.taken && p.hp < p.maxHp &&
          overlaps(p, heart.x - 10, heart.y - 10, 20, 20)) {
        heart.taken = true;
        p.hp = Math.min(p.maxHp, p.hp + CONFIG.heartHeal);
        state.heartsCollected += 1;
        events.push({ type: "heart", hp: p.hp, x: heart.x, y: heart.y });
      }
    }
    for (var k2 = 0; k2 < level.checkpoints.length; k2++) {
      var cp = level.checkpoints[k2];
      if (!cp.active && overlaps(p, cp.x, cp.y, t, t)) {
        cp.active = true;
        state.respawn = { x: cp.x + 4, y: cp.y + t - p.h };
        events.push({ type: "checkpoint", x: cp.x + t / 2, y: cp.y });
      }
    }
    if (overlaps(p, level.goal.x, level.goal.y, level.goal.w, level.goal.h)) {
      if (state.campaign && state.levelIndex < LEVELS.length - 1) {
        state.status = "level-complete";
        events.push({ type: "level-complete", levelIndex: state.levelIndex,
          levelName: state.levelName, levelTime: state.levelTime,
          parTimeSec: state.parTimeSec, score: state.score,
          coins: state.coinsCollected, deaths: state.deaths,
          stars: state.starsCollected,
          nextName: LEVELS[state.levelIndex + 1].name });
      } else {
        state.status = "victory";
        events.push({ type: "victory", time: state.time, score: state.score,
          coins: state.coinsCollected, deaths: state.deaths });
      }
    }

    updateCamera(state, dt);
    return events;
  }

  var api = {
    CONFIG: CONFIG, DEFAULT_LEVEL: DEFAULT_LEVEL, LEVELS: LEVELS,
    advanceLevel: advanceLevel, summary: summary,
    generateLevel: generateLevel, auditLevel: auditLevel, mulberry32: mulberry32,
    jumpMetrics: jumpMetrics, parseLevel: parseLevel, tileAt: tileAt,
    assistLevel: assistLevel,
    createGame: createGame, startGame: startGame, togglePause: togglePause,
    step: step,
  };
  global.PlatformerLogic = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
