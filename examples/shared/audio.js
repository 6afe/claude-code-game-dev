/**
 * Procedural sound hooks — WebAudio synth, no audio assets, no dependencies.
 *
 * Every sound is a tiny oscillator/noise envelope described as data
 * (SOUNDS), generated from first principles instead of shipping .wav files:
 * a coin is a sine ping gliding up, a hurt is a sawtooth falling, a thud is
 * filtered noise. Fork the table, keep the engine.
 *
 * Rules enforced here (see skills/game-feel, feedback hierarchy):
 *  - Lazy unlock: the AudioContext is created/resumed only on a user
 *    gesture (unlock()), because browsers block autoplay audio. play()
 *    before unlock is a silent no-op, never an exception.
 *  - Volume comes from settings (master x sfx), clamped; muted = silent.
 *  - Anti-fatigue: per-sound minimum interval (a machine gun firing every
 *    40ms must not stack 25 oscillators/sec) and a global voice cap.
 *  - Combo pitch: pass {combo} and pitch rises a semitone per step,
 *    capped at an octave (same math as juice.comboPitch, kept local so
 *    this file loads standalone).
 *
 * Loads three ways: browser <script> (window.GameAudio), Node require(),
 * Node ESM via createRequire. The context factory is injectable so tests
 * run headlessly against a fake context and assert what WOULD sound.
 */
(function (global) {
  "use strict";

  // freq: [startHz, endHz] glide; type: oscillator wave (or "noise");
  // dur: seconds; gain: peak 0..1 (before settings volume); minGap: sec
  // between repeats of the same sound (anti-fatigue throttle).
  var SOUNDS = {
    shoot:    { type: "square",   freq: [880, 440],  dur: 0.07, gain: 0.12, minGap: 0.05 },
    hit:      { type: "triangle", freq: [320, 180],  dur: 0.06, gain: 0.18, minGap: 0.04 },
    kill:     { type: "sawtooth", freq: [520, 90],   dur: 0.18, gain: 0.22, minGap: 0.05 },
    hurt:     { type: "sawtooth", freq: [220, 70],   dur: 0.25, gain: 0.30, minGap: 0.15 },
    pickup:   { type: "sine",     freq: [990, 1480], dur: 0.12, gain: 0.20, minGap: 0.03 },
    coin:     { type: "sine",     freq: [1320, 1760], dur: 0.14, gain: 0.20, minGap: 0.03 },
    jump:     { type: "sine",     freq: [300, 620],  dur: 0.16, gain: 0.16, minGap: 0.08 },
    land:     { type: "noise",    freq: [400, 120],  dur: 0.08, gain: 0.14, minGap: 0.08 },
    stomp:    { type: "square",   freq: [400, 80],   dur: 0.15, gain: 0.26, minGap: 0.05 },
    levelup:  { type: "triangle", freq: [523, 1046], dur: 0.35, gain: 0.26, minGap: 0.3 },
    checkpoint:{ type: "triangle", freq: [659, 988], dur: 0.25, gain: 0.22, minGap: 0.3 },
    build:    { type: "triangle", freq: [240, 360],  dur: 0.10, gain: 0.20, minGap: 0.05 },
    upgrade:  { type: "triangle", freq: [440, 880],  dur: 0.22, gain: 0.24, minGap: 0.1 },
    sell:     { type: "sine",     freq: [880, 440],  dur: 0.16, gain: 0.18, minGap: 0.1 },
    leak:     { type: "sawtooth", freq: [180, 60],   dur: 0.35, gain: 0.32, minGap: 0.2 },
    waveClear:{ type: "triangle", freq: [523, 784],  dur: 0.4,  gain: 0.26, minGap: 0.5 },
    victory:  { type: "triangle", freq: [523, 1318], dur: 0.7,  gain: 0.30, minGap: 1 },
    gameover: { type: "sawtooth", freq: [392, 98],   dur: 0.9,  gain: 0.30, minGap: 1 },
    uiMove:   { type: "sine",     freq: [700, 700],  dur: 0.04, gain: 0.10, minGap: 0.03 },
    uiSelect: { type: "sine",     freq: [700, 1050], dur: 0.09, gain: 0.16, minGap: 0.05 },
    denied:   { type: "square",   freq: [160, 120],  dur: 0.14, gain: 0.18, minGap: 0.1 },
    dash:     { type: "noise",    freq: [900, 300],  dur: 0.14, gain: 0.14, minGap: 0.15 },
    spring:   { type: "sine",     freq: [300, 980],  dur: 0.22, gain: 0.20, minGap: 0.12 },
    star:     { type: "triangle", freq: [1046, 1568], dur: 0.35, gain: 0.24, minGap: 0.3 },
    meteor:   { type: "noise",    freq: [700, 60],   dur: 0.45, gain: 0.32, minGap: 0.4 },
    freeze:   { type: "sine",     freq: [1568, 784], dur: 0.4,  gain: 0.20, minGap: 0.4 },
    heart:    { type: "sine",     freq: [659, 988],  dur: 0.22, gain: 0.22, minGap: 0.2 },
    magnet:   { type: "triangle", freq: [440, 1320], dur: 0.35, gain: 0.22, minGap: 0.3 },
    key:      { type: "triangle", freq: [1046, 1568], dur: 0.2, gain: 0.22, minGap: 0.2 },
    door:     { type: "noise",    freq: [300, 90],   dur: 0.35, gain: 0.24, minGap: 0.4 },
    shatter:  { type: "noise",    freq: [2400, 900], dur: 0.12, gain: 0.16, minGap: 0.12 },
    elite:    { type: "sawtooth", freq: [196, 392],  dur: 0.4,  gain: 0.26, minGap: 0.5 },
    milestone:{ type: "triangle", freq: [784, 1568], dur: 0.3,  gain: 0.24, minGap: 0.4 },
  };
  var MAX_VOICES = 12;

  function clamp01(v, fallback) {
    var n = typeof v === "number" ? v : Number(v);
    return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : fallback;
  }

  /**
   * createAudio({ getSettings, contextFactory, now })
   * getSettings() -> {masterVolume, sfxVolume, muted?} read per play, so
   * the settings menu takes effect immediately. contextFactory defaults
   * to the browser AudioContext; tests inject a fake.
   */
  function createAudio(options) {
    options = options || {};
    var getSettings = options.getSettings || function () { return {}; };
    var factory = options.contextFactory || function () {
      var AC = global.AudioContext || global.webkitAudioContext;
      return AC ? new AC() : null;
    };
    var now = options.now || function () { return Date.now() / 1000; };
    var ctx = null, unlocked = false, voices = 0, played = 0;
    var lastPlayedAt = {}; // sound name -> timestamp (throttle)

    function volume() {
      var s = getSettings() || {};
      if (s.muted) return 0;
      return clamp01(s.masterVolume, 0.8) * clamp01(s.sfxVolume, 0.9);
    }

    return {
      /** Call from a click/key handler. Safe to call repeatedly. */
      unlock: function () {
        if (!ctx) { try { ctx = factory(); } catch (e) { ctx = null; } }
        if (ctx && ctx.state === "suspended" && ctx.resume) ctx.resume();
        unlocked = !!ctx;
        return unlocked;
      },
      get unlocked() { return unlocked; },
      get voices() { return voices; },
      get playedCount() { return played; },

      /**
       * play(name, {combo, pitch}) -> true if a voice actually started.
       * Unknown names throw (programmer error); locked/muted/throttled
       * return false (runtime conditions, not errors).
       */
      play: function (name, opts) {
        var spec = SOUNDS[name];
        if (!spec) throw new Error("unknown sound: " + name);
        opts = opts || {};
        if (!ctx || !unlocked) return false;
        var vol = volume();
        if (vol <= 0) return false;
        var t = now();
        if (lastPlayedAt[name] != null && t - lastPlayedAt[name] < spec.minGap) {
          return false;
        }
        if (voices >= MAX_VOICES) return false;
        lastPlayedAt[name] = t;

        var comboSteps = Math.max(0, Math.min(12, Math.floor(opts.combo) || 0));
        var pitch = (opts.pitch || 1) * Math.pow(2, comboSteps / 12);
        var start = ctx.currentTime;
        var gainNode = ctx.createGain();
        gainNode.gain.setValueAtTime(spec.gain * vol, start);
        // Exponential decay to near-zero: percussive, no click at the end.
        gainNode.gain.exponentialRampToValueAtTime(0.001, start + spec.dur);
        gainNode.connect(ctx.destination);

        var source;
        if (spec.type === "noise") {
          var len = Math.max(1, Math.floor(ctx.sampleRate * spec.dur));
          var buffer = ctx.createBuffer(1, len, ctx.sampleRate);
          var data = buffer.getChannelData(0);
          for (var i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
          source = ctx.createBufferSource();
          source.buffer = buffer;
          var filter = ctx.createBiquadFilter();
          filter.type = "lowpass";
          filter.frequency.setValueAtTime(spec.freq[0] * pitch, start);
          filter.frequency.exponentialRampToValueAtTime(
            Math.max(40, spec.freq[1] * pitch), start + spec.dur);
          source.connect(filter);
          filter.connect(gainNode);
        } else {
          source = ctx.createOscillator();
          source.type = spec.type;
          source.frequency.setValueAtTime(spec.freq[0] * pitch, start);
          source.frequency.exponentialRampToValueAtTime(
            Math.max(30, spec.freq[1] * pitch), start + spec.dur);
          source.connect(gainNode);
        }
        voices++;
        played++;
        var self = this;
        source.onended = function () { voices = Math.max(0, voices - 1); };
        source.start(start);
        source.stop(start + spec.dur + 0.02);
        return true;
      },
    };
  }

  var api = { SOUNDS: SOUNDS, MAX_VOICES: MAX_VOICES, createAudio: createAudio };
  global.GameAudio = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
