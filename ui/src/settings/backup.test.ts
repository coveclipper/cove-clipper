import { test } from "node:test";
import assert from "node:assert/strict";
import { BUILT_IN_PRESETS, DEFAULT_GLOBAL } from "../presets/presets.ts";
import { MAX_BACKUP_BYTES, backupFileName, buildBackup, parseBackup } from "./backup.ts";

const S = {
  global: { ...DEFAULT_GLOBAL, outputFolder: "/clips", collisionPolicy: "skip" as const, maxConcurrentJobs: 3, crfX264: 20, ffmpegPath: "/opt/ffmpeg" },
  styles: [{ name: "Mine", template: "{{nn}}" }],
  presets: BUILT_IN_PRESETS.map((p) => ({ ...p })),
  defaultPresetId: "builtin-archive",
};
const NOW = "2026-12-09T10:00:00.000Z";

test("file name uses the date", () => assert.equal(backupFileName(NOW), "clipper-settings-2026-12-09.json"));

test("export has a header, no ffmpeg path, and round-trips", () => {
  const text = buildBackup(S, NOW);
  const json = JSON.parse(text);
  assert.deepEqual([json.format, json.version, json.exportedAt], ["clipper-settings", 1, NOW]);
  assert.equal("ffmpegPath" in json.settings.global, false);
  assert.equal(text.includes("/opt/ffmpeg"), false);
  const r = parseBackup(text);
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.deepEqual(r.settings.presets, S.presets);
  assert.equal(r.settings.defaultPresetId, "builtin-archive");
  assert.deepEqual(r.settings.styles, S.styles);
  assert.deepEqual([r.settings.global.outputFolder, r.settings.global.maxConcurrentJobs, r.settings.global.crfX264], ["/clips", 3, 20]);
  assert.equal("ffmpegPath" in r.settings.global, false);
  assert.deepEqual(r.notes, []);
});

test("an ffmpeg path inside a file is ignored", () => {
  const json = JSON.parse(buildBackup(S, NOW));
  json.settings.global.ffmpegPath = "/evil/ffmpeg";
  const r = parseBackup(JSON.stringify(json));
  assert.ok(r.ok);
  if (r.ok) assert.equal("ffmpegPath" in r.settings.global, false);
});

test("bad input gets a clear error and never throws", () => {
  const err = (t: string) => { const r = parseBackup(t); assert.equal(r.ok, false); return r.ok ? "" : r.error; };
  assert.match(err("{nope"), /not a valid JSON/);
  assert.match(err("[]"), /not a Clipper settings backup/);
  assert.match(err('{"format":"other"}'), /not a Clipper settings backup/);
  assert.match(err('{"format":"clipper-settings","version":99,"settings":{}}'), /newer version/);
  assert.match(err('{"format":"clipper-settings","version":1}'), /no presets/);
  assert.match(err('{"format":"clipper-settings","version":1,"settings":{"presets":[{"id":"","name":""}]}}'), /no usable presets/);
  assert.match(err("x".repeat(MAX_BACKUP_BYTES + 1)), /too large/);
  const many = JSON.stringify({ format: "clipper-settings", version: 1, settings: { presets: Array.from({ length: 51 }, (_, i) => ({ id: "p" + i, name: "P" + i })) } });
  assert.match(err(many), /more than 50/);
});

test("invalid and repeated presets are skipped, clashing names renamed, a missing default replaced; all reported", () => {
  const text = JSON.stringify({
    format: "clipper-settings", version: 1,
    settings: { defaultPresetId: "gone", presets: [{ id: "a", name: "Same" }, { id: "a", name: "Dup id" }, { id: "b", name: "same" }, 5] },
  });
  const r = parseBackup(text);
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.deepEqual(r.settings.presets.map((p) => [p.id, p.name]), [["a", "Same"], ["b", "same (2)"]]);
  assert.equal(r.settings.defaultPresetId, "a");
  assert.equal(r.notes.length, 3);
});
