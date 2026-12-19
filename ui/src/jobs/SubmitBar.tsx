import { useEffect, useRef, useState, type ReactNode } from "@cove/runtime/react";
import { useClipList } from "../clips/useClipList.ts";
import { rememberFolder } from "../folders/recentFolders.ts";
import { useDefaultFolder, useFolderCheck } from "../folders/useFolders.ts";
import { resolveOptions } from "../options/options.ts";
import { effectiveOutputFolder, outputProblems } from "../options/outputState.ts";
import { useCapabilities, useOptions } from "../options/useOptions.ts";
import type { SourceState } from "../player/usePlayer.ts";
import { buildSubmitRequest, codecFallbackNote, submitBlockers } from "./jobs.ts";
import { submitJob } from "./jobsApi.ts";
import { jobsStore } from "./jobsInstance.ts";

export interface SubmitBarProps {
  videoId: number;
  /** Video duration in seconds (0 = unknown). */
  duration: number;
  source: SourceState;
  /** Called with the new job's id after the server accepted it. */
  onSubmitted: (jobId: string) => void;
}

export interface SubmitParts {
  /** The "Create clips" button; it sits on the same row as "Add clip", at the far right. */
  button: ReactNode;
  /** Why the button is disabled, server errors and the "Job started" note; shown under that row (null when empty). */
  notes: ReactNode;
  /** Exports just this row; all rows stay in the list. */
  exportRow: (rowId: string) => void;
  /** Why this row cannot be exported now (empty when it can). */
  rowBlockers: (rowId: string) => string[];
  /** Outcome of the last single-row export, shown on that row. */
  rowStatus: { rowId: string; text: string } | null;
}

/** "Create clips": enabled only when everything is ready, with the reasons listed when it is not. Returns the pieces so the tab can place them. */
export function useSubmitBar({ videoId, duration, source, onSubmitted }: SubmitBarProps): SubmitParts {
  const [list] = useClipList(videoId);
  const options = useOptions();
  const caps = useCapabilities();
  const defaults = useDefaultFolder();
  const folder = effectiveOutputFolder(options.outputFolder, defaults.path);
  const [check] = useFolderCheck(folder);
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [started, setStarted] = useState(false);
  const [rowStatus, setRowStatus] = useState<{ rowId: string; text: string } | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const problems = outputProblems({ template: options.template, folder, check });
  const blockersFor = (rows: typeof list.rows) => submitBlockers({
    rows,
    videoDuration: duration,
    source,
    caps: caps.status === "ready" ? { status: "ready", caps: caps.caps } : caps.status === "error" ? { status: "error", message: caps.message } : { status: "loading" },
    options,
    outputProblems: problems,
    folderChecking: check.status === "checking",
    submitting,
  });
  const blockers = blockersFor(list.rows);
  const rowBlockers = (rowId: string) => blockersFor(list.rows.filter((r) => r.id === rowId));
  const readyCount = buildSubmitRequest(list.rows, duration, options).clips.length;
  const fallback = codecFallbackNote(options, caps.status === "ready" ? caps.caps : null);

  const submit = async (rowId?: string) => {
    if ((rowId ? rowBlockers(rowId) : blockers).length > 0 || submitting) return;
    const rows = rowId ? list.rows.filter((r) => r.id === rowId) : list.rows;
    const usable = caps.status === "ready" ? resolveOptions(options, caps.caps) : options;
    if (usable === null) return;
    setSubmitting(true);
    setErrors([]);
    setStarted(false);
    setRowStatus(null);
    const result = await submitJob(videoId, buildSubmitRequest(rows, duration, usable));
    if (!alive.current) {
      if (result.ok) jobsStore.track(result.job);
      return;
    }
    setSubmitting(false);
    if (result.ok) {
      jobsStore.track(result.job);
      if (check.status === "ready" && check.result.exists) rememberFolder(check.result.path);
      // A single export stays on this tab, ready for the next preset or clip.
      if (rowId) setRowStatus({ rowId, text: "Export started (see Jobs)" });
      else {
        setStarted(true);
        onSubmitted(result.job.id);
      }
    } else if (rowId) {
      setRowStatus({ rowId, text: result.errors.join(" ") });
    } else {
      setErrors(result.errors);
    }
  };

  const reasons = blockers.filter((b) => b !== "Sending the job…");

  const button = (
    <button
      type="button"
      className="clipper-button clipper-submit-button"
      data-variant="primary"
      disabled={blockers.length > 0}
      aria-describedby={reasons.length > 0 ? "clipper-submit-reasons" : undefined}
      onClick={() => void submit()}
    >
      {submitting ? "Sending…" : `Create ${readyCount === 1 ? "clip" : "clips"}${readyCount > 0 ? ` (${readyCount})` : ""}`}
    </button>
  );

  const hasNotes = !!fallback || reasons.length > 0 || errors.length > 0 || (started && errors.length === 0);
  const notes = hasNotes ? (
    <div className="clipper-submit-notes">
      {fallback && <p className="clipper-small clipper-warning">{fallback}</p>}

      {reasons.length > 0 && (
        <ul id="clipper-submit-reasons" className="clipper-small clipper-muted clipper-reasons">
          {reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      )}

      {errors.length > 0 && (
        <ul className="clipper-errors" role="alert">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}

      {started && errors.length === 0 && (
        <p className="clipper-small clipper-secondary" role="status">
          Job started. Your clip rows are still here if you want to change them and run another.
        </p>
      )}
    </div>
  ) : null;

  return { button, notes, exportRow: (rowId: string) => void submit(rowId), rowBlockers, rowStatus };
}
