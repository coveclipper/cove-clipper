import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { _resetOptionsForTests, getOptions, setOptions } from "../options/optionsStore.ts";
import { _resetStylesForTests, getStyles } from "../options/stylesStore.ts";
import { _resetPresetsForTests, activePreset, getPresetState } from "../presets/presetsStore.ts";
import { BUILT_IN_PRESETS, presetDiffers } from "../presets/presets.ts";
import { adoptSaved, applyLoadedSettings, resetToActivePreset, selectPreset, settingsWithActivePresetSaved } from "./applySettings.ts";
import { buildSettingsBody, parseSettings } from "./parseSettings.ts";

beforeEach(() => {
  _resetOptionsForTests();
  _resetStylesForTests();
  _resetPresetsForTests();
});

const server = (over: Record<string, unknown> = {}) => parseSettings({ presets: BUILT_IN_PRESETS, defaultPresetId: "builtin-quick", outputFolder: "/clips", customStyles: [{ name: "Mine", template: "{{nn}}" }], ...over });

test("the default preset decides what the tab starts with", () => {
  applyLoadedSettings(server({ defaultPresetId: "builtin-archive" }));
  assert.equal(getPresetState().activeId, "builtin-archive");
  assert.deepEqual([getOptions().codec, getOptions().resolution, getOptions().outputFolder], ["x265", "1080p", "/clips"]);
  assert.equal(getStyles().length, 1);
});

test("changing the default preset changes the pre-selection after a reload", () => {
  applyLoadedSettings(server());
  assert.equal(getOptions().resolution, "480p");
  _resetOptionsForTests();
  _resetPresetsForTests();
  applyLoadedSettings(server({ defaultPresetId: "builtin-lossless" }));
  assert.deepEqual([getOptions().mode, getPresetState().activeId], ["lossless", "builtin-lossless"]);
});

test("hand edits survive a plain reload but not a forced one", () => {
  applyLoadedSettings(server());
  selectPreset("builtin-archive");
  setOptions({ resolution: "720p" });
  applyLoadedSettings(server());
  assert.equal(getOptions().resolution, "720p");
  assert.equal(getPresetState().activeId, "builtin-archive", "the user's preset stays active");
  applyLoadedSettings(server(), true);
  assert.equal(getOptions().resolution, "480p");
  assert.equal(getPresetState().activeId, "builtin-quick");
});

test("selectPreset replaces options; unknown ids do nothing", () => {
  applyLoadedSettings(server());
  setOptions({ template: "x" });
  assert.equal(selectPreset("builtin-lossless"), true);
  assert.equal(getOptions().mode, "lossless");
  assert.equal(getOptions().template, BUILT_IN_PRESETS[2].template);
  assert.equal(selectPreset("nope"), false);
  assert.equal(getPresetState().activeId, "builtin-lossless");
});

test("modified indicator follows edits and clears on reset", () => {
  applyLoadedSettings(server());
  const differs = () => { const s = getPresetState(); return presetDiffers(getOptions(), activePreset(s)!, s.global); };
  assert.equal(differs(), false);
  setOptions({ crf: 18 });
  assert.equal(differs(), true);
  assert.equal(resetToActivePreset(), true);
  assert.equal(differs(), false);
  assert.equal(getOptions().crf, null);
});

test("saving changes to the preset produces the settings to PUT and adoptSaved keeps the tab as it is", () => {
  applyLoadedSettings(server());
  setOptions({ codec: "av1", crf: 40 });
  const toSave = settingsWithActivePresetSaved()!;
  assert.deepEqual(toSave.presets.map((p) => [p.id, p.codec, p.crf]), [["builtin-quick", "av1", 40], ["builtin-archive", "x265", null], ["builtin-lossless", "x264", null]]);
  assert.equal(toSave.styles.length, 1, "styles are not lost");
  adoptSaved(parseSettings(buildSettingsBody(toSave)));
  const s = getPresetState();
  assert.equal(presetDiffers(getOptions(), activePreset(s)!, s.global), false);
  assert.equal(s.activeId, "builtin-quick");
});

test("buildSettingsBody mirrors the default preset at the top level and nulls empty preset folders", () => {
  const body = buildSettingsBody(server({ defaultPresetId: "builtin-archive" })) as Record<string, any>;
  assert.deepEqual([body.mode, body.codec, body.resolution, body.defaultPresetId], ["reencode", "x265", "1080p", "builtin-archive"]);
  assert.equal(body.presets[0].outputFolder, null);
  assert.equal(body.outputFolder, "/clips");
  assert.equal(body.maxConcurrentJobs, 1);
  assert.equal(body.ffmpegPath, "");
});

test("parseSettings copes with an old server answer that has no presets", () => {
  const s = parseSettings({ mode: "reencode", codec: "x264", resolution: "480p", outputFolder: "", template: "{{nn}}", collisionPolicy: "addNumber", nameBase: "source" });
  assert.deepEqual(s.presets.map((p) => p.id), BUILT_IN_PRESETS.map((p) => p.id));
  assert.equal(s.defaultPresetId, "builtin-quick");
});
