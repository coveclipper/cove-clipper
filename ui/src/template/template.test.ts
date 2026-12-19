import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FILE_CUT_NOTE, FOLDER_CUT_NOTE, parseTemplate, renderTemplate, validateTemplate } from "./template.ts";
import { resolveOutputPath, type CollisionPolicy } from "./resolve.ts";
import { DEFAULT_TEMPLATE, TEMPLATE_PRESETS } from "./presets.ts";
import { MAX_SEGMENT_LENGTH, isSafeRelativePath, looksAbsolute, sanitizeSegment, sanitizeValue } from "./sanitize.ts";
import { TEMPLATE_VARIABLES, dateParts, formatDurationForFilename, variableValue, type TemplateContext } from "./variables.ts";

// Shared with the C# tests (tests/Clipper.Tests/TemplateTests.cs).
const vectors = JSON.parse(readFileSync(new URL("../../../tests/vectors/template.json", import.meta.url), "utf8"));
const base: TemplateContext = vectors.baseContext;

for (const c of vectors.render) {
  test(`render vector: ${c.name}`, () => {
    const result = renderTemplate(c.template, { ...base, ...(c.context ?? {}) });
    assert.deepEqual({ relativePath: result.relativePath, errors: result.errors }, { relativePath: c.relativePath, errors: c.errors });
  });
}

for (const c of vectors.validate) {
  test(`validate vector: ${c.name}`, () => {
    assert.deepEqual(validateTemplate(c.template), c.errors);
  });
}

for (const c of vectors.resolve) {
  test(`resolve vector: ${c.name}`, () => {
    const existing = new Set<string>(c.existing);
    const got = resolveOutputPath(c.folder, c.relative, c.policy as CollisionPolicy, (p) => existing.has(p), c.maxPathLength ?? undefined);
    assert.deepEqual(got, { path: c.path, skipped: c.skipped, overwrites: c.overwrites, errors: c.errors });
  });
}

test("vectors use every template variable at least once", () => {
  const text = vectors.render.map((c: { template: string }) => c.template).join("\n");
  const missing = TEMPLATE_VARIABLES.filter((v) => !text.includes(`{{${v.name}}}`)).map((v) => v.name);
  assert.deepEqual(missing, []);
});

test("vectors cover all three collision policies", () => {
  for (const p of ["addNumber", "skip", "overwrite"]) assert.ok(vectors.resolve.some((c: { policy: string; existing: string[] }) => c.policy === p && c.existing.length > 0), p);
});

test("variable list: 38 unique names that all resolve, unknown names do not", () => {
  const names = TEMPLATE_VARIABLES.map((v) => v.name);
  assert.equal(new Set(names).size, names.length);
  assert.equal(names.length, 38);
  for (const n of names) assert.notEqual(variableValue(n, base), undefined, n);
  assert.equal(variableValue("nope", base), undefined);
});

test("built-in presets: six, Flat is the default, all valid and render safely", () => {
  assert.deepEqual(TEMPLATE_PRESETS.map((p) => p.name), ["Flat", "Folder per video", "By date", "Folder per video and date", "Descriptive", "With segment title"]);
  assert.equal(DEFAULT_TEMPLATE, TEMPLATE_PRESETS[0].template);
  for (const p of TEMPLATE_PRESETS) {
    assert.deepEqual(validateTemplate(p.template), [], p.name);
    const r = renderTemplate(p.template, base);
    assert.deepEqual(r.errors, []);
    assert.ok(isSafeRelativePath(r.relativePath), r.relativePath);
  }
});

test("rendering never yields an unsafe path, whatever the values (hostile values)", () => {
  const hostile = ["../../etc/passwd", "..\\..\\Windows", "C:\\Windows\\x", "/etc/passwd", "\\\\server\\share", "CON", "a/../../b", ".", "..", " .. ", "\u0000\u0001", "x".repeat(500), "😀".repeat(100)];
  for (const t of ["{{clip}}", "{{clip}}/{{clip}}", "{{source}}/{{clip}}/{{sourceFolder}}", "{{clip}}.{{ext}}", "{{#if clip}}{{clip}}/{{/if}}{{source}}"]) {
    for (const h of hostile) {
      const r = renderTemplate(t, { ...base, clip: h, source: h, sourceFolder: h });
      assert.deepEqual(r.errors, [], `${t} / ${JSON.stringify(h)}`);
      assert.ok(isSafeRelativePath(r.relativePath), `${t} / ${JSON.stringify(h)} -> ${r.relativePath}`);
    }
  }
});

test("emoji names are cut on a code-point boundary", () => {
  const out = sanitizeSegment("😀".repeat(100), 121);
  assert.ok(out.length <= 121);
  assert.equal(out.length % 2, 0, "no lone surrogate");
});

test("sanitizeValue and sanitizeSegment basics", () => {
  assert.equal(sanitizeValue("  a \u00a0 b  "), "a b");
  assert.equal(sanitizeValue("x/y\\z"), "x_y_z");
  assert.equal(sanitizeSegment("name. . "), "name");
  assert.equal(sanitizeSegment("Nul"), "_Nul");
  assert.equal(sanitizeSegment("lpt9.txt"), "_lpt9.txt");
  assert.equal(sanitizeSegment("lpt0"), "lpt0");
  assert.equal(sanitizeSegment(".."), "");
});

test("looksAbsolute and isSafeRelativePath", () => {
  for (const p of ["/a", "\\a", "C:", "c:x", "\\\\s\\x"]) assert.ok(looksAbsolute(p), p);
  for (const p of ["a", "a/b", "1:2", "ab:c"]) assert.ok(!looksAbsolute(p), p);
  assert.ok(isSafeRelativePath("a/b/c.mp4"));
  assert.ok(!isSafeRelativePath("a/../c"));
});

test("parseTemplate builds nested blocks", () => {
  const { nodes, errors } = parseTemplate("a{{#if clip}}b{{#if n}}c{{else}}d{{/if}}{{else}}e{{/if}}f");
  assert.deepEqual(errors, []);
  assert.equal(nodes.length, 3);
  const outer = nodes[1];
  assert.equal(outer.kind, "if");
  if (outer.kind === "if") {
    assert.equal(outer.then.length, 2);
    assert.equal(outer.otherwise.length, 1);
  }
});

test("duration formatting", () => {
  assert.equal(formatDurationForFilename(0), "0s");
  assert.equal(formatDurationForFilename(-3), "0s");
  assert.equal(formatDurationForFilename(Number.NaN), "0s");
  assert.equal(formatDurationForFilename(59.999), "59s", "rounds down like in/out");
  assert.equal(formatDurationForFilename(60), "1m00s");
  assert.equal(formatDurationForFilename(3600), "1h00m00s");
  assert.equal(formatDurationForFilename(36000.4), "10h00m00s");
});

test("dateParts reads local time and 1-based months", () => {
  assert.deepEqual(dateParts(new Date(2026, 11, 6, 14, 30, 5)), { year: 2026, month: 12, day: 6, hour: 14, minute: 30, second: 5 });
});

test("resolveOutputPath never calls existsFn for unsafe input", () => {
  let calls = 0;
  const r = resolveOutputPath("/o", "../x.mp4", "addNumber", () => (calls++, false));
  assert.equal(calls, 0);
  assert.equal(r.path, null);
});

test("two clips of one job can be kept apart by feeding planned names into existsFn", () => {
  const planned = new Set<string>();
  const exists = (p: string) => planned.has(p);
  const first = resolveOutputPath("/o", "same.mp4", "addNumber", exists);
  planned.add(first.path!);
  const second = resolveOutputPath("/o", "same.mp4", "addNumber", exists);
  assert.equal(first.path, "/o/same.mp4");
  assert.equal(second.path, "/o/same (2).mp4");
});

test("names longer than the limit are shortened and a note says so", () => {
  const ctx = { ...base, clip: "x".repeat(300) } as never;
  const r = renderTemplate("{{clip}}", ctx);
  assert.equal(r.relativePath.length, MAX_SEGMENT_LENGTH);
  assert.deepEqual(r.notes, [FILE_CUT_NOTE]);
  const f = renderTemplate("{{clip}}/y", ctx);
  assert.deepEqual(f.notes, [FOLDER_CUT_NOTE]);
  assert.deepEqual(renderTemplate("{{clip}}", { ...base, clip: "x".repeat(MAX_SEGMENT_LENGTH - 4) } as never).notes, [], "exactly at the limit with .mp4 is fine");
  assert.equal(MAX_SEGMENT_LENGTH, 200);
});

test("the name, times, number pattern is valid and renders", () => {
  const t = "{{name}}_{{in}}-{{out}}_{{nn}}";
  assert.deepEqual(validateTemplate(t), []);
  const r = renderTemplate(t, { ...base, nn: 2, count: 3, in: 65, out: 130 } as never);
  assert.deepEqual(r.errors, []);
  assert.match(r.relativePath, /_00-01-05-.*_02\.mp4$|_.*_02\.mp4$/);
});
