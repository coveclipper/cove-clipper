/** Recently used output folders: pure list helper plus a tiny in-memory store (persistence comes in Steps 13/15). */
import { pathsEqual, trimTrailingSeparators } from "./folderPath.ts";

export const MAX_RECENT_FOLDERS = 5;

/** Puts `folder` first, removing earlier copies of the same folder; capped at `max`. */
export function addRecent(list: readonly string[], folder: string, max: number = MAX_RECENT_FOLDERS): string[] {
  const f = trimTrailingSeparators(folder.trim());
  if (f === "") return [...list];
  return [f, ...list.filter((x) => !pathsEqual(x, f))].slice(0, max);
}

let recent: readonly string[] = [];
const listeners = new Set<() => void>();

export function getRecentFolders(): readonly string[] {
  return recent;
}

export function rememberFolder(folder: string): void {
  const next = addRecent(recent, folder);
  if (next.length === recent.length && next.every((x, i) => x === recent[i])) return;
  recent = next;
  for (const l of [...listeners]) l();
}

/** Forgets every recent folder ("Reset to defaults" on the settings page). */
export function clearRecentFolders(): void {
  if (recent.length === 0) return;
  recent = [];
  for (const l of [...listeners]) l();
}

export function subscribeRecentFolders(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Test helper. */
export function _resetRecentFoldersForTests(): void {
  recent = [];
  listeners.clear();
}
