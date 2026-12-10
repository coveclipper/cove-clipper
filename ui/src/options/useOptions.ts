import { useEffect, useState, useSyncExternalStore } from "@cove/runtime/react";
import type { Capabilities } from "../capabilities/capabilities.ts";
import { loadCapabilities } from "../capabilities/capabilitiesApi.ts";
import type { ExportOptions } from "./options.ts";
import type { CustomStyle } from "../template/styles.ts";
import { getOptions, subscribeOptions } from "./optionsStore.ts";
import { getStyles, subscribeStyles } from "./stylesStore.ts";

/** The shared options object (the user's raw choices). */
export function useOptions(): ExportOptions {
  return useSyncExternalStore(subscribeOptions, getOptions, getOptions);
}

/** The saved custom styles (see Settings → Extensions → Clipper). */
export function useStyles(): readonly CustomStyle[] {
  return useSyncExternalStore(subscribeStyles, getStyles, getStyles);
}

export type CapabilitiesState =
  | { status: "loading"; caps: null }
  | { status: "ready"; caps: Capabilities }
  | { status: "error"; caps: null; message: string };

/** ffmpeg capabilities, fetched once per page load (cached in capabilitiesApi). */
export function useCapabilities(): CapabilitiesState {
  const [state, setState] = useState<CapabilitiesState>({ status: "loading", caps: null });
  useEffect(() => {
    let alive = true;
    loadCapabilities().then(
      (caps) => alive && setState({ status: "ready", caps }),
      (err: unknown) =>
        alive && setState({ status: "error", caps: null, message: err instanceof Error ? err.message : String(err) }),
    );
    return () => {
      alive = false;
    };
  }, []);
  return state;
}
