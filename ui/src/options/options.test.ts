import { test } from "node:test";
import assert from "node:assert/strict";
import type { Capabilities, CodecAvailability } from "../capabilities/capabilities.ts";
import {
  CODEC_CHOICES,
  DEFAULT_OPTIONS,
  RESOLUTION_CHOICES,
  codecReasons,
  isLossless,
  maxCrf,
  resolveOptions,
  normalizeOptions,
  sameOptions,
  updateOptions,
} from "./options.ts";
import { DEFAULT_TEMPLATE } from "../template/presets.ts";
import { _resetOptionsForTests, getOptions, seedOptions, setOptions, subscribeOptions } from "./optionsStore.ts";

const ok: CodecAvailability = { available: true, encoder: "x", reason: null };
const no = (reason: string): CodecAvailability => ({ available: false, encoder: null, reason });
const caps = (over: Partial<Capabilities> = {}): Capabilities => ({
  ffmpegFound: true, ffmpegPath: "/usr/bin/ffmpeg", version: "6.1", problem: null,
  x264: ok, x265: ok, x265Gpu: no("No working GPU encoder."), av1: ok, ...over,
});

test("defaults are re-encode, x264, 480p, default folder, Flat template, add-number collisions", () => {
  assert.deepEqual(DEFAULT_OPTIONS, {
    mode: "reencode", codec: "x264", resolution: "480p", crf: null,
    outputFolder: "", template: DEFAULT_TEMPLATE, collisionPolicy: "addNumber", nameBase: "source",
  });
  assert.equal(DEFAULT_OPTIONS.template, "{{name}}_{{nn}}_{{in}}-{{out}}");
});

test("updateOptions handles folder, template and collision policy", () => {
  const a = updateOptions(DEFAULT_OPTIONS, { outputFolder: "/o", template: "{{source}}", collisionPolicy: "skip" });
  assert.deepEqual(a, { ...DEFAULT_OPTIONS, outputFolder: "/o", template: "{{source}}", collisionPolicy: "skip" });
  assert.equal(updateOptions(a, { collisionPolicy: "bogus" as never, template: 5 as never, outputFolder: null as never }), a);
  assert.equal(updateOptions(a, { outputFolder: "/o", template: "{{source}}" }), a, "no-op keeps identity");
  assert.equal(updateOptions(a, { template: "" }).template, "", "an empty template is allowed (it falls back to a default name)");
});

test("choice lists match the spec order and labels", () => {
  assert.deepEqual(CODEC_CHOICES.map((c) => c.label), ["x264", "x265 (CPU)", "x265 (GPU)", "AV1 (CPU)"]);
  assert.deepEqual(RESOLUTION_CHOICES.map((c) => c.label), ["360p", "480p", "720p", "1080p", "No change"]);
  assert.equal(RESOLUTION_CHOICES.at(-1)?.value, "source");
});

test("updateOptions applies valid changes and ignores invalid values", () => {
  const a = updateOptions(DEFAULT_OPTIONS, { codec: "av1", resolution: "1080p" });
  assert.deepEqual(a, { ...DEFAULT_OPTIONS, codec: "av1", resolution: "1080p" });
  const b = updateOptions(a, { codec: "h264" as never, resolution: "4k" as never, mode: "nope" as never });
  assert.equal(b, a, "invalid values change nothing and keep identity");
});

test("updateOptions keeps identity when nothing changes", () => {
  assert.equal(updateOptions(DEFAULT_OPTIONS, {}), DEFAULT_OPTIONS);
  assert.equal(updateOptions(DEFAULT_OPTIONS, { codec: "x264" }), DEFAULT_OPTIONS);
});

test("switching to lossless keeps the codec and resolution choices for when the user switches back", () => {
  const a = updateOptions(DEFAULT_OPTIONS, { codec: "x265", resolution: "720p" });
  const l = updateOptions(a, { mode: "lossless" });
  assert.ok(isLossless(l));
  assert.equal(l.codec, "x265");
  assert.equal(updateOptions(l, { mode: "reencode" }).resolution, "720p");
});

test("resolveOptions: unknown capabilities never block", () => {
  assert.equal(resolveOptions(DEFAULT_OPTIONS, null), DEFAULT_OPTIONS);
});

test("resolveOptions: unavailable codec falls back to x264", () => {
  const o = { ...DEFAULT_OPTIONS, codec: "x265gpu" as const };
  assert.deepEqual(resolveOptions(o, caps()), { ...o, codec: "x264" });
});

test("resolveOptions: available codec is untouched (same object)", () => {
  const o = { ...DEFAULT_OPTIONS, codec: "av1" as const };
  assert.equal(resolveOptions(o, caps()), o);
});

test("resolveOptions: no usable encoder blocks re-encode but not lossless", () => {
  const broken = caps({ ffmpegFound: false, x264: no("ffmpeg not found"), x265: no("x"), av1: no("x") });
  assert.equal(resolveOptions(DEFAULT_OPTIONS, broken), null);
  const lossless = { ...DEFAULT_OPTIONS, mode: "lossless" as const };
  assert.equal(resolveOptions(lossless, broken), lossless);
});

test("resolveOptions: lossless ignores an unavailable codec choice", () => {
  const o = { ...DEFAULT_OPTIONS, mode: "lossless" as const, codec: "x265gpu" as const, resolution: "720p" as const };
  assert.equal(resolveOptions(o, caps()), o);
});

test("codecReasons lists a reason only for unavailable codecs", () => {
  assert.deepEqual(codecReasons(caps()), { x264: null, x265: null, x265gpu: "No working GPU encoder.", av1: null });
  assert.deepEqual(codecReasons(null), { x264: null, x265: null, x265gpu: null, av1: null });
});

test("store: set, subscribe, no notification for no-op", () => {
  _resetOptionsForTests();
  let calls = 0;
  const off = subscribeOptions(() => calls++);
  setOptions({ resolution: "720p" });
  setOptions({ resolution: "720p" });
  setOptions({ mode: "lossless" });
  assert.equal(calls, 2);
  assert.deepEqual(getOptions(), { ...DEFAULT_OPTIONS, mode: "lossless", resolution: "720p" });
  off();
  setOptions({ mode: "reencode" });
  assert.equal(calls, 2);
  _resetOptionsForTests();
  assert.deepEqual(getOptions(), DEFAULT_OPTIONS);
});

test("nameBase: accepted when valid, ignored otherwise", () => {
  const a = updateOptions(DEFAULT_OPTIONS, { nameBase: "title" });
  assert.equal(a.nameBase, "title");
  assert.equal(updateOptions(a, { nameBase: "bogus" as never }), a);
});

test("normalizeOptions: server data with bad or missing fields keeps built-in defaults", () => {
  assert.deepEqual(normalizeOptions(null), DEFAULT_OPTIONS);
  assert.deepEqual(normalizeOptions("x"), DEFAULT_OPTIONS);
  const n = normalizeOptions({ mode: "lossless", codec: "nope", resolution: "720p", outputFolder: "/o", nameBase: "title", extra: 1 });
  assert.deepEqual(n, { ...DEFAULT_OPTIONS, mode: "lossless", resolution: "720p", outputFolder: "/o", nameBase: "title" });
  assert.ok(sameOptions(n, { ...n }));
  assert.ok(!sameOptions(n, DEFAULT_OPTIONS));
});

test("seedOptions: applies saved defaults until the user edits by hand; force always applies", () => {
  _resetOptionsForTests();
  let calls = 0;
  subscribeOptions(() => calls++);
  seedOptions({ resolution: "720p" });
  assert.equal(getOptions().resolution, "720p");
  seedOptions({ resolution: "720p" });
  assert.equal(calls, 1, "same defaults: no notification");
  setOptions({ codec: "av1" });
  seedOptions({ resolution: "1080p" });
  assert.equal(getOptions().resolution, "720p", "hand edits are not overwritten");
  assert.equal(getOptions().codec, "av1");
  seedOptions({ resolution: "1080p" }, true);
  assert.deepEqual(getOptions(), { ...DEFAULT_OPTIONS, resolution: "1080p" }, "force replaces everything");
  seedOptions({ resolution: "360p" });
  assert.equal(getOptions().resolution, "360p", "after a forced seed, seeding applies again");
  _resetOptionsForTests();
});

test("crf: accepts whole numbers 0 to 63 or null, ignores anything else, keeps identity", () => {
  const a = updateOptions(DEFAULT_OPTIONS, { crf: 20 });
  assert.equal(a.crf, 20);
  assert.equal(updateOptions(a, { crf: 20 }), a);
  assert.equal(updateOptions(a, { crf: 1.5 as never }), a);
  assert.equal(updateOptions(a, { crf: 64 }), a);
  assert.equal(updateOptions(a, { crf: -1 }), a);
  assert.equal(updateOptions(a, { crf: "9" as never }), a);
  assert.equal(updateOptions(a, { crf: 0 }).crf, 0);
  assert.equal(updateOptions(a, { crf: null }).crf, null);
  assert.equal(updateOptions(a, {}).crf, 20, "an absent crf keeps the old one");
  assert.equal(maxCrf("x264"), 51);
  assert.equal(maxCrf("av1"), 63);
});
