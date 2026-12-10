/** Output-folder types and presentation helpers (pure). The server side is src/Clipper/Folders/. */

export interface FolderStatus {
  /** Normalized absolute path that was checked. */
  path: string;
  exists: boolean;
  writable: boolean;
  /** Missing, but its nearest existing parent is writable. */
  canCreate: boolean;
  freeBytes: number | null;
  /** Under 1 GiB free: warn, don't block. */
  lowSpace: boolean;
  /** Why the folder can't be used; null when it can (or can be created). */
  problem: string | null;
}

export type FolderCheckState =
  | { status: "idle" }
  | { status: "checking" }
  | { status: "ready"; result: FolderStatus }
  | { status: "error"; message: string };

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "unknown";
  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  let value = bytes;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i++;
  }
  return `${i === 0 || value >= 10 ? Math.round(value) : value.toFixed(1)} ${units[i]}`;
}

export type NoteKind = "ok" | "info" | "warning" | "error";
export interface FolderNote {
  kind: NoteKind;
  text: string;
}

/** One-line summary of a check for display under the folder field. */
export function describeFolder(state: FolderCheckState): FolderNote | null {
  switch (state.status) {
    case "idle":
      return null;
    case "checking":
      return { kind: "info", text: "Checking folder…" };
    case "error":
      return { kind: "warning", text: state.message };
    case "ready": {
      const r = state.result;
      if (r.problem) return { kind: "error", text: r.problem };
      const space = r.freeBytes !== null ? ` ${formatBytes(r.freeBytes)} free.` : "";
      if (!r.exists) return { kind: "info", text: `This folder does not exist yet; it will be created when you export.${space}` };
      if (r.lowSpace) return { kind: "warning", text: `Low disk space.${space}` };
      return { kind: "ok", text: `Folder is ready and writable.${space}` };
    }
  }
}

/** Why this folder would block an export (null when fine, still checking, or unknown). */
export function folderBlocker(state: FolderCheckState): string | null {
  return state.status === "ready" ? state.result.problem : null;
}
