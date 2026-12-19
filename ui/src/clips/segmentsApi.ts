import { extensionFetch } from "@cove/runtime/api";
import type { LoadedClip } from "./clipList.ts";

/** Segments with a length, in time order, as clip rows. Identical times are listed once (a titled one wins). */
export function segmentsToClips(json: unknown): LoadedClip[] {
  const found = new Map<string, LoadedClip>();
  for (const s of Array.isArray(json) ? json : []) {
    const start = s?.startSec, end = s?.endSec;
    if (typeof start !== "number" || typeof end !== "number" || !(end > start)) continue;
    const title = typeof s.title === "string" ? s.title.slice(0, 200) : "";
    if (!found.get(`${start}:${end}`)?.segmentTitle) found.set(`${start}:${end}`, { name: "", segmentTitle: title, in: start, out: end });
  }
  return [...found.values()].sort((a, b) => a.in - b.in || a.out - b.out);
}

export async function loadVideoSegments(videoId: number): Promise<LoadedClip[]> {
  const res = await extensionFetch(`/api/videos/${videoId}/segments`);
  if (!res.ok) throw new Error(`Could not load segments (HTTP ${res.status}).`);
  return segmentsToClips(await res.json());
}

export async function saveSegmentsOnly(videoId: number, clips: unknown[]): Promise<string> {
  const res = await extensionFetch(`/api/ext/community.clipper/videos/${videoId}/segments`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ clips }),
  });
  if (!res.ok) throw new Error(res.status === 403 ? "You don't have permission to write segments." : `Could not save segments (HTTP ${res.status}).`);
  const r = await res.json();
  return `${r.created} segment(s) saved, ${r.skipped} already there.`;
}
