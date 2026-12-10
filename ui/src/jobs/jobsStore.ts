/**
 * The shared job list and its polling loop (Step 11). Built by a factory with the API and the timers injected,
 * so it is tested in Node without Cove's runtime; `jobsInstance.ts` wires the real API.
 *
 * Polling: every second while a job is queued or running, every 10 s otherwise (to notice jobs started
 * elsewhere), every 5 s after a failed request. It runs only while something is subscribed (`acquire`) and is skipped
 * while the page is hidden.
 */
import { activeCount, isActiveJob, upsertJob, type JobView } from "./jobs.ts";

export const ACTIVE_POLL_MS = 1000;
export const IDLE_POLL_MS = 10_000;
export const ERROR_POLL_MS = 5000;

export type CancelResult = { ok: true; job: JobView } | { ok: false; message: string; job?: JobView };

export type ClearResult = { ok: true; cleared: number } | { ok: false; message: string };

export interface JobsApi {
  list(): Promise<JobView[]>;
  clearFinished(): Promise<ClearResult>;
  cancel(jobId: string): Promise<CancelResult>;
}

export interface Scheduler {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
  /** True while the page is in a background tab (polling pauses). */
  hidden(): boolean;
}

export interface JobsSnapshot {
  jobs: readonly JobView[];
  /** True after the first successful load. */
  loaded: boolean;
  /** Why the last refresh failed (cleared by the next success). */
  error: string | null;
  /** Result of the last user action (a cancel that failed); cleared by `dismissNotice` or the next action. */
  notice: string | null;
  /** Ids of jobs with a cancel request in flight. */
  cancelling: readonly string[];
}

const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export function createJobsStore(api: JobsApi, scheduler: Scheduler) {
  let snap: JobsSnapshot = { jobs: [], loaded: false, error: null, notice: null, cancelling: [] };
  const listeners = new Set<() => void>();
  /** Jobs the user just created that a list response may not contain yet. */
  const pending = new Map<string, JobView>();
  let users = 0;
  let timer: unknown = null;
  let inflight: Promise<void> | null = null;

  const set = (patch: Partial<JobsSnapshot>) => {
    snap = { ...snap, ...patch };
    for (const l of [...listeners]) l();
  };

  function schedule(ms: number) {
    if (timer !== null) scheduler.clearTimeout(timer);
    timer = scheduler.setTimeout(() => {
      timer = null;
      void run(false);
    }, ms);
  }

  function nextDelay(): number {
    if (snap.error) return ERROR_POLL_MS;
    return activeCount(snap.jobs) > 0 ? ACTIVE_POLL_MS : IDLE_POLL_MS;
  }

  async function run(force: boolean): Promise<void> {
    if (users === 0) return;
    if (force || !scheduler.hidden()) await refresh();
    if (users > 0) schedule(nextDelay());
  }

  function refresh(): Promise<void> {
    if (inflight) return inflight;
    inflight = (async () => {
      try {
        const list = await api.list();
        const ids = new Set(list.map((j) => j.id));
        let merged = list;
        for (const [id, job] of [...pending]) {
          if (ids.has(id)) pending.delete(id);
          else merged = upsertJob(merged, job);
        }
        set({ jobs: merged, loaded: true, error: null });
      } catch (e) {
        set({ error: errorText(e) });
      } finally {
        inflight = null;
      }
    })();
    return inflight;
  }

  return {
    get: (): JobsSnapshot => snap,

    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    /** Starts polling (first subscriber) and returns the function that releases it. */
    acquire(): () => void {
      users++;
      if (users === 1) void run(true);
      let released = false;
      return () => {
        if (released) return;
        released = true;
        users--;
        if (users === 0 && timer !== null) {
          scheduler.clearTimeout(timer);
          timer = null;
        }
      };
    },

    refresh,

    /** Adds a job the server just accepted, so it shows at once, and speeds polling up. */
    track(job: JobView): void {
      pending.set(job.id, job);
      set({ jobs: upsertJob(snap.jobs, job), notice: null });
      if (users > 0) schedule(ACTIVE_POLL_MS);
    },

    async cancel(jobId: string): Promise<CancelResult> {
      if (snap.cancelling.includes(jobId)) return { ok: false, message: "Cancel is already in progress." };
      set({ cancelling: [...snap.cancelling, jobId], notice: null });
      let result: CancelResult;
      try {
        result = await api.cancel(jobId);
      } catch (e) {
        result = { ok: false, message: errorText(e) };
      }
      const cancelling = snap.cancelling.filter((id) => id !== jobId);
      const job = result.job;
      set({ cancelling, jobs: job ? upsertJob(snap.jobs, job) : snap.jobs, notice: result.ok ? null : result.message });
      if (users > 0) schedule(ACTIVE_POLL_MS);
      return result;
    },

    /** Removes the finished jobs from the list and the saved history (running jobs stay; files are never touched). */
    async clearFinished(): Promise<ClearResult> {
      set({ notice: null });
      let result: ClearResult;
      try {
        result = await api.clearFinished();
      } catch (e) {
        result = { ok: false, message: errorText(e) };
      }
      if (result.ok) {
        for (const [id, job] of [...pending]) if (!isActiveJob(job)) pending.delete(id);
        set({ jobs: snap.jobs.filter((j) => isActiveJob(j)) });
        void refresh();
      } else {
        set({ notice: result.message });
      }
      return result;
    },

    dismissNotice(): void {
      if (snap.notice !== null) set({ notice: null });
    },
  };
}

export type JobsStore = ReturnType<typeof createJobsStore>;
