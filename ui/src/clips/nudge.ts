import type { ClipListState, TimeField } from "./clipList.ts";

export const FRAME_SEC = 1 / 30;

/** Every nudge action; ids and keys match ClipperExtension.cs. */
export const NUDGES = ([
  ["in.back", "in", -FRAME_SEC, ","], ["in.fwd", "in", FRAME_SEC, "."],
  ["out.back", "out", -FRAME_SEC, ";"], ["out.fwd", "out", FRAME_SEC, "'"],
  ["in.back4", "in", -4 * FRAME_SEC, "t"], ["in.fwd4", "in", 4 * FRAME_SEC, "y"],
  ["out.back4", "out", -4 * FRAME_SEC, "5"], ["out.fwd4", "out", 4 * FRAME_SEC, "6"],
  ["in.back1s", "in", -1, "["], ["in.fwd1s", "in", 1, "]"],
  ["out.back1s", "out", -1, "-"], ["out.fwd1s", "out", 1, "="],
] as const).map(([id, field, delta, key]) => ({ id: `extension:com.coveclipper.clipper:clipper.nudge.${id}`, field: field as TimeField, delta, key }));

/** The new time for the active row's In or Out, or null when there is nothing to move. */
export function nudged(state: ClipListState, field: TimeField, delta: number): { id: string; seconds: number } | null {
  const row = state.rows.find((r) => r.id === state.activeRowId);
  const value = row?.[field];
  if (!row || value === null || value === undefined) return null;
  return { id: row.id, seconds: Math.round(Math.max(0, value + delta) * 1000) / 1000 };
}
