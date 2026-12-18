/**
 * Save slots + settings — pure logic, storage-agnostic, no dependencies.
 *
 * The rules this module enforces (see skills/save-and-settings):
 *  - Every save is a versioned envelope with a checksum. Loading NEVER
 *    throws on bad data: corrupt/truncated/tampered saves return
 *    { ok: false, error } so the game can offer "start fresh" instead of
 *    crashing on boot — the #1 save-system failure mode.
 *  - Old versions migrate forward through a chain (v1 -> v2 -> ...), so a
 *    patch never wipes a player's progress.
 *  - Settings are validated and clamped on the way in AND out; unknown
 *    keys are dropped, out-of-range volumes/shake can never reach the game.
 *  - Storage is an adapter ({getItem,setItem,removeItem} — localStorage
 *    shape), so the same code runs in browser, Node tests, or behind a
 *    Godot/Unity file bridge.
 *
 * Loads three ways: browser <script> (window.SaveSettings), Node require(),
 * Node ESM via createRequire. No import/export syntax.
 */
(function (global) {
  "use strict";

  var CURRENT_VERSION = 3;
  var SLOT_COUNT = 3;

  // --------------------------------------------------------------- settings
  var DEFAULT_SETTINGS = {
    masterVolume: 0.8,
    musicVolume: 0.7,
    sfxVolume: 0.9,
    screenShake: 1,      // 0..1 multiplier (accessibility)
    flashIntensity: 1,   // 0..1 multiplier (photosensitivity)
    reduceMotion: false,
    difficulty: "normal", // easy | normal | hard
    language: "en",       // BCP-47-ish tag; "ar" flips UI to RTL in renderer
    showFps: false,
    muted: false,         // hard mute (audio.js already honored it; now settable)
    highContrast: false,  // renderer palette swap for low-vision readability
  };
  var DIFFICULTIES = ["easy", "normal", "hard"];

  function clamp01(v, fallback) {
    var n = typeof v === "number" ? v : Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(0, Math.min(1, n));
  }

  /** Merge untrusted input over defaults; drop unknown keys; clamp all. */
  function validateSettings(input) {
    var out = {};
    for (var k in DEFAULT_SETTINGS) out[k] = DEFAULT_SETTINGS[k];
    if (!input || typeof input !== "object") return out;
    for (var key in DEFAULT_SETTINGS) {
      if (!(key in input)) continue;
      var v = input[key];
      if (key === "masterVolume" || key === "musicVolume" ||
          key === "sfxVolume" || key === "screenShake" ||
          key === "flashIntensity") {
        out[key] = clamp01(v, DEFAULT_SETTINGS[key]);
      } else if (key === "reduceMotion" || key === "showFps" ||
          key === "muted" || key === "highContrast") {
        out[key] = v === true;
      } else if (key === "difficulty") {
        out[key] = DIFFICULTIES.indexOf(v) >= 0 ? v : DEFAULT_SETTINGS[key];
      } else if (key === "language") {
        out[key] = typeof v === "string" && /^[a-z]{2}(-[A-Z]{2})?$/.test(v)
          ? v : DEFAULT_SETTINGS[key];
      }
    }
    return out;
  }

  function isRtlLanguage(language) {
    return ["ar", "he", "fa", "ur"].indexOf(String(language).slice(0, 2)) >= 0;
  }

  // ---------------------------------------------------------------- checksum
  /** FNV-1a 32-bit over the payload string. Detects corruption/tampering;
   *  it is NOT encryption and NOT anti-cheat — say so to players. */
  function checksum(str) {
    var hash = 0x811c9dc5;
    for (var i = 0; i < str.length; i++) {
      hash ^= str.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
    return (hash >>> 0).toString(16).padStart(8, "0");
  }

  // --------------------------------------------------------------- migrations
  /**
   * Migration chain: MIGRATIONS[n] turns a version-n payload into n+1.
   * v1 was a flat bag ({gold, level, coins}); v2 splits profile/progress
   * and adds settings + playtime; v3 adds records (best score/grade,
   * runs/wins) so end screens stop re-deriving them ad hoc per template.
   * Add a step per version bump, never edit an old step — players in
   * the wild still hold that version.
   */
  var MIGRATIONS = {
    1: function (p) {
      p = p && typeof p === "object" ? p : {};
      return {
        profile: { name: typeof p.name === "string" ? p.name : "Player" },
        progress: {
          level: Number.isFinite(p.level) ? p.level : 1,
          gold: Number.isFinite(p.gold) ? p.gold : 0,
          coins: Number.isFinite(p.coins) ? p.coins : 0,
          unlocked: Array.isArray(p.unlocked) ? p.unlocked : [],
        },
        settings: validateSettings(p.settings),
        playtimeSec: Number.isFinite(p.playtimeSec) ? p.playtimeSec : 0,
      };
    },
    2: function (p) {
      p = p && typeof p === "object" ? p : {};
      var progress = p.progress && typeof p.progress === "object" ? p.progress : {};
      return {
        profile: p.profile && typeof p.profile === "object"
          ? p.profile : { name: "Player" },
        progress: progress,
        settings: validateSettings(p.settings),
        playtimeSec: Number.isFinite(p.playtimeSec) ? p.playtimeSec : 0,
        // Seed records from the v2 bestScore templates already stored.
        records: normalizeRecords({
          bestScore: progress.bestScore,
          bestGrade: progress.bestGrade,
          runs: progress.runs, wins: progress.wins,
        }),
      };
    },
  };

  var GRADE_RANK = { S: 5, A: 4, B: 3, C: 2, D: 1 };
  function nonNegInt(v) {
    return Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
  }
  /** Coerce untrusted records into a sane shape (never throws). */
  function normalizeRecords(r) {
    r = r && typeof r === "object" ? r : {};
    return {
      bestScore: nonNegInt(r.bestScore),
      bestGrade: GRADE_RANK[r.bestGrade] ? r.bestGrade : null,
      runs: nonNegInt(r.runs),
      wins: Math.min(nonNegInt(r.wins), nonNegInt(r.runs) || nonNegInt(r.wins)),
      lastScore: r.lastScore == null ? null : nonNegInt(r.lastScore),
      lastGrade: GRADE_RANK[r.lastGrade] ? r.lastGrade : null,
    };
  }

  /**
   * recordRun(payload, {score, grade, won}) -> NEW payload with records
   * updated (input untouched, so callers can diff/undo). Keeps
   * progress.bestScore in sync for older readers. Garbage run fields
   * are coerced, never thrown — an end screen must not crash on save.
   */
  function recordRun(payload, run) {
    var out;
    try { out = JSON.parse(JSON.stringify(payload || freshPayload())); }
    catch (e) { out = freshPayload(); }
    if (!out.progress || typeof out.progress !== "object") out.progress = {};
    out.records = normalizeRecords(out.records);
    run = run && typeof run === "object" ? run : {};
    var score = nonNegInt(run.score);
    var grade = GRADE_RANK[run.grade] ? run.grade : null;
    out.records.runs += 1;
    if (run.won === true) out.records.wins += 1;
    out.records.bestScore = Math.max(out.records.bestScore, score);
    if (grade && (!out.records.bestGrade ||
        GRADE_RANK[grade] > GRADE_RANK[out.records.bestGrade])) {
      out.records.bestGrade = grade;
    }
    out.records.lastScore = score;
    out.records.lastGrade = grade;
    out.progress.bestScore = out.records.bestScore;
    if (out.records.bestGrade) out.progress.bestGrade = out.records.bestGrade;
    return out;
  }

  function migrate(payload, fromVersion) {
    var version = fromVersion;
    var data = payload;
    while (version < CURRENT_VERSION) {
      var step = MIGRATIONS[version];
      if (!step) return { ok: false, error: "no-migration-from-v" + version };
      data = step(data);
      version++;
    }
    return { ok: true, data: data, migratedFrom: fromVersion === CURRENT_VERSION ? null : fromVersion };
  }

  /** Default fresh payload (current version shape). */
  function freshPayload() {
    return {
      profile: { name: "Player" },
      progress: { level: 1, gold: 0, coins: 0, unlocked: [] },
      settings: validateSettings(null),
      playtimeSec: 0,
      records: normalizeRecords(null),
    };
  }

  // ------------------------------------------------------------------ store
  /** In-memory adapter with the localStorage shape (tests, SSR, fallback). */
  function memoryStorage() {
    var map = new Map();
    return {
      getItem: function (k) { return map.has(k) ? map.get(k) : null; },
      setItem: function (k, v) { map.set(k, String(v)); },
      removeItem: function (k) { map.delete(k); },
      _dump: function () { return Object.fromEntries(map); },
    };
  }

  /**
   * createSaveStore(storage, { namespace, now })
   * Keys: "<namespace>.slot<n>" and "<namespace>.settings".
   * `now` is injectable so tests/replays are deterministic.
   */
  function createSaveStore(storage, options) {
    options = options || {};
    if (!storage || typeof storage.getItem !== "function" ||
        typeof storage.setItem !== "function") {
      throw new Error("createSaveStore needs a {getItem,setItem,removeItem} adapter");
    }
    var namespace = options.namespace || "game";
    var now = options.now || function () { return Date.now(); };

    function slotKey(slot) {
      if (!Number.isInteger(slot) || slot < 1 || slot > SLOT_COUNT) {
        throw new Error("slot must be an integer 1.." + SLOT_COUNT);
      }
      return namespace + ".slot" + slot;
    }

    function encode(payload) {
      var body = JSON.stringify(payload);
      return JSON.stringify({
        version: CURRENT_VERSION,
        savedAt: now(),
        checksum: checksum(body),
        payload: payload,
      });
    }

    function decode(raw) {
      if (raw == null) return { ok: false, error: "empty" };
      var envelope;
      try { envelope = JSON.parse(raw); }
      catch (e) { return { ok: false, error: "corrupt-json" }; }
      if (!envelope || typeof envelope !== "object" ||
          !Number.isInteger(envelope.version) || !("payload" in envelope)) {
        return { ok: false, error: "bad-envelope" };
      }
      if (envelope.version > CURRENT_VERSION) {
        // Save from a newer build: refuse rather than mangle it.
        return { ok: false, error: "newer-version", version: envelope.version };
      }
      var body = JSON.stringify(envelope.payload);
      if (envelope.checksum !== checksum(body)) {
        return { ok: false, error: "checksum-mismatch" };
      }
      var migrated = migrate(envelope.payload, envelope.version);
      if (!migrated.ok) return migrated;
      // Settings inside a save are untrusted input too — re-validate.
      if (migrated.data && typeof migrated.data === "object") {
        migrated.data.settings = validateSettings(migrated.data.settings);
        migrated.data.records = normalizeRecords(migrated.data.records);
      }
      return { ok: true, data: migrated.data, savedAt: envelope.savedAt,
        version: envelope.version, migratedFrom: migrated.migratedFrom };
    }

    return {
      /** Save payload to a slot. Returns {ok} — storage can throw (quota). */
      save: function (slot, payload) {
        var k = slotKey(slot); // programmer error throws; storage errors return
        try {
          storage.setItem(k, encode(payload));
          return { ok: true };
        } catch (e) {
          return { ok: false, error: "storage-write-failed", message: String(e && e.message || e) };
        }
      },
      /** Load a slot. Never throws on bad data; see decode() errors. */
      load: function (slot) {
        var k = slotKey(slot);
        var raw;
        try { raw = storage.getItem(k); }
        catch (e) { return { ok: false, error: "storage-read-failed" }; }
        return decode(raw);
      },
      deleteSlot: function (slot) { storage.removeItem(slotKey(slot)); },
      /** Slot summaries for a load menu, without exposing payloads. */
      listSlots: function () {
        var out = [];
        for (var s = 1; s <= SLOT_COUNT; s++) {
          var r = this.load(s);
          out.push(r.ok
            ? { slot: s, exists: true, savedAt: r.savedAt, version: r.version,
                level: r.data && r.data.progress ? r.data.progress.level : null,
                bestScore: r.data.records ? r.data.records.bestScore : null,
                bestGrade: r.data.records ? r.data.records.bestGrade : null,
                runs: r.data.records ? r.data.records.runs : null }
            : { slot: s, exists: false, error: r.error });
        }
        return out;
      },
      /** Portable string for backup/sharing; import validates fully. */
      exportSlot: function (slot) {
        var raw = storage.getItem(slotKey(slot));
        return raw == null ? null : raw;
      },
      importSlot: function (slot, raw) {
        var check = decode(raw);
        if (!check.ok) return check; // refuse to store anything invalid
        try { storage.setItem(slotKey(slot), raw); }
        catch (e) { return { ok: false, error: "storage-write-failed" }; }
        return { ok: true, migratedFrom: check.migratedFrom };
      },
      saveSettings: function (settings) {
        try {
          storage.setItem(namespace + ".settings",
            JSON.stringify(validateSettings(settings)));
          return { ok: true };
        } catch (e) { return { ok: false, error: "storage-write-failed" }; }
      },
      /** Settings load falls back to defaults on any problem — never blocks boot. */
      loadSettings: function () {
        try {
          var raw = storage.getItem(namespace + ".settings");
          return validateSettings(raw == null ? null : JSON.parse(raw));
        } catch (e) {
          return validateSettings(null);
        }
      },
    };
  }

  /**
   * Throttled autosave: markDirty() on every change, tick() from the game
   * loop writes at most once per interval. Prevents save-per-coin I/O
   * hitches while bounding progress loss to `intervalSec`.
   */
  function createAutosaver(store, slot, options) {
    options = options || {};
    var intervalMs = (options.intervalSec == null ? 10 : options.intervalSec) * 1000;
    var now = options.now || function () { return Date.now(); };
    var getPayload = options.getPayload;
    if (typeof getPayload !== "function") {
      throw new Error("createAutosaver needs getPayload()");
    }
    var dirty = false, lastWrite = -Infinity, writes = 0;
    function write() {
      var result = store.save(slot, getPayload());
      if (result.ok) { dirty = false; lastWrite = now(); writes++; }
      return result;
    }
    return {
      markDirty: function () { dirty = true; },
      get dirty() { return dirty; },
      get writes() { return writes; },
      /** Call every frame / second. Returns true if it wrote. */
      tick: function () {
        if (!dirty || now() - lastWrite < intervalMs) return false;
        return write().ok;
      },
      /** Force-write now (pause, quit, checkpoint) regardless of throttle. */
      flush: function () { return dirty ? write() : { ok: true, skipped: true }; },
    };
  }

  var api = {
    CURRENT_VERSION: CURRENT_VERSION, SLOT_COUNT: SLOT_COUNT,
    DEFAULT_SETTINGS: DEFAULT_SETTINGS,
    validateSettings: validateSettings, isRtlLanguage: isRtlLanguage,
    checksum: checksum, migrate: migrate, freshPayload: freshPayload,
    normalizeRecords: normalizeRecords, recordRun: recordRun,
    memoryStorage: memoryStorage, createSaveStore: createSaveStore,
    createAutosaver: createAutosaver,
  };
  global.SaveSettings = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
