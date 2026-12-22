import { extensionFetch } from "@cove/runtime/api";
import { buildSettingsBody, parseSettings, type LoadedSettings } from "./parseSettings.ts";

const API_BASE = "/api/ext/com.coveclipper.clipper";

export type { LoadedSettings };

/** The saved settings: presets, defaults, styles (Settings → Extensions → Clipper). Always complete and valid. */
export async function loadSettings(): Promise<LoadedSettings> {
  const res = await extensionFetch(`${API_BASE}/settings`);
  if (!res.ok) {
    throw new Error(
      res.status === 401 || res.status === 403
        ? "You don't have permission to read Clipper's saved defaults."
        : `Could not load Clipper's saved defaults (HTTP ${res.status}).`,
    );
  }
  return parseSettings(await res.json());
}

export type SaveSettingsResult = ({ ok: true } & LoadedSettings) | { ok: false; errors: string[] };

/** Saves the defaults. The server validates them again and answers 400 with a list of problems. */
export async function saveSettings(settings: Pick<LoadedSettings, "global" | "styles" | "presets" | "defaultPresetId">): Promise<SaveSettingsResult> {
  const res = await extensionFetch(`${API_BASE}/settings`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(buildSettingsBody(settings)),
  });
  if (res.ok) return { ok: true, ...parseSettings(await res.json()) };
  if (res.status === 400) {
    try {
      const body = (await res.json()) as { errors?: unknown };
      if (Array.isArray(body.errors) && body.errors.length > 0) return { ok: false, errors: body.errors.map(String) };
    } catch {
      /* fall through to the generic message */
    }
    return { ok: false, errors: ["The server rejected these settings."] };
  }
  if (res.status === 401 || res.status === 403) {
    return { ok: false, errors: ["You don't have permission to change extension settings."] };
  }
  return { ok: false, errors: [`Could not save (HTTP ${res.status}).`] };
}
