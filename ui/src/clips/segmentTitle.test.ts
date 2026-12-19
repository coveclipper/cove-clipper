import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { segmentTitlePlaceholder, templateSegmentTitle, usesSegmentTitle } from "./segmentTitle.ts";
import { clipListReducer, createClipList, validateRow } from "./clipList.ts";
import { loadDraft, saveDraft, type DraftStorage } from "./drafts.ts";
import { buildSubmitRequest } from "../jobs/jobs.ts";
import { DEFAULT_OPTIONS } from "../options/options.ts";
import { DEFAULT_GLOBAL, normalizeGlobal, BUILT_IN_PRESETS } from "../presets/presets.ts";
import { buildSettingsBody } from "../settings/parseSettings.ts";
import { buildBackup, parseBackup } from "../settings/backup.ts";
import { buildPreview } from "../template/preview.ts";
import { VERSION } from "../version.ts";

const memory = (): DraftStorage => {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
};

test("segments are off unless the saved value is exactly true", () => {
  assert.equal(DEFAULT_GLOBAL.autoSegments, false);
  assert.equal(normalizeGlobal({}).autoSegments, false);
  assert.equal(normalizeGlobal({ autoSegments: "true" }).autoSegments, false);
  assert.equal(normalizeGlobal({ autoSegments: true }).autoSegments, true);
});

test("the segment settings are saved and survive a backup", () => {
  const s = { global: { ...DEFAULT_GLOBAL, autoSegments: true, segmentTitleSource: "filename" as const }, styles: [], presets: [...BUILT_IN_PRESETS], defaultPresetId: "builtin-quick" };
  const body = buildSettingsBody(s);
  assert.deepEqual([body.autoSegments, body.segmentTitleSource], [true, "filename"]);
  const r = parseBackup(buildBackup(s, "2026-12-12T00:00:00Z"));
  assert.ok(r.ok);
  if (r.ok) assert.deepEqual([r.settings.global.autoSegments, r.settings.global.segmentTitleSource], [true, "filename"]);
});

test("typed title wins; blank follows the default", () => {
  assert.equal(templateSegmentTitle(" x ", "name", "clipName"), "x");
  assert.equal(templateSegmentTitle("", "name", "clipName"), "name");
  assert.equal(templateSegmentTitle("", "name", "filename"), "");
  assert.equal(templateSegmentTitle("", "name", "none"), "");
  assert.ok(usesSegmentTitle("{{name}}_{{ segment-title }}"));
  assert.ok(usesSegmentTitle("{{#if segment-title}}a{{/if}}"));
  assert.ok(!usesSegmentTitle("{{name}}"));
  assert.match(segmentTitlePlaceholder(true, "filename"), /clip filename/);
});

test("a row's segment title is kept, restored after reload, and sent separately from the name", () => {
  let state = createClipList();
  state = clipListReducer(state, { type: "setSegmentTitle", id: "r1", title: "Goal" });
  assert.equal(validateRow(state.rows[0], 100).status, "incomplete");
  state = clipListReducer(state, { type: "setTime", id: "r1", field: "in", seconds: 1 });
  state = clipListReducer(state, { type: "setTime", id: "r1", field: "out", seconds: 2 });
  const storage = memory();
  saveDraft(storage, 7, state);
  assert.equal(loadDraft(storage, 7)!.rows[0].segmentTitle, "Goal");
  assert.deepEqual(buildSubmitRequest(state.rows, 100, DEFAULT_OPTIONS).clips, [{ name: "", in: 1, out: 2, segmentTitle: "Goal" }]);
});

test("preview puts the segment title in the requested file name", () => {
  const preview = buildPreview({
    options: { ...DEFAULT_OPTIONS, template: "{{name}}_{{in}}-{{out}}_{{segment-title}}" },
    clips: [{ name: "n", in: 1, out: 2, segmentTitle: "Goal" }, { name: "n", in: 3, out: 4 }],
    source: { fileName: "v.mkv", path: "/a/v.mkv" },
    now: new Date(2026, 11, 12),
  });
  assert.deepEqual(preview.items.map((i) => i.relativePath), ["v_00h00m01s-00h00m02s_Goal.mp4", "v_00h00m03s-00h00m04s.mp4"]);
});

test("the version shown in the UI matches extension.json", () => {
  const manifest = JSON.parse(readFileSync(new URL("../../../src/Clipper/extension.json", import.meta.url), "utf8"));
  assert.equal(VERSION, manifest.version);
  // Every release needs its changelog entry and handoff note.
  const doc = (name: string) => readFileSync(new URL(`../../../${name}`, import.meta.url), "utf8");
  assert.ok(doc("CHANGELOG.md").match(/^## (\d+\.\d+\.\d+)/m)?.[1] === VERSION, "CHANGELOG.md");
  // The handoff notes are optional (the repo may leave them out).
  if (existsSync(new URL("../../../CLIPPER_HANDOFF.md", import.meta.url)))
    assert.ok(doc("CLIPPER_HANDOFF.md").includes(`Current version: ${VERSION}`), "CLIPPER_HANDOFF.md");
});

test("clearing draft clips removes the saved draft, and restore brings the rows back", () => {
  let state = clipListReducer(createClipList(), { type: "setName", id: "r1", name: "keep me" });
  const storage = memory();
  saveDraft(storage, 7, state);
  const rows = state.rows;
  state = clipListReducer(state, { type: "clear" });
  saveDraft(storage, 7, state);
  assert.equal(loadDraft(storage, 7), null);
  assert.equal(state.rows.length, 1);
  assert.notEqual(state.rows[0].id, rows[0].id);
  assert.deepEqual(clipListReducer(state, { type: "restore", rows }).rows, rows);
});
