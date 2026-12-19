/**
 * Live preview of the file names a job would produce (pure). Mirrors what the job will do in Step 10:
 * only valid clip rows are exported, numbered 1..n in order.
 */
import { sortByTime } from "../clips/clipList.ts";
import { templateSegmentTitle, type SegmentTitleSource } from "../clips/segmentTitle.ts";
import { lastSegment, parentFolder } from "../folders/folderPath.ts";
import type { ExportOptions } from "../options/options.ts";
import { renderTemplate, validateTemplate } from "./template.ts";
import { dateParts, type TemplateContext } from "./variables.ts";

export interface PreviewSource {
  fileName: string;
  path: string;
  /** Cove's title for the video, if it has one. */
  title?: string | null;
}

export interface PreviewClip {
  name: string;
  in: number;
  out: number;
  segmentTitle?: string;
}

export interface PreviewItem {
  /** 1-based clip number within the job. */
  index: number;
  clip: string;
  relativePath: string;
  /** Number of an earlier clip that renders to the same file name (compared ignoring case), else null. */
  duplicateOf: number | null;
  /** Names that were shortened to fit the length limit. */
  notes: string[];
}

export interface PreviewResult {
  /** True when no clip rows are ready, so the items are made-up examples. */
  sample: boolean;
  /** Template problems; no items are produced when there are any. */
  errors: string[];
  items: PreviewItem[];
}

/** Stand-ins shown before the user has marked any clips or the video is known. */
export const SAMPLE_SOURCE: PreviewSource = { fileName: "My video.mp4", path: "/videos/Holiday/My video.mp4", title: "Summer Holiday" };
export const SAMPLE_CLIPS: ReadonlyArray<PreviewClip> = [
  { name: "", in: 10, out: 65 },
  { name: "Highlight", in: 120, out: 185.5, segmentTitle: "Best moment" },
];

/** `source` (no extension), `sourceExt` (no dot), `sourceFolder` (parent folder's name) and `title` from the source. */
export function splitSource(source: PreviewSource): { source: string; sourceExt: string; sourceFolder: string; title: string } {
  const dot = source.fileName.lastIndexOf(".");
  const hasExt = dot > 0;
  const parent = parentFolder(source.path);
  return {
    source: hasExt ? source.fileName.slice(0, dot) : source.fileName,
    sourceExt: hasExt ? source.fileName.slice(dot + 1) : "",
    sourceFolder: parent === null ? "" : lastSegment(parent),
    title: source.title ?? "",
  };
}

export interface PreviewInput {
  options: ExportOptions;
  /** Valid clip rows in order; empty uses `SAMPLE_CLIPS`. */
  clips: readonly PreviewClip[];
  /** null uses `SAMPLE_SOURCE`. */
  source: PreviewSource | null;
  now: Date;
  presetName?: string;
  jobId?: string;
  /** The saved default for blank segment titles. */
  segmentTitleSource?: SegmentTitleSource;
}

export function buildPreview(input: PreviewInput): PreviewResult {
  const { options } = input;
  const sample = input.clips.length === 0;
  // The server numbers clips in video order, so the preview does too.
  const clips = sample ? SAMPLE_CLIPS : sortByTime(input.clips);
  const errors = validateTemplate(options.template);
  if (errors.length > 0) return { sample, errors, items: [] };

  const parts = splitSource(input.source ?? SAMPLE_SOURCE);
  const first = new Map<string, number>();
  const items: PreviewItem[] = clips.map((clip, i) => {
    const ctx: TemplateContext = {
      ...parts,
      nameBase: options.nameBase,
      clip: clip.name,
      index: i + 1,
      total: clips.length,
      inSec: clip.in,
      outSec: clip.out,
      mode: options.mode,
      codec: options.codec,
      resolution: options.resolution,
      // Re-encode writes mp4; lossless keeps the source container.
      ext: options.mode === "lossless" ? parts.sourceExt || "mkv" : "mp4",
      preset: input.presetName ?? "Default",
      jobId: input.jobId ?? "a1b2c3",
      date: dateParts(input.now),
      segmentTitle: templateSegmentTitle(clip.segmentTitle ?? "", clip.name, input.segmentTitleSource ?? "none"),
    };
    const { relativePath, notes } = renderTemplate(options.template, ctx);
    const key = relativePath.toLowerCase();
    const earlier = first.get(key);
    if (earlier === undefined) first.set(key, i + 1);
    return { index: i + 1, clip: clip.name, relativePath, duplicateOf: earlier ?? null, notes };
  });
  return { sample, errors: [], items };
}
