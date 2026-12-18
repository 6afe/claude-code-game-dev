/**
 * Juice / game-feel library — pure math, no engine, no DOM, no dependencies.
 *
 * Every effect here is a small deterministic state machine the renderer
 * polls each frame: trauma shake, hit-stop, squash-and-stretch, pooled
 * particles, floating text, combo pitch, springs, and a feedback budget
 * table that maps game events to proportional effects. Accessibility is
 * built in, not bolted on: shake and flash are scaled by settings, flash
 * alpha is hard-capped, and reduce-motion zeroes shake/particles.
 *
 * Loads three ways: browser <script> (window.Juice), Node require(), and
 * Node ESM via createRequire. Keep it that way: no import/export syntax.
 * Pair with skills/game-feel for the tuning rationale behind the numbers.
 */
(function (global) {
  "use strict";

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function lerp(a, b, t) { return a + (b - a) * t; }

  /** Frame-rate-independent exponential damping (camera, UI follow). */
  function damp(current, target, lambda, dt) {
    return lerp(current, target, 1 - Math.exp(-lambda * dt));
  }

  // ---------------------------------------------------------------- easing
  // All easings map t in [0,1] -> progress; outBack overshoots past 1 on
  // purpose (pop-in), the rest stay inside [0,1]. Clamp t, not the output.
  var EASINGS = {
    linear: function (t) { return clamp(t, 0, 1); },
    inQuad: function (t) { t = clamp(t, 0, 1); return t * t; },
    outQuad: function (t) { t = clamp(t, 0, 1); return 1 - (1 - t) * (1 - t); },
    inOutQuad: function (t) {
      t = clamp(t, 0, 1);
      return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    },
    outCubic: function (t) { t = clamp(t, 0, 1); return 1 - Math.pow(1 - t, 3); },
    outBack: function (t) {
      t = clamp(t, 0, 1);
      var s = 1.70158; // classic overshoot; ~10% past target
      return 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2);
    },
    outElastic: function (t) {
      t = clamp(t, 0, 1);
      if (t === 0 || t === 1) return t;
      return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * (2 * Math.PI / 3)) + 1;
    },
    outBounce: function (t) {
      t = clamp(t, 0, 1);
      var n1 = 7.5625, d1 = 2.75;
      if (t < 1 / d1) return n1 * t * t;
      if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
      if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
      return n1 * (t -= 2.625 / d1) * t + 0.984375;
    },
  };

  // ---------------------------------------------------------- trauma shake
  /**
   * Trauma-based shake (Squirrel Eiserloh's GDC model): events add trauma
   * (0..1), shake amplitude = trauma^2 so small hits barely move the
   * camera and big hits dominate, trauma decays linearly. Offsets use
   * summed sines at incommensurate frequencies — smooth, not jitter, and
   * deterministic for a given seed phase (testable, replay-safe).
   */
  function createTrauma(options) {
    options = options || {};
    var maxOffset = options.maxOffset == null ? 14 : options.maxOffset; // px
    var maxRotation = options.maxRotation == null ? 0.035 : options.maxRotation; // rad
    var decay = options.decay == null ? 1.4 : options.decay; // trauma/sec
    var phase = (options.seed == null ? 7 : options.seed) * 1.618;
    var trauma = 0, time = 0;
    return {
      add: function (amount) { trauma = clamp(trauma + amount, 0, 1); },
      get trauma() { return trauma; },
      /**
       * settings: { screenShake: 0..1, reduceMotion: bool }.
       * Returns {x, y, rotation, shake} to add to the camera transform.
       */
      update: function (dt, settings) {
        settings = settings || {};
        time += dt;
        trauma = Math.max(0, trauma - decay * dt);
        var scale = settings.reduceMotion ? 0
          : clamp(settings.screenShake == null ? 1 : settings.screenShake, 0, 1);
        var shake = trauma * trauma * scale;
        // Two sine octaves per axis; frequencies avoid visible periodicity.
        var nx = Math.sin(time * 47.3 + phase) * 0.6 + Math.sin(time * 29.7 + phase * 2) * 0.4;
        var ny = Math.cos(time * 53.1 + phase * 3) * 0.6 + Math.sin(time * 31.9 + phase) * 0.4;
        var nr = Math.sin(time * 41.7 + phase * 5);
        return {
          x: nx * maxOffset * shake || 0, // || 0 normalizes -0
          y: ny * maxOffset * shake || 0,
          rotation: nr * maxRotation * shake || 0,
          shake: shake,
        };
      },
    };
  }

  // --------------------------------------------------------------- hit-stop
  /**
   * Freeze-frame: for `seconds` of real time the game world runs at
   * `frozenScale` (near zero, not zero, so particles/UI can keep a pulse).
   * Overlapping triggers take the max, never stack — stacking hit-stop is
   * how combat turns to mud. Caller: worldDt = realDt * update(realDt).
   */
  function createHitStop(options) {
    options = options || {};
    var frozenScale = options.frozenScale == null ? 0.05 : options.frozenScale;
    var remaining = 0;
    return {
      trigger: function (seconds) { remaining = Math.max(remaining, seconds); },
      get active() { return remaining > 0; },
      update: function (realDt) {
        if (remaining <= 0) return 1;
        remaining = Math.max(0, remaining - realDt);
        return frozenScale;
      },
    };
  }

  // ------------------------------------------------------- squash & stretch
  /**
   * Volume-preserving squash: amount > 0 stretches tall (jump), < 0
   * squashes wide (land). sy = 1/sx keeps area constant, which is what
   * makes it read as soft-body instead of scaling. Renderer multiplies
   * sprite size by {sx, sy} anchored at the feet.
   */
  function squashScale(amount) {
    var a = clamp(amount, -0.45, 0.6);
    var sy = 1 + a;
    return { sx: 1 / sy, sy: sy };
  }

  /** Decaying squash impulse: trigger(-0.3) on land, poll scale(dt). */
  function createSquash(options) {
    options = options || {};
    var recovery = options.recovery == null ? 9 : options.recovery; // /sec
    var amount = 0, velocity = 0;
    return {
      trigger: function (a) { amount = clamp(a, -0.45, 0.6); velocity = 0; },
      update: function (dt) {
        // Critically-damped-ish spring back to 0 with a slight overshoot.
        var stiffness = recovery * recovery;
        var damping = 2 * Math.sqrt(stiffness) * 0.72;
        velocity += (-stiffness * amount - damping * velocity) * dt;
        amount += velocity * dt;
        if (Math.abs(amount) < 0.001 && Math.abs(velocity) < 0.01) {
          amount = 0; velocity = 0;
        }
        return squashScale(amount);
      },
      get amount() { return amount; },
    };
  }

  // -------------------------------------------------------------- particles
  /**
   * Fixed-capacity particle pool: zero allocation after construction, so
   * bursts never hitch the frame they celebrate. When full, the oldest
   * particle is recycled (ring buffer) instead of growing unbounded.
   */
  function createParticles(capacity) {
    capacity = capacity || 512;
    var pool = [];
    for (var i = 0; i < capacity; i++) {
      pool.push({ alive: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1,
        size: 3, gravity: 0, drag: 0, color: "#fff" });
    }
    var cursor = 0, aliveCount = 0;
    function spawn(x, y, vx, vy, life, size, gravity, drag, color) {
      var p = pool[cursor];
      cursor = (cursor + 1) % capacity;
      if (!p.alive) aliveCount++;
      p.alive = true; p.x = x; p.y = y; p.vx = vx; p.vy = vy;
      p.life = life; p.maxLife = life; p.size = size;
      p.gravity = gravity; p.drag = drag; p.color = color;
      return p;
    }
    return {
      get aliveCount() { return aliveCount; },
      get capacity() { return capacity; },
      /**
       * burst(x, y, {count, speed, spread(rad, default full circle),
       * angle, life, size, gravity, drag, color, rng, reduceMotion})
       * rng defaults to Math.random; pass a seeded RNG for replays/tests.
       */
      burst: function (x, y, opts) {
        opts = opts || {};
        if (opts.reduceMotion) return 0;
        var count = opts.count == null ? 12 : opts.count;
        var speed = opts.speed == null ? 180 : opts.speed;
        var spread = opts.spread == null ? Math.PI * 2 : opts.spread;
        var angle = opts.angle == null ? -Math.PI / 2 : opts.angle;
        var life = opts.life == null ? 0.5 : opts.life;
        var rng = opts.rng || Math.random;
        for (var n = 0; n < count; n++) {
          var a = angle + (rng() - 0.5) * spread;
          var s = speed * (0.35 + rng() * 0.85);
          spawn(x, y, Math.cos(a) * s, Math.sin(a) * s,
            life * (0.6 + rng() * 0.7), opts.size == null ? 3 : opts.size,
            opts.gravity == null ? 500 : opts.gravity,
            opts.drag == null ? 1.5 : opts.drag,
            opts.color || "#fff");
        }
        return count;
      },
      update: function (dt) {
        for (var i = 0; i < capacity; i++) {
          var p = pool[i];
          if (!p.alive) continue;
          p.life -= dt;
          if (p.life <= 0) { p.alive = false; aliveCount--; continue; }
          var dragFactor = Math.exp(-p.drag * dt);
          p.vx *= dragFactor;
          p.vy = p.vy * dragFactor + p.gravity * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
        }
      },
      /** Visit alive particles with fade alpha 0..1 (renderer draws). */
      forEach: function (fn) {
        for (var i = 0; i < capacity; i++) {
          var p = pool[i];
          if (p.alive) fn(p, clamp(p.life / p.maxLife, 0, 1));
        }
      },
      clear: function () {
        for (var i = 0; i < capacity; i++) pool[i].alive = false;
        aliveCount = 0;
      },
    };
  }

  // ----------------------------------------------------------- floating text
  /** Damage numbers / score popups: rise, ease-out scale pop, fade. */
  function createFloaters(capacity, options) {
    capacity = capacity || 64;
    options = options || {};
    var items = [];
    function reduceMotion() {
      return typeof options.reduceMotion === "function"
        ? !!options.reduceMotion() : !!options.reduceMotion;
    }
    return {
      add: function (x, y, text, opts) {
        opts = opts || {};
        if (items.length >= capacity) items.shift(); // drop oldest, never grow
        // Reduce-motion: text still informs, it just does not travel.
        var calm = reduceMotion() || opts.reduceMotion;
        items.push({ x: x, y: y, text: String(text), age: 0,
          life: opts.life == null ? 0.8 : opts.life,
          rise: calm ? 0 : (opts.rise == null ? 46 : opts.rise),
          color: opts.color || "#fff", size: opts.size == null ? 16 : opts.size });
      },
      update: function (dt) {
        for (var i = items.length - 1; i >= 0; i--) {
          items[i].age += dt;
          if (items[i].age >= items[i].life) items.splice(i, 1);
        }
      },
      /** Snapshot for the renderer: y/scale/alpha already eased. */
      list: function () {
        return items.map(function (it) {
          var t = it.age / it.life;
          return {
            x: it.x, y: it.y - it.rise * EASINGS.outCubic(t),
            text: it.text, color: it.color, size: it.size,
            scale: 0.6 + 0.4 * EASINGS.outBack(clamp(t * 3, 0, 1)),
            alpha: t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4,
          };
        });
      },
      get count() { return items.length; },
    };
  }

  // ------------------------------------------------------------------ audio
  /** Rising pitch per combo step: +1 semitone each, capped at an octave. */
  function comboPitch(combo, base) {
    var steps = clamp(Math.floor(combo) || 0, 0, 12);
    return (base == null ? 1 : base) * Math.pow(2, steps / 12);
  }

  /** Deterministic ±variation so repeated sounds don't fatigue. */
  function pitchVariation(rng, amount) {
    var a = amount == null ? 0.07 : amount; // ±7% default
    return 1 + ((rng || Math.random)() * 2 - 1) * a;
  }

  // ----------------------------------------------------------------- spring
  /** Scalar spring for UI scale / camera zoom pops. Settles, no jitter. */
  function createSpring(options) {
    options = options || {};
    var stiffness = options.stiffness == null ? 180 : options.stiffness;
    var dampingRatio = options.dampingRatio == null ? 0.72 : options.dampingRatio;
    var value = options.value == null ? 0 : options.value;
    var target = value, velocity = 0;
    return {
      set: function (v) { value = v; target = v; velocity = 0; },
      to: function (t) { target = t; },
      impulse: function (v) { velocity += v; },
      update: function (dt) {
        // Substep so stiff springs stay stable at low frame rates.
        var steps = Math.max(1, Math.ceil(dt / (1 / 240)));
        var h = dt / steps;
        var damping = 2 * Math.sqrt(stiffness) * dampingRatio;
        for (var i = 0; i < steps; i++) {
          velocity += (-stiffness * (value - target) - damping * velocity) * h;
          value += velocity * h;
        }
        if (Math.abs(value - target) < 0.0005 && Math.abs(velocity) < 0.005) {
          value = target; velocity = 0;
        }
        return value;
      },
      get value() { return value; },
      get settled() { return value === target && velocity === 0; },
    };
  }

  // --------------------------------------------------------------- trails
  /**
   * Afterimage trail (v1.7): pooled ghost snapshots for dash/spring/
   * projectile motion. Renderer draws list() oldest->newest with the
   * returned alpha; add() is rate-limited by minInterval so a 120Hz
   * display does not double the ghosts of a 60Hz one. Reduce-motion
   * refuses new ghosts entirely (motion trails are exactly what that
   * setting exists to remove).
   */
  function createTrail(capacity) {
    capacity = capacity || 24;
    var ghosts = [], sinceAdd = Infinity;
    return {
      add: function (x, y, opts) {
        opts = opts || {};
        if (opts.reduceMotion) return false;
        var minInterval = opts.minInterval == null ? 0.03 : opts.minInterval;
        if (sinceAdd < minInterval) return false;
        sinceAdd = 0;
        if (ghosts.length >= capacity) ghosts.shift();
        ghosts.push({ x: x, y: y, angle: opts.angle || 0,
          scale: opts.scale == null ? 1 : opts.scale,
          color: opts.color || "#fff", age: 0,
          life: opts.life == null ? 0.28 : opts.life });
        return true;
      },
      update: function (dt) {
        sinceAdd += dt;
        for (var i = ghosts.length - 1; i >= 0; i--) {
          ghosts[i].age += dt;
          if (ghosts[i].age >= ghosts[i].life) ghosts.splice(i, 1);
        }
      },
      list: function () {
        return ghosts.map(function (g) {
          return { x: g.x, y: g.y, angle: g.angle, scale: g.scale,
            color: g.color, alpha: 0.45 * (1 - g.age / g.life) };
        });
      },
      clear: function () { ghosts.length = 0; },
      get count() { return ghosts.length; },
    };
  }

  // -------------------------------------------------------------- slow-mo
  /**
   * Slow-motion (v1.7): like hit-stop but graded — world time eases
   * down to `scale` and back instead of freezing. For elite kills /
   * near-miss moments where a full freeze would feel like a hitch.
   * Overlapping triggers take the strongest (lowest) scale and the
   * longest remaining time, never multiply. Caller multiplies dt by
   * update(realDt), same contract as hit-stop; combine with
   * Math.min(hitStopScale, slowMoScale).
   */
  function createSlowMo() {
    var remaining = 0, total = 0, floor = 1;
    return {
      trigger: function (scale, seconds) {
        var s2 = clamp(scale, 0.05, 1);
        floor = remaining > 0 ? Math.min(floor, s2) : s2;
        remaining = Math.max(remaining, seconds);
        total = Math.max(total, remaining);
      },
      get active() { return remaining > 0; },
      update: function (realDt) {
        if (remaining <= 0) { floor = 1; total = 0; return 1; }
        remaining = Math.max(0, remaining - realDt);
        if (remaining <= 0) { floor = 1; total = 0; return 1; }
        // Ease in/out over the window: deepest at the middle.
        var f = total > 0 ? 1 - remaining / total : 1;
        var depth = Math.sin(Math.min(1, f) * Math.PI);
        return 1 - (1 - floor) * depth;
      },
    };
  }

  // ---------------------------------------------------------- feedback budget
  /**
   * Proportional feedback: magnitude maps to event importance, so a coin
   * never shakes like a boss death (feedback inflation). flashAlpha is
   * hard-capped at 0.35 — full-screen saturated flashes are a
   * photosensitivity hazard, not juice. Settings scale shake/flash and
   * reduce-motion removes shake + particles entirely.
   */
  var FEEDBACK = {
    pickup:    { hitStop: 0,     trauma: 0,    flashAlpha: 0,    particles: 6,  pitchSteps: 1 },
    enemyHit:  { hitStop: 0.03,  trauma: 0.08, flashAlpha: 0,    particles: 8,  pitchSteps: 0 },
    enemyDeath:{ hitStop: 0.06,  trauma: 0.18, flashAlpha: 0.08, particles: 18, pitchSteps: 0 },
    playerHurt:{ hitStop: 0.09,  trauma: 0.45, flashAlpha: 0.22, particles: 12, pitchSteps: 0 },
    levelUp:   { hitStop: 0.05,  trauma: 0.12, flashAlpha: 0.15, particles: 36, pitchSteps: 4 },
    bossDeath: { hitStop: 0.16,  trauma: 0.8,  flashAlpha: 0.3,  particles: 90, pitchSteps: 0 },
    // v1.6 verbs: dash/spring are movement (readable, near-zero shake so
    // they never fight control), star is a rare pickup, ability is a
    // player-triggered set-piece between enemyDeath and bossDeath.
    dash:      { hitStop: 0,     trauma: 0.04, flashAlpha: 0,    particles: 10, pitchSteps: 2 },
    spring:    { hitStop: 0,     trauma: 0.03, flashAlpha: 0,    particles: 8,  pitchSteps: 3 },
    star:      { hitStop: 0.04,  trauma: 0.06, flashAlpha: 0.1,  particles: 30, pitchSteps: 5 },
    ability:   { hitStop: 0.1,   trauma: 0.5,  flashAlpha: 0.18, particles: 48, pitchSteps: 0 },
    // v1.7 verbs: elite kill sits between enemyDeath and bossDeath;
    // heart/key/door are reward reads (no shake — they are good news);
    // shatter is a synergy proc: visible, never screen-moving.
    eliteKill: { hitStop: 0.1,   trauma: 0.35, flashAlpha: 0.14, particles: 42, pitchSteps: 0 },
    heart:     { hitStop: 0,     trauma: 0,    flashAlpha: 0.06, particles: 16, pitchSteps: 3 },
    key:       { hitStop: 0.03,  trauma: 0,    flashAlpha: 0.08, particles: 20, pitchSteps: 4 },
    door:      { hitStop: 0.05,  trauma: 0.15, flashAlpha: 0.05, particles: 24, pitchSteps: 0 },
    shatter:   { hitStop: 0.02,  trauma: 0.05, flashAlpha: 0,    particles: 14, pitchSteps: 2 },
    // v1.9 milestone: combo thresholds only (5/10/15/25/40), so the
    // celebration stays rare enough to mean something.
    milestone: { hitStop: 0.05,  trauma: 0.12, flashAlpha: 0.1,  particles: 34, pitchSteps: 6 },
  };
  var COMBO_MILESTONES = [5, 10, 15, 25, 40, 60];
  /** Label when a combo count crosses a milestone, else null. Pure. */
  function comboMilestone(combo) {
    if (COMBO_MILESTONES.indexOf(combo) < 0) return null;
    return combo >= 25 ? "UNSTOPPABLE x" + combo
      : combo >= 15 ? "RAMPAGE x" + combo : "Combo x" + combo + "!";
  }
  var MAX_FLASH_ALPHA = 0.35;

  function feedbackFor(event, settings) {
    var base = FEEDBACK[event];
    if (!base) throw new Error("unknown feedback event: " + event);
    settings = settings || {};
    var shakeScale = settings.reduceMotion ? 0
      : clamp(settings.screenShake == null ? 1 : settings.screenShake, 0, 1);
    var flashScale = clamp(
      settings.flashIntensity == null ? 1 : settings.flashIntensity, 0, 1);
    return {
      hitStop: base.hitStop,
      trauma: base.trauma * shakeScale,
      flashAlpha: Math.min(MAX_FLASH_ALPHA, base.flashAlpha * flashScale),
      particles: settings.reduceMotion ? 0 : base.particles,
      pitchSteps: base.pitchSteps,
    };
  }

  /**
   * Intensity-scaled feedback (v1.10): director/combo intensity in
   * [0.5, 1.5] scales trauma/particles/hit-stop, but accessibility
   * still wins (reduce-motion zeroes via feedbackFor first) and flash
   * stays hard-capped. Intensity can celebrate, never blind.
   */
  function feedbackForScaled(event, settings, intensity) {
    var f = feedbackFor(event, settings);
    var k = clamp(intensity == null ? 1 : intensity, 0.5, 1.5);
    return {
      hitStop: Math.min(0.18, f.hitStop * k),
      trauma: clamp(f.trauma * k, 0, 1),
      flashAlpha: Math.min(MAX_FLASH_ALPHA, f.flashAlpha * k),
      particles: Math.round(f.particles * k),
      pitchSteps: f.pitchSteps,
    };
  }

  var api = {
    clamp: clamp, lerp: lerp, damp: damp, EASINGS: EASINGS,
    createTrauma: createTrauma, createHitStop: createHitStop,
    squashScale: squashScale, createSquash: createSquash,
    createParticles: createParticles, createFloaters: createFloaters,
    comboPitch: comboPitch, pitchVariation: pitchVariation,
    createSpring: createSpring, createTrail: createTrail,
    COMBO_MILESTONES: COMBO_MILESTONES, comboMilestone: comboMilestone,
    createSlowMo: createSlowMo,
    FEEDBACK: FEEDBACK, MAX_FLASH_ALPHA: MAX_FLASH_ALPHA,
    feedbackFor: feedbackFor, feedbackForScaled: feedbackForScaled,
  };
  global.Juice = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
