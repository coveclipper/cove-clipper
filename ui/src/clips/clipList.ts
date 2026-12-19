/**
 * Clip list state (pure). A reducer plus validation, with no React, so later steps
 * (hotkeys, presets, jobs, persistence) can reuse it.
 */
import { formatTime, parseTime } from "../time/time.ts";

export type TimeField = "in" | "out";

export interface ClipRow {
  id: string;
  /** Text currently in the field (may be mid-edit or invalid). */
  inText: string;
  outText: string;
  /** Last successfully committed value in seconds; null when empty or invalid. */
  in: number | null;
  out: number | null;
  /** True when the last commit of the text failed to parse. */
  inInvalid: boolean;
  outInvalid: boolean;
  /** Optional user-given clip name (feeds {{clip}}). */
  name: string;
  /** Optional segment title typed under the clip (feeds {{segment-title}} and the Cove segment). */
  segmentTitle: string;
}

export interface LoadedClip {
  name: string;
  segmentTitle: string;
  in: number;
  out: number;
}

export interface ClipListState {
  rows: ClipRow[];
  /** Row most recently edited (used by hotkeys in Step 12); null when none. */
  activeRowId: string | null;
  /** Counter for row ids, unique within this list. */
  nextId: number;
}

export type ClipListAction =
  | { type: "add" }
  | { type: "remove"; id: string }
  | { type: "editText"; id: string; field: TimeField; text: string }
  | { type: "commit"; id: string; field: TimeField }
  | { type: "setTime"; id: string; field: TimeField; seconds: number }
  | { type: "setName"; id: string; name: string }
  | { type: "setSegmentTitle"; id: string; title: string }
  | { type: "focus"; id: string }
  | { type: "clear" }
  | { type: "load"; clips: LoadedClip[] }
  | { type: "restore"; rows: ClipRow[] };

const emptyRow = (id: string): ClipRow => ({
  id, inText: "", outText: "", in: null, out: null, inInvalid: false, outInvalid: false, name: "", segmentTitle: "",
});

/** A new list starts with one empty row. */
export function createClipList(): ClipListState {
  return { rows: [emptyRow("r1")], activeRowId: null, nextId: 2 };
}

const textKey = (f: TimeField) => (f === "in" ? "inText" : "outText") as const;
const invalidKey = (f: TimeField) => (f === "in" ? "inInvalid" : "outInvalid") as const;

function updateRow(state: ClipListState, id: string, fn: (row: ClipRow) => ClipRow): ClipListState {
  let found = false;
  const rows = state.rows.map((r) => {
    if (r.id !== id) return r;
    found = true;
    return fn(r);
  });
  return found ? { ...state, rows, activeRowId: id } : state;
}

export function clipListReducer(state: ClipListState, action: ClipListAction): ClipListState {
  switch (action.type) {
    case "load": {
      // Keeps what is already entered; blank rows are dropped and exact repeats are not added twice.
      const rows = state.rows.filter((r) => r.in !== null || r.out !== null || r.name || r.segmentTitle);
      let nextId = state.nextId;
      for (const c of action.clips) {
        if (rows.some((r) => r.in === c.in && r.out === c.out && r.segmentTitle === c.segmentTitle)) continue;
        rows.push({ ...emptyRow(`r${nextId++}`), name: c.name, segmentTitle: c.segmentTitle, in: c.in, out: c.out,
          inText: formatTime(c.in), outText: formatTime(c.out) });
      }
      return rows.length ? { rows, activeRowId: null, nextId } : state;
    }
    case "clear": {
      const id = `r${state.nextId}`;
      return { rows: [emptyRow(id)], activeRowId: null, nextId: state.nextId + 1 };
    }
    case "restore":
      return action.rows.length > 0 ? { ...state, rows: action.rows, activeRowId: null } : state;
    case "add": {
      const id = `r${state.nextId}`;
      return { rows: [...state.rows, emptyRow(id)], activeRowId: id, nextId: state.nextId + 1 };
    }
    case "remove": {
      if (!state.rows.some((r) => r.id === action.id)) return state;
      const rows = state.rows.filter((r) => r.id !== action.id);
      if (rows.length === 0) {
        // Never leave the list empty: replace the last row with a fresh one.
        const id = `r${state.nextId}`;
        return { rows: [emptyRow(id)], activeRowId: null, nextId: state.nextId + 1 };
      }
      return { ...state, rows, activeRowId: state.activeRowId === action.id ? null : state.activeRowId };
    }
    case "editText":
      return updateRow(state, action.id, (r) => ({ ...r, [textKey(action.field)]: action.text }));
    case "commit":
      return updateRow(state, action.id, (r) => {
        const text = r[textKey(action.field)].trim();
        if (text === "") return { ...r, [action.field]: null, [textKey(action.field)]: "", [invalidKey(action.field)]: false };
        const seconds = parseTime(text);
        if (seconds === null) return { ...r, [action.field]: null, [invalidKey(action.field)]: true };
        return { ...r, [action.field]: seconds, [textKey(action.field)]: formatTime(seconds), [invalidKey(action.field)]: false };
      });
    case "setTime": {
      if (!Number.isFinite(action.seconds) || action.seconds < 0) return state;
      const seconds = Math.round(action.seconds * 1000) / 1000;
      return updateRow(state, action.id, (r) => ({
        ...r, [action.field]: seconds, [textKey(action.field)]: formatTime(seconds), [invalidKey(action.field)]: false,
      }));
    }
    case "setName":
      return updateRow(state, action.id, (r) => ({ ...r, name: action.name }));
    case "setSegmentTitle":
      return updateRow(state, action.id, (r) => ({ ...r, segmentTitle: action.title }));
    case "focus":
      return state.rows.some((r) => r.id === action.id) && state.activeRowId !== action.id
        ? { ...state, activeRowId: action.id }
        : state;
  }
}

export type RowStatus = "empty" | "incomplete" | "invalid" | "valid";

export interface RowValidation {
  status: RowStatus;
  inError: string | null;
  outError: string | null;
  /** Problem with the pair (Out not after In). */
  rangeError: string | null;
  /** Non-blocking note (Out is past the end of the video and will be cut back); null when nothing to say. */
  warning: string | null;
  /** Out − In in seconds when the row has no errors and both times are set; otherwise null. */
  duration: number | null;
}

export const FORMAT_HINT = "Use hh:mm:ss or hh:mm:ss.mmm";

/** Shortest clip the server accepts (matches `JobPlanner.MinClipSeconds`). */
export const MIN_CLIP_SECONDS = 0.1;
/** The player's duration can differ slightly from the scanned one; matches `JobPlanner.DurationToleranceSeconds`. */
export const DURATION_TOLERANCE = 0.5;

function fieldError(field: TimeField, invalid: boolean, value: number | null, videoDuration: number): string | null {
  if (invalid) return FORMAT_HINT;
  if (value === null) return null;
  // An Out past the end is cut back (a warning, see validateRow); an In at or after the end cannot make a clip.
  if (field === "in" && videoDuration > 0 && toMs(value) >= toMs(videoDuration)) return `Starts after the end of the video (${formatTime(videoDuration)})`;
  return null;
}

const toMs = (s: number) => Math.round(s * 1000);

/** The Out time to use for export: cut back to the end of the video when it is past it (duration 0 = unknown, unchanged). */
export function effectiveOut(out: number, videoDuration: number): number {
  return videoDuration > 0 && out > videoDuration + DURATION_TOLERANCE ? videoDuration : out;
}

/** Validates one row against the video duration (0 = unknown, skip the end check). */
export function validateRow(row: ClipRow, videoDuration: number): RowValidation {
  const inError = fieldError("in", row.inInvalid, row.in, videoDuration);
  const outError = fieldError("out", row.outInvalid, row.out, videoDuration);
  const bothSet = row.in !== null && row.out !== null;
  const cut = bothSet && !inError && !outError ? effectiveOut(row.out as number, videoDuration) : null;
  let rangeError: string | null = null;
  if (bothSet && (row.out as number) <= (row.in as number)) rangeError = "Out must be after In";
  else if (bothSet && !inError && cut !== null && cut - (row.in as number) < MIN_CLIP_SECONDS - 1e-9) {
    rangeError = `The clip must be at least ${MIN_CLIP_SECONDS} seconds long`;
  }
  const warning =
    cut !== null && row.out !== null && cut < row.out && !rangeError
      ? `Out is past the end of the video, so the clip will end at ${formatTime(videoDuration)}.`
      : null;
  const duration =
    bothSet && cut !== null && !inError && !outError && !rangeError ? Math.round((cut - (row.in as number)) * 1000) / 1000 : null;

  let status: RowStatus;
  if (inError || outError || rangeError) status = "invalid";
  else if (row.in !== null && row.out !== null) status = "valid";
  else if (row.in === null && row.out === null && !row.inText.trim() && !row.outText.trim() && !row.name.trim() && !row.segmentTitle.trim()) status = "empty";
  else status = "incomplete";

  return { status, inError, outError, rangeError, warning, duration };
}

/** Rows ready to export (both times valid and ordered). */
export function validRows(state: ClipListState, videoDuration: number): ClipRow[] {
  return state.rows.filter((r) => validateRow(r, videoDuration).status === "valid");
}

/** Clips in video order: earliest In first, then earliest Out; equal clips keep their order. This is how the server numbers and processes them. */
export function sortByTime<T extends { in: number; out: number }>(clips: readonly T[]): T[] {
  return clips
    .map((clip, index) => ({ clip, index }))
    .sort((a, b) => a.clip.in - b.clip.in || a.clip.out - b.clip.out || a.index - b.index)
    .map((x) => x.clip);
}
