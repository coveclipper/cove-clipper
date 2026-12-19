/**
 * Segment titles (pure). One rule everywhere: a title typed under the clip wins; a blank box falls back to the
 * default chosen in settings. The server applies the same rule (JobPlanner), so keep the two in step.
 */
export type SegmentTitleSource = "none" | "filename" | "clipName";

export const SEGMENT_TITLE_CHOICES: ReadonlyArray<{ value: SegmentTitleSource; label: string }> = [
  { value: "none", label: "No title" },
  { value: "filename", label: "Clip filename" },
  { value: "clipName", label: "Clip name" },
];

export function isSegmentTitleSource(v: unknown): v is SegmentTitleSource {
  return SEGMENT_TITLE_CHOICES.some((c) => c.value === v);
}

/** What `{{segment-title}}` stands for. The "filename" default is empty here: a file name cannot contain itself. */
export function templateSegmentTitle(typed: string, clipName: string, source: SegmentTitleSource): string {
  const title = typed.trim();
  return title !== "" ? title : source === "clipName" ? clipName.trim() : "";
}

export function usesSegmentTitle(template: string): boolean {
  return /\{\{\s*(#if\s+)?segment-title\s*\}\}/.test(template);
}

/** Placeholder of the per-clip box: says what a blank box will do. */
export function segmentTitlePlaceholder(autoSegments: boolean, source: SegmentTitleSource): string {
  if (source === "clipName") return "Segment title (blank: clip name)";
  if (source === "filename" && autoSegments) return "Segment title (blank: clip filename)";
  return "Segment title (optional)";
}
