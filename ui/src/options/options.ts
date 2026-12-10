/**
 * Output options for one job (Step 7): mode, codec, resolution.
 * Pure types and helpers; the shared store is in optionsStore.ts. Values match the backend
 * `ExportOptions` JSON (ClipMode / VideoCodec / Resolution) and the template `{{mode}}`, `{{codec}}`, `{{res}}`.
 * Step 9 added the output folder, template and collision policy; Step 13 adds CRF and seeds this from presets.
 */
import { codecDisabledReason, usableCodec, type Capabilities, type CodecKey } from "../capabilities/capabilities.ts";
import { DEFAULT_TEMPLATE } from "../template/presets.ts";
import { DEFAULT_COLLISION_POLICY, type CollisionPolicy } from "../template/resolve.ts";
import type { NameBase } from "../template/variables.ts";

export type ClipMode = "reencode" | "lossless";
export type ResolutionKey = "360p" | "480p" | "720p" | "1080p" | "source";

export interface ExportOptions {
  mode: ClipMode;
  codec: CodecKey;
  resolution: ResolutionKey;
  /** Quality (CRF/CQ); null = the saved default for the codec, else the encoder's own. Ignored by Lossless. */
  crf: number | null;
  /** Output folder on the Cove server; "" means "use the server's default" (`<Videos>/Clipper`). */
  outputFolder: string;
  /** Filename/folder template (see ui/src/template). */
  template: string;
  /** What to do when a file name already exists. */
  collisionPolicy: CollisionPolicy;
  /** What `{{name}}` in a template means: the source file name or Cove's title. */
  nameBase: NameBase;
}

export const DEFAULT_OPTIONS: ExportOptions = {
  mode: "reencode",
  codec: "x264",
  resolution: "480p",
  crf: null,
  outputFolder: "",
  template: DEFAULT_TEMPLATE,
  collisionPolicy: DEFAULT_COLLISION_POLICY,
  nameBase: "source",
};

export const NAME_BASE_CHOICES: ReadonlyArray<{ value: NameBase; label: string }> = [
  { value: "source", label: "Source file name" },
  { value: "title", label: "Cove title" },
];

export function isNameBase(v: unknown): v is NameBase {
  return NAME_BASE_CHOICES.some((c) => c.value === v);
}

export const COLLISION_CHOICES: ReadonlyArray<{ value: CollisionPolicy; label: string }> = [
  { value: "addNumber", label: "Add a number (name (2))" },
  { value: "skip", label: "Skip the clip" },
  { value: "overwrite", label: "Overwrite the file" },
];

export function isCollisionPolicy(v: unknown): v is CollisionPolicy {
  return COLLISION_CHOICES.some((c) => c.value === v);
}

export const MODE_CHOICES: ReadonlyArray<{ value: ClipMode; label: string }> = [
  { value: "reencode", label: "Re-encode" },
  { value: "lossless", label: "Lossless" },
];

export const CODEC_CHOICES: ReadonlyArray<{ value: CodecKey; label: string }> = [
  { value: "x264", label: "x264" },
  { value: "x265", label: "x265 (CPU)" },
  { value: "x265gpu", label: "x265 (GPU)" },
  { value: "av1", label: "AV1 (CPU)" },
];

export const RESOLUTION_CHOICES: ReadonlyArray<{ value: ResolutionKey; label: string }> = [
  { value: "360p", label: "360p" },
  { value: "480p", label: "480p" },
  { value: "720p", label: "720p" },
  { value: "1080p", label: "1080p" },
  { value: "source", label: "No change" },
];

/** Shown next to the Lossless choice (master plan section 2). */
export const LOSSLESS_NOTE =
  "Lossless copies the video without re-encoding, so cuts snap to the nearest preceding keyframe and the clip may start slightly early. Codec and resolution do not apply.";

export function isCodecKey(v: unknown): v is CodecKey {
  return CODEC_CHOICES.some((c) => c.value === v);
}
export function isResolutionKey(v: unknown): v is ResolutionKey {
  return RESOLUTION_CHOICES.some((c) => c.value === v);
}

/** Highest CRF the codec's encoders accept (AV1 goes to 63, the rest to 51); matches the server. */
export function maxCrf(codec: CodecKey): number {
  return codec === "av1" ? 63 : 51;
}

/** A usable CRF value from untrusted input, or undefined when it is not a whole number from 0 to 63. */
function validCrf(v: unknown): number | null | undefined {
  if (v === null) return null;
  return typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 63 ? v : undefined;
}

/** Merges a partial change into the options, ignoring values that are not valid choices. */
export function updateOptions(prev: ExportOptions, patch: Partial<ExportOptions>): ExportOptions {
  const next: ExportOptions = {
    mode: patch.mode === "reencode" || patch.mode === "lossless" ? patch.mode : prev.mode,
    codec: isCodecKey(patch.codec) ? patch.codec : prev.codec,
    resolution: isResolutionKey(patch.resolution) ? patch.resolution : prev.resolution,
    crf: validCrf(patch.crf) === undefined ? prev.crf : (validCrf(patch.crf) as number | null),
    outputFolder: typeof patch.outputFolder === "string" ? patch.outputFolder : prev.outputFolder,
    template: typeof patch.template === "string" ? patch.template : prev.template,
    collisionPolicy: isCollisionPolicy(patch.collisionPolicy) ? patch.collisionPolicy : prev.collisionPolicy,
    nameBase: isNameBase(patch.nameBase) ? patch.nameBase : prev.nameBase,
  };
  const same =
    next.mode === prev.mode &&
    next.codec === prev.codec &&
    next.resolution === prev.resolution &&
    next.crf === prev.crf &&
    next.outputFolder === prev.outputFolder &&
    next.template === prev.template &&
    next.collisionPolicy === prev.collisionPolicy &&
    next.nameBase === prev.nameBase;
  return same ? prev : next;
}

/** True when two option objects hold the same values. */
export function sameOptions(a: ExportOptions, b: ExportOptions): boolean {
  return updateOptions(a, b) === a;
}

/** A complete options object from untrusted data (server JSON): invalid or missing fields keep the built-in default. */
export function normalizeOptions(data: unknown): ExportOptions {
  return updateOptions(DEFAULT_OPTIONS, (typeof data === "object" && data !== null ? data : {}) as Partial<ExportOptions>);
}

/** True when codec and resolution are ignored (stream copy). */
export function isLossless(options: ExportOptions): boolean {
  return options.mode === "lossless";
}

/**
 * The options a job should actually use: when the chosen codec is unavailable on this machine it falls back
 * to x264. Returns null when re-encoding is impossible (even x264 is missing) and the mode is re-encode.
 * The user's own choice stays untouched in the store, so the selection returns if capabilities change.
 */
export function resolveOptions(options: ExportOptions, caps: Capabilities | null): ExportOptions | null {
  if (isLossless(options)) return options;
  const codec = usableCodec(caps, options.codec);
  if (codec === null) return null;
  return codec === options.codec ? options : { ...options, codec };
}

/** Per-codec disabled reasons for the dropdown (null = usable). Lossless disables nothing here; the UI dims instead. */
export function codecReasons(caps: Capabilities | null): Record<CodecKey, string | null> {
  return {
    x264: codecDisabledReason(caps, "x264"),
    x265: codecDisabledReason(caps, "x265"),
    x265gpu: codecDisabledReason(caps, "x265gpu"),
    av1: codecDisabledReason(caps, "av1"),
  };
}
