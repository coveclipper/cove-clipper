/**
 * Jobs (Step 11), pure. Types for the backend's JSON (src/Clipper/Jobs/JobModels.cs), the submit request,
 * the "why is Create clips disabled" rules, and display helpers. No React and no fetch here.
 *
 * The client sends only raw clip times, names and option values. The server renders every file name itself,
 * so what the job card shows (`relativePath`, `outputPath`) always comes from the server, never from the preview.
 */
import { maxCrf, resolveOptions, type ExportOptions } from "../options/options.ts";
import type { Capabilities } from "../capabilities/capabilities.ts";
import { effectiveOut, validateRow, type ClipRow } from "../clips/clipList.ts";
import type { VideoSource } from "../player/playerBridge.ts";

export type JobState = "queued" | "running" | "completed" | "failed" | "canceled";
export type ClipState = "queued" | "running" | "done" | "failed" | "skipped" | "canceled";

export interface ClipView {
  index: number;
  name: string;
  segmentTitle?: string;
  inSec: number;
  outSec: number;
  state: ClipState;
  /** 0..1 */
  progress: number;
  /** Path under the output folder, as rendered by the server. */
  relativePath: string;
  /** Full path on the server; null for a skipped clip. */
  outputPath: string | null;
  error: string | null;
}

export interface JobView {
  id: string;
  hostJobId: string | null;
  videoId: number;
  sourceName: string;
  state: JobState;
  /** 0..1 across all clips */
  progress: number;
  error: string | null;
  outputFolder: string;
  mode: string;
  codec: string;
  resolution: string;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  warnings: string[];
  clips: ClipView[];
}

const JOB_STATES: readonly JobState[] = ["queued", "running", "completed", "failed", "canceled"];
const CLIP_STATES: readonly ClipState[] = ["queued", "running", "done", "failed", "skipped", "canceled"];

/** Queued or running: the job can still change and can be canceled. */
export function isActiveJob(job: Pick<JobView, "state">): boolean {
  return job.state === "queued" || job.state === "running";
}

const str = (v: unknown, fallback = ""): string => (typeof v === "string" ? v : fallback);
const strOrNull = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);
const num = (v: unknown, fallback = 0): number => (typeof v === "number" && Number.isFinite(v) ? v : fallback);
const fraction = (v: unknown): number => Math.min(1, Math.max(0, num(v)));

function parseClip(json: unknown): ClipView | null {
  if (typeof json !== "object" || json === null) return null;
  const c = json as Record<string, unknown>;
  const state = CLIP_STATES.find((s) => s === c.state);
  if (!state) return null;
  return {
    index: num(c.index),
    name: str(c.name),
    segmentTitle: str(c.segmentTitle),
    inSec: num(c.inSec),
    outSec: num(c.outSec),
    state,
    progress: fraction(c.progress),
    relativePath: str(c.relativePath),
    outputPath: strOrNull(c.outputPath),
    error: strOrNull(c.error),
  };
}

/** A JobView from untrusted server JSON; null when it is not a job. Unknown fields are ignored. */
export function parseJob(json: unknown): JobView | null {
  if (typeof json !== "object" || json === null) return null;
  const j = json as Record<string, unknown>;
  const state = JOB_STATES.find((s) => s === j.state);
  if (typeof j.id !== "string" || j.id === "" || !state) return null;
  const clips = Array.isArray(j.clips) ? j.clips.map(parseClip).filter((c): c is ClipView => c !== null) : [];
  return {
    id: j.id,
    hostJobId: strOrNull(j.hostJobId),
    videoId: num(j.videoId),
    sourceName: str(j.sourceName),
    state,
    progress: fraction(j.progress),
    error: strOrNull(j.error),
    outputFolder: str(j.outputFolder),
    mode: str(j.mode),
    codec: str(j.codec),
    resolution: str(j.resolution),
    createdAt: str(j.createdAt),
    startedAt: strOrNull(j.startedAt),
    finishedAt: strOrNull(j.finishedAt),
    warnings: Array.isArray(j.warnings) ? j.warnings.filter((w): w is string => typeof w === "string") : [],
    clips,
  };
}

export function parseJobList(json: unknown): JobView[] {
  return Array.isArray(json) ? json.map(parseJob).filter((j): j is JobView => j !== null) : [];
}

/** Newest first (ISO timestamps sort as text; ties keep their order). */
export function sortJobs(jobs: readonly JobView[]): JobView[] {
  return [...jobs].sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
}

/** Replaces the job with the same id, or adds it; returns a sorted copy. */
export function upsertJob(jobs: readonly JobView[], job: JobView): JobView[] {
  return sortJobs([...jobs.filter((j) => j.id !== job.id), job]);
}

// ---------- submit ----------

export interface SubmitRequest {
  clips: Array<{ name: string; in: number; out: number; segmentTitle?: string }>;
  options: {
    mode: ExportOptions["mode"];
    codec: ExportOptions["codec"];
    resolution: ExportOptions["resolution"];
    crf: number | null;
    outputFolder: string;
    template: string;
    collisionPolicy: ExportOptions["collisionPolicy"];
    nameBase: ExportOptions["nameBase"];
  };
}

/** The request body for `POST /videos/{id}/jobs`: only the valid rows, only raw values. */
export function buildSubmitRequest(rows: readonly ClipRow[], videoDuration: number, options: ExportOptions): SubmitRequest {
  const clips: SubmitRequest["clips"] = [];
  for (const row of rows) {
    if (validateRow(row, videoDuration).status !== "valid" || row.in === null || row.out === null) continue;
    const segmentTitle = row.segmentTitle.trim();
    clips.push({ name: row.name.trim(), in: row.in, out: effectiveOut(row.out, videoDuration), ...(segmentTitle ? { segmentTitle } : {}) });
  }
  return {
    clips,
    options: {
      mode: options.mode,
      codec: options.codec,
      resolution: options.resolution,
      // Lossless ignores quality; null lets the server apply the saved per-codec default.
      crf: options.mode === "reencode" ? options.crf : null,
      outputFolder: options.outputFolder.trim(),
      template: options.template,
      collisionPolicy: options.collisionPolicy,
      nameBase: options.nameBase,
    },
  };
}

export type SourceStatus =
  | { status: "loading" }
  | { status: "ready"; source: Pick<VideoSource, "inArchive" | "exists"> }
  | { status: "error"; message: string };

export type CapsStatus =
  | { status: "loading" }
  | { status: "ready"; caps: Capabilities }
  | { status: "error"; message: string };

export interface BlockerInput {
  rows: readonly ClipRow[];
  videoDuration: number;
  source: SourceStatus;
  caps: CapsStatus;
  options: ExportOptions;
  /** Problems with the template and folder (see `outputProblems`). */
  outputProblems: readonly string[];
  /** True while the output folder check is still running. */
  folderChecking: boolean;
  submitting: boolean;
}

/** Why the "Create clips" button is disabled, one short sentence each (empty = it can be pressed). */
export function submitBlockers(input: BlockerInput): string[] {
  const out: string[] = [];

  switch (input.source.status) {
    case "loading":
      out.push("Loading the source file…");
      break;
    case "error":
      out.push(input.source.message);
      break;
    case "ready":
      if (input.source.source.inArchive) out.push("This file is inside an archive and can't be clipped.");
      else if (!input.source.source.exists) out.push("The source file is missing from disk.");
      break;
  }

  let valid = 0;
  input.rows.forEach((row, i) => {
    const v = validateRow(row, input.videoDuration);
    if (v.status === "valid") valid++;
    else if (v.status === "invalid") out.push(`Clip ${i + 1}: ${v.inError ?? v.outError ?? v.rangeError ?? "fix the times."}`);
    else if (v.status === "incomplete") out.push(`Clip ${i + 1} needs both an In and an Out time.`);
  });
  if (valid === 0 && !out.some((m) => m.startsWith("Clip "))) out.push("Add at least one clip with an In and an Out time.");

  switch (input.caps.status) {
    case "loading":
      out.push("Checking ffmpeg…");
      break;
    case "error":
      out.push(input.caps.message);
      break;
    case "ready":
      if (!input.caps.caps.ffmpegFound) out.push(input.caps.caps.problem ?? "ffmpeg was not found.");
      else if (resolveOptions(input.options, input.caps.caps) === null) out.push("No video encoder is available (x264 is missing). Use Lossless instead.");
      break;
  }

  const used = resolveOptions(input.options, input.caps.status === "ready" ? input.caps.caps : null) ?? input.options;
  if (used.mode === "reencode" && used.crf !== null && used.crf > maxCrf(used.codec)) {
    out.push(`Quality (CRF) can be at most ${maxCrf(used.codec)} for ${used.codec}.`);
  }
  out.push(...input.outputProblems);
  if (input.folderChecking) out.push("Checking the output folder…");
  if (input.submitting) out.push("Sending the job…");
  return out;
}

/** A note when the chosen codec is replaced because this machine cannot encode it (null when nothing changes). */
export function codecFallbackNote(options: ExportOptions, caps: Capabilities | null): string | null {
  if (options.mode === "lossless") return null;
  const used = resolveOptions(options, caps);
  return used !== null && used.codec !== options.codec ? `${options.codec} is not available here, so this job will use ${used.codec}.` : null;
}

export type SubmitOutcome = { ok: true; job: JobView } | { ok: false; errors: string[] };

/** Turns a failed submit response into messages for the user. */
export function submitFailureMessages(status: number, body: unknown): string[] {
  if (status === 401 || status === 403) return ["You don't have permission to create clips (it needs the right to run jobs)."];
  const b = typeof body === "object" && body !== null ? (body as { errors?: unknown; error?: unknown }) : {};
  if (Array.isArray(b.errors)) {
    const list = b.errors.filter((e): e is string => typeof e === "string" && e !== "");
    if (list.length > 0) return list;
  }
  if (typeof b.error === "string" && b.error !== "") return [b.error];
  return [`The server could not start the job (HTTP ${status}).`];
}

/** Turns a failed "Reveal" response into a message for the user. */
export function revealFailureMessage(status: number, body: unknown): string {
  if (status === 401 || status === 403) return "You don't have permission to open folders (it needs the right to run and read jobs).";
  if (status === 404) return "That job no longer exists.";
  const error = typeof body === "object" && body !== null ? (body as { error?: unknown }).error : undefined;
  if (typeof error === "string" && error !== "") return error;
  return `Could not open the folder (HTTP ${status}).`;
}

// ---------- display ----------

export const JOB_STATE_LABEL: Record<JobState, string> = {
  queued: "Waiting",
  running: "Running",
  completed: "Done",
  failed: "Failed",
  canceled: "Canceled",
};

export const CLIP_STATE_LABEL: Record<ClipState, string> = {
  queued: "Waiting",
  running: "Encoding",
  done: "Done",
  failed: "Failed",
  skipped: "Skipped",
  canceled: "Canceled",
};

export function percent(fractionValue: number): number {
  return Math.round(Math.min(1, Math.max(0, Number.isFinite(fractionValue) ? fractionValue : 0)) * 100);
}

/** "1 of 3 clips done" (skipped clips count as handled; failed ones are mentioned). */
export function describeClipCounts(job: JobView): string {
  const total = job.clips.length;
  const count = (s: ClipState) => job.clips.filter((c) => c.state === s).length;
  const done = count("done");
  const parts = [`${done} of ${total} ${total === 1 ? "clip" : "clips"} done`];
  if (count("skipped") > 0) parts.push(`${count("skipped")} skipped`);
  if (count("failed") > 0) parts.push(`${count("failed")} failed`);
  if (count("canceled") > 0) parts.push(`${count("canceled")} canceled`);
  return parts.join(", ");
}

/** "12s", "3m 05s", "1h 02m". */
export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor((Number.isFinite(ms) ? ms : 0) / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
  if (m > 0) return `${m}m ${String(s).padStart(2, "0")}s`;
  return `${s}s`;
}

/** Elapsed run time ("Running for 12s" / "Took 3m 05s" / "Waiting"), from the job's timestamps. */
export function describeTiming(job: JobView, nowMs: number): string {
  const start = job.startedAt ? Date.parse(job.startedAt) : NaN;
  if (!Number.isFinite(start)) return job.state === "queued" ? "Waiting for its turn" : "";
  const end = job.finishedAt ? Date.parse(job.finishedAt) : NaN;
  if (Number.isFinite(end)) return `Took ${formatElapsed(end - start)}`;
  return `Running for ${formatElapsed(nowMs - start)}`;
}

/** The file name part of a path ("a/b/c.mp4" → "c.mp4"), for either slash style. */
export function baseName(path: string): string {
  const parts = path.split(/[\\/]/);
  return parts[parts.length - 1] ?? path;
}

/** Everything a job reported as a problem, for the expandable details (job error, then each failed clip). */
export function jobProblemLines(job: JobView): string[] {
  const lines: string[] = [];
  if (job.error) lines.push(job.error);
  for (const c of job.clips) if (c.error) lines.push(`Clip ${c.index}${c.name ? ` (${c.name})` : ""}: ${c.error}`);
  return lines;
}

/** Number of jobs that are queued or running. */
export function activeCount(jobs: readonly JobView[]): number {
  return jobs.reduce((n, j) => n + (isActiveJob(j) ? 1 : 0), 0);
}
