import { extensionFetch } from "@cove/runtime/api";
import type { FolderStatus } from "./folders.ts";
import { parentFolder } from "./folderPath.ts";

const API_BASE = "/api/ext/com.coveclipper.clipper";

export type FolderApiErrorKind = "forbidden" | "notfound" | "other";

export class FolderApiError extends Error {
  readonly kind: FolderApiErrorKind;
  constructor(kind: FolderApiErrorKind, message: string) {
    super(message);
    this.kind = kind;
  }
}

let defaultFolder: Promise<string> | null = null;

/** `<Videos>/Clipper` on the Cove server ("" when unknown). Cached; retried after a failure. */
export function getDefaultFolder(): Promise<string> {
  if (!defaultFolder) {
    const p = (async () => {
      const res = await extensionFetch(`${API_BASE}/output-folder/default`);
      if (!res.ok) throw new FolderApiError(res.status === 403 ? "forbidden" : "other", folderErrorText(res.status));
      return ((await res.json()) as { path?: string }).path ?? "";
    })();
    p.catch(() => {
      if (defaultFolder === p) defaultFolder = null;
    });
    defaultFolder = p;
  }
  return defaultFolder;
}

function folderErrorText(status: number): string {
  if (status === 401 || status === 403) return "You don't have permission to check output folders (it needs the right to run jobs).";
  return `Could not check the folder (HTTP ${status}).`;
}

/** Asks the server whether the folder exists / is writable / can be created; `create` also creates it. */
export async function checkFolder(path: string, create = false): Promise<FolderStatus> {
  const res = await extensionFetch(`${API_BASE}/output-folder/check`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path, create }),
  });
  if (!res.ok) throw new FolderApiError(res.status === 403 || res.status === 401 ? "forbidden" : "other", folderErrorText(res.status));
  return (await res.json()) as FolderStatus;
}

export interface BrowseResult {
  /** The folder that was listed ("" when Cove chose it and it could not be inferred). */
  path: string;
  /** Full paths of the sub-folders, in Cove's order. */
  folders: string[];
}

/** Lists sub-folders through Cove's own file browser API (`GET /api/files/browse`), which Cove protects itself. */
export async function browseFolders(path?: string): Promise<BrowseResult> {
  const query = path ? `?path=${encodeURIComponent(path)}` : "";
  const res = await extensionFetch(`/api/files/browse${query}`);
  if (res.status === 401 || res.status === 403) {
    throw new FolderApiError("forbidden", "You don't have access to Cove's folder browser. Type the folder path instead.");
  }
  if (res.status === 404) throw new FolderApiError("notfound", "That folder does not exist.");
  if (!res.ok) throw new FolderApiError("other", `Could not list folders (HTTP ${res.status}).`);
  const entries = (await res.json()) as Array<{ path: string; isDirectory: boolean }>;
  const folders = entries.filter((e) => e.isDirectory).map((e) => e.path);
  const inferred = entries.length > 0 ? parentFolder(entries[0].path) ?? "" : "";
  return { path: path ?? inferred, folders };
}
