/**
 * loot.js — seeded weighted loot tables with a pity guarantee and an
 * exact expected-value audit, from first principles (no libraries).
 *
 * Why: "1% drop" authored by feel is usually wrong twice — the table
 * weights do not produce the advertised odds once pity/dupe rules
 * bite, and nobody can replay a player's bad-luck streak. Here the
 * RNG is seeded (mulberry32), odds are computed exactly from the
 * weights, pity is a hard cap on dry streaks (not a vague boost),
 * and audit() Monte-Carlo-checks the realised rates against the
 * exact odds so a balance change that breaks the promise fails a
 * test instead of shipping.
 *
 * Load via <script> (window.Loot), require(), or ESM createRequire.
 * No import/export syntax, matching the other shared modules.
 */
(function (global) {
  "use strict";

  // mulberry32: tiny deterministic PRNG, period 2^32. Same seed =>
  // same sequence on every platform (integer math only).
  function createRng(seed) {
    var state = (seed >>> 0) || 1;
    return {
      next: function () {
        state = (state + 0x6D2B79F5) >>> 0;
        var t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      },
      get state() { return state; },
    };
  }

  /**
   * entries: [{id, weight, value?}] — weight > 0, ids unique.
   * options.pity: {id, maxDry} — after maxDry consecutive rolls
   * without `id`, the next roll is forced to `id`. maxDry >= 1.
   * Throws on an invalid table: a broken table must fail at boot,
   * never silently drop nothing.
   */
  function createTable(entries, options) {
    options = options || {};
    if (!Array.isArray(entries) || entries.length === 0) {
      throw new Error("loot table needs at least one entry");
    }
    var seen = {}, total = 0;
    entries.forEach(function (e) {
      if (!e || typeof e.id !== "string" || !e.id) throw new Error("loot entry missing id");
      if (seen[e.id]) throw new Error("duplicate loot id: " + e.id);
      seen[e.id] = true;
      if (!(typeof e.weight === "number" && isFinite(e.weight) && e.weight > 0)) {
        throw new Error("loot weight must be finite and > 0: " + e.id);
      }
      total += e.weight;
    });
    var pity = options.pity || null;
    if (pity) {
      if (!seen[pity.id]) throw new Error("pity id not in table: " + pity.id);
      if (!(Number.isInteger(pity.maxDry) && pity.maxDry >= 1)) {
        throw new Error("pity.maxDry must be an integer >= 1");
      }
    }
    var rng = createRng(options.seed == null ? 1 : options.seed);
    var dry = 0, rolls = 0;

    function roll() {
      rolls++;
      var picked;
      if (pity && dry >= pity.maxDry) {
        picked = entries.filter(function (e) { return e.id === pity.id; })[0];
      } else {
        var r = rng.next() * total, acc = 0;
        picked = entries[entries.length - 1];
        for (var i = 0; i < entries.length; i++) {
          acc += entries[i].weight;
          if (r < acc) { picked = entries[i]; break; }
        }
      }
      dry = pity && picked.id === pity.id ? 0 : dry + 1;
      return picked.id;
    }

    // Exact per-roll odds WITHOUT pity (pity only raises the pity
    // item's long-run rate; audit() measures that realised rate).
    function odds() {
      var out = {};
      entries.forEach(function (e) { out[e.id] = e.weight / total; });
      return out;
    }

    // Exact expected value per roll without pity, from entry.value.
    function expectedValue() {
      return entries.reduce(function (s, e) {
        return s + (e.weight / total) * (e.value || 0);
      }, 0);
    }

    /**
     * Monte-Carlo audit on a FRESH table with the given seed, so the
     * live table's sequence is untouched. Returns realised rates,
     * the longest dry streak for the pity item, and whether every
     * non-pity rate sits within `tolerance` (absolute) of exact odds.
     */
    function audit(n, seed, tolerance) {
      var t = createTable(entries, { seed: seed == null ? 12345 : seed, pity: pity });
      var counts = {}, longestDry = 0, curDry = 0;
      entries.forEach(function (e) { counts[e.id] = 0; });
      for (var i = 0; i < n; i++) {
        var id = t.roll();
        counts[id]++;
        if (pity) {
          curDry = id === pity.id ? 0 : curDry + 1;
          if (curDry > longestDry) longestDry = curDry;
        }
      }
      var exact = odds(), rates = {}, within = true;
      entries.forEach(function (e) { rates[e.id] = counts[e.id] / n; });
      // Pity steals share from every non-pity entry proportionally,
      // so compare non-pity rates against their pity-adjusted share,
      // not the raw odds (raw comparison fails every honest table).
      var pityShare = pity ? rates[pity.id] : 0;
      var restExact = pity ? 1 - exact[pity.id] : 1;
      entries.forEach(function (e) {
        if (pity && e.id === pity.id) return;
        var expected = exact[e.id] / restExact * (1 - pityShare);
        if (Math.abs(rates[e.id] - expected) > (tolerance || 0.01)) within = false;
      });
      return { n: n, rates: rates, exact: exact, longestDry: longestDry,
               pityHeld: !pity || longestDry <= pity.maxDry, withinTolerance: within };
    }

    return {
      roll: roll, odds: odds, expectedValue: expectedValue, audit: audit,
      get rolls() { return rolls; },
      get dryStreak() { return dry; },
    };
  }

  var api = { createRng: createRng, createTable: createTable };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.Loot = api;
})(typeof window !== "undefined" ? window : globalThis);
