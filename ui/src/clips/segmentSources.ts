import type { LoadedClip } from "./clipList.ts";
import type { GlobalSettings } from "../presets/presets.ts";

export type LoadSources = Pick<GlobalSettings, "loadFromClipper" | "loadFromUser" | "loadFromOtherExtensions" | "loadFromOther">;

/** Which "load from" switch a segment's provider falls under. */
export function sourceGroup(sourceKey: unknown): keyof LoadSources {
  // 0.7.1 and older wrote segments under the old extension id; they are still Clipper's own.
  if (sourceKey === "ext:com.coveclipper.clipper" || sourceKey === "ext:community.clipper") return "loadFromClipper";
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
