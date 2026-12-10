import { useCallback, useSyncExternalStore } from "@cove/runtime/react";
import type { ClipListAction, ClipListState } from "./clipList.ts";
import { dispatchClipList, getClipList, subscribeClipLists } from "./clipStore.ts";

/** The clip list for one video and a dispatch bound to it. */
export function useClipList(videoId: number): [ClipListState, (action: ClipListAction) => void] {
  const getSnapshot = useCallback(() => getClipList(videoId), [videoId]);
  const state = useSyncExternalStore(subscribeClipLists, getSnapshot, getSnapshot);
  const dispatch = useCallback((action: ClipListAction) => dispatchClipList(videoId, action), [videoId]);
  return [state, dispatch];
}
