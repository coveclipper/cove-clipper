/**
 * Export / import of Clipper's presets and settings as a JSON file (an offline backup).
 * Pure functions. An imported file is untrusted: everything goes through the same normalizers as server data, and the
 * server validates again on Save. The ffmpeg path is deliberately NOT exported or imported: it is machine-specific and
 * a file from elsewhere must not be able to point Cove at a different program.
 */
import { normalizeGlobal, normalizePreset, pickDefaultId, uniqueName, MAX_PRESETS, type GlobalSettings, type Preset } from "../presets/presets.ts";
import { normalizeStyles, type CustomStyle } from "../template/styles.ts";
import type { LoadedSettings } from "./parseSettings.ts";

export const BACKUP_FORMAT = "clipper-settings";
export const BACKUP_VERSION = 1;
/** Larger files are refused before they are read (a real backup is a few KB). */
export const MAX_BACKUP_BYTES = 1024 * 1024;

export type BackupSettings = Pick<LoadedSettings, "global" | "styles" | "presets" | "defaultPresetId">;

/** The text of the backup file. `exportedAt` is an ISO timestamp. */
export function buildBackup(s: BackupSettings, exportedAt: string): string {
  const { ffmpegPath: _omit, ...global } = s.global;
  return JSON.stringify(
    {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      exportedAt,
      settings: {
        defaultPresetId: s.defaultPresetId,
        presets: s.presets.map((p) => ({ ...p, outputFolder: p.outputFolder.trim() === "" ? null : p.outputFolder.trim() })),
        global,
        customStyles: s.styles,
      },
    },
    null,
    2,
  );
}

/** `clipper-settings-2026-12-09.json` for an ISO timestamp. */
export function backupFileName(iso: string): string {
  return `clipper-settings-${iso.slice(0, 10)}.json`;
}

export type ParsedBackup =
  | { ok: true; settings: Omit<BackupSettings, "global"> & { global: Omit<GlobalSettings, "ffmpegPath"> }; notes: string[] }
  | { ok: false; error: string };

/** Reads backup text. Invalid presets are dropped and clashing names renamed (both reported in `notes`); nothing here throws. */
export function parseBackup(text: string): ParsedBackup {
  if (text.length > MAX_BACKUP_BYTES) return { ok: false, error: "This file is too large to be a Clipper backup." };
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, error: "This is not a valid JSON file." };
  }
  const root = typeof json === "object" && json !== null ? (json as Record<string, unknown>) : null;
  if (!root || root.format !== BACKUP_FORMAT) return { ok: false, error: "This is not a Clipper settings backup." };
  if (typeof root.version !== "number" || root.version > BACKUP_VERSION) {
    return { ok: false, error: "This backup was made by a newer version of Clipper and cannot be read." };
  }
  const settings = typeof root.settings === "object" && root.settings !== null ? (root.settings as Record<string, unknown>) : null;
  if (!settings || !Array.isArray(settings.presets)) return { ok: false, error: "The backup has no presets." };
  if (settings.presets.length > MAX_PRESETS) return { ok: false, error: `The backup has more than ${MAX_PRESETS} presets.` };

  const notes: string[] = [];
  const seenIds = new Set<string>();
  const presets: Preset[] = [];
  for (const raw of settings.presets) {
    const p = normalizePreset(raw);
    if (!p || seenIds.has(p.id)) {
      notes.push("A preset in the file was invalid or repeated and was skipped.");
      continue;
    }
    seenIds.add(p.id);
    const name = uniqueName(p.name, presets);
    if (name.toLowerCase() !== p.name.toLowerCase() || (name !== p.name && presets.some((q) => q.name.toLowerCase() === p.name.toLowerCase()))) {
      notes.push(`Preset "${p.name}" was renamed to "${name}" because the name was already used.`);
    }
    presets.push({ ...p, name });
  }
  if (presets.length === 0) return { ok: false, error: "The backup has no usable presets." };

  const { ffmpegPath: _ignored, ...global } = normalizeGlobal(typeof settings.global === "object" ? settings.global : {});
  const defaultPresetId = pickDefaultId(presets, settings.defaultPresetId);
  if (settings.defaultPresetId !== defaultPresetId) notes.push("The default preset in the file was missing, so the first preset is the default.");
  const styles: CustomStyle[] = normalizeStyles(settings.customStyles);
  return { ok: true, settings: { global, styles, presets, defaultPresetId }, notes: [...new Set(notes)] };
}
