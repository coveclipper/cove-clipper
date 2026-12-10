/**
 * Output path resolution (pure): joins the output folder and the rendered relative path, re-verifies that the
 * result stays inside the folder, and applies the collision policy. File-system access is injected (`existsFn`).
 * The C# port is src/Clipper/Templates/OutputPaths.cs.
 */
import { isSafeRelativePath } from "./sanitize.ts";

export type CollisionPolicy = "addNumber" | "skip" | "overwrite";

export const DEFAULT_COLLISION_POLICY: CollisionPolicy = "addNumber";

/** Longest full path accepted by default (Windows MAX_PATH is 260 including the terminator). */
export const DEFAULT_MAX_PATH_LENGTH = 259;
/** Room kept for the `.partial` marker the job runner adds to the file name. */
export const PARTIAL_SUFFIX_LENGTH = 8;

export interface ResolvedPath {
  /** Absolute destination path, or null when skipped or invalid. */
  path: string | null;
  /** True when policy is "skip" and the file already exists: do not export this clip. */
  skipped: boolean;
  /** True when policy is "overwrite" and the file already exists. */
  overwrites: boolean;
  errors: string[];
}

const fail = (...errors: string[]): ResolvedPath => ({ path: null, skipped: false, overwrites: false, errors });

function isWindowsStyle(folder: string): boolean {
  const c = folder.charCodeAt(0);
  const drive = folder.length >= 2 && folder[1] === ":" && ((c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a));
  return drive || folder.startsWith("\\\\") || (folder.includes("\\") && !folder.includes("/"));
}

/**
 * @param existsFn true when a file or folder already exists at the absolute path. Include names already planned
 *   for earlier clips of the same job so two clips never get the same file.
 * @param maxPathLength limit for the full path (checked with room for the `.partial` marker).
 */
export function resolveOutputPath(
  outputFolder: string,
  relativePath: string,
  policy: CollisionPolicy,
  existsFn: (absolutePath: string) => boolean,
  maxPathLength: number = DEFAULT_MAX_PATH_LENGTH,
): ResolvedPath {
  const folder = outputFolder.trim();
  if (folder === "") return fail("Output folder is not set.");
  if (!isSafeRelativePath(relativePath)) return fail(`The file name "${relativePath}" is not a safe relative path.`);

  const windows = isWindowsStyle(folder);
  const sep = windows ? "\\" : "/";
  let base = windows ? folder.split("/").join("\\") : folder;
  let end = base.length;
  while (end > 0 && base[end - 1] === sep) end--;
  base = base.slice(0, end);

  const segments = relativePath.split("/");
  const fileName = segments[segments.length - 1];
  const dir = segments.length > 1 ? `${base}${sep}${segments.slice(0, -1).join(sep)}` : base;
  const make = (name: string) => `${dir}${sep}${name}`;

  // Defense in depth: the lexical result must still be inside the output folder.
  const fold = (x: string) => (windows ? x.toLowerCase() : x);
  const full = make(fileName);
  if (!fold(full).startsWith(fold(base + sep))) return fail("The output path would leave the output folder.");

  const accept = (path: string, overwrites = false): ResolvedPath => {
    const length = path.length + PARTIAL_SUFFIX_LENGTH;
    return length > maxPathLength
      ? fail(`The path is too long (${length} of ${maxPathLength} characters).`)
      : { path, skipped: false, overwrites, errors: [] };
  };

  if (!existsFn(full)) return accept(full);
  if (policy === "skip") return { path: null, skipped: true, overwrites: false, errors: [] };
  if (policy === "overwrite") return accept(full, true);

  const dot = fileName.lastIndexOf(".");
  const stem = dot > 0 ? fileName.slice(0, dot) : fileName;
  const ext = dot > 0 ? fileName.slice(dot) : "";
  for (let n = 2; n <= 9999; n++) {
    const candidate = make(`${stem} (${n})${ext}`);
    if (!existsFn(candidate)) return accept(candidate);
  }
  return fail(`Could not find a free file name for "${fileName}".`);
}
