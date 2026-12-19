import { dispatchClipList } from "../clips/clipStore.ts";
import { useEffect, useState } from "@cove/runtime/react";
import { FolderOpen } from "@cove/runtime/lucide-react";
import {
  CLIP_STATE_LABEL, JOB_STATE_LABEL, baseName, describeClipCounts, describeTiming, isActiveJob, jobProblemLines, percent,
  type ClipView, type JobView,
} from "./jobs.ts";
import { CopyButton } from "./CopyButton.tsx";
import { revealJobFolder } from "./jobsApi.ts";

export interface JobCardProps {
  job: JobView;
  cancelling: boolean;
  onCancel: (jobId: string) => void;
}

/** Re-renders every second while `active`, so "Running for 12s" keeps moving between polls. */
function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [active]);
  return now;
}

function modeSummary(job: JobView): string {
  if (job.mode === "lossless") return "Lossless";
  return `${job.codec} · ${job.resolution === "source" ? "original size" : job.resolution}`;
}

function firstLine(text: string, max = 140): string {
  const line = text.split(/\r?\n/).find((l) => l.trim() !== "") ?? text;
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

function ClipLine({ clip }: { clip: ClipView }) {
  const label = clip.name || `Clip ${clip.index}`;
  return (
    <li className="clipper-job-clip" data-state={clip.state} aria-label={`Clip ${clip.index}`}>
      <span className="clipper-row-index" aria-hidden="true">
        #{clip.index}
      </span>
      <div className="clipper-job-clip-main">
        <div className="clipper-job-clip-head">
          <span className="clipper-small clipper-break">{label}</span>
          <span className="clipper-badge" data-state={clip.state}>
            {CLIP_STATE_LABEL[clip.state]}
            {clip.state === "running" ? ` ${percent(clip.progress)}%` : ""}
          </span>
        </div>
        {clip.state === "done" && (
          <div className="clipper-job-file">
            <span className="clipper-small clipper-mono clipper-break" title={clip.outputPath ?? undefined}>
              {clip.relativePath || (clip.outputPath ? baseName(clip.outputPath) : "")}
            </span>
            {clip.outputPath && (
              <CopyButton text={clip.outputPath} label="Copy path" ariaLabel={`Copy the full path of clip ${clip.index}`} />
            )}
          </div>
        )}
        {clip.state === "skipped" && (
          <span className="clipper-small clipper-secondary">{clip.error ?? "Skipped: a file with this name already exists."}</span>
        )}
        {clip.state === "failed" && clip.error && <span className="clipper-small clipper-danger">{firstLine(clip.error)}</span>}
        {clip.state === "running" && (
          <div className="clipper-progress clipper-progress-small" role="progressbar" aria-label={`Clip ${clip.index} progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent(clip.progress)}>
            <div className="clipper-progress-fill" style={{ width: `${percent(clip.progress)}%` }} />
          </div>
        )}
      </div>
    </li>
  );
}

/** One job: status, overall progress, per-clip rows with the file names the server chose, Cancel, copy-path and error details. */
export function JobCard({ job, cancelling, onCancel }: JobCardProps) {
  const active = isActiveJob(job);
  const now = useNow(active);
  const problems = jobProblemLines(job);
  const pct = percent(job.progress);
  const timing = describeTiming(job, now);
  const [revealing, setRevealing] = useState(false);
  const [revealError, setRevealError] = useState<string | null>(null);

  const reveal = async () => {
    setRevealing(true);
    setRevealError(null);
    const result = await revealJobFolder(job.id);
    setRevealing(false);
    if (!result.ok) setRevealError(result.message);
  };

  return (
    <li className="clipper-job" data-state={job.state} aria-label={`Job for ${job.sourceName}`}>
      <div className="clipper-job-head">
        <span className="clipper-job-title clipper-break" title={job.sourceName}>
          {job.sourceName || "Video"}
        </span>
        <span className="clipper-badge" data-state={job.state}>
          {JOB_STATE_LABEL[job.state]}
        </span>
      </div>
      <div className="clipper-small clipper-secondary">
        {[modeSummary(job), describeClipCounts(job), timing].filter(Boolean).join(" · ")}
      </div>

      <div className="clipper-progress" data-state={job.state} role="progressbar" aria-label="Overall progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
        <div className="clipper-progress-fill" style={{ width: `${pct}%` }} />
      </div>
      <div className="clipper-small clipper-mono clipper-secondary">{pct}%</div>

      {job.warnings.length > 0 && (
        <ul className="clipper-job-warnings clipper-small">
          {job.warnings.map((w) => (
            <li key={w} className="clipper-warning">
              {w}
            </li>
          ))}
        </ul>
      )}

      {job.error && (
        <p className="clipper-small clipper-danger" role="alert">
          {firstLine(job.error, 240)}
        </p>
      )}

      {job.clips.length > 0 && (
        <ol className="clipper-job-clips">
          {job.clips.map((c) => (
            <ClipLine key={c.index} clip={c} />
          ))}
        </ol>
      )}

      <div className="clipper-job-foot">
        <span className="clipper-small clipper-secondary clipper-break">
          Saved in <span className="clipper-mono">{job.outputFolder}</span>
        </span>
        <div className="clipper-job-actions">
          {active && (
            <button type="button" className="clipper-button" data-variant="danger" disabled={cancelling} onClick={() => onCancel(job.id)}>
              {cancelling ? "Canceling…" : "Cancel"}
            </button>
          )}
          {!active && (
            <button
              type="button"
              className="clipper-button"
              title="Adds this job's clips to its video's draft list, to edit or export again."
              onClick={() =>
                dispatchClipList(job.videoId, {
                  type: "load",
                  clips: job.clips.map((c) => ({ name: c.name, segmentTitle: c.segmentTitle ?? "", in: c.inSec, out: c.outSec })),
                })
              }
            >
              Reuse clips
            </button>
          )}
          {job.outputFolder && <CopyButton text={job.outputFolder} label="Copy folder path" ariaLabel="Copy the output folder path" />}
          {job.outputFolder && (
            <button
              type="button"
              className="clipper-button"
              disabled={revealing}
              title="Open the output folder on the computer running Cove"
              aria-label="Reveal the output folder"
              onClick={() => void reveal()}
            >
              <FolderOpen className="clipper-icon-sm" aria-hidden="true" />
              Reveal
            </button>
          )}
        </div>
      </div>
      {revealError && (
        <p className="clipper-small clipper-warning" role="alert">
          {revealError}
        </p>
      )}

      {problems.length > 0 && (
        <details className="clipper-job-details">
          <summary className="clipper-small">Show error details</summary>
          <pre className="clipper-pre clipper-small">{problems.join("\n")}</pre>
        </details>
      )}
    </li>
  );
}
