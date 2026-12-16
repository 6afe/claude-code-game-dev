#!/usr/bin/env node
/**
 * Structural validation for the game-dev Claude Code plugin.
 * Checks: JSON manifests parse and agree, every skill/command/agent
 * has required frontmatter, and expected files exist.
 * Exits non-zero on any failure. No dependencies.
 */
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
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
}

// Skills
const skills = readdirSync(join(root, "skills"), { withFileTypes: true })
  .filter((d) => d.isDirectory()).map((d) => d.name);
if (skills.length === 0) fail("no skills found");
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

console.log(
  failures === 0
    ? `\nAll checks passed (${skills.length} skills).`
    : `\n${failures} check(s) failed.`,
);
process.exit(failures === 0 ? 0 : 1);
