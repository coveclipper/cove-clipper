/**
 * Filesystem sanitizing (pure). Master plan section 3.5.
 * Deliberately regex-light and ASCII-only where case matters, so the C# port
 * (src/Clipper/Templates/PathSanitizer.cs) behaves identically on the shared vectors.
 */

/** Longest allowed path segment (folder or file name stem), in UTF-16 code units. */
export const MAX_SEGMENT_LENGTH = 200;

const RESERVED = new Set([
  "CON", "PRN", "AUX", "NUL",
  "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8", "COM9",
  "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
]);

const ILLEGAL = '<>:"|?*\\/';

function isControl(code: number): boolean {
  return code <= 0x1f || code === 0x7f;
}

/** Space-like characters that are collapsed to a single ASCII space. */
function isSpace(code: number): boolean {
  return code === 0x20 || code === 0xa0 || (code >= 0x2000 && code <= 0x200a) || code === 0x3000;
}

export function asciiUpper(s: string): string {
  let out = "";
  for (const ch of s) out += ch >= "a" && ch <= "z" ? ch.toUpperCase() : ch;
  return out;
}

export function asciiLower(s: string): string {
  let out = "";
  for (const ch of s) out += ch >= "A" && ch <= "Z" ? ch.toLowerCase() : ch;
  return out;
}

/**
 * Makes a variable value safe to embed in a name: controls become spaces, `< > : " | ? * \ /`
 * become `_` (so a value can never create a folder), whitespace is collapsed and trimmed.
 * `&` and other characters are kept (no HTML escaping).
 */
export function sanitizeValue(value: string): string {
  let out = "";
  let lastSpace = true; // drops leading spaces
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (isControl(code) || isSpace(code)) {
      if (!lastSpace) out += " ";
      lastSpace = true;
      continue;
    }
    out += ILLEGAL.includes(value[i]) ? "_" : value[i];
    lastSpace = false;
  }
  return out.endsWith(" ") ? out.slice(0, -1) : out;
}

function trimTrailingDotsAndSpaces(s: string): string {
  let end = s.length;
  while (end > 0 && (s[end - 1] === "." || s[end - 1] === " ")) end--;
  return s.slice(0, end);
}

/**
 * Sanitizes one path segment: illegal characters and controls replaced, whitespace collapsed,
 * trailing dots/spaces removed, Windows reserved names (CON, NUL, COM1...) prefixed with `_`,
 * length capped. May return "" (callers drop empty segments).
 */
export function sanitizeSegment(segment: string, maxLength: number = MAX_SEGMENT_LENGTH): string {
  let s = trimTrailingDotsAndSpaces(sanitizeValue(segment));
  const dot = s.indexOf(".");
  const baseName = trimTrailingDotsAndSpaces(dot >= 0 ? s.slice(0, dot) : s);
  if (RESERVED.has(asciiUpper(baseName))) s = "_" + s;
  if (s.length > maxLength) {
    s = s.slice(0, Math.max(0, maxLength));
    const last = s.charCodeAt(s.length - 1);
    if (last >= 0xd800 && last <= 0xdbff) s = s.slice(0, -1); // don't split a surrogate pair
    s = trimTrailingDotsAndSpaces(s);
  }
  return s;
}

/** True for `/x`, `\x`, `\\server\x` and `C:...`. */
export function looksAbsolute(path: string): boolean {
  if (path.startsWith("/") || path.startsWith("\\")) return true;
  const c = path.charCodeAt(0);
  const isLetter = (c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a);
  return path.length >= 2 && isLetter && path[1] === ":";
}

/** True when a segment is `..` (ignoring spaces around it). */
export function isParentSegment(segment: string): boolean {
  return segment.split(" ").join("") === "..";
}

/**
 * True when `relativePath` (forward slashes) is already fully sanitized and cannot leave its folder:
 * non-empty, not absolute, no empty/`.`/`..` segments, every segment unchanged by `sanitizeSegment`.
 */
export function isSafeRelativePath(relativePath: string): boolean {
  if (relativePath === "" || looksAbsolute(relativePath)) return false;
  const segments = relativePath.split("/");
  return segments.every((seg) => seg !== "" && seg !== "." && seg !== ".." && sanitizeSegment(seg) === seg);
}
