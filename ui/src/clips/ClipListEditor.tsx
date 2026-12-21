import { Plus } from "@cove/runtime/lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "@cove/runtime/react";
import type { SubmitParts } from "../jobs/SubmitBar.tsx";
import { useOptions } from "../options/useOptions.ts";
import { getPresetState, subscribePresets } from "../presets/presetsStore.ts";
import { segmentTitlePlaceholder, usesSegmentTitle } from "./segmentTitle.ts";
import { validateRow, type ClipRow } from "./clipList.ts";
import { removalUndo } from "./clipStore.ts";
import { isEmptyDraft } from "./drafts.ts";
import { loadVideoSegments, saveSegmentsOnly } from "./segmentsApi.ts";
import { ClipRowEditor } from "./ClipRowEditor.tsx";
import { useClipList } from "./useClipList.ts";
import type { MarkFeedback } from "./useMarkHotkeys.ts";

export interface ClipListEditorProps {
  rowExport?: Pick<SubmitParts, "exportRow" | "rowBlockers" | "rowStatus">;
  videoId: number;
  /** Video duration in seconds (0 = unknown). */
  duration: number;
  /** Live player time, or null when the player is not connected. */
  currentTime: number | null;
  /** Jumps the player to a time (the "Go" buttons); null when the player is not connected. */
  onSeek?: ((seconds: number) => void) | null;
  /** The last hotkey mark (flashes the field and fills the status line). */
  feedback?: MarkFeedback | null;
  /** Shown on the "Add clip" row at the far right (the Create clips button). */
  actionsEnd?: ReactNode;
  /** Shown under that row (why Create clips is disabled, server errors). */
  notes?: ReactNode;
}

/** The clip rows plus "Add clip". State lives in the per-video clip store. */
export function ClipListEditor({ videoId, duration, currentTime, onSeek, feedback, actionsEnd, notes, rowExport }: ClipListEditorProps) {
  const [state, dispatch] = useClipList(videoId);
  // The segment title box appears when segments are on, or the file name template asks for the title.
  const { template } = useOptions();
  const { global } = useSyncExternalStore(subscribePresets, getPresetState, getPresetState);
  const segmentTitleHint =
    global.autoSegments || usesSegmentTitle(template) || state.rows.some((r) => r.segmentTitle) ? segmentTitlePlaceholder(global.autoSegments, global.segmentTitleSource) : null;
  // Kept after "Clear draft clips" so it can be undone; the offer ends once anything is entered again.
  const [cleared, setCleared] = useState<{ videoId: number; rows: ClipRow[] } | null>(null);
  const empty = isEmptyDraft(state);
  useEffect(() => {
    if (!empty) setCleared(null);
  }, [empty]);
  const undo = empty && cleared && cleared.videoId === videoId ? cleared.rows : null;
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const run = (work: () => Promise<string>) => {
    setBusy(true);
    setNote("");
    work().then(setNote, (e: unknown) => setNote(e instanceof Error ? e.message : String(e))).finally(() => setBusy(false));
  };
  const loadSegments = () =>
    run(async () => {
      const { clips, skipped } = await loadVideoSegments(videoId, global);
      const other = skipped > 0 ? ` ${skipped} from other sources skipped (change the sources in Clipper settings).` : "";
      if (clips.length === 0) return `No segments from your chosen sources.${other}`;
      dispatch({ type: "load", clips });
      return `Loaded ${clips.length} segment(s) as clips.${other}`;
    });
  const ready = state.rows.filter((r) => r.in !== null && r.out !== null && r.out > r.in);
  const saveSegments = () =>
    run(() => saveSegmentsOnly(videoId, ready.map((r) => ({ name: r.name.trim(), in: r.in, out: r.out, segmentTitle: r.segmentTitle.trim() }))));

  // Loop preview: whenever the player leaves the looping clip's range, jump back to its In.
  const [loopId, setLoopId] = useState<string | null>(null);
  const loop = state.rows.find((r) => r.id === loopId && r.in !== null && r.out !== null && r.out > r.in);
  useEffect(() => {
    if (!loop || !onSeek || currentTime === null) return;
    if (currentTime >= loop.out! || currentTime < loop.in! - 1) onSeek(loop.in!);
  }, [currentTime, loop?.in, loop?.out]);
  const toggleLoop = (row: ClipRow) => {
    const on = loopId !== row.id;
    setLoopId(on ? row.id : null);
    if (on && row.in !== null) onSeek?.(row.in);
  };
  const removed = removalUndo(videoId);
  const validations = state.rows.map((r) => validateRow(r, duration));
  const validCount = validations.filter((v) => v.status === "valid").length;

  // A new row (Add clip or the mark hotkey) scrolls into view, so the newest clip is always visible without scrolling the sidebar by hand.
  const listRef = useRef<HTMLOListElement | null>(null);
  const rowCount = useRef(state.rows.length);
  useEffect(() => {
    const grew = state.rows.length > rowCount.current;
    rowCount.current = state.rows.length;
    if (!grew) return;
    const last = listRef.current?.lastElementChild;
    if (last && typeof last.scrollIntoView === "function") {
      const calm = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
      last.scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" });
    }
  }, [state.rows.length]);

  return (
    <section className="clipper-section" aria-label="Clips">
      <div className="clipper-section-head">
        <h3 className="clipper-subtitle">Clips</h3>
        <div className="clipper-job-actions">
          <span className="clipper-small clipper-secondary">
            {validCount} of {state.rows.length} ready
          </span>
          {!empty && (
            <button
              type="button"
              className="clipper-link clipper-small"
              title="Removes every clip row for this video. Exported files and Cove segments are not touched."
              onClick={() => {
                setCleared({ videoId, rows: state.rows });
                dispatch({ type: "clear" });
              }}
            >
              Clear draft clips
            </button>
          )}
        </div>
      </div>
      <div className="clipper-job-actions">
        <button type="button" className="clipper-link clipper-small" disabled={busy} onClick={loadSegments}>
          Load from segments
        </button>
        <button type="button" className="clipper-link clipper-small" disabled={busy || ready.length === 0} onClick={saveSegments}>
          Save as segments only
        </button>
      </div>
      {note && <p className="clipper-small clipper-secondary" role="status">{note}</p>}
      {removed && (
        <p className="clipper-small clipper-secondary" role="status">
          Deleted the last clip.{" "}
          <button type="button" className="clipper-link" onClick={() => dispatch({ type: "restore", rows: removed })}>
            Undo
          </button>
        </p>
      )}
      {undo && (
        <p className="clipper-small clipper-secondary" role="status">
          Draft clips cleared.{" "}
          <button type="button" className="clipper-link" onClick={() => { dispatch({ type: "restore", rows: undo }); setCleared(null); }}>
            Undo
          </button>
        </p>
      )}
      <p className="clipper-small clipper-muted">
        Press <kbd className="clipper-kbd">I</kbd> to mark In and <kbd className="clipper-kbd">O</kbd> to mark Out at the player's current time
        (change the keys in Settings → Keyboard shortcuts).
      </p>
      <p className="clipper-small clipper-secondary clipper-mark-status" role="status" aria-live="polite">
        {feedback?.message ?? ""}
      </p>
      <ol className="clipper-list" ref={listRef}>
        {state.rows.map((row, i) => (
          <ClipRowEditor
            key={row.id}
            row={row}
            index={i}
            validation={validations[i]}
            dispatch={dispatch}
            currentTime={currentTime}
            onSeek={onSeek}
            segmentTitleHint={segmentTitleHint}
            onExport={rowExport ? () => rowExport.exportRow(row.id) : null}
            exportBlockers={rowExport?.rowBlockers(row.id) ?? []}
            exportStatus={rowExport?.rowStatus?.rowId === row.id ? rowExport.rowStatus.text : null}
            looping={loopId === row.id}
            onLoop={onSeek ? () => toggleLoop(row) : null}
            active={state.activeRowId === row.id}
            flash={feedback && feedback.rowId === row.id ? { field: feedback.field, seq: feedback.seq } : null}
          />
        ))}
      </ol>
      <div className="clipper-add-row">
        <button type="button" className="clipper-button" onClick={() => dispatch({ type: "add" })}>
          <Plus className="clipper-icon-sm" aria-hidden="true" />
          Add clip
        </button>
        {actionsEnd}
      </div>
      {notes}
    </section>
  );
}
