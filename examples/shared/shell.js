/**
 * Game shell — the screens and pacing around the game, as pure logic.
 *
 * Templates kept failing the same quality-gate criteria: no onboarding
 * (hard gate 4: first 60 seconds teach the game), settings that exist in
 * storage but cannot be changed in-game, and end screens with no verdict.
 * This module is those pieces as headless-testable state machines; each
 * renderer only draws what these return:
 *
 *  - createTutorial(steps): ordered objectives advanced by game events.
 *    A step completes when its event fires (or its check(state) passes),
 *    never on a timer — the player learns by doing the verb.
 *  - createSettingsMenu(settings, validate): keyboard-navigable rows
 *    (volume/shake/flash sliders, reduce-motion toggle, difficulty and
 *    language cycles). Adjusting returns validated settings the caller
 *    persists; out-of-range values cannot be produced.
 *  - createScreenFlow(): title -> playing <-> paused <-> settings,
 *    playing -> gameover|victory -> title|playing. Illegal transitions
 *    are rejected, so "pause during game over" soft-locks cannot exist.
 *  - pacing: authored intensity beats (teach/build/spike/breather/
 *    climax) interpolated over a run — the curve level/wave design
 *    follows instead of a flat linear ramp.
 *  - gradeRun(stats): S/A/B/C/D verdict + stat lines for end screens.
 *
 * Loads three ways: browser <script> (window.GameShell), Node require(),
 * Node ESM via createRequire. No DOM, no dependencies.
 */
(function (global) {
  "use strict";

  // ------------------------------------------------------------- tutorial
  /**
   * steps: [{id, text, event?, count?, check?}] — a step completes after
   * `count` (default 1) notifications of `event`, or when check(state)
   * returns true on notify("tick", state). Steps are strictly ordered:
   * doing step 3's verb early does not skip step 1's teaching.
   */
  function createTutorial(steps) {
    if (!Array.isArray(steps) || steps.length === 0) {
      throw new Error("tutorial needs at least one step");
    }
    var index = 0, seen = 0, skipped = false;
    return {
      get done() { return skipped || index >= steps.length; },
      get current() { return this.done ? null : steps[index]; },
      get progress() { return { step: Math.min(index + 1, steps.length), total: steps.length }; },
      /** Returns the completed step, or null. event: string type. */
      notify: function (event, state) {
        if (this.done) return null;
        var step = steps[index];
        var hit = step.event ? event === step.event
          : (typeof step.check === "function" && step.check(state));
        if (!hit) return null;
        seen++;
        if (seen < (step.count || 1)) return null;
        seen = 0;
        index++;
        return step;
      },
      skip: function () { skipped = true; },
      reset: function () { index = 0; seen = 0; skipped = false; },
    };
  }

  // --------------------------------------------------------- settings menu
  var ROWS = [
    { key: "masterVolume", label: "Master volume", kind: "slider" },
    { key: "sfxVolume", label: "Sound effects", kind: "slider" },
    { key: "musicVolume", label: "Music", kind: "slider" },
    { key: "screenShake", label: "Screen shake", kind: "slider" },
    { key: "flashIntensity", label: "Flash intensity", kind: "slider" },
    { key: "reduceMotion", label: "Reduce motion", kind: "toggle" },
    { key: "difficulty", label: "Difficulty", kind: "cycle",
      values: ["easy", "normal", "hard"] },
    { key: "language", label: "Language", kind: "cycle",
      values: ["en", "ar"] },
    { key: "showFps", label: "Show FPS", kind: "toggle" },
    { key: "muted", label: "Mute all sound", kind: "toggle" },
    { key: "highContrast", label: "High contrast", kind: "toggle" },
  ];

  /**
   * createSettingsMenu(settings, validate?) — validate is
   * SaveSettings.validateSettings when available; without it, values are
   * clamped locally. handleKey("up"|"down"|"left"|"right") moves/adjusts
   * and returns true when settings changed (caller persists + redraws).
   */
  function createSettingsMenu(settings, validate) {
    var current = validate ? validate(settings) : Object.assign({}, settings);
    var cursor = 0;
    function apply() {
      if (validate) current = validate(current);
      return true;
    }
    return {
      get settings() { return current; },
      get cursor() { return cursor; },
      rows: function () {
        return ROWS.map(function (row, i) {
          var v = current[row.key];
          var display = row.kind === "slider"
            ? Math.round((v || 0) * 10) + "/10"
            : row.kind === "toggle" ? (v ? "on" : "off") : String(v);
          return { key: row.key, label: row.label, kind: row.kind,
            display: display, selected: i === cursor };
        });
      },
      handleKey: function (key) {
        if (key === "up") { cursor = (cursor + ROWS.length - 1) % ROWS.length; return false; }
        if (key === "down") { cursor = (cursor + 1) % ROWS.length; return false; }
        if (key !== "left" && key !== "right") return false;
        var dir = key === "right" ? 1 : -1;
        var row = ROWS[cursor];
        if (row.kind === "slider") {
          var next = Math.round(((current[row.key] || 0) + dir * 0.1) * 10) / 10;
          current[row.key] = Math.max(0, Math.min(1, next));
        } else if (row.kind === "toggle") {
          current[row.key] = !current[row.key];
        } else {
          var idx = row.values.indexOf(current[row.key]);
          idx = (idx + dir + row.values.length) % row.values.length;
          current[row.key] = row.values[idx];
        }
        return apply();
      },
    };
  }

  // ------------------------------------------------------------ screen flow
  var TRANSITIONS = {
    title: ["playing", "settings"],
    playing: ["paused", "gameover", "victory", "title"],
    paused: ["playing", "settings", "title"],
    settings: ["title", "paused", "playing"],
    gameover: ["playing", "title"],
    victory: ["playing", "title"],
  };

  function createScreenFlow(initial) {
    var screen = initial || "title";
    if (!TRANSITIONS[screen]) throw new Error("unknown screen: " + screen);
    var returnTo = "title"; // where settings goes back to
    return {
      get screen() { return screen; },
      can: function (next) { return TRANSITIONS[screen].indexOf(next) >= 0; },
      /** Returns true on a legal transition; illegal ones are no-ops. */
      go: function (next) {
        if (!this.can(next)) return false;
        if (next === "settings") returnTo = screen;
        screen = next;
        return true;
      },
      /** Close settings back to wherever it was opened from. */
      closeSettings: function () {
        if (screen !== "settings") return false;
        screen = returnTo;
        return true;
      },
    };
  }

  // ---------------------------------------------------------------- pacing
  /**
   * Authored intensity beats over normalized run time [0,1]. The shape is
   * the design: teach low, build, spike, BREATHE (recovery is what makes
   * the next spike read as a spike), climax highest but brief. Linear
   * interpolation between beats; templates map intensity to spawn/wave
   * pressure and label phases for banners.
   */
  var PACING_BEATS = [
    { at: 0.00, intensity: 0.25, phase: "teach" },
    { at: 0.15, intensity: 0.45, phase: "build" },
    { at: 0.40, intensity: 0.75, phase: "spike" },
    { at: 0.55, intensity: 0.40, phase: "breather" },
    { at: 0.70, intensity: 0.80, phase: "build" },
    { at: 0.88, intensity: 1.00, phase: "climax" },
    { at: 1.00, intensity: 0.90, phase: "climax" },
  ];

  function pacingAt(fraction, beats) {
    beats = beats || PACING_BEATS;
    var f = Math.max(0, Math.min(1, fraction || 0));
    for (var i = 0; i < beats.length - 1; i++) {
      var a = beats[i], b = beats[i + 1];
      if (f >= a.at && f <= b.at) {
        var t = b.at === a.at ? 0 : (f - a.at) / (b.at - a.at);
        return {
          intensity: a.intensity + (b.intensity - a.intensity) * t,
          phase: t < 0.5 ? a.phase : b.phase,
        };
      }
    }
    var last = beats[beats.length - 1];
    return { intensity: last.intensity, phase: last.phase };
  }

  // ------------------------------------------------------------- end screen
  /**
   * gradeRun({won, score, parScore, deaths, timeSec, parTimeSec, ...})
   * Score ratio decides the letter; a loss caps at C (surviving matters),
   * deaths/time are reported as lines, not hidden in the letter.
   */
  function gradeRun(stats) {
    stats = stats || {};
    var ratio = stats.parScore > 0 ? (stats.score || 0) / stats.parScore : 0;
    var grade = ratio >= 1.2 ? "S" : ratio >= 1.0 ? "A" : ratio >= 0.7 ? "B"
      : ratio >= 0.4 ? "C" : "D";
    if (!stats.won && (grade === "S" || grade === "A" || grade === "B")) grade = "C";
    var lines = [];
    if (stats.score != null) lines.push("Score " + Math.floor(stats.score));
    if (stats.kills != null) lines.push("Kills " + stats.kills);
    if (stats.coins != null) lines.push("Coins " + stats.coins);
    if (stats.wave != null) lines.push("Wave " + stats.wave);
    if (stats.lives != null) lines.push("Lives left " + stats.lives);
    if (stats.deaths != null) lines.push("Deaths " + stats.deaths);
    if (stats.stars != null) {
      lines.push("Stars " + stats.stars +
        (stats.parStars ? "/" + stats.parStars : ""));
    }
    if (stats.abilitiesUsed != null && stats.abilitiesUsed > 0) {
      lines.push("Abilities used " + stats.abilitiesUsed);
    }
    if (stats.upgradesChosen != null && stats.upgradesChosen > 0) {
      lines.push("Upgrades chosen " + stats.upgradesChosen);
    }
    if (stats.elitesKilled != null && stats.elitesKilled > 0) {
      lines.push("Elites felled " + stats.elitesKilled);
    }
    if (stats.pickupsTaken != null && stats.pickupsTaken > 0) {
      lines.push("Pickups " + stats.pickupsTaken);
    }
    if (stats.keys != null && stats.keys > 0) {
      lines.push("Keys " + stats.keys);
    }
    if (stats.hearts != null && stats.hearts > 0) {
      lines.push("Hearts " + stats.hearts);
    }
    if (stats.bestCombo != null && stats.bestCombo > 1) {
      lines.push("Best combo x" + stats.bestCombo);
    }
    if (stats.timeSec != null) {
      var mm = Math.floor(stats.timeSec / 60);
      var ss = String(Math.floor(stats.timeSec % 60)).padStart(2, "0");
      lines.push("Time " + mm + ":" + ss +
        (stats.parTimeSec ? " (par " + Math.floor(stats.parTimeSec / 60) + ":" +
          String(Math.floor(stats.parTimeSec % 60)).padStart(2, "0") + ")" : ""));
    }
    return { grade: grade, ratio: ratio, lines: lines };
  }

  var api = {
    createTutorial: createTutorial,
    SETTINGS_ROWS: ROWS, createSettingsMenu: createSettingsMenu,
    TRANSITIONS: TRANSITIONS, createScreenFlow: createScreenFlow,
    PACING_BEATS: PACING_BEATS, pacingAt: pacingAt,
    gradeRun: gradeRun,
  };
  global.GameShell = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
