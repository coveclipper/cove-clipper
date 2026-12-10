import { test } from "node:test";
import assert from "node:assert/strict";
import type { JobView } from "./jobs.ts";
import { ACTIVE_POLL_MS, ERROR_POLL_MS, IDLE_POLL_MS, createJobsStore, type CancelResult, type ClearResult, type JobsApi, type Scheduler } from "./jobsStore.ts";

const job = (id: string, state: JobView["state"] = "running", createdAt = "2026-12-07T08:00:00Z"): JobView => ({
  id, hostJobId: null, videoId: 7, sourceName: "a.mkv", state, progress: 0, error: null, outputFolder: "/o", mode: "reencode", codec: "x264",
  resolution: "480p", createdAt, startedAt: null, finishedAt: null, warnings: [], clips: [],
});

function setup(initial: JobView[] = []) {
  const timers: Array<{ fn: () => void; ms: number; live: boolean }> = [];
  let hidden = false;
  const scheduler: Scheduler = {
    setTimeout: (fn, ms) => { const t = { fn, ms, live: true }; timers.push(t); return t; },
    clearTimeout: (h) => { (h as { live: boolean }).live = false; },
    hidden: () => hidden,
  };
  const calls = { list: 0, clear: 0, cancel: [] as string[] };
  const state = {
    jobs: initial,
    listError: null as Error | null,
    cancelResult: null as CancelResult | null,
    clearResult: { ok: true, cleared: 0 } as ClearResult,
    gate: null as Promise<void> | null,
  };
  const api: JobsApi = {
    async list() { calls.list++; if (state.gate) await state.gate; if (state.listError) throw state.listError; return state.jobs; },
    async clearFinished() { calls.clear++; return state.clearResult; },
    async cancel(id) { calls.cancel.push(id); if (!state.cancelResult) throw new Error("no result set"); return state.cancelResult; },
  };
  const store = createJobsStore(api, scheduler);
  const liveTimer = () => timers.filter((t) => t.live).at(-1);
  const flush = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };
  const fire = async () => { const t = liveTimer(); assert.ok(t, "a timer is scheduled"); t.live = false; t.fn(); await flush(); };
  return { store, state, calls, timers, liveTimer, fire, flush, setHidden: (v: boolean) => { hidden = v; } };
}

test("acquire loads the jobs once and schedules the next poll by activity", async () => {
  const t = setup([job("a", "running")]);
  const release = t.store.acquire();
  await t.flush();
  assert.equal(t.store.get().loaded, true);
  assert.equal(t.store.get().jobs.length, 1);
  assert.equal(t.liveTimer()?.ms, ACTIVE_POLL_MS);
  t.state.jobs = [job("a", "completed")];
  await t.fire();
  assert.equal(t.calls.list, 2);
  assert.equal(t.liveTimer()?.ms, IDLE_POLL_MS);
  release();
  assert.equal(t.liveTimer(), undefined);
});

test("polling stops when the last user leaves and release is idempotent", async () => {
  const t = setup();
  const r1 = t.store.acquire();
  const r2 = t.store.acquire();
  await t.flush();
  assert.equal(t.calls.list, 1); // the second user does not start another loop
  r1(); r1();
  assert.ok(t.liveTimer(), "one user is left");
  r2();
  assert.equal(t.liveTimer(), undefined);
});

test("a failed refresh keeps the old jobs, shows the error and retries slowly", async () => {
  const t = setup([job("a")]);
  t.store.acquire();
  await t.flush();
  t.state.listError = new Error("offline");
  await t.fire();
  assert.equal(t.store.get().error, "offline");
  assert.equal(t.store.get().jobs.length, 1);
  assert.equal(t.liveTimer()?.ms, ERROR_POLL_MS);
  t.state.listError = null;
  await t.fire();
  assert.equal(t.store.get().error, null);
});

test("hidden pages skip the request but keep the schedule", async () => {
  const t = setup([job("a")]);
  t.store.acquire();
  await t.flush();
  t.setHidden(true);
  await t.fire();
  assert.equal(t.calls.list, 1);
  assert.ok(t.liveTimer());
  t.setHidden(false);
  await t.fire();
  assert.equal(t.calls.list, 2);
});

test("track shows a new job at once and keeps it until the server list contains it", async () => {
  const t = setup([]);
  t.store.acquire();
  await t.flush();
  t.store.track(job("new", "queued", "2026-12-07T09:00:00Z"));
  assert.deepEqual(t.store.get().jobs.map((j) => j.id), ["new"]);
  assert.equal(t.liveTimer()?.ms, ACTIVE_POLL_MS);
  await t.fire(); // the server list does not have it yet
  assert.deepEqual(t.store.get().jobs.map((j) => j.id), ["new"]);
  t.state.jobs = [job("new", "running", "2026-12-07T09:00:00Z")];
  await t.fire();
  assert.equal(t.store.get().jobs[0].state, "running");
  t.state.jobs = [];
  await t.fire(); // once seen, the server is the truth again
  assert.deepEqual(t.store.get().jobs, []);
});

test("overlapping refresh calls share one request", async () => {
  const t = setup([job("a")]);
  let open!: () => void;
  t.state.gate = new Promise((r) => { open = r; });
  const a = t.store.refresh();
  const b = t.store.refresh();
  assert.equal(a, b);
  open();
  await a;
  assert.equal(t.calls.list, 1);
});

test("subscribers are told about every change and can unsubscribe", async () => {
  const t = setup([job("a")]);
  let n = 0;
  const off = t.store.subscribe(() => n++);
  await t.store.refresh();
  assert.equal(n, 1);
  off();
  t.store.track(job("b"));
  assert.equal(n, 1);
});

test("cancel updates the job from the server's answer", async () => {
  const t = setup([job("a")]);
  await t.store.refresh();
  t.state.cancelResult = { ok: true, job: job("a", "canceled") };
  const res = await t.store.cancel("a");
  assert.equal(res.ok, true);
  assert.deepEqual(t.calls.cancel, ["a"]);
  assert.equal(t.store.get().jobs[0].state, "canceled");
  assert.deepEqual(t.store.get().cancelling, []);
  assert.equal(t.store.get().notice, null);
});

test("cancel on a finished job refreshes it and tells the user", async () => {
  const t = setup([job("a")]);
  await t.store.refresh();
  t.state.cancelResult = { ok: false, message: "The job had already finished.", job: job("a", "completed") };
  await t.store.cancel("a");
  assert.equal(t.store.get().jobs[0].state, "completed");
  assert.equal(t.store.get().notice, "The job had already finished.");
  t.store.dismissNotice();
  assert.equal(t.store.get().notice, null);
});

test("cancel that throws becomes a notice and clears the busy flag", async () => {
  const t = setup([job("a")]);
  await t.store.refresh();
  const res = await t.store.cancel("a"); // the fake api throws "no result set"
  assert.equal(res.ok, false);
  assert.equal(t.store.get().notice, "no result set");
  assert.deepEqual(t.store.get().cancelling, []);
});

test("a second cancel while one is running is ignored", async () => {
  const t = setup([job("a")]);
  await t.store.refresh();
  t.state.cancelResult = { ok: true, job: job("a", "canceled") };
  const first = t.store.cancel("a");
  const second = await t.store.cancel("a");
  assert.equal(second.ok, false);
  await first;
  assert.deepEqual(t.calls.cancel, ["a"]);
});

test("clear finished drops finished jobs at once, keeps running ones and refreshes", async () => {
  const t = setup([job("a", "completed"), job("b", "running", "2026-12-07T09:00:00Z")]);
  await t.store.refresh();
  t.state.jobs = [job("b", "running", "2026-12-07T09:00:00Z")];
  t.state.clearResult = { ok: true, cleared: 1 };
  const res = await t.store.clearFinished();
  assert.deepEqual(res, { ok: true, cleared: 1 });
  assert.deepEqual(t.store.get().jobs.map((j) => j.id), ["b"]);
  await t.flush();
  assert.equal(t.calls.list, 2);
});

test("a failed clear keeps the list and tells the user", async () => {
  const t = setup([job("a", "completed")]);
  await t.store.refresh();
  t.state.clearResult = { ok: false, message: "no permission" };
  await t.store.clearFinished();
  assert.equal(t.store.get().jobs.length, 1);
  assert.equal(t.store.get().notice, "no permission");
});
