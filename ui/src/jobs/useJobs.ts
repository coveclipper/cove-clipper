import { useEffect, useSyncExternalStore } from "@cove/runtime/react";
import { jobsStore } from "./jobsInstance.ts";
import type { JobsSnapshot } from "./jobsStore.ts";

/** The shared job list. While any component uses this hook the list is polled. */
export function useJobs(): JobsSnapshot {
  useEffect(() => jobsStore.acquire(), []);
  return useSyncExternalStore(jobsStore.subscribe, jobsStore.get, jobsStore.get);
}
