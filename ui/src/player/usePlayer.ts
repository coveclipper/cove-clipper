import { useEffect, useState, useSyncExternalStore } from "@cove/runtime/react";
import { getSnapshot, getSource, subscribe, type PlayerSnapshot, type VideoSource } from "./playerBridge";
import { loadSource } from "./sourceApi";

/** Live player snapshot for the Clipper tab. */
export function usePlayerSnapshot(): PlayerSnapshot {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export type SourceState =
  | { status: "loading" }
  | { status: "ready"; source: VideoSource }
  | { status: "error"; message: string };

/** Source file info for a video id, fetched once and cached. */
export function useVideoSource(videoId: number | null): SourceState {
  const cached = videoId !== null ? getSource(videoId) : null;
  const [state, setState] = useState<SourceState>(
    cached ? { status: "ready", source: cached } : { status: "loading" },
  );

  useEffect(() => {
    if (videoId === null) return;
    let alive = true;
    const hit = getSource(videoId);
    setState(hit ? { status: "ready", source: hit } : { status: "loading" });
    if (!hit) {
      loadSource(videoId).then(
        (source) => alive && setState({ status: "ready", source }),
        (err: unknown) => alive && setState({ status: "error", message: err instanceof Error ? err.message : String(err) }),
      );
    }
    return () => {
      alive = false;
    };
  }, [videoId]);

  return state;
}
