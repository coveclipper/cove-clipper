import { isActiveJob } from "./jobs.ts";
import { jobsStore } from "./jobsInstance.ts";
import { JobCard } from "./JobCard.tsx";
import { useJobs } from "./useJobs.ts";

/** The "Jobs" sub-tab: every Clipper job the user may see, newest first, updated about once a second while one is running. */
export function JobsPanel() {
  const { jobs, loaded, error, notice, cancelling } = useJobs();

  return (
    <section className="clipper-section" aria-label="Jobs">
      <div className="clipper-section-head">
        <h3 className="clipper-subtitle">Jobs</h3>
        <div className="clipper-job-actions">
          {jobs.some((j) => !isActiveJob(j)) && (
            <button
              type="button"
              className="clipper-link clipper-small"
              title="Removes finished, failed and canceled jobs from this list. Running jobs stay. The clip files are not deleted."
              onClick={() => void jobsStore.clearFinished()}
            >
              Clear job history
            </button>
          )}
          <button type="button" className="clipper-link clipper-small" onClick={() => void jobsStore.refresh()}>
            Refresh
          </button>
        </div>
      </div>

      {notice && (
        <p className="clipper-small clipper-warning" role="alert">
          {notice}{" "}
          <button type="button" className="clipper-link" onClick={() => jobsStore.dismissNotice()}>
            Dismiss
          </button>
        </p>
      )}
      {error && (
        <p className="clipper-small clipper-danger" role="status">
          {error} {jobs.length > 0 ? "Showing the last list we got." : ""}
        </p>
      )}
      {!loaded && !error && (
        <div className="clipper-skeleton-group" role="status" aria-label="Loading jobs">
          <div className="clipper-skeleton" />
          <div className="clipper-skeleton" />
        </div>
      )}
      {loaded && jobs.length === 0 && (
        <p className="clipper-small clipper-muted">No jobs yet. Add clips on the New clips tab and press Create clips.</p>
      )}

      {jobs.length > 0 && (
        <ol className="clipper-list">
          {jobs.map((job) => (
            <JobCard key={job.id} job={job} cancelling={cancelling.includes(job.id)} onCancel={(id) => void jobsStore.cancel(id)} />
          ))}
        </ol>
      )}
    </section>
  );
}
