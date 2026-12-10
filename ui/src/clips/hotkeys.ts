/**
 * Hotkey marking (Step 12), pure. ONE documented function decides what pressing "mark In" / "mark Out" does to the clip list.
 *
 * Rules (master plan, Step 12):
 *  - The **active row** is the row the user touched last (`activeRowId`); when there is none, the first row that is not
 *    complete (missing an In or an Out).
 *  - **In** sets the In of the active row. If that row is already complete (has both times), a **new row** is added and gets the In,
 *    so a second "In" starts the next clip instead of overwriting the finished one.
 *  - **Out** sets the Out of the active row (also when it is complete, which adjusts the end point).
 *  - When every row is complete and none is active: In adds a new row, Out adjusts the last row.
 *
 * It returns the new state plus what happened, for the visual feedback. It never touches React or the player.
 */
import { clipListReducer, type ClipListState, type ClipRow, type TimeField } from "./clipList.ts";
import { formatTime } from "../time/time.ts";

export interface MarkResult {
  state: ClipListState;
  rowId: string;
  /** 1-based position of the row that changed. */
  rowNumber: number;
  field: TimeField;
  /** True when a new row had to be added for this mark. */
  added: boolean;
  /** "Set In of Clip 2 to 00:01:12" for the status line. */
  message: string;
}

const isComplete = (row: ClipRow): boolean => row.in !== null && row.out !== null;

/** Applies "mark In" (`field` "in") or "mark Out" at `seconds` to the list. Null when `seconds` is not a valid time. */
export function markPoint(state: ClipListState, field: TimeField, seconds: number): MarkResult | null {
  if (!Number.isFinite(seconds) || seconds < 0) return null;

  const active = state.activeRowId !== null ? state.rows.find((r) => r.id === state.activeRowId) : undefined;
  let target: ClipRow | undefined = active ?? state.rows.find((r) => !isComplete(r));
  let next = state;
  let added = false;

  if (target === undefined) {
    // Every row is complete and none is active.
    if (field === "in") added = true;
    else target = state.rows[state.rows.length - 1];
  } else if (field === "in" && isComplete(target)) {
    added = true;
  }

  if (added) {
    next = clipListReducer(next, { type: "add" });
    target = next.rows.find((r) => r.id === next.activeRowId);
  }
  if (target === undefined) return null;

  next = clipListReducer(next, { type: "setTime", id: target.id, field, seconds });
  if (next === state) return null;

  const rowNumber = next.rows.findIndex((r) => r.id === target.id) + 1;
  const name = field === "in" ? "In" : "Out";
  return {
    state: next,
    rowId: target.id,
    rowNumber,
    field,
    added,
    message: `Set ${name} of Clip ${rowNumber} to ${formatTime(seconds)}${added ? " (new clip)" : ""}`,
  };
}
