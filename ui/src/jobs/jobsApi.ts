import { extensionFetch } from "@cove/runtime/api";
import { parseJob, parseJobList, revealFailureMessage, submitFailureMessages, type SubmitOutcome, type SubmitRequest } from "./jobs.ts";
import type { CancelResult, ClearResult } from "./jobsStore.ts";

const API_BASE = "/api/ext/com.coveclipper.clipper";

async function readJson(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

/** Creates a job for a video. The server validates everything again and answers 400 with a list of problems. */
export async function submitJob(videoId: number, request: SubmitRequest): Promise<SubmitOutcome> {
  let res: Response;
  try {
    res = await extensionFetch(`${API_BASE}/videos/${videoId}/jobs`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
    });
  } catch (e) {
    return { ok: false, errors: [`Could not reach Cove: ${e instanceof Error ? e.message : String(e)}`] };
  }
  const body = await readJson(res);
  if (res.ok) {
    const job = parseJob(body);
    return job ? { ok: true, job } : { ok: false, errors: ["The server answered, but not with a job. Check the Jobs list."] };
  }
  return { ok: false, errors: submitFailureMessages(res.status, body) };
}

/** Every Clipper job the user may see (live ones first-hand, finished ones from the saved history). */
export async function listJobs(): Promise<ReturnType<typeof parseJobList>> {
  const res = await extensionFetch(`${API_BASE}/jobs`);
  if (res.status === 401 || res.status === 403) {
    throw new Error("You don't have permission to see jobs (it needs the right to read jobs).");
  }
  if (!res.ok) throw new Error(`Could not load the jobs (HTTP ${res.status}).`);
  return parseJobList(await readJson(res));
}

/** Asks the server to cancel a job. A 409 (already finished) still returns the job so the card can update. */
export async function cancelJob(jobId: string): Promise<CancelResult> {
  const res = await extensionFetch(`${API_BASE}/jobs/${encodeURIComponent(jobId)}/cancel`, { method: "POST" });
  const body = await readJson(res);
  if (res.ok) {
    const job = parseJob(body);
    return job ? { ok: true, job } : { ok: false, message: "The server answered, but not with a job." };
  }
  if (res.status === 401 || res.status === 403) return { ok: false, message: "You don't have permission to cancel jobs." };
  if (res.status === 404) return { ok: false, message: "That job no longer exists." };
  if (res.status === 409) {
    const job = parseJob((body as { job?: unknown } | null)?.job);
    return { ok: false, message: "The job had already finished.", ...(job ? { job } : {}) };
  }
  return { ok: false, message: `Could not cancel the job (HTTP ${res.status}).` };
}

export type RevealOutcome = { ok: true } | { ok: false; message: string };

/**
 * Asks the server to open the job's output folder in the file manager of the computer running Cove.
 * The folder is the one stored with the job; the client sends no path.
 */
export async function revealJobFolder(jobId: string): Promise<RevealOutcome> {
  let res: Response;
  try {
    res = await extensionFetch(`${API_BASE}/jobs/${encodeURIComponent(jobId)}/reveal`, { method: "POST" });
  } catch (e) {
    return { ok: false, message: `Could not reach Cove: ${e instanceof Error ? e.message : String(e)}` };
  }
  if (res.ok) return { ok: true };
  return { ok: false, message: revealFailureMessage(res.status, await readJson(res)) };
}

/** Clears the finished jobs from the list and history (`DELETE /jobs/finished`). Running jobs and clip files are untouched. */
export async function clearFinishedJobs(): Promise<ClearResult> {
  let res: Response;
  try {
    res = await extensionFetch(`${API_BASE}/jobs/finished`, { method: "DELETE" });
  } catch (e) {
    return { ok: false, message: `Could not reach Cove: ${e instanceof Error ? e.message : String(e)}` };
  }
  if (res.ok) {
    const body = (await readJson(res)) as { cleared?: unknown } | null;
    return { ok: true, cleared: typeof body?.cleared === "number" ? body.cleared : 0 };
  }
  if (res.status === 401 || res.status === 403) return { ok: false, message: "You don't have permission to clear jobs (it needs the right to read and cancel jobs)." };
  return { ok: false, message: `Could not clear the jobs (HTTP ${res.status}).` };
}
