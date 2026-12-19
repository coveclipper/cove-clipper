/**
 * Clip lists, one per video id, shared by everything in the bundle (the tab and the hotkeys).
 * Drafts are saved to localStorage (see drafts.ts, debounced) and restored on first access,
 * so a reload keeps them.
 */
import { clipListReducer, createClipList, type ClipListAction, type ClipListState, type TimeField } from "./clipList.ts";
import type { ClipRow } from "./clipList.ts";
import { browserStorage, loadDraft, saveDraft, type DraftStorage } from "./drafts.ts";
import { markPoint, type MarkResult } from "./hotkeys.ts";

const lists = new Map<number, ClipListState>();
const listeners = new Set<() => void>();

const SAVE_DELAY_MS = 300;
let storage: DraftStorage | null | undefined; // undefined = not looked up yet
const dirty = new Set<number>();
let timer: ReturnType<typeof setTimeout> | null = null;

const currentStorage = (): DraftStorage | null => (storage === undefined ? (storage = browserStorage()) : storage);

/** Writes every changed list now (also runs when the page is hidden, so nothing is lost on close). */
export function flushDrafts(): void {
  if (timer !== null) { clearTimeout(timer); timer = null; }
  const ids = [...dirty];
  dirty.clear();
  for (const id of ids) {
    const state = lists.get(id);
    if (state) saveDraft(currentStorage(), id, state);
  }
}

function scheduleSave(videoId: number): void {
  dirty.add(videoId);
  if (timer === null) timer = setTimeout(flushDrafts, SAVE_DELAY_MS);
}

if (typeof addEventListener === "function") {
  addEventListener("pagehide", flushDrafts);
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && flushDrafts());
}

/** Current list for a video, created on first access (stable identity until it changes). */
export function getClipList(videoId: number): ClipListState {
  let state = lists.get(videoId);
  if (!state) {
    state = loadDraft(currentStorage(), videoId) ?? createClipList();
    lists.set(videoId, state);
  }
  return state;
}

export function dispatchClipList(videoId: number, action: ClipListAction): void {
  const prev = getClipList(videoId);
  const next = clipListReducer(prev, action);
  if (next === prev) return;
  lists.set(videoId, next);
  scheduleSave(videoId);
  for (const l of [...listeners]) l();
}

/** Hotkey entry point: marks In/Out at `seconds` on the video's list (see `markPoint`). Null when nothing changed. */
export function markClipPoint(videoId: number, field: TimeField, seconds: number): MarkResult | null {
  const result = markPoint(getClipList(videoId), field, seconds);
  if (!result) return null;
  lists.set(videoId, result.state);
  scheduleSave(videoId);
  for (const l of [...listeners]) l();
  return result;
}

const removals = new Map<number, { before: ClipRow[]; after: ClipRow[] }>();

/** Removes the last row (hotkey). Returns its 1-based number, or null when the list is a single blank row. */
export function removeLastClip(videoId: number): number | null {
  const before = getClipList(videoId).rows;
  const last = before[before.length - 1];
  if (before.length === 1 && last.in === null && last.out === null && !last.name && !last.segmentTitle) return null;
  removals.set(videoId, { before, after: [] });
  dispatchClipList(videoId, { type: "remove", id: last.id });
  removals.set(videoId, { before, after: getClipList(videoId).rows });
  return before.length;
}

/** The rows from before the last hotkey removal, while nothing has changed since. */
export function removalUndo(videoId: number): ClipRow[] | null {
  const r = removals.get(videoId);
  return r && r.after === getClipList(videoId).rows ? r.before : null;
}

export function subscribeClipLists(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Test helper. */
export function _resetClipListsForTests(testStorage: DraftStorage | null = null): void {
  if (timer !== null) { clearTimeout(timer); timer = null; }
  dirty.clear();
  storage = testStorage;
  lists.clear();
  listeners.clear();
}
