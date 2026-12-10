/**
 * Time utilities (pure). Clipper stores times as seconds (float, millisecond precision)
 * and shows/parses them as hh:mm:ss(.mmm).
 */

const MS_PER_SECOND = 1000;

/** Rounds seconds to whole milliseconds, avoiding float drift such as 0.1 + 0.2. */
export function toMs(seconds: number): number {
  return Math.round(seconds * MS_PER_SECOND);
}

const pad = (n: number, width = 2) => String(n).padStart(width, "0");

export interface FormatTimeOptions {
  /** "auto" (default) hides ".000"; "always" shows milliseconds even when zero. */
  ms?: "auto" | "always";
}

/**
 * Formats seconds as `hh:mm:ss` or `hh:mm:ss.mmm`. Rounds to the nearest millisecond
 * (59.9996 → 00:01:00). Hours are not capped (100 h → `100:00:00`).
 * Negative or non-finite input returns `00:00:00`.
 */
export function formatTime(seconds: number, options: FormatTimeOptions = {}): string {
  const total = Number.isFinite(seconds) && seconds > 0 ? toMs(seconds) : 0;
  const ms = total % 1000;
  const s = Math.floor(total / 1000) % 60;
  const m = Math.floor(total / 60_000) % 60;
  const h = Math.floor(total / 3_600_000);
  const base = `${pad(h)}:${pad(m)}:${pad(s)}`;
  return ms > 0 || options.ms === "always" ? `${base}.${pad(ms, 3)}` : base;
}

/**
 * Formats seconds for filenames as `00h01m05s` (no colons, safe on every OS).
 * Uses whole seconds, rounded down, so it matches the `{{inSec}}`/`{{outSec}}` template values.
 */
export function formatTimeForFilename(seconds: number): string {
  const total = Number.isFinite(seconds) && seconds > 0 ? Math.floor(toMs(seconds) / 1000) : 0;
  const s = total % 60;
  const m = Math.floor(total / 60) % 60;
  const h = Math.floor(total / 3600);
  return `${pad(h)}h${pad(m)}m${pad(s)}s`;
}

// Leading field: any number of digits. Later fields: exactly two digits (validated < 60 below).
// Optional fraction of 1–3 digits after "." or ",".
const TIME_PATTERN = /^(\d+)(?::(\d{2}))?(?::(\d{2}))?(?:[.,](\d{1,3}))?$/;

/**
 * Parses `ss`, `mm:ss`, `hh:mm:ss`, each with an optional `.mmm` (1–3 digits; `,` also accepted).
 * The leading field may exceed 59 (`90` = 90 s, `75:00` = 75 min); later fields must be 00–59.
 * Surrounding whitespace is ignored. Returns seconds, or null for anything invalid
 * (empty, negative, `59:60`, `1:2`, letters, more than three fields, more than 3 fraction digits).
 * It does not know the video duration; use `checkAgainstDuration` for that.
 */
export function parseTime(input: string): number | null {
  if (typeof input !== "string") return null;
  const match = TIME_PATTERN.exec(input.trim());
  if (!match) return null;

  const [, first, second, third, fraction] = match;
  let hours = 0;
  let minutes = 0;
  let secs: number;
  if (third !== undefined) {
    hours = Number(first);
    minutes = Number(second);
    secs = Number(third);
  } else if (second !== undefined) {
    minutes = Number(first);
    secs = Number(second);
  } else {
    secs = Number(first);
  }

  // Only fields after the first are bounded.
  if (second !== undefined && secs > 59) return null;
  if (third !== undefined && minutes > 59) return null;

  const ms = fraction !== undefined ? Number(fraction.padEnd(3, "0")) : 0;
  const totalMs = ((hours * 60 + minutes) * 60 + secs) * 1000 + ms;
  return Number.isSafeInteger(totalMs) ? totalMs / 1000 : null;
}

export type DurationCheck =
  | { ok: true; value: number }
  | { ok: false; reason: "negative" | "beyond-duration"; value: number; clamped: number };

/**
 * Checks a time against `[0, duration]`. When the duration is unknown (0 or less), any
 * non-negative time passes. On failure, `clamped` is the nearest valid time, for the
 * "clamp with warning" behavior (Step 14).
 */
export function checkAgainstDuration(seconds: number, duration: number): DurationCheck {
  if (seconds < 0) return { ok: false, reason: "negative", value: seconds, clamped: 0 };
  if (duration > 0 && toMs(seconds) > toMs(duration)) {
    return { ok: false, reason: "beyond-duration", value: seconds, clamped: duration };
  }
  return { ok: true, value: seconds };
}
