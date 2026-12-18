/**
 * Adaptive director + telemetry + replay audit (v1.10) — pure, no DOM.
 *
 * Fairness contract: adaptation is BOUNDED, SLOW, and VISIBLE. The
 * multiplier can never leave [min, max] (default 0.80–1.25, so it can
 * soften or sharpen a run but never rewrite it), it moves at a capped
 * rate with a deadband (no oscillation chasing noise), and every
 * adjustment is reportable so the player/HUD can see it happened.
 * Assist (pity) is capped the same way: help after repeated failure,
 * never enough to make failure impossible.
 *
 * Telemetry is a bounded ring (oldest dropped, drop count reported) —
 * analytics must never become a memory leak. Replay checksums quantize
 * floats before hashing so identical seeded runs verify bit-for-bit
 * and the first divergent frame is pinpointed, not guessed.
 *
 * Loads three ways: browser <script> (window.Director), Node require(),
 * Node ESM via createRequire. No import/export syntax.
 */
(function (global) {
  "use strict";
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  var DIRECTOR_DEFAULTS = {
    min: 0.8, max: 1.25, target: 0.55, deadband: 0.07,
    gain: 0.9, maxRatePerSec: 0.012, emaTauSec: 4,
  };

  /**
   * createDirector(options?) -> { update(performance01, dtSec),
   * multiplier, ema, adjustments, snapshot() }
   * performance01: 0 = struggling, 1 = dominating. Above target+deadband
   * pressure rises; below target-deadband it eases; inside, nothing moves.
   */
  function createDirector(options) {
    var o = Object.assign({}, DIRECTOR_DEFAULTS, options || {});
    if (!(o.min > 0 && o.min < 1 && o.max > 1)) {
      throw new Error("director bounds must straddle 1 (min<1<max)");
    }
    var multiplier = 1, ema = o.target, adjustments = 0, elapsed = 0;
    return {
      update: function (performance, dt) {
        dt = clamp(dt == null ? 0 : dt, 0, 1);
        elapsed += dt;
        var perf = clamp(performance, 0, 1);
        var alpha = 1 - Math.exp(-dt / o.emaTauSec);
        ema += (perf - ema) * alpha;
        var error = ema - o.target;
        if (Math.abs(error) <= o.deadband) return multiplier;
        var desired = clamp(1 + error * o.gain, o.min, o.max);
        var step = clamp(desired - multiplier,
          -o.maxRatePerSec * dt, o.maxRatePerSec * dt);
        if (step !== 0) {
          multiplier = clamp(multiplier + step, o.min, o.max);
          adjustments += 1;
        }
        return multiplier;
      },
      get multiplier() { return multiplier; },
      get ema() { return ema; },
      get adjustments() { return adjustments; },
      snapshot: function () {
        return { multiplier: multiplier, ema: ema,
          adjustments: adjustments, elapsedSec: elapsed,
          bounds: [o.min, o.max] };
      },
    };
  }

  /**
   * Pity/assist after repeated failure. Level rises every 2 fails,
   * capped at 3: coyote +45ms max, buffer +30ms max, damage taken
   * x0.85 min. Generous enough to feel, too small to trivialize.
   */
  function assistForFails(fails) {
    var level = clamp(Math.floor(Math.max(0, fails || 0) / 2), 0, 3);
    return {
      level: level,
      coyoteBonusSec: level * 0.015,
      bufferBonusSec: level * 0.01,
      damageTakenMul: 1 - level * 0.05,
    };
  }

  /** Bounded telemetry ring with counts, funnel, and percentiles. */
  function createTelemetry(capacity) {
    var cap = Math.max(16, capacity || 512);
    var items = [], dropped = 0;
    return {
      record: function (type, t, value) {
        if (items.length >= cap) { items.shift(); dropped += 1; }
        items.push({ type: String(type), t: t || 0,
          value: value == null ? null : value });
      },
      summary: function () {
        var counts = {};
        items.forEach(function (it) {
          counts[it.type] = (counts[it.type] || 0) + 1;
        });
        return { total: items.length, dropped: dropped, counts: counts };
      },
      /** Conversion through ordered steps: [{step,count,fromPrev,fromFirst}] */
      funnel: function (steps) {
        var counts = this.summary().counts;
        var first = counts[steps[0]] || 0, prev = first;
        return steps.map(function (step, i) {
          var count = counts[step] || 0;
          var row = { step: step, count: count,
            fromPrev: i === 0 ? 1 : (prev ? count / prev : 0),
            fromFirst: first ? count / first : 0 };
          prev = count;
          return row;
        });
      },
      percentile: function (type, p) {
        var vals = items.filter(function (it) {
          return it.type === type && it.value != null;
        }).map(function (it) { return it.value; })
          .sort(function (a, b) { return a - b; });
        if (!vals.length) return null;
        var idx = clamp(Math.ceil((p / 100) * vals.length) - 1,
          0, vals.length - 1);
        return vals[idx];
      },
      list: function () { return items.slice(); },
    };
  }

  /** FNV-1a over quantized values: stable across runs/platforms. */
  function checksum(values) {
    var hash = 0x811c9dc5;
    function mix(n) {
      hash ^= n & 0xff; hash = Math.imul(hash, 0x01000193);
      hash ^= (n >> 8) & 0xff; hash = Math.imul(hash, 0x01000193);
      hash ^= (n >> 16) & 0xff; hash = Math.imul(hash, 0x01000193);
      hash ^= (n >> 24) & 0xff; hash = Math.imul(hash, 0x01000193);
    }
    (values || []).forEach(function (v) {
      if (typeof v === "number") mix(Math.round(v * 1000) | 0);
      else {
        var s = String(v);
        for (var i = 0; i < s.length; i++) mix(s.charCodeAt(i));
      }
    });
    return (hash >>> 0).toString(16).padStart(8, "0");
  }

  /** Compare two replay checksum trails; pinpoint first divergence. */
  function verifyReplay(expected, actual) {
    var n = Math.min(expected.length, actual.length);
    for (var i = 0; i < n; i++) {
      if (expected[i] !== actual[i]) {
        return { ok: false, firstDivergence: i, checked: n };
      }
    }
    return { ok: expected.length === actual.length,
      firstDivergence: expected.length === actual.length ? -1 : n,
      checked: n };
  }

  var api = {
    DIRECTOR_DEFAULTS: DIRECTOR_DEFAULTS,
    createDirector: createDirector,
    assistForFails: assistForFails,
    createTelemetry: createTelemetry,
    checksum: checksum, verifyReplay: verifyReplay,
  };
  global.Director = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
