import { extensionFetch } from "@cove/runtime/api";
import { setSource, type VideoSource } from "./playerBridge";

export const API_BASE = "/api/ext/com.coveclipper.clipper";

const inflight = new Map<number, Promise<VideoSource>>();

/** Fetches (once per video) the source file Clipper will cut from, and caches it in the bridge. */
export function loadSource(videoId: number): Promise<VideoSource> {
  let p = inflight.get(videoId);
  if (!p) {
    p = (async () => {
      const res = await extensionFetch(`${API_BASE}/videos/${videoId}/source`);
      if (!res.ok) {
        let message = `Could not load the source file (HTTP ${res.status}).`;
        try {
          const body = (await res.json()) as { error?: string };
          if (body?.error) message = body.error;
        } catch {
          /* non-JSON error body */
        }
        throw new Error(message);
      }
      const source = (await res.json()) as VideoSource;
      setSource(source);
      return source;
    })();
    // Let a failed lookup be retried on the next call.
    p.catch(() => inflight.delete(videoId));
    inflight.set(videoId, p);
  }
  return p;
}
