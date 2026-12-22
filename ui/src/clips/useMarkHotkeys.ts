import { useCallback, useEffect, useMemo, useRef, useState } from "@cove/runtime/react";
import { useKeySequence } from "@cove/runtime/components";
import { NUDGES, nudged } from "./nudge.ts";
import { dispatchClipList, getClipList, markClipPoint, removeLastClip } from "./clipStore.ts";
import type { TimeField } from "./clipList.ts";
import { getSnapshot } from "../player/playerBridge.ts";

/**
 * Action ids as Cove knows them. The manifest declares `clipper.markIn` / `clipper.markOut` (ClipperIds.MarkInAction / MarkOutAction)
 * and Cove namespaces every extension keyboard action id as `extension:<extension id>:<id>` (ExtensionManager.cs). The id passed to
 * `useKeySequence` must be that full id, otherwise Cove finds no definition for it and silently ignores the registration.
 */
const EXTENSION_ID = "com.coveclipper.clipper";
export const MARK_IN_ACTION = `extension:${EXTENSION_ID}:clipper.markIn`;
export const MARK_OUT_ACTION = `extension:${EXTENSION_ID}:clipper.markOut`;

export interface MarkFeedback {
  /** Increases with every mark so the flash can restart. */
  seq: number;
  rowId: string;
  field: TimeField;
  message: string;
}

const FEEDBACK_MS = 2500;

/**
 * Registers the In/Out hotkeys while `enabled` and returns the latest feedback (null after a moment).
 * Cove resolves the keys: it ignores typing in inputs and contenteditable, ignores Ctrl/Alt combinations (a different key
 * sequence), and our "local" surface beats Cove's own `i`/`o` detail-page shortcuts while this tab is mounted.
 * The time is read from the player at the moment of the key press, so it is the live time while playing or after a seek.
 */
export function useMarkHotkeys(videoId: number, enabled: boolean): MarkFeedback | null {
  const [feedback, setFeedback] = useState<MarkFeedback | null>(null);
  const seq = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const show = useCallback((fb: Omit<MarkFeedback, "seq">) => {
    seq.current += 1;
    setFeedback({ ...fb, seq: seq.current });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setFeedback(null), FEEDBACK_MS);
  }, []);

  const mark = useCallback(
    (field: TimeField) => {
      const player = getSnapshot();
      if (player.videoId !== videoId) {
        show({ rowId: "", field, message: "The player is not ready yet. Start the video, then try again." });
        return;
      }
      const result = markClipPoint(videoId, field, player.currentTime);
      if (result) show({ rowId: result.rowId, field, message: result.message });
    },
    [videoId, show],
  );

  // Moves the active clip's In or Out and shows that frame in the player.
  const nudge = useCallback(
    (field: TimeField, delta: number) => {
      const next = nudged(getClipList(videoId), field, delta);
      if (!next) return;
      dispatchClipList(videoId, { type: "setTime", id: next.id, field, seconds: next.seconds });
      const player = getSnapshot();
      if (player.videoId === videoId) player.seek?.(next.seconds);
    },
    [videoId],
  );

  const deleteLast = useCallback(() => {
    const n = removeLastClip(videoId);
    if (n !== null) show({ rowId: "", field: "in", message: `Deleted Clip ${n}` });
  }, [videoId, show]);

  const bindings = useMemo(
    () => [
      { id: MARK_IN_ACTION, keys: "i", surface: "local" as const, action: () => mark("in") },
      { id: MARK_OUT_ACTION, keys: "o", surface: "local" as const, action: () => mark("out") },
      { id: "extension:com.coveclipper.clipper:clipper.deleteLast", keys: "/", surface: "local" as const, action: deleteLast },
      ...NUDGES.map((n) => ({ id: n.id, keys: n.key, surface: "local" as const, action: () => nudge(n.field, n.delta) })),
    ],
    [mark, nudge, deleteLast],
  );
  useKeySequence(bindings, enabled);
  return feedback;
}
