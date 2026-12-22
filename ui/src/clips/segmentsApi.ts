import { extensionFetch } from "@cove/runtime/api";
import { segmentsToClips, type LoadSources } from "./segmentSources.ts";

export async function loadVideoSegments(videoId: number, sources: LoadSources) {
  const res = await extensionFetch(`/api/videos/${videoId}/segments`);
  if (!res.ok) throw new Error(`Could not load segments (HTTP ${res.status}).`);
  return segmentsToClips(await res.json(), sources);
}

export async function saveSegmentsOnly(videoId: number, clips: unknown[]): Promise<string> {
  const res = await extensionFetch(`/api/ext/com.coveclipper.clipper/videos/${videoId}/segments`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ clips }),
  });
  if (!res.ok) throw new Error(res.status === 403 ? "You don't have permission to write segments." : `Could not save segments (HTTP ${res.status}).`);
  const r = await res.json();
  return `${r.created} segment(s) saved, ${r.skipped} already there.`;
}

export async function tagExistingVideos(): Promise<string> {
  const res = await extensionFetch("/api/ext/com.coveclipper.clipper/tag-videos", { method: "POST" });
  if (!res.ok) throw new Error(res.status === 403 ? "You don't have permission to tag videos." : `Could not tag videos (HTTP ${res.status}).`);
  const r = await res.json();
  return `${r.tagged} video(s) tagged, ${r.alreadyTagged} already had the tag${r.missing ? `, ${r.missing} could not be found` : ""}.`;
}
