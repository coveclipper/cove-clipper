import { test } from "node:test";
import assert from "node:assert/strict";
import { codecDisabledReason, usableCodec, type Capabilities } from "./capabilities.ts";

const ok = { available: true, encoder: "x", reason: null };
const no = (reason: string) => ({ available: false, encoder: null, reason });
const caps = (over: Partial<Capabilities> = {}): Capabilities => ({
  ffmpegFound: true, ffmpegPath: "ffmpeg", version: "6.1", problem: null,
  x264: ok, x265: ok, x265Gpu: no("No working GPU found"), av1: ok, ...over,
});

test("unknown capabilities never block", () => {
  assert.equal(codecDisabledReason(null, "x265gpu"), null);
  assert.equal(usableCodec(null, "av1"), "av1");
});

test("disabled reason comes from the server", () => {
  assert.equal(codecDisabledReason(caps(), "x265gpu"), "No working GPU found");
  assert.equal(codecDisabledReason(caps(), "x264"), null);
  assert.equal(codecDisabledReason(caps({ av1: { available: false, encoder: null, reason: null } }), "av1"), "Not available on this machine.");
});

test("usableCodec falls back to x264, or null when nothing works", () => {
  assert.equal(usableCodec(caps(), "x265gpu"), "x264");
  assert.equal(usableCodec(caps(), "x265"), "x265");
  assert.equal(usableCodec(caps({ x264: no("none") }), "x265gpu"), null);
});
