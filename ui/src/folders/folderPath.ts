/**
 * Path string helpers (pure). Output folders live on the machine running Cove, so they may be POSIX or
 * Windows style regardless of the browser's OS. No file-system access; the server validates for real.
 */
import { looksAbsolute } from "../template/sanitize.ts";

const isSep = (c: string | undefined) => c === "/" || c === "\\";

/** `C:\x`, `C:/x`, `\\server\share` or a backslash-only path. */
export function isWindowsStyle(path: string): boolean {
  return /^[A-Za-z]:/.test(path) || path.startsWith("\\\\") || (path.includes("\\") && !path.includes("/"));
}

export function separatorOf(path: string): "/" | "\\" {
  return isWindowsStyle(path) ? "\\" : "/";
}

/** True for a full path (`/x`, `\x`, `C:...`); a quick hint only, the server decides. */
export function isAbsolutePath(path: string): boolean {
  return looksAbsolute(path.trim());
}

/** Drops trailing separators but keeps roots (`/`, `C:\`, `\\server\share`). */
export function trimTrailingSeparators(path: string): string {
  let end = path.length;
  while (end > 1 && isSep(path[end - 1])) end--;
  const out = path.slice(0, end);
  return /^[A-Za-z]:$/.test(out) ? out + (path[2] ?? "\\") : out;
}

/** Same folder? Ignores trailing separators; case-insensitive and `/`-vs-`\` tolerant for Windows-style paths. */
export function pathsEqual(a: string, b: string): boolean {
  const ta = trimTrailingSeparators(a.trim());
  const tb = trimTrailingSeparators(b.trim());
  if (isWindowsStyle(ta) || isWindowsStyle(tb)) {
    const norm = (s: string) => s.replace(/\//g, "\\").toLowerCase();
    return norm(ta) === norm(tb);
  }
  return ta === tb;
}

/** The containing folder, or null at a root. */
export function parentFolder(path: string): string | null {
  const p = trimTrailingSeparators(path.trim());
  if (p === "" || p === "/") return null;
  if (isWindowsStyle(p)) {
    const n = p.replace(/\//g, "\\");
    if (/^[A-Za-z]:\\?$/.test(n)) return null;
    if (n.startsWith("\\\\")) {
      const parts = n.slice(2).split("\\");
      return parts.length <= 2 ? null : "\\\\" + parts.slice(0, -1).join("\\");
    }
    const idx = n.lastIndexOf("\\");
    if (idx < 0) return null;
    const parent = n.slice(0, idx);
    return /^[A-Za-z]:$/.test(parent) ? parent + "\\" : parent;
  }
  const idx = p.lastIndexOf("/");
  return idx <= 0 ? "/" : p.slice(0, idx);
}

/** Name of the last folder or file in the path ("" for a root). */
export function lastSegment(path: string): string {
  const parts = trimTrailingSeparators(path.trim()).split(/[\\/]/).filter((s) => s !== "");
  return parts.length > 0 ? parts[parts.length - 1] : "";
}

export function joinPath(folder: string, name: string): string {
  const f = trimTrailingSeparators(folder.trim());
  return isSep(f[f.length - 1]) ? f + name : f + separatorOf(f) + name;
}
