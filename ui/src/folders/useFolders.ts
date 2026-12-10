import { useCallback, useEffect, useState, useSyncExternalStore } from "@cove/runtime/react";
import { checkFolder, getDefaultFolder } from "./folderApi.ts";
import type { FolderCheckState } from "./folders.ts";
import { getRecentFolders, subscribeRecentFolders } from "./recentFolders.ts";

export type DefaultFolderState = { status: "loading"; path: "" } | { status: "ready"; path: string } | { status: "error"; path: ""; message: string };

/** The server's default output folder (`<Videos>/Clipper`). */
export function useDefaultFolder(): DefaultFolderState {
  const [state, setState] = useState<DefaultFolderState>({ status: "loading", path: "" });
  useEffect(() => {
    let alive = true;
    getDefaultFolder().then(
      (path) => alive && setState({ status: "ready", path }),
      (err: unknown) => alive && setState({ status: "error", path: "", message: err instanceof Error ? err.message : String(err) }),
    );
    return () => {
      alive = false;
    };
  }, []);
  return state;
}

/** Validates `folder` on the server after a short pause in typing. `refresh()` re-runs the check. */
export function useFolderCheck(folder: string, debounceMs = 350): [FolderCheckState, () => void] {
  const [state, setState] = useState<FolderCheckState>({ status: "idle" });
  const [tick, setTick] = useState(0);
  const refresh = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    const path = folder.trim();
    if (path === "") {
      setState({ status: "idle" });
      return;
    }
    let alive = true;
    setState({ status: "checking" });
    const timer = setTimeout(() => {
      checkFolder(path).then(
        (result) => alive && setState({ status: "ready", result }),
        (err: unknown) => alive && setState({ status: "error", message: err instanceof Error ? err.message : String(err) }),
      );
    }, debounceMs);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [folder, tick, debounceMs]);

  return [state, refresh];
}

export function useRecentFolders(): readonly string[] {
  return useSyncExternalStore(subscribeRecentFolders, getRecentFolders, getRecentFolders);
}
