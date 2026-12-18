#!/usr/bin/env node
/**
 * Engine-free static checker for a Godot 4 project (v1.11).
 * It does NOT replace running Godot. It catches the mistakes that make a
 * project fail on first F5 and that a text scan can prove:
 *   - Godot 3 leftovers in .gd (yield, export var, onready var, setget,
 *     .instance(), KinematicBody2D, rand_range, connect("sig", obj, "m")...)
 *   - .tscn: ExtResource/SubResource ids defined, node parents exist,
 *     [connection] target methods exist, collision layers/masks only use
 *     layers named in project.godot
 *   - .gd: preload/load res:// paths exist, duplicate func names,
 *     duplicate class_name, @onready $Path / %Name resolve in every scene
 *     that attaches the script
 *   - project.godot: main scene exists, Input.is_action_* names exist in
 *     [input]; autoload paths exist
 * Usage: node scripts/gdcheck.mjs <godot-project-dir>
 */
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

function walk(dir, ext, out = []) {
  for (const name of readdirSync(dir)) {
    if (name.startsWith(".")) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, ext, out);
    else if (name.endsWith(ext)) out.push(p);
  }
  return out;
}

// [pattern, message] — Godot 3 / removed APIs. Comments are stripped first.
const GD3 = [
  [/\byield\s*\(/, "yield() removed in Godot 4: use `await`"],
  [/^\s*export\s*(\(|var\b)/m, "`export var` is Godot 3: use `@export var`"],
  [/^\s*onready\s+var\b/m, "`onready var` is Godot 3: use `@onready var`"],
  [/\bsetget\b/, "`setget` removed: use property `set`/`get` blocks"],
  [/\.instance\s*\(\s*\)/, ".instance() renamed: use .instantiate()"],
  [/\b(KinematicBody2D|KinematicBody|RigidBody2D\.set_mode|Spatial|YSort)\b/, "Godot 3 node type (use CharacterBody2D/Node3D/y_sort_enabled)"],
  [/\b(rand_range|randi\(\)\s*%|stepify|deg2rad|rad2deg|OS\.get_ticks_msec|OS\.get_ticks_usec)\b/, "Godot 3 function (randf_range/snappedf/deg_to_rad/rad_to_deg/Time.get_ticks_msec)"],
  [/\.connect\s*\(\s*"[^"]+"\s*,\s*[A-Za-z_]+\s*,\s*"/, "Godot 3 connect(\"sig\", obj, \"method\"): use signal.connect(callable)"],
  [/\bemit_signal\s*\(\s*"[^"]+"\s*\)\s*$/m, null], // allowed; placeholder to document intent
  [/^\s*tool\s*$/m, "`tool` keyword is Godot 3: use @tool"],
  [/\bmove_and_slide\s*\([^)]+\)/, "move_and_slide() takes no arguments in Godot 4 (set `velocity`)"],
  [/\bis_on_floor\(\)\s*==\s*true\b/, null],
  [/\bget_tree\(\)\.change_scene\s*\(/, "get_tree().change_scene() renamed: change_scene_to_file()/change_scene_to_packed()"],
  [/\bTileMap\b/, "TileMap is deprecated since 4.3: use TileMapLayer nodes (ignore if you target 4.2)"],
];

function stripComments(src) {
  return src.split("\n").map((l) => {
    let inStr = null;
    for (let i = 0; i < l.length; i++) {
      const c = l[i];
      if (inStr) { if (c === "\\") i++; else if (c === inStr) inStr = null; }
      else if (c === '"' || c === "'") inStr = c;
      else if (c === "#") return l.slice(0, i);
    }
    return l;
  }).join("\n");
}

function parseTscn(text) {
  const ext = new Map(), sub = new Set(), nodes = [], conns = [];
  let cur = null;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    let m;
    if ((m = line.match(/^\[ext_resource\b(.*)\]$/))) {
      const id = m[1].match(/\bid="([^"]+)"/)?.[1];
      const path = m[1].match(/\bpath="([^"]+)"/)?.[1];
      const type = m[1].match(/\btype="([^"]+)"/)?.[1];
      if (id) ext.set(id, { path, type });
      cur = null;
    } else if ((m = line.match(/^\[sub_resource\b.*\bid="([^"]+)"/))) {
      sub.add(m[1]); cur = null;
    } else if ((m = line.match(/^\[node\b(.*)\]$/))) {
      const a = m[1];
      cur = {
        name: a.match(/\bname="([^"]+)"/)?.[1],
        type: a.match(/\btype="([^"]+)"/)?.[1],
        parent: a.match(/\bparent="([^"]*)"/)?.[1],
        instance: a.match(/instance=ExtResource\("([^"]+)"\)/)?.[1],
        props: {},
      };
      nodes.push(cur);
    } else if ((m = line.match(/^\[connection\b(.*)\]$/))) {
      conns.push({
        signal: m[1].match(/\bsignal="([^"]+)"/)?.[1],
        from: m[1].match(/\bfrom="([^"]+)"/)?.[1],
        to: m[1].match(/\bto="([^"]+)"/)?.[1],
        method: m[1].match(/\bmethod="([^"]+)"/)?.[1],
      });
      cur = null;
    } else if (line.startsWith("[")) {
      cur = null;
    } else if (cur && (m = line.match(/^([A-Za-z_\/0-9]+)\s*=\s*(.*)$/))) {
      cur.props[m[1]] = m[2];
    }
  }
  const header = text.match(/^\[gd_scene\b([^\]]*)\]/);
  const loadSteps = Number(header?.[1].match(/load_steps=(\d+)/)?.[1] ?? NaN);
  return { ext, sub, nodes, conns, loadSteps, header: !!header };
}

/** Full path of each node relative to the scene root: "" root, "A", "A/B". */
function nodePaths(nodes) {
  const set = new Set();
  nodes.forEach((n, i) => {
    if (i === 0) { set.add(""); return; }
    const p = n.parent === "." ? "" : n.parent;
    set.add(p ? `${p}/${n.name}` : n.name);
  });
  return set;
}

export function checkGodotProject(dir) {
  const problems = [];
  const bad = (f, msg) => problems.push(`${f}: ${msg}`);
  const rel = (p) => relative(dir, p).replaceAll("\\", "/");
  const proj = readFileSync(join(dir, "project.godot"), "utf8");

  const main = proj.match(/run\/main_scene="res:\/\/([^"]+)"/)?.[1];
  if (!main || !existsSync(join(dir, main))) bad("project.godot", `main scene "${main}" missing`);
  for (const m of proj.matchAll(/^[A-Za-z0-9_]+="\*?res:\/\/([^"]+)"$/gm)) {
    if (!existsSync(join(dir, m[1]))) bad("project.godot", `res://${m[1]} missing`);
  }
  const namedLayers = new Set();
  for (const m of proj.matchAll(/^(?:2d|3d)_physics\/layer_(\d+)="[^"]+"/gm)) namedLayers.add(Number(m[1]));
  const inputActions = new Set([...proj.matchAll(/^([A-Za-z0-9_]+)=\{\s*$/gm)].map((m) => m[1]));
  const hasInputSection = /^\[input\]/m.test(proj);

  // ---- scenes
  const scenes = new Map(); // rel path -> parsed
  for (const f of walk(dir, ".tscn")) {
    const r = rel(f);
    const text = readFileSync(f, "utf8");
    const sc = parseTscn(text);
    scenes.set(r, sc);
    if (!sc.header) bad(r, "missing [gd_scene header");
    for (const m of text.matchAll(/ExtResource\("([^"]+)"\)/g))
      if (!sc.ext.has(m[1])) bad(r, `ExtResource("${m[1]}") not declared`);
    for (const m of text.matchAll(/SubResource\("([^"]+)"\)/g))
      if (!sc.sub.has(m[1])) bad(r, `SubResource("${m[1]}") not declared`);
    for (const [id, e] of sc.ext)
      if (e.path?.startsWith("res://") && !existsSync(join(dir, e.path.slice(6)))) bad(r, `resource ${e.path} (id ${id}) missing`);
    const want = sc.ext.size + sc.sub.size + 1;
    if (!Number.isNaN(sc.loadSteps) && sc.loadSteps !== want)
      bad(r, `load_steps=${sc.loadSteps} but ${sc.ext.size} ext + ${sc.sub.size} sub + 1 = ${want}`);
    const paths = nodePaths(sc.nodes);
    sc.nodes.forEach((n, i) => {
      if (i === 0 && n.parent !== undefined) bad(r, "first node must be the root (no parent)");
      if (i > 0) {
        const p = n.parent === "." ? "" : n.parent;
        if (p === undefined) bad(r, `node ${n.name} has no parent`);
        else if (!paths.has(p)) bad(r, `node ${n.name}: parent "${n.parent}" not found`);
      }
      for (const key of ["collision_layer", "collision_mask"]) {
        const v = Number(n.props[key]);
        if (n.props[key] !== undefined && Number.isInteger(v) && namedLayers.size) {
          for (let bit = 0; bit < 32; bit++)
            if (v & (1 << bit) && !namedLayers.has(bit + 1)) bad(r, `${n.name}.${key}=${v} uses unnamed layer ${bit + 1}`);
        }
      }
    });
    n_conn: for (const c of sc.conns) {
      const target = c.to === "." ? "" : c.to;
      if (!paths.has(c.from === "." ? "" : c.from)) bad(r, `connection from "${c.from}" not found`);
      if (!paths.has(target)) { bad(r, `connection to "${c.to}" not found`); continue n_conn; }
      const node = target === "" ? sc.nodes[0] : sc.nodes.find((n) => (n.parent === "." ? n.name : `${n.parent}/${n.name}`) === target);
      const sid = node?.props.script?.match(/ExtResource\("([^"]+)"\)/)?.[1];
      const spath = sid && sc.ext.get(sid)?.path;
      if (spath && existsSync(join(dir, spath.slice(6)))) {
        const src = readFileSync(join(dir, spath.slice(6)), "utf8");
        if (!new RegExp(`^func\\s+${c.method}\\s*\\(`, "m").test(src)) bad(r, `connection ${c.signal} -> ${c.method}() not defined in ${spath}`);
      }
    }
  }

  // script -> root-scene node paths of every scene attaching it
  const attach = new Map(); // script res path -> [{scene, paths}]
  for (const [r, sc] of scenes) {
    const paths = nodePaths(sc.nodes);
    const byPath = new Map();
    sc.nodes.forEach((n, i) => byPath.set(i === 0 ? "" : (n.parent === "." ? n.name : `${n.parent}/${n.name}`), n));
    for (const [p, n] of byPath) {
      const sid = n.props.script?.match(/ExtResource\("([^"]+)"\)/)?.[1];
      const sp = sid && sc.ext.get(sid)?.path;
      if (!sp) continue;
      const sub = new Set([...paths].filter((q) => p === "" ? true : q.startsWith(p + "/")).map((q) => (p === "" ? q : q.slice(p.length + 1))));
      sub.add("");
      const uniques = new Map();
      for (const q of paths) {
        const nn = byPath.get(q);
        if (nn?.props.unique_name_in_owner === "true") uniques.set(nn.name, q);
      }
      if (!attach.has(sp)) attach.set(sp, []);
      attach.get(sp).push({ scene: r, sub, uniques });
    }
  }

  // ---- scripts
  const classNames = new Map();
  for (const f of walk(dir, ".gd")) {
    const r = rel(f);
    const raw = readFileSync(f, "utf8");
    const src = stripComments(raw);
    for (const [re, msg] of GD3) if (msg && re.test(src)) bad(r, msg);
    const cn = src.match(/^class_name\s+([A-Za-z_]\w*)/m)?.[1];
    if (cn) {
      if (classNames.has(cn)) bad(r, `class_name ${cn} also declared in ${classNames.get(cn)}`);
      classNames.set(cn, r);
    }
    const firstCode = src.split("\n").find((l) => l.trim() && !l.trim().startsWith("@tool") && !l.trim().startsWith("@icon"));
    if (firstCode && !/^(class_name|extends)\b/.test(firstCode)) bad(r, "first statement must be class_name/extends");
    const funcs = [...src.matchAll(/^func\s+([A-Za-z_]\w*)/gm)].map((m) => m[1]);
    const seen = new Set();
    for (const fn of funcs) { if (seen.has(fn)) bad(r, `func ${fn}() defined twice`); seen.add(fn); }
    for (const m of src.matchAll(/\b(?:preload|load)\(\s*"res:\/\/([^"]+)"\s*\)/g))
      if (!existsSync(join(dir, m[1]))) bad(r, `preload/load res://${m[1]} missing`);
    for (const m of src.matchAll(/^\s*(?:var|const)\s+\w+\s*(?::\s*\w+\s*)?:?=\s*(?:preload|load)\(/gm)) void m;
    for (const m of src.matchAll(/Input\.(?:is_action_(?:pressed|just_pressed|just_released)|get_action_strength)\(\s*"([^"]+)"/g)) {
      if (!hasInputSection || !inputActions.has(m[1]))
        if (!/^ui_/.test(m[1])) bad(r, `input action "${m[1]}" not defined in project.godot [input]`);
    }
    // $Path / %Unique used in the script resolve in each scene that attaches it
    const scenesFor = attach.get(`res://${r}`);
    if (scenesFor) {
      // blank string literals (format strings like "%d") but keep $"A/B"
      const code = src.replace(/(?<!\$)"(?:\\.|[^"\\\n])*"/g, '""');
      for (const m of code.matchAll(/(?<![\w"'])\$("?)([A-Za-z0-9_\/]+)\1|(?<![\w"'%])%([A-Za-z_]\w*)/g)) {
        const nodePath = m[2], uniq = m[3];
        for (const s of scenesFor) {
          if (nodePath !== undefined && !s.sub.has(nodePath) && ![...s.uniques.keys()].includes(nodePath))
            bad(r, `$${nodePath} not found in ${s.scene}`);
          if (uniq !== undefined && !s.uniques.has(uniq))
            bad(r, `%${uniq} is not a unique-name node in ${s.scene}`);
        }
      }
    }
  }
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2];
  if (!dir) { console.error("usage: gdcheck.mjs <godot-project-dir>"); process.exit(2); }
  const p = checkGodotProject(dir);
  if (p.length) { p.forEach((x) => console.error(`✗ ${x}`)); process.exit(1); }
  console.log("✓ godot static check clean");
}
