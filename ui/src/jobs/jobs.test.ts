import { test } from "node:test";
import assert from "node:assert/strict";
import type { Capabilities } from "../capabilities/capabilities.ts";
import type { ClipRow } from "../clips/clipList.ts";
import { DEFAULT_OPTIONS } from "../options/options.ts";
import {
  activeCount, baseName, buildSubmitRequest, codecFallbackNote, describeClipCounts, describeTiming, formatElapsed, isActiveJob,
  jobProblemLines, parseJob, revealFailureMessage, parseJobList, percent, sortJobs, submitBlockers, submitFailureMessages, upsertJob,
  type BlockerInput, type JobView,
} from "./jobs.ts";

const row = (id: string, i: number | null, o: number | null, name = "", extra: Partial<ClipRow> = {}): ClipRow => ({
  id, inText: i === null ? "" : String(i), outText: o === null ? "" : String(o), in: i, out: o, inInvalid: false, outInvalid: false, name, segmentTitle: "", ...extra,
});
const ok = { available: true, encoder: "x", reason: null };
const caps = (over: Partial<Capabilities> = {}): Capabilities => ({
  ffmpegFound: true, ffmpegPath: "ffmpeg", version: "6", problem: null, x264: ok, x265: ok,
  x265Gpu: { available: false, encoder: null, reason: "none" }, av1: ok, ...over,
});
const baseInput = (over: Partial<BlockerInput> = {}): BlockerInput => ({
  rows: [row("r1", 1, 5)], videoDuration: 100, source: { status: "ready", source: { inArchive: false, exists: true } },
  caps: { status: "ready", caps: caps() }, options: DEFAULT_OPTIONS, outputProblems: [], folderChecking: false, submitting: false, ...over,
});
const job = (over: Partial<JobView> = {}): JobView => ({
  id: "j1", hostJobId: null, videoId: 7, sourceName: "a.mkv", state: "running", progress: 0.5, error: null, outputFolder: "/o",
  mode: "reencode", codec: "x264", resolution: "480p", createdAt: "2026-12-07T08:00:00Z", startedAt: "2026-12-07T08:00:01Z", finishedAt: null,
  warnings: [], clips: [], ...over,
});

test("buildSubmitRequest sends only valid rows with raw values", () => {
  const rows = [row("r1", 1, 5, "  intro "), row("r2", 9, 3), row("r3", null, null), row("r4", 20, 30)];
  const req = buildSubmitRequest(rows, 100, { ...DEFAULT_OPTIONS, outputFolder: " /out ", template: "{{nn}}", nameBase: "title" });
  assert.deepEqual(req.clips, [{ name: "intro", in: 1, out: 5 }, { name: "", in: 20, out: 30 }]);
  assert.deepEqual(req.options, {
    mode: "reencode", codec: "x264", resolution: "480p", crf: null, outputFolder: "/out", template: "{{nn}}", collisionPolicy: "addNumber", nameBase: "title",
  });
});
test("buildSubmitRequest sends the quality for re-encodes only", () => {
  const rows = [row("r1", 1, 5)];
  assert.equal(buildSubmitRequest(rows, 100, { ...DEFAULT_OPTIONS, crf: 18 }).options.crf, 18);
  assert.equal(buildSubmitRequest(rows, 100, { ...DEFAULT_OPTIONS, mode: "lossless", crf: 18 }).options.crf, null);
});
test("buildSubmitRequest cuts an Out past the end back to the end, and skips an In past the end", () => {
  assert.deepEqual(buildSubmitRequest([row("r1", 1, 500)], 100, DEFAULT_OPTIONS).clips, [{ name: "", in: 1, out: 100 }]);
  assert.equal(buildSubmitRequest([row("r1", 150, 500)], 100, DEFAULT_OPTIONS).clips.length, 0);
  assert.deepEqual(buildSubmitRequest([row("r1", 1, 500)], 0, DEFAULT_OPTIONS).clips, [{ name: "", in: 1, out: 500 }]); // duration unknown
  assert.equal(buildSubmitRequest([row("r1", 1, 1.05)], 100, DEFAULT_OPTIONS).clips.length, 0, "shorter than 0.1 s");
});

test("a good setup has no blockers", () => assert.deepEqual(submitBlockers(baseInput()), []));
test("no clips: one clear message", () => {
  assert.deepEqual(submitBlockers(baseInput({ rows: [row("r1", null, null)] })), ["Add at least one clip with an In and an Out time."]);
});
test("half-filled and invalid rows block and name the clip", () => {
  const b = submitBlockers(baseInput({ rows: [row("r1", 1, 5), row("r2", 4, null), row("r3", 9, 3)] }));
  assert.deepEqual(b, ["Clip 2 needs both an In and an Out time.", "Clip 3: Out must be after In"]);
});
test("source problems block", () => {
  assert.deepEqual(submitBlockers(baseInput({ source: { status: "loading" } })), ["Loading the source file…"]);
  assert.deepEqual(submitBlockers(baseInput({ source: { status: "error", message: "Video not found." } })), ["Video not found."]);
  assert.match(submitBlockers(baseInput({ source: { status: "ready", source: { inArchive: true, exists: true } } }))[0], /archive/);
  assert.match(submitBlockers(baseInput({ source: { status: "ready", source: { inArchive: false, exists: false } } }))[0], /missing/);
});
test("ffmpeg problems block", () => {
  assert.deepEqual(submitBlockers(baseInput({ caps: { status: "loading" } })), ["Checking ffmpeg…"]);
  assert.deepEqual(submitBlockers(baseInput({ caps: { status: "ready", caps: caps({ ffmpegFound: false, problem: "ffmpeg is missing" }) } })), ["ffmpeg is missing"]);
  assert.deepEqual(submitBlockers(baseInput({ caps: { status: "ready", caps: caps({ ffmpegFound: false }) } })), ["ffmpeg was not found."]);
});
test("no usable encoder blocks re-encoding but not lossless", () => {
  const dead = { available: false, encoder: null, reason: "x" };
  const c = caps({ x264: dead, x265: dead, av1: dead });
  assert.equal(submitBlockers(baseInput({ caps: { status: "ready", caps: c } })).length, 1);
  assert.deepEqual(submitBlockers(baseInput({ caps: { status: "ready", caps: c }, options: { ...DEFAULT_OPTIONS, mode: "lossless" } })), []);
});
test("output problems, folder check and submitting are reported", () => {
  const b = submitBlockers(baseInput({ outputProblems: ["The folder is not writable."], folderChecking: true, submitting: true }));
  assert.deepEqual(b, ["The folder is not writable.", "Checking the output folder…", "Sending the job…"]);
});

test("codecFallbackNote explains a replaced codec only", () => {
  assert.equal(codecFallbackNote(DEFAULT_OPTIONS, caps()), null);
  assert.equal(codecFallbackNote({ ...DEFAULT_OPTIONS, codec: "x265gpu" }, caps()), "x265gpu is not available here, so this job will use x264.");
  assert.equal(codecFallbackNote({ ...DEFAULT_OPTIONS, codec: "x265gpu", mode: "lossless" }, caps()), null);
  assert.equal(codecFallbackNote({ ...DEFAULT_OPTIONS, codec: "x265gpu" }, null), null);
});

test("submitFailureMessages", () => {
  assert.match(submitFailureMessages(403, null)[0], /permission/);
  assert.deepEqual(submitFailureMessages(400, { errors: ["A", "B", 3] }), ["A", "B"]);
  assert.deepEqual(submitFailureMessages(404, { error: "Video not found." }), ["Video not found."]);
  assert.match(submitFailureMessages(500, null)[0], /HTTP 500/);
  assert.match(submitFailureMessages(400, { errors: [] })[0], /HTTP 400/);
});

test("parseJob accepts a server job and normalizes odd values", () => {
  const j = parseJob({
    id: "abc", hostJobId: "h1", videoId: 7, sourceName: "a.mkv", state: "running", progress: 7, error: "", outputFolder: "/o", mode: "lossless",
    codec: "lossless", resolution: "source", createdAt: "2026-12-07T08:00:00+00:00", startedAt: null, finishedAt: null, warnings: ["w", 1],
    clips: [
      { index: 1, name: "x", inSec: 1, outSec: 2, state: "done", progress: 1, relativePath: "a/01.mkv", outputPath: "/o/a/01.mkv", error: null },
      { index: 2, state: "bogus" }, null,
    ],
    extra: "ignored",
  })!;
  assert.equal(j.progress, 1);
  assert.equal(j.error, null);
  assert.deepEqual(j.warnings, ["w"]);
  assert.equal(j.clips.length, 1);
  assert.equal(j.clips[0].outputPath, "/o/a/01.mkv");
  assert.equal(j.hostJobId, "h1");
});
test("parseJob rejects things that are not jobs", () => {
  for (const bad of [null, 3, "x", {}, { id: "", state: "running" }, { id: "a", state: "nope" }, []]) assert.equal(parseJob(bad), null);
  assert.deepEqual(parseJobList("nope"), []);
  assert.equal(parseJobList([{ id: "a", state: "queued" }, 5]).length, 1);
});

test("sortJobs and upsertJob keep the newest first and replace by id", () => {
  const a = job({ id: "a", createdAt: "2026-12-07T08:00:00Z" });
  const b = job({ id: "b", createdAt: "2026-12-07T09:00:00Z" });
  assert.deepEqual(sortJobs([a, b]).map((j) => j.id), ["b", "a"]);
  const updated = upsertJob([b, a], { ...a, state: "completed" });
  assert.deepEqual(updated.map((j) => j.id), ["b", "a"]);
  assert.equal(updated[1].state, "completed");
  assert.equal(upsertJob([], a).length, 1);
});

test("isActiveJob and activeCount", () => {
  assert.deepEqual(["queued", "running", "completed", "failed", "canceled"].map((s) => isActiveJob({ state: s as JobView["state"] })), [true, true, false, false, false]);
  assert.equal(activeCount([job(), job({ state: "queued" }), job({ state: "failed" })]), 2);
});

test("percent clamps and rounds", () => {
  assert.deepEqual([0, 0.456, 1, 2, -1, NaN].map(percent), [0, 46, 100, 100, 0, 0]);
});

test("describeClipCounts", () => {
  const c = (state: JobView["clips"][number]["state"]) => ({ index: 1, name: "", inSec: 0, outSec: 1, state, progress: 0, relativePath: "", outputPath: null, error: null });
  assert.equal(describeClipCounts(job({ clips: [c("done"), c("queued")] })), "1 of 2 clips done");
  assert.equal(describeClipCounts(job({ clips: [c("done")] })), "1 of 1 clip done");
  assert.equal(describeClipCounts(job({ clips: [c("done"), c("skipped"), c("failed"), c("canceled")] })), "1 of 4 clips done, 1 skipped, 1 failed, 1 canceled");
});

test("formatElapsed", () => {
  assert.deepEqual([0, 999, 12_000, 185_000, 3_725_000, -5, NaN].map(formatElapsed), ["0s", "0s", "12s", "3m 05s", "1h 02m", "0s", "0s"]);
});

test("describeTiming", () => {
  const start = Date.parse("2026-12-07T08:00:01Z");
  assert.equal(describeTiming(job({ startedAt: null, state: "queued" }), 0), "Waiting for its turn");
  assert.equal(describeTiming(job(), start + 12_000), "Running for 12s");
  assert.equal(describeTiming(job({ state: "completed", finishedAt: "2026-12-07T08:03:06Z" }), 0), "Took 3m 05s");
  assert.equal(describeTiming(job({ startedAt: null, state: "canceled" }), 0), "");
});

test("baseName handles both slash styles", () => {
  assert.deepEqual(["a/b/c.mp4", "C:\\x\\y.mkv", "z.mp4", ""].map(baseName), ["c.mp4", "y.mkv", "z.mp4", ""]);
});

test("jobProblemLines lists the job error then each failed clip", () => {
  const c = (index: number, name: string, error: string | null) => ({ index, name, inSec: 0, outSec: 1, state: "failed" as const, progress: 0, relativePath: "", outputPath: null, error });
  assert.deepEqual(jobProblemLines(job({ error: "1 of 2 clips failed.", clips: [c(1, "", "ffmpeg exited with 1"), c(2, "end", null)] })), ["1 of 2 clips failed.", "Clip 1: ffmpeg exited with 1"]);
  assert.deepEqual(jobProblemLines(job({ clips: [c(2, "end", "boom")] })), ["Clip 2 (end): boom"]);
  assert.deepEqual(jobProblemLines(job()), []);
});

test("revealFailureMessage", () => {
  assert.match(revealFailureMessage(403, null), /permission/);
  assert.equal(revealFailureMessage(404, null), "That job no longer exists.");
  assert.equal(revealFailureMessage(409, { error: "The folder does not exist (yet)." }), "The folder does not exist (yet).");
  assert.match(revealFailureMessage(500, "oops"), /HTTP 500/);
});

test("a CRF above the codec's maximum blocks Create clips", () => {
  const b = submitBlockers(baseInput({ options: { ...DEFAULT_OPTIONS, crf: 52 } }));
  assert.deepEqual(b, ["Quality (CRF) can be at most 51 for x264."]);
  assert.deepEqual(submitBlockers(baseInput({ options: { ...DEFAULT_OPTIONS, codec: "av1", crf: 63 } })), []);
  assert.deepEqual(submitBlockers(baseInput({ options: { ...DEFAULT_OPTIONS, mode: "lossless", crf: 63 } })), []);
});
