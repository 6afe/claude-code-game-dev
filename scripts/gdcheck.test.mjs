// Proves gdcheck.mjs catches real breakage: copy the good template,
// inject one fault at a time, assert it is reported (and clean = clean).
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { checkGodotProject } from "./gdcheck.mjs";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "../examples/arena-survivor-godot");
function withFault(edit) {
  const d = mkdtempSync(join(tmpdir(), "gdc-"));
  cpSync(SRC, d, { recursive: true });
  edit((f, fn) => writeFileSync(join(d, f), fn(readFileSync(join(d, f), "utf8"))), d);
  const r = checkGodotProject(d);
  rmSync(d, { recursive: true, force: true });
  return r;
}
const has = (r, re) => assert.ok(r.some((x) => re.test(x)), `expected ${re} in ${JSON.stringify(r)}`);

test("shipped template is clean", () => assert.deepEqual(checkGodotProject(SRC), []));
test("godot3 yield/export/onready/instance", () => {
  const r = withFault((w) => w("scripts/bullet.gd", (s) => s + "\nexport var x = 1\nonready var y = $Visual\nfunc z():\n\tyield(get_tree(), \"idle_frame\")\n\tvar a = Foo.instance()\n"));
  has(r, /yield/); has(r, /export var/); has(r, /onready var/); has(r, /instance/);
});
test("move_and_slide with args + connect old style", () => {
  const r = withFault((w) => w("scripts/player.gd", (s) => s + '\nfunc q():\n    move_and_slide(velocity)\n    area.connect("x", self, "y")\n'));
  has(r, /move_and_slide/); has(r, /connect/);
});
test("missing preload path", () => has(withFault((w) => w("scripts/bullet.gd", (s) => s + '\nconst N := preload("res://nope.gd")\n')), /nope\.gd/));
test("duplicate func", () => has(withFault((w) => w("scripts/gem.gd", (s) => s + "\nfunc setup(a, b) -> void:\n    pass\n")), /defined twice/));
test("bad $Path", () => has(withFault((w) => w("scripts/enemy.gd", (s) => s + "\n@onready var _ghost: Node = $Ghost/Child\n")), /\$Ghost\/Child/));
test("undeclared ExtResource", () => has(withFault((w) => w("scenes/gem.tscn", (s) => s + '\n[node name="X" type="Node" parent="."]\nscript = ExtResource("99")\n')), /ExtResource\("99"\)/));
test("missing parent", () => has(withFault((w) => w("scenes/gem.tscn", (s) => s + '\n[node name="X" type="Node" parent="Nowhere"]\n')), /parent "Nowhere"/));
test("unnamed collision layer", () => has(withFault((w) => w("scenes/gem.tscn", (s) => s.replace("collision_layer = 8", "collision_layer = 64"))), /unnamed layer 7/));
test("missing input action", () => has(withFault((w) => w("scripts/player.gd", (s) => s + '\nfunc t() -> bool:\n    return Input.is_action_pressed("jump")\n')), /"jump"/));
test("missing connection method", () => has(withFault((w) => w("scenes/gem.tscn", (s) => s + '\n[connection signal="body_entered" from="." to="." method="_nope"]\n')), /_nope/));
test("wrong load_steps", () => has(withFault((w) => w("scenes/gem.tscn", (s) => s.replace(/load_steps=\d+/, "load_steps=9"))), /load_steps=9/));
