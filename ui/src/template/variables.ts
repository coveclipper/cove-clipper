/**
 * Template variables (master plan section 3.3), pure. The C# port is src/Clipper/Templates/TemplateVariables.cs.
 */
import { formatTimeForFilename, toMs } from "../time/time.ts";
import { sanitizeValue } from "./sanitize.ts";

/** Local date/time parts of the moment the job was submitted. Month is 1-12, hour is 0-23. */
export interface DateParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

export function dateParts(d: Date): DateParts {
  return { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate(), hour: d.getHours(), minute: d.getMinutes(), second: d.getSeconds() };
}

/** What `{{name}}` stands for: the source file name or Cove's title for the video. */
export type NameBase = "source" | "title";

/** Everything a template can refer to, for one clip of one job. */
export interface TemplateContext {
  /** Source file name without extension. */
  source: string;
  /** Source extension without the dot. */
  sourceExt: string;
  /** Name of the source file's parent folder. */
  sourceFolder: string;
  /** Cove's title for the video; may be empty (`{{title}}` then falls back to the file name). */
  title: string;
  /** What `{{name}}` means. */
  nameBase: NameBase;
  /** User-given clip name, empty if none. */
  clip: string;
  /** 1-based clip index. */
  index: number;
  /** Clips in the job. */
  total: number;
  inSec: number;
  outSec: number;
  mode: "reencode" | "lossless";
  /** x264 | x265 | x265gpu | av1 (shown as "lossless" when mode is lossless). */
  codec: string;
  /** 360p | 480p | 720p | 1080p | source (shown as "source" when mode is lossless). */
  resolution: string;
  /** Output extension without the dot. */
  ext: string;
  preset: string;
  jobId: string;
  date: DateParts;
  /** The clip's segment title, empty or missing if none. */
  segmentTitle?: string;
}

export type VariableGroup = "Source" | "Clip" | "Times" | "Options" | "Date and time" | "Misc";

export interface VariableInfo {
  name: string;
  group: VariableGroup;
  description: string;
}

export const TEMPLATE_VARIABLES: ReadonlyArray<VariableInfo> = [
  { name: "source", group: "Source", description: "Source file name without extension" },
  { name: "sourceExt", group: "Source", description: "Source file extension" },
  { name: "sourceFolder", group: "Source", description: "Name of the source file's folder" },
  { name: "title", group: "Source", description: "Cove title (file name if the video has none)" },
  { name: "name", group: "Source", description: "File name or Cove title, per the Name from setting" },
  { name: "clip", group: "Clip", description: "Clip name (empty if none)" },
  { name: "n", group: "Clip", description: "Clip number (1, 2, ...)" },
  { name: "nn", group: "Clip", description: "Clip number, 2 digits" },
  { name: "nnn", group: "Clip", description: "Clip number, 3 digits" },
  { name: "segment-title", group: "Clip", description: "Segment title (a blank one also drops the _ or - before it)" },
  { name: "total", group: "Clip", description: "Number of clips in the job" },
  { name: "in", group: "Times", description: "In point, like 00h01m05s" },
  { name: "out", group: "Times", description: "Out point, like 00h02m10s" },
  { name: "inSec", group: "Times", description: "In point in whole seconds" },
  { name: "outSec", group: "Times", description: "Out point in whole seconds" },
  { name: "duration", group: "Times", description: "Clip length, like 1m05s" },
  { name: "mode", group: "Options", description: "lossless or reencode" },
  { name: "codec", group: "Options", description: "x264, x265, x265gpu, av1 or lossless" },
  { name: "res", group: "Options", description: "480p, 720p... or source" },
  { name: "y", group: "Date and time", description: "Year, 2026" },
  { name: "yy", group: "Date and time", description: "Year, 26" },
  { name: "M", group: "Date and time", description: "Month, 1-12" },
  { name: "MM", group: "Date and time", description: "Month, 01-12" },
  { name: "MMM", group: "Date and time", description: "Month, Jan" },
  { name: "MMMM", group: "Date and time", description: "Month, January" },
  { name: "d", group: "Date and time", description: "Day, 1-31" },
  { name: "dd", group: "Date and time", description: "Day, 01-31" },
  { name: "H", group: "Date and time", description: "Hour, 0-23" },
  { name: "HH", group: "Date and time", description: "Hour, 00-23" },
  { name: "m", group: "Date and time", description: "Minute, 0-59" },
  { name: "mm", group: "Date and time", description: "Minute, 00-59" },
  { name: "s", group: "Date and time", description: "Second, 0-59" },
  { name: "ss", group: "Date and time", description: "Second, 00-59" },
  { name: "date", group: "Date and time", description: "Date, like 2026-12-06" },
  { name: "time", group: "Date and time", description: "Time, like 14-30-05" },
  { name: "ext", group: "Misc", description: "Output extension" },
  { name: "preset", group: "Misc", description: "Active preset name" },
  { name: "jobId", group: "Misc", description: "Short job id" },
];

const KNOWN = new Set(TEMPLATE_VARIABLES.map((v) => v.name));
export function isKnownVariable(name: string): boolean {
  return KNOWN.has(name);
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const pad = (n: number, width: number) => String(Math.max(0, Math.trunc(n))).padStart(width, "0");

/** Whole seconds, rounded down (same rule as formatTimeForFilename). */
function wholeSeconds(seconds: number): number {
  return Number.isFinite(seconds) && seconds > 0 ? Math.floor(toMs(seconds) / 1000) : 0;
}

/** `5s`, `1m05s`, `1h02m05s`. */
export function formatDurationForFilename(seconds: number): string {
  const total = Number.isFinite(seconds) && seconds > 0 ? Math.floor(toMs(seconds) / 1000) : 0;
  const s = total % 60;
  const m = Math.floor(total / 60) % 60;
  const h = Math.floor(total / 3600);
  if (h > 0) return `${h}h${pad(m, 2)}m${pad(s, 2)}s`;
  if (m > 0) return `${m}m${pad(s, 2)}s`;
  return `${s}s`;
}

/** The Cove title, or the source file name when the video has no usable title. */
function titleOrSource(ctx: TemplateContext): string {
  return sanitizeValue(ctx.title ?? "") === "" ? ctx.source : ctx.title;
}

/** Raw (unsanitized) value of a variable, or undefined when the name is unknown. */
export function variableValue(name: string, ctx: TemplateContext): string | undefined {
  const d = ctx.date;
  const lossless = ctx.mode === "lossless";
  const month = MONTHS[d.month - 1] ?? "";
  switch (name) {
    case "source": return ctx.source;
    case "sourceExt": return ctx.sourceExt;
    case "sourceFolder": return ctx.sourceFolder;
    case "title": return titleOrSource(ctx);
    case "name": return ctx.nameBase === "title" ? titleOrSource(ctx) : ctx.source;
    case "clip": return ctx.clip;
    case "segment-title": return ctx.segmentTitle ?? "";
    case "n": return pad(ctx.index, 1);
    case "nn": return pad(ctx.index, 2);
    case "nnn": return pad(ctx.index, 3);
    case "total": return pad(ctx.total, 1);
    case "in": return formatTimeForFilename(ctx.inSec);
    case "out": return formatTimeForFilename(ctx.outSec);
    case "inSec": return String(wholeSeconds(ctx.inSec));
    case "outSec": return String(wholeSeconds(ctx.outSec));
    case "duration": return formatDurationForFilename(ctx.outSec - ctx.inSec);
    case "mode": return lossless ? "lossless" : "reencode";
    case "codec": return lossless ? "lossless" : ctx.codec;
    case "res": return lossless ? "source" : ctx.resolution;
    case "y": return String(d.year);
    case "yy": return pad(d.year % 100, 2);
    case "M": return pad(d.month, 1);
    case "MM": return pad(d.month, 2);
    case "MMM": return month.slice(0, 3);
    case "MMMM": return month;
    case "d": return pad(d.day, 1);
    case "dd": return pad(d.day, 2);
    case "H": return pad(d.hour, 1);
    case "HH": return pad(d.hour, 2);
    case "m": return pad(d.minute, 1);
    case "mm": return pad(d.minute, 2);
    case "s": return pad(d.second, 1);
    case "ss": return pad(d.second, 2);
    case "date": return `${d.year}-${pad(d.month, 2)}-${pad(d.day, 2)}`;
    case "time": return `${pad(d.hour, 2)}-${pad(d.minute, 2)}-${pad(d.second, 2)}`;
    case "ext": return ctx.ext;
    case "preset": return ctx.preset;
    case "jobId": return ctx.jobId;
    default: return undefined;
  }
}
