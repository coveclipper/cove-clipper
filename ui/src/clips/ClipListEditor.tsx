import { Plus } from "@cove/runtime/lucide-react";
import { useEffect, useRef, type ReactNode } from "@cove/runtime/react";
import { validateRow } from "./clipList.ts";
import { ClipRowEditor } from "./ClipRowEditor.tsx";
import { useClipList } from "./useClipList.ts";
import type { MarkFeedback } from "./useMarkHotkeys.ts";

export interface ClipListEditorProps {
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
export function ClipListEditor({ videoId, duration, currentTime, onSeek, feedback, actionsEnd, notes }: ClipListEditorProps) {
  const [state, dispatch] = useClipList(videoId);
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
        <span className="clipper-small clipper-secondary">
          {validCount} of {state.rows.length} ready
        </span>
      </div>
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
