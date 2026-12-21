/**
 * Presets (Step 13): named bundles of mode, codec, resolution, quality, save folder and file name template.
 * Pure helpers; the shared state is in presetsStore.ts. Collision policy and "name from" are not part of a preset:
 * they are global settings that every preset uses.
 */
import {
  isCodecKey,
  isCollisionPolicy,
  isNameBase,
  isResolutionKey,
  type ExportOptions,
} from "../options/options.ts";
import type { CodecKey } from "../capabilities/capabilities.ts";
import type { CollisionPolicy } from "../template/resolve.ts";
import type { NameBase } from "../template/variables.ts";
import { DEFAULT_TEMPLATE } from "../template/presets.ts";
import { isSegmentTitleSource, type SegmentTitleSource } from "../clips/segmentTitle.ts";

export const MAX_PRESETS = 50;
export const MAX_PRESET_NAME = 60;
export const MIN_CONCURRENT_JOBS = 1;
export const MAX_CONCURRENT_JOBS = 4;

export interface Preset {
  id: string;
  name: string;
  mode: ExportOptions["mode"];
  codec: CodecKey;
  resolution: ExportOptions["resolution"];
  /** null = the saved default for the codec. */
  crf: number | null;
  /** "" = use the global default folder. */
  outputFolder: string;
  template: string;
}

/** Settings that apply to every preset (and to the whole extension). */
export interface GlobalSettings {
  /** The default output folder ("" = the server default, `<Videos>/Clipper`). */
  outputFolder: string;
  collisionPolicy: CollisionPolicy;
  nameBase: NameBase;
  maxConcurrentJobs: number;
  crfX264: number | null;
  crfX265: number | null;
  crfAv1: number | null;
  /** Full path to an ffmpeg program; "" = automatic. */
  ffmpegPath: string;
  /** Create a Cove segment for every exported clip (off by default). */
  autoSegments: boolean;
  /** Title of a segment whose "Segment title" box is blank. */
  segmentTitleSource: SegmentTitleSource;
  /** Which segments "Load from segments" brings in (at least one is on). */
  loadFromClipper: boolean;
  loadFromUser: boolean;
  loadFromOtherExtensions: boolean;
  loadFromOther: boolean;
  /** Also put a video tag on every video that gets a Clipper segment (off by default). */
  tagVideos: boolean;
  videoTagName: string;
}

export const DEFAULT_VIDEO_TAG = "cove-clipper_video";

export const DEFAULT_GLOBAL: GlobalSettings = {
  outputFolder: "",
  collisionPolicy: "addNumber",
  nameBase: "source",
  maxConcurrentJobs: 1,
  crfX264: null,
  crfX265: null,
  crfAv1: null,
  ffmpegPath: "",
  autoSegments: false,
  segmentTitleSource: "none",
  loadFromClipper: true,
  loadFromUser: false,
  loadFromOtherExtensions: false,
  loadFromOther: false,
  tagVideos: false,
  videoTagName: DEFAULT_VIDEO_TAG,
};

/** The three presets a fresh install starts with (ids and names match the server). */
export const BUILT_IN_PRESETS: readonly Preset[] = [
  { id: "builtin-quick", name: "Quick share: x264 480p", mode: "reencode", codec: "x264", resolution: "480p", crf: null, outputFolder: "", template: DEFAULT_TEMPLATE },
  { id: "builtin-archive", name: "Archive: x265 1080p", mode: "reencode", codec: "x265", resolution: "1080p", crf: null, outputFolder: "", template: DEFAULT_TEMPLATE },
  { id: "builtin-lossless", name: "Lossless cut", mode: "lossless", codec: "x264", resolution: "source", crf: null, outputFolder: "", template: DEFAULT_TEMPLATE },
];

/** The encoder's own quality when nothing is set (matches `FfmpegArgs.DefaultQuality`; x265 GPU uses the x265 value). */
export const BUILT_IN_CRF: Readonly<Record<"x264" | "x265" | "av1", number>> = { x264: 23, x265: 28, av1: 35 };

/** The CRF a job uses for a codec when the preset sets none: the saved default for that codec, else the built-in one. */
export function defaultCrfFor(codec: CodecKey, global: GlobalSettings): number {
  switch (codec) {
    case "x264": return global.crfX264 ?? BUILT_IN_CRF.x264;
    case "x265":
    case "x265gpu": return global.crfX265 ?? BUILT_IN_CRF.x265;
    case "av1": return global.crfAv1 ?? BUILT_IN_CRF.av1;
  }
}

/** The preset list and default after "Reset to defaults": the built-ins only, Quick share is the default. */
export function resetPresets(): { presets: Preset[]; defaultPresetId: string } {
  return { presets: BUILT_IN_PRESETS.map((p) => ({ ...p })), defaultPresetId: BUILT_IN_PRESETS[0].id };
}

const str = (v: unknown, fallback = ""): string => (typeof v === "string" ? v : fallback);
const crfOrNull = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 63 ? v : null);

/** A preset from untrusted data (server JSON), or null when it has no id or no name. */
export function normalizePreset(raw: unknown): Preset | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const id = str(r.id).trim();
  const name = str(r.name).trim();
  if (id === "" || name === "") return null;
  return {
    id,
    name,
    mode: r.mode === "lossless" ? "lossless" : "reencode",
    codec: isCodecKey(r.codec) ? r.codec : "x264",
    resolution: isResolutionKey(r.resolution) ? r.resolution : "480p",
    crf: crfOrNull(r.crf),
    outputFolder: str(r.outputFolder).trim(),
    template: str(r.template, DEFAULT_TEMPLATE),
  };
}

/** The usable presets in a server list. Never empty: falls back to the built-ins. */
export function normalizePresets(raw: unknown): Preset[] {
  const list = Array.isArray(raw) ? raw.map(normalizePreset).filter((p): p is Preset => p !== null) : [];
  const seen = new Set<string>();
  const unique = list.filter((p) => !seen.has(p.id) && (seen.add(p.id), true));
  return unique.length > 0 ? unique : BUILT_IN_PRESETS.map((p) => ({ ...p }));
}

/** The id to use as the default: the saved one when it exists, else the first preset. */
export function pickDefaultId(presets: readonly Preset[], saved: unknown): string {
  return typeof saved === "string" && presets.some((p) => p.id === saved) ? saved : presets[0].id;
}

export function normalizeGlobal(raw: unknown): GlobalSettings {
  const r = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const jobs = r.maxConcurrentJobs;
  return {
    outputFolder: str(r.outputFolder).trim(),
    collisionPolicy: isCollisionPolicy(r.collisionPolicy) ? r.collisionPolicy : DEFAULT_GLOBAL.collisionPolicy,
    nameBase: isNameBase(r.nameBase) ? r.nameBase : DEFAULT_GLOBAL.nameBase,
    maxConcurrentJobs:
      typeof jobs === "number" && Number.isInteger(jobs) && jobs >= MIN_CONCURRENT_JOBS && jobs <= MAX_CONCURRENT_JOBS ? jobs : 1,
    crfX264: crfOrNull(r.crfX264),
    crfX265: crfOrNull(r.crfX265),
    crfAv1: crfOrNull(r.crfAv1),
    ffmpegPath: str(r.ffmpegPath).trim(),
    autoSegments: r.autoSegments === true,
    segmentTitleSource: isSegmentTitleSource(r.segmentTitleSource) ? r.segmentTitleSource : "none",
    ...loadSources(r),
    tagVideos: r.tagVideos === true,
    videoTagName: str(r.videoTagName).trim().slice(0, 100) || DEFAULT_VIDEO_TAG,
  };
}

/** The options a preset gives the video tab: its own values plus the global collision policy / name base; an empty folder means the global one. */
export function presetToOptions(preset: Preset, global: GlobalSettings): ExportOptions {
  return {
    mode: preset.mode,
    codec: preset.codec,
    resolution: preset.resolution,
    crf: preset.crf,
    outputFolder: preset.outputFolder.trim() !== "" ? preset.outputFolder.trim() : global.outputFolder,
    template: preset.template,
    collisionPolicy: global.collisionPolicy,
    nameBase: global.nameBase,
  };
}

/** True when the tab's options differ from the preset in a field the preset owns (collision policy / name base are global, so they never count). */
export function presetDiffers(options: ExportOptions, preset: Preset, global: GlobalSettings): boolean {
  const base = presetToOptions(preset, global);
  return (
    options.mode !== base.mode ||
    options.codec !== base.codec ||
    options.resolution !== base.resolution ||
    options.crf !== base.crf ||
    options.outputFolder.trim() !== base.outputFolder ||
    options.template !== base.template
  );
}

/** The preset with the tab's current values written in (what "Save changes to preset" stores). A folder equal to the global one stays "" (follows the global). */
export function presetWithOptions(preset: Preset, options: ExportOptions, global: GlobalSettings): Preset {
  const folder = options.outputFolder.trim();
  return {
    ...preset,
    mode: options.mode,
    codec: options.codec,
    resolution: options.resolution,
    crf: options.crf,
    outputFolder: folder === global.outputFolder ? "" : folder,
    template: options.template,
  };
}

/** Splits an editor patch into the part a preset owns and the part that is global. */
export function splitPatch(patch: Partial<ExportOptions>): { preset: Partial<ExportOptions>; global: Partial<ExportOptions> } {
  const { collisionPolicy, nameBase, ...rest } = patch;
  const global: Partial<ExportOptions> = {};
  if (collisionPolicy !== undefined) global.collisionPolicy = collisionPolicy;
  if (nameBase !== undefined) global.nameBase = nameBase;
  return { preset: rest, global };
}

export function newPresetId(presets: readonly Preset[]): string {
  const taken = new Set(presets.map((p) => p.id));
  for (let n = presets.length + 1; ; n++) if (!taken.has(`preset-${n}`)) return `preset-${n}`;
}

/** `base`, or `base (2)`, `base (3)` … so no two presets share a name (case-insensitive). */
export function uniqueName(base: string, presets: readonly Preset[]): string {
  const taken = new Set(presets.map((p) => p.name.trim().toLowerCase()));
  const root = base.trim().slice(0, MAX_PRESET_NAME - 4) || "Preset";
  if (!taken.has(root.toLowerCase())) return root;
  for (let n = 2; ; n++) {
    const candidate = `${root} (${n})`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
}

/** A new preset with the built-in defaults, appended to the list. */
export function addPreset(presets: readonly Preset[]): { presets: Preset[]; added: Preset } {
  const added: Preset = { ...BUILT_IN_PRESETS[0], id: newPresetId(presets), name: uniqueName("New preset", presets) };
  return { presets: [...presets, added], added };
}

/** A copy of a preset ("Name copy"), inserted right after it. */
export function duplicatePreset(presets: readonly Preset[], id: string): { presets: Preset[]; added: Preset } | null {
  const index = presets.findIndex((p) => p.id === id);
  if (index < 0) return null;
  const source = presets[index];
  const added: Preset = { ...source, id: newPresetId(presets), name: uniqueName(`${source.name} copy`, presets) };
  const next = [...presets];
  next.splice(index + 1, 0, added);
  return { presets: next, added };
}

/** Removes a preset. The last one cannot be removed; when the default goes, the first remaining preset becomes the default. */
export function removePreset(
  presets: readonly Preset[],
  id: string,
  defaultId: string,
): { presets: Preset[]; defaultId: string } | null {
  if (presets.length <= 1 || !presets.some((p) => p.id === id)) return null;
  const next = presets.filter((p) => p.id !== id);
  return { presets: next, defaultId: defaultId === id ? next[0].id : defaultId };
}

export function replacePreset(presets: readonly Preset[], updated: Preset): Preset[] {
  return presets.map((p) => (p.id === updated.id ? updated : p));
}

/** A message when the name cannot be used, else null. */
export function presetNameProblem(name: string, presets: readonly Preset[], id: string): string | null {
  const trimmed = name.trim();
  if (trimmed === "") return "Give the preset a name.";
  if (trimmed.length > MAX_PRESET_NAME) return `The name can have at most ${MAX_PRESET_NAME} characters.`;
  if (presets.some((p) => p.id !== id && p.name.trim().toLowerCase() === trimmed.toLowerCase())) return "Another preset already has this name.";
  return null;
}

/** Reads the four "load from" switches; if none is on (damaged data), falls back to Clipper only. */
function loadSources(r: Record<string, unknown>) {
  const s = {
    loadFromClipper: r.loadFromClipper !== false,
    loadFromUser: r.loadFromUser === true,
    loadFromOtherExtensions: r.loadFromOtherExtensions === true,
    loadFromOther: r.loadFromOther === true,
  };
  return Object.values(s).some(Boolean) ? s : { ...s, loadFromClipper: true };
}
