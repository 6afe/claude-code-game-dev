#!/usr/bin/env node
/**
 * Structural validation for the game-dev Claude Code plugin.
 * Checks: JSON manifests parse and agree, every skill/command/agent
 * has required frontmatter, and expected files exist.
 * Exits non-zero on any failure. No dependencies.
 */
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import vm from "node:vm";
import { dirname, join } from "node:path";
import { checkGodotProject } from "./gdcheck.mjs";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
let failures = 0;
const fail = (msg) => { console.error(`✗ ${msg}`); failures++; };
const ok = (msg) => console.log(`✓ ${msg}`);

function readJson(rel) {
  try {
    const data = JSON.parse(readFileSync(join(root, rel), "utf8"));
    ok(`${rel} parses as JSON`);
    return data;
  } catch (err) {
    fail(`${rel}: ${err.message}`);
    return null;
  }
}

function frontmatter(rel) {
  const text = readFileSync(join(root, rel), "utf8");
  const match = text.match(/^---\n([\s\S]*?)\n---\n/);
  if (!match) { fail(`${rel}: missing YAML frontmatter`); return {}; }
  const fields = {};
  for (const line of match[1].split("\n")) {
    const m = line.match(/^([\w-]+):\s*(.*)$/);
    if (m) fields[m[1]] = m[2].trim();
  }
  return fields;
}

function requireFields(rel, fields, required) {
  for (const field of required) {
    if (!fields[field]) fail(`${rel}: frontmatter missing "${field}"`);
  }
  if (required.every((f) => fields[f])) ok(`${rel} frontmatter ok`);
}

// Manifests
const plugin = readJson(".claude-plugin/plugin.json");
const marketplace = readJson(".claude-plugin/marketplace.json");
if (plugin) {
  for (const field of ["name", "version", "description", "author", "license"]) {
    if (!plugin[field]) fail(`plugin.json missing "${field}"`);
  }
  if (plugin.name !== "game-dev") fail(`plugin name is "${plugin.name}", expected "game-dev"`);
}
if (marketplace) {
  const entry = marketplace.plugins?.find((p) => p.name === "game-dev");
  if (!entry) fail('marketplace.json does not list plugin "game-dev"');
  else if (entry.source !== "./") fail(`marketplace source is "${entry.source}", expected "./"`);
  else ok("marketplace.json lists game-dev from ./");
  if (plugin && entry && entry.version !== plugin.version) {
    fail(`version mismatch: plugin ${plugin.version} vs marketplace ${entry.version}`);
  }
  if (plugin && marketplace.metadata?.version !== plugin.version) {
    fail(`version mismatch: plugin ${plugin.version} vs marketplace metadata ${marketplace.metadata?.version}`);
  }
}

// Skills
const EXPECTED_SKILLS = [
  "first-principles-generation",
  "game-balance",
  "game-feel",
  "game-quality-gate",
  "godot-development",
  "phaser-development",
  "playtesting",
  "procedural-content-generation",
  "save-and-settings",
  "unity-development",
];
const skills = readdirSync(join(root, "skills"), { withFileTypes: true })
  .filter((d) => d.isDirectory()).map((d) => d.name);
if (skills.length === 0) fail("no skills found");
for (const expected of EXPECTED_SKILLS) {
  if (!skills.includes(expected)) fail(`expected skill "${expected}" missing`);
}
for (const skill of skills) {
  if (!EXPECTED_SKILLS.includes(skill)) {
    fail(`unexpected skill "${skill}" (update EXPECTED_SKILLS/README/CHANGELOG)`);
  }
}
if (skills.length === EXPECTED_SKILLS.length) {
  ok(`${skills.length} skills, matching expected set`);
}
for (const skill of skills) {
  const rel = `skills/${skill}/SKILL.md`;
  if (!existsSync(join(root, rel))) { fail(`${rel} missing`); continue; }
  const fields = frontmatter(rel);
  requireFields(rel, fields, ["name", "description"]);
  if (fields.name && fields.name !== skill) {
    fail(`${rel}: name "${fields.name}" != directory "${skill}"`);
  }
}

// Commands
for (const file of readdirSync(join(root, "commands")).filter((f) => f.endsWith(".md"))) {
  const rel = `commands/${file}`;
  requireFields(rel, frontmatter(rel), ["description", "argument-hint"]);
}

// Agents
for (const file of readdirSync(join(root, "agents")).filter((f) => f.endsWith(".md"))) {
  const rel = `agents/${file}`;
  const fields = frontmatter(rel);
  requireFields(rel, fields, ["name", "description"]);
  if (fields.name && fields.name !== file.replace(/\.md$/, "")) {
    fail(`${rel}: name "${fields.name}" != filename`);
  }
}

// Required root files
for (const rel of ["README.md", "LICENSE", "CHANGELOG.md", "CONTRIBUTING.md"]) {
  if (existsSync(join(root, rel))) ok(`${rel} exists`);
  else fail(`${rel} missing`);
}

// README must mention every skill (count/table drift guard)
const readme = readFileSync(join(root, "README.md"), "utf8");
for (const skill of skills) {
  if (!readme.includes(skill)) fail(`README.md does not mention skill "${skill}"`);
}

// Examples: arena-survivor + platformer + tower-defense + shared libs + balance sim
const EXAMPLE_FILES = [
  "examples/README.md",
  "examples/arena-survivor-phaser/index.html",
  "examples/arena-survivor-phaser/logic.js",
  "examples/arena-survivor-phaser/logic.test.mjs",
  "examples/arena-survivor-phaser/README.md",
  "examples/arena-survivor-godot/project.godot",
  "examples/arena-survivor-godot/README.md",
  "examples/arena-survivor-godot/scenes/main.tscn",
  "examples/arena-survivor-godot/scenes/player.tscn",
  "examples/arena-survivor-godot/scenes/enemy.tscn",
  "examples/arena-survivor-godot/scenes/bullet.tscn",
  "examples/arena-survivor-godot/scenes/gem.tscn",
  "examples/arena-survivor-godot/scripts/main.gd",
  "examples/arena-survivor-godot/scripts/player.gd",
  "examples/arena-survivor-godot/scripts/enemy.gd",
  "examples/arena-survivor-godot/scripts/bullet.gd",
  "examples/arena-survivor-godot/scripts/gem.gd",
  "examples/balance-sim/simulate.mjs",
  "examples/balance-sim/RESULTS.md",
  "examples/balance-sim/README.md",
  "examples/platformer/index.html",
  "examples/platformer/logic.js",
  "examples/platformer/logic.test.mjs",
  "examples/platformer/README.md",
  "examples/tower-defense/index.html",
  "examples/tower-defense/logic.js",
  "examples/tower-defense/logic.test.mjs",
  "examples/tower-defense/README.md",
  "examples/shared/juice.js",
  "examples/shared/save-settings.js",
  "examples/shared/audio.js",
  "examples/shared/shell.js",
  "examples/renderer-smoke.test.mjs",
  "examples/perf-bench.mjs",
  "examples/godot-floral-vfx/README.md",
  "examples/godot-floral-vfx/sakura_floral_vfx.gd",
  "examples/unity-time-vfx/README.md",
  "examples/unity-time-vfx/TimeSpellsVFX.cs",
  "examples/shared/shared.test.mjs",
  "examples/shared/README.md",
  "examples/shared/director.js",
  "examples/shared/loot.js",
  "examples/arena-survivor-godot/scripts/director.gd",
  "examples/unity-director/AdaptiveDirector.cs",
  "examples/unity-director/README.md",
  "scripts/gdcheck.mjs",
  "scripts/gdcheck.test.mjs",
];
for (const rel of EXAMPLE_FILES) {
  if (!existsSync(join(root, rel))) fail(`example file ${rel} missing`);
}
if (EXAMPLE_FILES.every((rel) => existsSync(join(root, rel)))) {
  ok(`${EXAMPLE_FILES.length} example files present`);
}

// Phaser page: inline script must at least parse; CDN must be pinned.
{
  const html = readFileSync(join(root, "examples/arena-survivor-phaser/index.html"), "utf8");
  if (!/phaser@\d+\.\d+\.\d+/.test(html)) fail("index.html: Phaser CDN version not pinned");
  if (!html.includes('src="logic.js"')) fail("index.html: does not load logic.js");
  for (const src of ['src="../shared/juice.js"', 'src="../shared/save-settings.js"',
      'src="../shared/audio.js"', 'src="../shared/shell.js"']) {
    if (!html.includes(src)) fail(`arena index.html: does not load ${src}`);
  }
  const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  if (inline.length === 0) fail("index.html: no inline game script found");
  for (const code of inline) {
    try { new vm.Script(code); } catch (err) { fail(`index.html inline script: ${err.message}`); }
  }
  if (inline.length > 0) ok("index.html inline script parses, Phaser CDN pinned");
}

// Canvas template pages: inline script must parse and load logic + shared libs.
for (const rel of ["examples/platformer/index.html", "examples/tower-defense/index.html"]) {
  const html = readFileSync(join(root, rel), "utf8");
  for (const src of ['src="logic.js"', 'src="../shared/juice.js"',
      'src="../shared/save-settings.js"', 'src="../shared/audio.js"',
      'src="../shared/shell.js"']) {
    if (!html.includes(src)) fail(`${rel}: does not load ${src}`);
  }
  const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  if (inline.length === 0) fail(`${rel}: no inline game script found`);
  for (const code of inline) {
    try { new vm.Script(code); } catch (err) { fail(`${rel} inline script: ${err.message}`); }
  }
  if (inline.length > 0) ok(`${rel} inline script parses, logic/shared libs wired`);
}

// Godot project: structural validation only (no Godot binary assumed).
// Checks scene->script paths resolve, scripts have extends + functions,
// no TODOs, consistent indentation, and tuning parity with logic.js.
{
  const godotRoot = join(root, "examples/arena-survivor-godot");
  const project = readFileSync(join(godotRoot, "project.godot"), "utf8");
  const mainScene = project.match(/run\/main_scene="res:\/\/([^"]+)"/)?.[1];
  if (!mainScene || !existsSync(join(godotRoot, mainScene))) {
    fail(`project.godot main scene "${mainScene}" does not exist`);
  } else ok(`project.godot main scene ${mainScene} exists`);

  for (const scene of readdirSync(join(godotRoot, "scenes")).filter((f) => f.endsWith(".tscn"))) {
    const text = readFileSync(join(godotRoot, "scenes", scene), "utf8");
    if (!text.startsWith("[gd_scene")) fail(`${scene}: missing [gd_scene header`);
    for (const m of text.matchAll(/path="res:\/\/([^"]+)"/g)) {
      if (!existsSync(join(godotRoot, m[1]))) fail(`${scene}: resource ${m[1]} missing`);
    }
  }
  ok("Godot scene resource paths resolve");

  const logic = readFileSync(join(root, "examples/arena-survivor-phaser/logic.js"), "utf8");
  const mainGd = readFileSync(join(godotRoot, "scripts/main.gd"), "utf8");
  for (const script of readdirSync(join(godotRoot, "scripts")).filter((f) => f.endsWith(".gd"))) {
    const text = readFileSync(join(godotRoot, "scripts", script), "utf8");
    if (!/^extends /m.test(text)) fail(`${script}: no extends line`);
    if (!/^func /m.test(text)) fail(`${script}: no functions`);
    if (/TODO|FIXME/.test(text)) fail(`${script}: contains TODO/FIXME`);
    const indents = new Set(text.split("\n")
      .filter((l) => /^\s+\S/.test(l)).map((l) => (l.startsWith("\t") ? "tab" : "space")));
    if (indents.size > 1) fail(`${script}: mixes tab and space indentation`);
    for (const [open, close] of [["(", ")"], ["[", "]"], ["{", "}"]]) {
      const o = text.split(open).length - 1, c = text.split(close).length - 1;
      if (o !== c) fail(`${script}: unbalanced ${open}${close} (${o} vs ${c})`);
    }
  }
  ok("GDScript files structurally sound (extends/funcs/indent/balance)");
  // Tuning parity: enemy HP + difficulty/XP formulas must match logic.js.
  for (const needle of ['"hp": 24.0', '"hp": 16.0', '"hp": 110.0',
      "1.4 - time_sec * 0.004", "7 + (level - 1) * 5"]) {
    if (!mainGd.includes(needle)) fail(`main.gd parity: missing ${needle}`);
  }
  for (const needle of ["hp: 24", "hp: 16", "hp: 110",
      "1.4 - t * 0.004", "7 + (level - 1) * 5"]) {
    if (!logic.includes(needle)) fail(`logic.js parity: missing ${needle}`);
  }
  ok("Godot/Phaser tuning constants in parity");
}

// v1.6 wiring: agency features must be reachable from the pages, not
// just present in logic (a choice nobody can press is not a feature).
{
  const wiring = [
    ["examples/arena-survivor-phaser/index.html",
      ["chooseUpgrade", "Digit1", "dashPressed", "recordRun", "visibilitychange"]],
    ["examples/platformer/index.html",
      ["spring", "star", "unlockedLevel", "recordRun", "autoPause"]],
    ["examples/tower-defense/index.html",
      ["castAbility", "waveProgress", "upgradePreview", "recordRun", "autoPause"]],
    ["examples/shared/save-settings.js",
      ["CURRENT_VERSION = 3", "recordRun", "normalizeRecords", "highContrast"]],
    ["examples/arena-survivor-phaser/logic.js",
      ["UPGRADES", "chooseUpgrade", "pendingChoices", "dashCooldown"]],
    ["examples/platformer/logic.js", ["springs", "starsCollected"]],
    ["examples/tower-defense/logic.js",
      ["castAbility", "waveProgress", "upgradePreview"]],
  ];
  for (const [rel, needles] of wiring) {
    const text = readFileSync(join(root, rel), "utf8");
    for (const needle of needles) {
      if (!text.includes(needle)) fail(`${rel}: v1.6 wiring missing "${needle}"`);
    }
  }
  ok("v1.6 agency/records wiring present in logic + pages");
}

// v1.7 wiring: depth features must be reachable from the pages, and the
// perf bench must exist with its check mode (optimization with numbers).
{
  const wiring = [
    ["examples/arena-survivor-phaser/index.html",
      ["elite-spawn", "pickup-drop", "createTrail", "createSlowMo"]],
    ["examples/arena-survivor-phaser/logic.js",
      ["isEliteSpawn", "createSpatialHash", "pickupsTaken"]],
    ["examples/platformer/index.html",
      ["door-open", "createTrail", "flyer"]],
    ["examples/platformer/logic.js",
      ["doorOpen", "activationRadiusPx", "hasKey"]],
    ["examples/tower-defense/index.html",
      ["Digit4", "sniper", "shatter"]],
    ["examples/tower-defense/logic.js",
      ["sniper", "shatterMultiplier", "spawnIndex"]],
    ["examples/shared/juice.js", ["createTrail", "createSlowMo", "eliteKill"]],
    ["examples/perf-bench.mjs",
  "examples/godot-floral-vfx/README.md",
  "examples/godot-floral-vfx/sakura_floral_vfx.gd",
  "examples/unity-time-vfx/README.md",
  "examples/unity-time-vfx/TimeSpellsVFX.cs", ["--check", "ms/step"]],
  ];
  for (const [rel, needles] of wiring) {
    const text = readFileSync(join(root, rel), "utf8");
    for (const needle of needles) {
      if (!text.includes(needle)) fail(`${rel}: v1.7 wiring missing "${needle}"`);
    }
  }
  ok("v1.7 depth/juice/perf wiring present in logic + pages");
}

// Actually run the logic tests and balance-sim sanity checks.
// --quick skips these executed tests (structural checks only); used by
// scripts/selftest.mjs, whose mutations are structural. Full run is default.
for (const [label, args] of (process.argv.includes("--quick") ? [] : [
  ["arena logic tests", ["--test", "examples/arena-survivor-phaser/logic.test.mjs"]],
  ["platformer logic tests", ["--test", "examples/platformer/logic.test.mjs"]],
  ["session tests",["--test","examples/tower-defense/session.test.mjs"]],
  ["tower-defense logic tests", ["--test", "examples/tower-defense/logic.test.mjs"]],
  ["shared juice/save/audio/shell tests", ["--test", "examples/shared/shared.test.mjs"]],
  ["renderer smoke tests", ["--test", "examples/renderer-smoke.test.mjs"]],
  ["balance sim checks", ["examples/balance-sim/simulate.mjs", "--check"]],
  ["perf bench ceilings", ["examples/perf-bench.mjs",
  "examples/godot-floral-vfx/README.md",
  "examples/godot-floral-vfx/sakura_floral_vfx.gd",
  "examples/unity-time-vfx/README.md",
  "examples/unity-time-vfx/TimeSpellsVFX.cs", "--check"]],
])) {
  try {
    execFileSync(process.execPath, args, { cwd: root, stdio: "pipe" });
    ok(`${label} pass`);
  } catch (err) {
    fail(`${label} failed:\n${err.stdout?.toString() ?? err.message}`);
  }
}

// Medium-effort robustness: every entry point must carry the execution
// contract (defaults + numbered checklist + anti-skip + gate), README
// must carry effort guidance, CHANGELOG must name the current version.
{
  const markers = [
    "Execution contract (medium-effort proof)",
    "Default parameters",
    "Numbered checklist",
    "Anti-skip rules",
    "GATE:",
  ];
  const entryPoints = [
    ...readdirSync(join(root, "commands")).filter((f) => f.endsWith(".md")).map((f) => `commands/${f}`),
    ...readdirSync(join(root, "agents")).filter((f) => f.endsWith(".md")).map((f) => `agents/${f}`),
    ...readdirSync(join(root, "skills")).map((d) => `skills/${d}/SKILL.md`),
  ];
  for (const rel of entryPoints) {
    if (!existsSync(join(root, rel))) { fail(`missing ${rel}`); continue; }
    const text = readFileSync(join(root, rel), "utf8");
    for (const marker of markers) {
      if (!text.includes(marker)) fail(`${rel} missing execution-contract marker "${marker}"`);
    }
  }
  const readmeText = readFileSync(join(root, "README.md"), "utf8");
  for (const marker of ["Effort guidance", "Medium", "High", "Max"]) {
    if (!readmeText.includes(marker)) fail(`README.md missing effort-guidance marker "${marker}"`);
  }
  if (plugin && !readFileSync(join(root, "CHANGELOG.md"), "utf8").includes(plugin.version)) {
    fail(`CHANGELOG.md does not mention current version ${plugin.version}`);
  }
}


// v1.8 procedural VFX generation: Godot floral + Unity time examples and
// the generation sections in both engine skills must stay wired.
{
  const markers = [
    ["skills/godot-development/SKILL.md",
      ["Procedural VFX generation", "GPUParticles3D", "generate",
       "preview", "iterate", "godot-floral-vfx"]],
    ["skills/unity-development/SKILL.md",
      ["Procedural VFX generation", "ParticleSystem", "generate",
       "preview", "iterate", "unity-time-vfx", "fixedDeltaTime"]],
    ["examples/godot-floral-vfx/README.md",
      ["GPUParticles3D", "play_combo_hit", "UNTESTED", "ledger"]],
    ["examples/godot-floral-vfx/sakura_floral_vfx.gd",
      ["extends Node3D", "GPUParticles3D", "ParticleProcessMaterial",
       "func play_combo_hit", "func play_shield", "func play_tornado",
       "func play_beam", "func play_thorn", "color_ramp"]],
    ["examples/unity-time-vfx/README.md",
      ["TimeSpellsVFX", "slow-mo", "UNTESTED", "ledger"]],
    ["examples/unity-time-vfx/TimeSpellsVFX.cs",
      ["class TimeSpellsVFX", "PlayClockSummon", "PlayPulse", "PlayWarp",
       "PlayRewind", "PlaySlowMo", "Time.fixedDeltaTime", "OnRewindTo"]],
  ];
  for (const [rel, needles] of markers) {
    if (!existsSync(join(root, rel))) { fail(`${rel} missing`); continue; }
    const text = readFileSync(join(root, rel), "utf8");
    for (const needle of needles) {
      if (!text.includes(needle)) fail(`${rel} missing v1.8 marker "${needle}"`);
    }
    if (/TODO|FIXME/.test(text)) fail(`${rel} contains TODO/FIXME`);
  }
  // GDScript structural basics (no Godot binary assumed).
  const gd = readFileSync(join(root, "examples/godot-floral-vfx/sakura_floral_vfx.gd"), "utf8");
  for (const [open, close] of [["(", ")"], ["{", "}"], ["[", "]"]]) {
    if (gd.split(open).length !== gd.split(close).length)
      fail(`sakura_floral_vfx.gd unbalanced ${open}${close}`);
  }
  ok("v1.8 procedural VFX generation examples wired");
}

// v1.9 seeded procedural variety: modifiers/generated/endless/milestone
// wiring must stay reachable from logic + pages + sim + skills.
{
  const markers = [
    ["examples/arena-survivor-phaser/logic.js",
      ["MODIFIERS", "modifiersForSeed", "resolveModifiers"]],
    ["examples/arena-survivor-phaser/index.html",
      ["KeyM", "comboMilestone", "modifierById"]],
    ["examples/platformer/logic.js",
      ["generateLevel", "auditLevel", "generatedSeed"]],
    ["examples/platformer/index.html", ["KeyG", "newGenerated"]],
    ["examples/tower-defense/logic.js",
      ["endlessWaveSpec", "ENDLESS", "endless"]],
    ["examples/tower-defense/index.html", ["KeyE", "comboMilestone"]],
    ["examples/shared/juice.js", ["comboMilestone", "milestone"]],
    ["examples/shared/audio.js", ["milestone"]],
    ["examples/balance-sim/simulate.mjs",
      ["Procedural audit", "modifier pairs bounded", "600"]],
    ["skills/procedural-content-generation/SKILL.md",
      ["Seeded runs", "auditLevel", "bot"]],
    ["skills/game-quality-gate/SKILL.md", ["Worked example VI"]],
  ];
  for (const [rel, needles] of markers) {
    const text = readFileSync(join(root, rel), "utf8");
    for (const needle of needles) {
      if (!text.includes(needle)) fail(`${rel} missing v1.9 marker "${needle}"`);
    }
  }
  ok("v1.9 seeded procedural variety wired");
}

// v1.11 engine-API currency: engine-free Godot static check (proved by
// fault-injection tests), obsolete-API scan of the C# examples, and the
// API-currency sections in the engine skills.
{
  const problems = checkGodotProject(join(root, "examples/arena-survivor-godot"));
  problems.forEach((p) => fail(`gdcheck: ${p}`));
  if (!problems.length) ok("godot static check clean (scenes, paths, $nodes, layers, Godot-3 leftovers)");
  try {
    const out = execFileSync(process.execPath, ["--test", "scripts/gdcheck.test.mjs"], { cwd: root, stdio: "pipe" }).toString();
    const pass = out.match(/pass (\d+)/)?.[1], failN = out.match(/fail (\d+)/)?.[1];
    if (failN !== "0") fail(`gdcheck fault-injection tests: ${failN} failing`);
    else ok(`gdcheck fault-injection tests pass (${pass})`);
  } catch (err) { fail(`gdcheck tests: ${String(err.stdout || err.message).slice(-300)}`); }

  const csFiles = ["examples/unity-time-vfx/TimeSpellsVFX.cs", "examples/unity-director/AdaptiveDirector.cs"];
  const OBSOLETE_CS = [
    [/\bFindObjectOfType\s*</, "FindObjectOfType (use FindFirstObjectByType/FindAnyObjectByType)"],
    [/\bFindObjectsOfType\s*</, "FindObjectsOfType (use FindObjectsByType)"],
    [/\.velocity\b(?=\s*[=;+\-*])/, "Rigidbody.velocity (Unity 6: linearVelocity)"],
    [/\.angularDrag\b|\.drag\b\s*=/, "Rigidbody drag/angularDrag (Unity 6: linearDamping/angularDamping)"],
    [/\bInput\.GetKey|\bInput\.GetAxis|\bInput\.GetMouseButton/, "legacy Input Manager (use Input System)"],
  ];
  for (const rel of csFiles) {
    const code = readFileSync(join(root, rel), "utf8").replace(/\/\/.*$/gm, "");
    for (const [re, msg] of OBSOLETE_CS) if (re.test(code)) fail(`${rel}: ${msg}`);
  }
  ok("C# examples free of obsolete Unity APIs");
  for (const skill of ["godot-development", "unity-development"]) {
    const t = readFileSync(join(root, `skills/${skill}/SKILL.md`), "utf8");
    if (!t.includes("## Engine API currency")) fail(`skills/${skill}: missing "## Engine API currency" section`);
    if (!/Verified against:/.test(t)) fail(`skills/${skill}: API currency section must state "Verified against:"`);
  }
  ok("v1.11 engine API-currency sections present");
}

// v1.10 adaptive director: shared lib + template opt-ins + engine
// mirrors + sim audit + skill sections must stay wired.
{
  const markers = [
    ["examples/shared/director.js",
      ["createDirector", "assistForFails", "createTelemetry",
       "verifyReplay", "0.8", "1.25"]],
    ["examples/shared/juice.js", ["feedbackForScaled"]],
    ["examples/arena-survivor-phaser/logic.js",
      ["director-adjust", "directorMultiplier"]],
    ["examples/arena-survivor-phaser/index.html",
      ["KeyD", "director.js", "createTelemetry"]],
    ["examples/platformer/logic.js", ["assistLevel"]],
    ["examples/platformer/index.html", ["KeyA", "director.js"]],
    ["examples/tower-defense/logic.js", ["comebackGrant"]],
    ["examples/tower-defense/index.html", ["KeyC", "director.js"]],
    ["examples/arena-survivor-godot/scripts/director.gd",
      ["class_name AdaptiveDirector", "MIN_MUL", "UNTESTED"]],
    ["examples/unity-director/AdaptiveDirector.cs",
      ["class AdaptiveDirector", "MinMul", "UNTESTED"]],
    ["examples/unity-director/README.md", ["UNTESTED", "0.80"]],
    ["examples/balance-sim/simulate.mjs",
      ["Director audit", "noise swing", "comeback"]],
    ["skills/game-balance/SKILL.md", ["Worked simulation IV"]],
    ["skills/game-quality-gate/SKILL.md", ["Worked example VII"]],
  ];
  for (const [rel, needles] of markers) {
    if (!existsSync(join(root, rel))) { fail(`${rel} missing`); continue; }
    const text = readFileSync(join(root, rel), "utf8");
    for (const needle of needles) {
      if (!text.includes(needle)) fail(`${rel} missing v1.10 marker "${needle}"`);
    }
    // TODO/FIXME ban applies to code, not skill prose discussing TODOs.
    if (/\.(js|gd|cs|mjs)$/.test(rel) && /TODO|FIXME/.test(text)) {
      fail(`${rel} contains TODO/FIXME`);
    }
  }
  ok("v1.10 adaptive director/telemetry/replay wired");
}

console.log(
  failures === 0
    ? `\nAll checks passed (${skills.length} skills).`
    : `\n${failures} check(s) failed.`,
);
process.exit(failures === 0 ? 0 : 1);
