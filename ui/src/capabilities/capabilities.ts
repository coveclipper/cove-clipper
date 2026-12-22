/**
 * What this machine's ffmpeg can encode (GET /api/ext/com.coveclipper.clipper/capabilities).
 * Pure types and helpers; the fetch lives in capabilitiesApi.ts.
 */

export type CodecKey = "x264" | "x265" | "x265gpu" | "av1";

export interface CodecAvailability {
  available: boolean;
  /** ffmpeg encoder behind the choice (e.g. "hevc_nvenc"), or null when unavailable. */
  encoder: string | null;
  /** Why it is unavailable (shown as a tooltip). */
  reason: string | null;
}

/** Response shape; the server uses "x265Gpu" while option values use "x265gpu". */
export interface Capabilities {
  ffmpegFound: boolean;
  ffmpegPath: string | null;
  version: string | null;
  x264: CodecAvailability;
  x265: CodecAvailability;
  x265Gpu: CodecAvailability;
  av1: CodecAvailability;
  /** Set when ffmpeg is missing or broken. */
  problem: string | null;
}

export function codecAvailability(caps: Capabilities, codec: CodecKey): CodecAvailability {
  switch (codec) {
    case "x264": return caps.x264;
    case "x265": return caps.x265;
    case "x265gpu": return caps.x265Gpu;
    case "av1": return caps.av1;
  }
}

/** Tooltip text for a disabled codec option, or null when it can be used. */
export function codecDisabledReason(caps: Capabilities | null, codec: CodecKey): string | null {
  if (!caps) return null; // unknown yet: don't block the user
  const a = codecAvailability(caps, codec);
  return a.available ? null : (a.reason ?? "Not available on this machine.");
}

/** Falls back to x264 when the chosen codec is unavailable (null when even x264 is unavailable). */
export function usableCodec(caps: Capabilities | null, wanted: CodecKey): CodecKey | null {
  if (!caps || codecAvailability(caps, wanted).available) return wanted;
  return caps.x264.available ? "x264" : null;
}
