import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_GLOBAL, normalizeGlobal } from "../presets/presets.ts";

test("video tagging is off by default and the tag name can be anything", () => {
  assert.equal(DEFAULT_GLOBAL.tagVideos, false);
  assert.equal(DEFAULT_GLOBAL.videoTagName, "cove-clipper_video");
  assert.equal(normalizeGlobal({}).videoTagName, "cove-clipper_video");
  assert.equal(normalizeGlobal({ videoTagName: "  Clipped  ", tagVideos: true }).videoTagName, "Clipped");
  assert.equal(normalizeGlobal({ videoTagName: "   " }).videoTagName, "cove-clipper_video");
  assert.equal(normalizeGlobal({ tagVideos: "yes" }).tagVideos, false);
});
