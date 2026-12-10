import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_OPTIONS } from "../options/options.ts";
import { insertAtCursor } from "./insert.ts";
import { SAMPLE_CLIPS, buildPreview, splitSource } from "./preview.ts";
import { TEMPLATE_PRESETS } from "./presets.ts";

const now = new Date(2026, 11, 6, 14, 30, 5);
const source = { fileName: "My Movie.mkv", path: "/media/Films/My Movie.mkv" };
const opts = (over = {}) => ({ ...DEFAULT_OPTIONS, ...over });

test("splitSource", () => {
  assert.deepEqual(splitSource(source), { source: "My Movie", sourceExt: "mkv", sourceFolder: "Films", title: "" });
  assert.deepEqual(splitSource({ fileName: "a.b.c.mp4", path: "D:\\Videos\\Trips\\a.b.c.mp4" }), { source: "a.b.c", sourceExt: "mp4", sourceFolder: "Trips", title: "" });
  assert.deepEqual(splitSource({ fileName: "noext", path: "/noext" }), { source: "noext", sourceExt: "", sourceFolder: "", title: "" });
  assert.deepEqual(splitSource({ fileName: ".hidden", path: "/x/.hidden" }), { source: ".hidden", sourceExt: "", sourceFolder: "x", title: "" });
  assert.equal(splitSource({ ...source, title: "The Big Trip" }).title, "The Big Trip");
  assert.equal(splitSource({ ...source, title: null }).title, "");
});

test("preview numbers valid clips from 1 in video order and renders the Flat template", () => {
  const r = buildPreview({ options: opts(), source, now, clips: [{ name: "", in: 65.5, out: 130.25 }, { name: "Two", in: 1, out: 2 }] });
  assert.equal(r.sample, false);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.items.map((i) => i.relativePath), ["My Movie_01_00h00m01s-00h00m02s.mp4", "My Movie_02_00h01m05s-00h02m10s.mp4"]);
});

test("preview uses clip names, options and preset templates", () => {
  const byDate = TEMPLATE_PRESETS.find((p) => p.name === "Folder per video and date")!.template;
  const r = buildPreview({ options: opts({ template: byDate }), source, now, clips: [{ name: "Intro", in: 0, out: 5 }, { name: "", in: 5, out: 9 }] });
  assert.deepEqual(r.items.map((i) => i.relativePath), ["My Movie/2026-12-06/Intro.mp4", "My Movie/2026-12-06/clip_02.mp4"]);
  const d = buildPreview({ options: opts({ template: "{{source}}_{{codec}}_{{res}}", codec: "av1", resolution: "720p" }), source, now, clips: [{ name: "", in: 0, out: 1 }] });
  assert.equal(d.items[0].relativePath, "My Movie_av1_720p.mp4");
});

test("Name from: {{name}} is the source file name or the Cove title, falling back to the file name", () => {
  const titled = { ...source, title: "The Big Trip" };
  const clips = [{ name: "", in: 0, out: 5 }];
  const t = { template: "{{name}}_{{nn}}" };
  assert.equal(buildPreview({ options: opts({ ...t, nameBase: "source" }), source: titled, now, clips }).items[0].relativePath, "My Movie_01.mp4");
  assert.equal(buildPreview({ options: opts({ ...t, nameBase: "title" }), source: titled, now, clips }).items[0].relativePath, "The Big Trip_01.mp4");
  assert.equal(buildPreview({ options: opts({ ...t, nameBase: "title" }), source, now, clips }).items[0].relativePath, "My Movie_01.mp4", "no title: file name");
  assert.equal(buildPreview({ options: opts({ template: "", nameBase: "title" }), source: titled, now, clips }).items[0].relativePath, "The Big Trip_01.mp4", "fallback name follows Name from");
});

test("lossless keeps the source container and reports lossless/source", () => {
  const r = buildPreview({ options: opts({ mode: "lossless", template: "{{source}}_{{codec}}_{{res}}" }), source, now, clips: [{ name: "", in: 0, out: 1 }] });
  assert.equal(r.items[0].relativePath, "My Movie_lossless_source.mkv");
});

test("no clips: made-up example rows, flagged as sample, with a sample source when the video is unknown", () => {
  const r = buildPreview({ options: opts(), source: null, now, clips: [] });
  assert.equal(r.sample, true);
  assert.equal(r.items.length, SAMPLE_CLIPS.length);
  assert.match(r.items[0].relativePath, /^My video_01_/);
});

test("template errors produce no items", () => {
  const r = buildPreview({ options: opts({ template: "{{nope}}" }), source, now, clips: [] });
  assert.deepEqual(r.errors, ['Unknown variable "nope".']);
  assert.deepEqual(r.items, []);
  assert.equal(r.sample, true);
});

test("clips that render to the same file are flagged, ignoring case", () => {
  const r = buildPreview({ options: opts({ template: "{{clip}}" }), source, now, clips: [{ name: "Same", in: 0, out: 1 }, { name: "same", in: 1, out: 2 }, { name: "Other", in: 2, out: 3 }] });
  assert.deepEqual(r.items.map((i) => i.duplicateOf), [null, 1, null]);
});

test("insertAtCursor", () => {
  assert.deepEqual(insertAtCursor("abc", 1, 1, "{{x}}"), { text: "a{{x}}bc", caret: 6 });
  assert.deepEqual(insertAtCursor("abc", 1, 3, "Z"), { text: "aZ", caret: 2 });
  assert.deepEqual(insertAtCursor("abc", 99, 99, "Z"), { text: "abcZ", caret: 4 });
  assert.deepEqual(insertAtCursor("abc", -5, 1, "Z"), { text: "Zbc", caret: 1 });
  assert.deepEqual(insertAtCursor("", 0, 0, "{{a}}"), { text: "{{a}}", caret: 5 });
  assert.deepEqual(insertAtCursor("abc", 2, 1, "Z"), { text: "abZc", caret: 3 });
});

test("the preview numbers clips in video order like the server", async () => {
  const { buildPreview } = await import("./preview.ts");
  const result = buildPreview({
    options: { ...DEFAULT_OPTIONS, template: "{{nn}}_{{clip}}" },
    clips: [{ name: "late", in: 50, out: 60 }, { name: "early", in: 10, out: 20 }],
    source: null,
    now: new Date(2026, 11, 9, 10, 0, 0),
  });
  assert.deepEqual(result.items.map((i) => i.relativePath), ["01_early.mp4", "02_late.mp4"]);
});
