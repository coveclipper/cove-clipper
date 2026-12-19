import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_CUSTOM_STYLES, RESERVED_STYLE_NAMES, addStyle, deleteStyle, matchStyle, normalizeStyles, renameStyle, sameStyles,
  updateStyleTemplate, validateStyleName, validateStyleTemplate, type CustomStyle,
} from "./styles.ts";
import { TEMPLATE_PRESETS } from "./presets.ts";

const a: CustomStyle = { name: "Holiday", template: "{{y}}/{{name}}_{{nn}}" };
const b: CustomStyle = { name: "Plain", template: "{{clip}}" };

test("reserved names are the built-in presets plus Custom (kept in step with the C# list)", () => {
  assert.deepEqual(RESERVED_STYLE_NAMES, ["Flat", "Folder per video", "By date", "Folder per video and date", "Descriptive", "With segment title", "Custom"]);
  assert.deepEqual(RESERVED_STYLE_NAMES.slice(0, 6), TEMPLATE_PRESETS.map((p) => p.name));
});

test("name rules: required, length, control characters, built-in and duplicate names (case-insensitive)", () => {
  assert.equal(validateStyleName("Holiday 2", [a]), null);
  assert.match(validateStyleName("  ", [])!, /name/);
  assert.match(validateStyleName("x".repeat(61), [])!, /too long/);
  assert.equal(validateStyleName("x".repeat(60), []), null);
  assert.match(validateStyleName("a\tb", [])!, /control/);
  assert.match(validateStyleName("flat", [])!, /built-in/);
  assert.match(validateStyleName("CUSTOM", [])!, /built-in/);
  assert.match(validateStyleName(" holiday ", [a])!, /already have/);
  assert.equal(validateStyleName("holiday", [a], 0), null, "renaming a style to a different casing of itself is fine");
});

test("template rules: not empty, not too long, must be a valid template", () => {
  assert.equal(validateStyleTemplate("{{name}}"), null);
  assert.match(validateStyleTemplate("")!, /empty/);
  assert.match(validateStyleTemplate("a".repeat(501))!, /too long/);
  assert.match(validateStyleTemplate("{{nope}}")!, /Unknown variable/);
  assert.match(validateStyleTemplate("../x")!, /Fix the template/);
});

test("add keeps order, trims the name, refuses bad input and the 51st style", () => {
  const r = addStyle([a], "  Plain ", "{{clip}}");
  assert.ok(r.ok && r.styles.length === 2 && r.styles[1].name === "Plain");
  assert.equal(addStyle([a], "Holiday", "{{clip}}").ok, false);
  assert.equal(addStyle([a], "New", "{{nope}}").ok, false);
  const full = Array.from({ length: MAX_CUSTOM_STYLES }, (_, i) => ({ name: `S${i}`, template: "{{name}}" }));
  const over = addStyle(full, "One more", "{{name}}");
  assert.ok(!over.ok && /at most 50/.test(over.error));
});

test("rename, update template and delete work by position and never mutate the input", () => {
  const list = [a, b];
  const r = renameStyle(list, 1, "Simple");
  assert.ok(r.ok && r.styles[1].name === "Simple" && r.styles[1].template === "{{clip}}");
  assert.equal(list[1].name, "Plain");
  assert.equal(renameStyle(list, 1, "Holiday").ok, false);
  assert.equal(renameStyle(list, 5, "X").ok, false);
  const u = updateStyleTemplate(list, 0, "{{name}}");
  assert.ok(u.ok && u.styles[0].template === "{{name}}" && u.styles[0].name === "Holiday");
  assert.equal(updateStyleTemplate(list, 0, "{{nope}}").ok, false);
  assert.deepEqual(deleteStyle(list, 0), [b]);
  assert.equal(list.length, 2);
});

test("normalizeStyles keeps only well-formed entries, trims names, caps the count", () => {
  assert.deepEqual(normalizeStyles(undefined), []);
  assert.deepEqual(normalizeStyles("x"), []);
  assert.deepEqual(normalizeStyles([a, null, 5, { name: 1, template: "x" }, { name: "  ", template: "x" }, { name: " Ok ", template: "{{name}}" }, { name: "NoTemplate" }]),
    [a, { name: "Ok", template: "{{name}}" }]);
  assert.equal(normalizeStyles(Array.from({ length: 80 }, (_, i) => ({ name: `S${i}`, template: "x" }))).length, MAX_CUSTOM_STYLES);
});

test("sameStyles compares by content and order", () => {
  assert.ok(sameStyles([a, b], [{ ...a }, { ...b }]));
  assert.ok(!sameStyles([a, b], [b, a]));
  assert.ok(!sameStyles([a], [a, b]));
});

test("matchStyle: built-in wins, then saved styles, otherwise null (Custom)", () => {
  assert.deepEqual(matchStyle(TEMPLATE_PRESETS[1].template, [a]), { kind: "builtin", name: "Folder per video" });
  assert.deepEqual(matchStyle(a.template, [a, b]), { kind: "custom", name: "Holiday" });
  assert.deepEqual(matchStyle(TEMPLATE_PRESETS[0].template, [{ name: "Mine", template: TEMPLATE_PRESETS[0].template }]), { kind: "builtin", name: "Flat" });
  assert.equal(matchStyle("something else", [a]), null);
});
