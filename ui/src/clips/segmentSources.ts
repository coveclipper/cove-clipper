import type { LoadedClip } from "./clipList.ts";
import type { GlobalSettings } from "../presets/presets.ts";

export type LoadSources = Pick<GlobalSettings, "loadFromClipper" | "loadFromUser" | "loadFromOtherExtensions" | "loadFromOther">;

// The current key first, then the ones written by 0.7.2 and older. Matches ClipSegments.cs.
const CLIPPER_KEYS: unknown[] = ["ext:cove-clipper", "ext:com.coveclipper.clipper", "ext:community.clipper"];

/** Which "load from" switch a segment's provider falls under. */
export function sourceGroup(sourceKey: unknown): keyof LoadSources {
  if (CLIPPER_KEYS.includes(sourceKey)) return "loadFromClipper";
  if (sourceKey === "user") return "loadFromUser";
  return typeof sourceKey === "string" && sourceKey.startsWith("ext:") ? "loadFromOtherExtensions" : "loadFromOther";
}

/** Segments with a length from the chosen sources, in time order, as clip rows. Identical times are listed once (a titled one wins). */
export function segmentsToClips(json: unknown, sources: LoadSources): { clips: LoadedClip[]; skipped: number } {
  const found = new Map<string, LoadedClip>();
  let skipped = 0;
  for (const s of Array.isArray(json) ? json : []) {
    const start = s?.startSec, end = s?.endSec;
    if (typeof start !== "number" || typeof end !== "number" || !(end > start)) continue;
    if (!sources[sourceGroup(s.sourceKey)]) { skipped++; continue; }
    const title = typeof s.title === "string" ? s.title.slice(0, 200) : "";
    if (!found.get(`${start}:${end}`)?.segmentTitle) found.set(`${start}:${end}`, { name: "", segmentTitle: title, in: start, out: end });
  }
  return { clips: [...found.values()].sort((a, b) => a.in - b.in || a.out - b.out), skipped };
}
