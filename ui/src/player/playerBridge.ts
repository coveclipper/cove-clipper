/**
 * Player bridge: a tiny store shared by the invisible player-overlay slot (which receives
 * Cove's MediaPlayerExtensionContext) and the Clipper tab (which only gets the video id).
 * Both live in the same bundle, so module state is shared. No React here: keep it pure.
 */

/** Only the main video player feeds Clipper; quick-view and compilation players are ignored. */
export const BRIDGE_SURFACE = "detail";

/** Subset of Cove's MediaPlayerExtensionContext that Clipper uses (see ui/src/components/MediaPlayerExtension.ts in Cove). */
export interface PlayerContextLike {
  hostId: number;
  surface: string;
  currentTime: number;
  duration: number;
  playing: boolean;
  seek?: (seconds: number) => void;
}

/** Source file info from GET /api/ext/<id>/videos/{videoId}/source (camelCase JSON). */
export interface VideoSource {
  videoId: number;
  fileId: number;
  path: string;
  fileName: string;
  /** Cove's title for the video, or null. */
  title: string | null;
  container: string;
  duration: number;
  frameRate: number;
  width: number;
  height: number;
  inArchive: boolean;
  exists: boolean;
}

export interface PlayerSnapshot {
  /** Video id of the connected player, or null when no player is connected. */
  videoId: number | null;
  currentTime: number;
  duration: number;
  playing: boolean;
  seek: ((seconds: number) => void) | null;
}

export const EMPTY_SNAPSHOT: PlayerSnapshot = Object.freeze({
  videoId: null,
  currentTime: 0,
  duration: 0,
  playing: false,
  seek: null,
});

const finiteOrZero = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);

let snapshot: PlayerSnapshot = EMPTY_SNAPSHOT;
const listeners = new Set<() => void>();
const videoListeners = new Set<(videoId: number | null) => void>();
const sources = new Map<number, VideoSource>();

function setSnapshot(next: PlayerSnapshot) {
  const prev = snapshot;
  if (
    prev.videoId === next.videoId &&
    prev.currentTime === next.currentTime &&
    prev.duration === next.duration &&
    prev.playing === next.playing &&
    prev.seek === next.seek
  ) {
    return;
  }
  snapshot = next;
  for (const l of [...listeners]) l();
  if (prev.videoId !== next.videoId) {
    for (const l of [...videoListeners]) l(next.videoId);
  }
}

/** Called by the overlay slot whenever the player context changes. */
export function publish(ctx: PlayerContextLike): void {
  if (ctx.surface !== BRIDGE_SURFACE || !Number.isInteger(ctx.hostId) || ctx.hostId <= 0) return;
  setSnapshot({
    videoId: ctx.hostId,
    currentTime: finiteOrZero(ctx.currentTime),
    duration: finiteOrZero(ctx.duration),
    playing: !!ctx.playing,
    seek: typeof ctx.seek === "function" ? ctx.seek : null,
  });
}

/** Called when the overlay slot unmounts. Ignored if another video's player already took over. */
export function release(videoId: number): void {
  if (snapshot.videoId === videoId) setSnapshot(EMPTY_SNAPSHOT);
}

/** Immutable snapshot (stable identity until something changes; safe for useSyncExternalStore). */
export function getSnapshot(): PlayerSnapshot {
  return snapshot;
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Live player time in seconds (0 when no player is connected). */
export function getCurrentTime(): number {
  return snapshot.currentTime;
}

/** Player duration in seconds; falls back to the scanned file duration while metadata loads. */
export function getDuration(): number {
  if (snapshot.duration > 0) return snapshot.duration;
  const id = snapshot.videoId;
  return id !== null ? finiteOrZero(sources.get(id)?.duration ?? 0) : 0;
}

/** Server path of the connected video's source file, or null if unknown or no player. */
export function getSourcePath(): string | null {
  const id = snapshot.videoId;
  return id !== null ? (sources.get(id)?.path ?? null) : null;
}

/** Calls back with the new video id (or null) whenever the connected video changes. */
export function onVideoChange(cb: (videoId: number | null) => void): () => void {
  videoListeners.add(cb);
  return () => videoListeners.delete(cb);
}

/** Stores fetched source info so getSourcePath()/getDuration() can use it. */
export function setSource(source: VideoSource): void {
  sources.set(source.videoId, source);
  for (const l of [...listeners]) l();
}

export function getSource(videoId: number): VideoSource | null {
  return sources.get(videoId) ?? null;
}

/** Test helper: reset all module state. */
export function _resetForTests(): void {
  snapshot = EMPTY_SNAPSHOT;
  listeners.clear();
  videoListeners.clear();
  sources.clear();
}
