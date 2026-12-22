import { test } from "node:test";
import assert from "node:assert/strict";
import { segmentsToClips, sourceGroup } from "./segmentSources.ts";
import { DEFAULT_GLOBAL, normalizeGlobal } from "../presets/presets.ts";

const seg = (sourceKey: string, startSec: number, title = "") => ({ sourceKey, startSec, endSec: startSec + 5, title });
const data = [seg("ext:cove-clipper", 1, "mine"), seg("user", 10), seg("ext:ai.shots", 20), seg("stash-migration", 30)];

test("sources are grouped by provider", () => {
  assert.deepEqual(data.map((s) => sourceGroup(s.sourceKey)), ["loadFromClipper", "loadFromUser", "loadFromOtherExtensions", "loadFromOther"]);
});

test("segments written under the old extension id still count as Clipper's own", () => {
  assert.equal(sourceGroup("ext:cove-clipper"), "loadFromClipper");
  assert.equal(sourceGroup("ext:community.clipper"), "loadFromClipper");
  assert.equal(sourceGroup("ext:com.coveclipper.clipper"), "loadFromClipper");
});

test("only the chosen sources are loaded, and the rest are counted", () => {
  const r = segmentsToClips(data, DEFAULT_GLOBAL);
  assert.deepEqual(r.clips.map((c) => c.in), [1]);
  assert.equal(r.skipped, 3);
  const all = segmentsToClips(data, { ...DEFAULT_GLOBAL, loadFromUser: true, loadFromOtherExtensions: true, loadFromOther: true });
  assert.equal(all.clips.length, 4);
  assert.equal(all.skipped, 0);
});

test("settings default to Clipper only, and never end up with no source", () => {
  const d = normalizeGlobal({});
  assert.deepEqual([d.loadFromClipper, d.loadFromUser, d.loadFromOtherExtensions, d.loadFromOther], [true, false, false, false]);
  const none = normalizeGlobal({ loadFromClipper: false });
  assert.equal(none.loadFromClipper, true);
  assert.equal(normalizeGlobal({ loadFromClipper: false, loadFromUser: true }).loadFromClipper, false);
});
