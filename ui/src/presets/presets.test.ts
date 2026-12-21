import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_OPTIONS } from "../options/options.ts";
import {
  BUILT_IN_PRESETS,
  DEFAULT_GLOBAL,
  defaultCrfFor,
  resetPresets,
  addPreset,
  duplicatePreset,
  normalizeGlobal,
  normalizePreset,
  normalizePresets,
  pickDefaultId,
  presetDiffers,
  presetNameProblem,
  presetToOptions,
  presetWithOptions,
  removePreset,
  splitPatch,
  uniqueName,
} from "./presets.ts";

const [quick, archive, lossless] = BUILT_IN_PRESETS;
const G = { ...DEFAULT_GLOBAL, outputFolder: "/clips", collisionPolicy: "skip" as const, nameBase: "title" as const };

test("built-ins: names, modes and codecs match the plan", () => {
  assert.deepEqual(BUILT_IN_PRESETS.map((p) => p.name), ["Quick share: x264 480p", "Archive: x265 1080p", "Lossless cut"]);
  assert.deepEqual([archive.codec, archive.resolution, lossless.mode, lossless.resolution], ["x265", "1080p", "lossless", "source"]);
});

test("normalizePreset: complete from partial data, null without id or name", () => {
  assert.deepEqual(normalizePreset({ id: " a ", name: " A ", codec: "av1", crf: 30, outputFolder: " /x ", template: "{{nn}}" }), {
    id: "a", name: "A", mode: "reencode", codec: "av1", resolution: "480p", crf: 30, outputFolder: "/x", template: "{{nn}}",
  });
  assert.equal(normalizePreset({ id: "", name: "A" }), null);
  assert.equal(normalizePreset({ id: "a", name: "  " }), null);
  assert.equal(normalizePreset(null), null);
  const bad = normalizePreset({ id: "a", name: "A", mode: "x", codec: "h264", resolution: "4k", crf: 99, outputFolder: null, template: 5 })!;
  assert.deepEqual([bad.mode, bad.codec, bad.resolution, bad.crf, bad.outputFolder], ["reencode", "x264", "480p", null, ""]);
  assert.equal(bad.template, DEFAULT_OPTIONS.template);
});

test("normalizePresets: drops invalid and duplicate ids, never empty", () => {
  const list = normalizePresets([{ id: "a", name: "A" }, { id: "a", name: "Again" }, { name: "no id" }, 3]);
  assert.deepEqual(list.map((p) => p.id), ["a"]);
  assert.deepEqual(normalizePresets(undefined).map((p) => p.id), BUILT_IN_PRESETS.map((p) => p.id));
  assert.deepEqual(normalizePresets([]).map((p) => p.id), BUILT_IN_PRESETS.map((p) => p.id));
});

test("pickDefaultId: the saved one if it exists, else the first", () => {
  assert.equal(pickDefaultId(BUILT_IN_PRESETS, "builtin-archive"), "builtin-archive");
  assert.equal(pickDefaultId(BUILT_IN_PRESETS, "gone"), "builtin-quick");
  assert.equal(pickDefaultId(BUILT_IN_PRESETS, undefined), "builtin-quick");
});

test("normalizeGlobal: valid values kept, others default", () => {
  assert.deepEqual(normalizeGlobal(undefined), DEFAULT_GLOBAL);
  const g = normalizeGlobal({ outputFolder: " /o ", collisionPolicy: "overwrite", nameBase: "title", maxConcurrentJobs: 3, crfX264: 20, crfX265: 99, crfAv1: 1.5, ffmpegPath: " /bin/ffmpeg " });
  assert.deepEqual(g, { outputFolder: "/o", collisionPolicy: "overwrite", nameBase: "title", maxConcurrentJobs: 3, crfX264: 20, crfX265: null, crfAv1: null, ffmpegPath: "/bin/ffmpeg", autoSegments: false, segmentTitleSource: "none", loadFromClipper: true, loadFromUser: false, loadFromOtherExtensions: false, loadFromOther: false, tagVideos: false, videoTagName: "cove-clipper_video" });
  assert.equal(normalizeGlobal({ maxConcurrentJobs: 9 }).maxConcurrentJobs, 1);
  assert.equal(normalizeGlobal({ maxConcurrentJobs: 0 }).maxConcurrentJobs, 1);
});

test("presetToOptions: preset values plus global policy; an empty folder follows the global one", () => {
  const o = presetToOptions(archive, G);
  assert.deepEqual(o, { mode: "reencode", codec: "x265", resolution: "1080p", crf: null, outputFolder: "/clips", template: archive.template, collisionPolicy: "skip", nameBase: "title" });
  assert.equal(presetToOptions({ ...archive, outputFolder: "/mine" }, G).outputFolder, "/mine");
});

test("presetDiffers: only preset-owned fields count", () => {
  const base = presetToOptions(quick, G);
  assert.equal(presetDiffers(base, quick, G), false);
  assert.equal(presetDiffers({ ...base, collisionPolicy: "overwrite", nameBase: "source" }, quick, G), false);
  for (const patch of [{ mode: "lossless" }, { codec: "av1" }, { resolution: "720p" }, { crf: 20 }, { outputFolder: "/other" }, { template: "x" }] as const) {
    assert.equal(presetDiffers({ ...base, ...patch }, quick, G), true, JSON.stringify(patch));
  }
  assert.equal(presetDiffers({ ...base, outputFolder: " /clips " }, quick, G), false, "whitespace is ignored");
});

test("presetWithOptions: writes the values; a folder equal to the global one stays empty", () => {
  const base = presetToOptions(quick, G);
  const saved = presetWithOptions(quick, { ...base, codec: "av1", crf: 33, template: "{{nn}}" }, G);
  assert.deepEqual([saved.id, saved.name, saved.codec, saved.crf, saved.template, saved.outputFolder], ["builtin-quick", quick.name, "av1", 33, "{{nn}}", ""]);
  assert.equal(presetWithOptions(quick, { ...base, outputFolder: "/special" }, G).outputFolder, "/special");
  assert.equal(presetDiffers(presetToOptions(saved, G), saved, G), false);
});

test("splitPatch separates global fields", () => {
  assert.deepEqual(splitPatch({ codec: "av1", collisionPolicy: "skip", nameBase: "title" }), {
    preset: { codec: "av1" }, global: { collisionPolicy: "skip", nameBase: "title" },
  });
  assert.deepEqual(splitPatch({ template: "x" }), { preset: { template: "x" }, global: {} });
});

test("uniqueName and addPreset avoid clashes, case-insensitively", () => {
  assert.equal(uniqueName("New preset", BUILT_IN_PRESETS), "New preset");
  assert.equal(uniqueName("lossless cut", BUILT_IN_PRESETS), "lossless cut (2)");
  const a = addPreset(BUILT_IN_PRESETS);
  const b = addPreset(a.presets);
  assert.deepEqual([a.added.name, b.added.name], ["New preset", "New preset (2)"]);
  assert.equal(new Set(b.presets.map((p) => p.id)).size, 5);
});

test("duplicatePreset copies right after the original with a new id and name", () => {
  const r = duplicatePreset(BUILT_IN_PRESETS, "builtin-quick")!;
  assert.deepEqual(r.presets.map((p) => p.name), ["Quick share: x264 480p", "Quick share: x264 480p copy", "Archive: x265 1080p", "Lossless cut"]);
  assert.notEqual(r.added.id, "builtin-quick");
  assert.equal(r.added.codec, "x264");
  assert.equal(duplicatePreset(BUILT_IN_PRESETS, "nope"), null);
  assert.equal(duplicatePreset(r.presets, "builtin-quick")!.added.name, "Quick share: x264 480p copy (2)");
});

test("removePreset: keeps at least one, moves the default when it is removed", () => {
  const r = removePreset(BUILT_IN_PRESETS, "builtin-quick", "builtin-quick")!;
  assert.equal(r.presets.length, 2);
  assert.equal(r.defaultId, "builtin-archive");
  assert.equal(removePreset(BUILT_IN_PRESETS, "builtin-archive", "builtin-quick")!.defaultId, "builtin-quick");
  assert.equal(removePreset([quick], "builtin-quick", "builtin-quick"), null);
  assert.equal(removePreset(BUILT_IN_PRESETS, "nope", "builtin-quick"), null);
});

test("presetNameProblem", () => {
  assert.match(presetNameProblem("  ", BUILT_IN_PRESETS, "x")!, /name/);
  assert.match(presetNameProblem("x".repeat(61), BUILT_IN_PRESETS, "x")!, /at most 60/);
  assert.match(presetNameProblem("lossless CUT", BUILT_IN_PRESETS, "other")!, /already/);
  assert.equal(presetNameProblem("lossless CUT", BUILT_IN_PRESETS, "builtin-lossless"), null, "a preset may keep its own name");
  assert.equal(presetNameProblem("Fresh", BUILT_IN_PRESETS, "x"), null);
});

test("defaultCrfFor: saved per-codec default, else the built-in one (x265 GPU follows x265)", () => {
  assert.deepEqual(["x264", "x265", "x265gpu", "av1"].map((c) => defaultCrfFor(c as never, DEFAULT_GLOBAL)), [23, 28, 28, 35]);
  const g = { ...DEFAULT_GLOBAL, crfX264: 18, crfX265: 22, crfAv1: 40 };
  assert.deepEqual(["x264", "x265", "x265gpu", "av1"].map((c) => defaultCrfFor(c as never, g)), [18, 22, 22, 40]);
});

test("resetPresets returns fresh copies of the built-ins with Quick share as the default", () => {
  const r = resetPresets();
  assert.deepEqual(r.presets, [...BUILT_IN_PRESETS]);
  assert.notEqual(r.presets[0], BUILT_IN_PRESETS[0]);
  assert.equal(r.defaultPresetId, "builtin-quick");
});
