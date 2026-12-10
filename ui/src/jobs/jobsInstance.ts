import { cancelJob, clearFinishedJobs, listJobs } from "./jobsApi.ts";
import { createJobsStore } from "./jobsStore.ts";

/** The one job store of this bundle (shared by the tab badge, the Jobs list and the submit button). */
export const jobsStore = createJobsStore(
  { list: listJobs, cancel: cancelJob, clearFinished: clearFinishedJobs },
  {
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
    hidden: () => typeof document !== "undefined" && document.hidden,
  },
);
