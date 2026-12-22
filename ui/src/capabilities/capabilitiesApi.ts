import { extensionFetch } from "@cove/runtime/api";
import type { Capabilities } from "./capabilities.ts";

const API_BASE = "/api/ext/com.coveclipper.clipper";

let cached: Promise<Capabilities> | null = null;

/** Fetches capabilities once per page load; pass refresh to re-run server-side detection. */
export function loadCapabilities(refresh = false): Promise<Capabilities> {
  if (!cached || refresh) {
    const p = (async () => {
      const res = await extensionFetch(`${API_BASE}/capabilities${refresh ? "?refresh=true" : ""}`);
      if (!res.ok) throw new Error(`Could not check ffmpeg capabilities (HTTP ${res.status}).`);
      return (await res.json()) as Capabilities;
    })();
    p.catch(() => {
      if (cached === p) cached = null; // retry on next call
    });
    cached = p;
  }
  return cached;
}
