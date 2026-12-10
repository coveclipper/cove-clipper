import { test } from "node:test";
import assert from "node:assert/strict";
import { isAbsolutePath, isWindowsStyle, joinPath, lastSegment, parentFolder, pathsEqual, separatorOf, trimTrailingSeparators } from "./folderPath.ts";
import { describeFolder, folderBlocker, formatBytes, type FolderCheckState, type FolderStatus } from "./folders.ts";
import { MAX_RECENT_FOLDERS, _resetRecentFoldersForTests, addRecent, getRecentFolders, rememberFolder, subscribeRecentFolders } from "./recentFolders.ts";

test("path style detection", () => {
  for (const p of ["C:\\x", "c:/x", "\\\\nas\\share", "a\\b"]) assert.ok(isWindowsStyle(p), p);
  for (const p of ["/home/u", "rel/path", "/a\\b/c"]) assert.ok(!isWindowsStyle(p), p);
  assert.equal(separatorOf("D:\\x"), "\\");
  assert.equal(separatorOf("/x"), "/");
});

test("isAbsolutePath is a hint for full paths", () => {
  for (const p of ["/a", "C:\\a", "  /a  ", "\\\\s\\x"]) assert.ok(isAbsolutePath(p), p);
  for (const p of ["a/b", "clips", "", "..\\x"]) assert.ok(!isAbsolutePath(p), p);
});

test("trimTrailingSeparators keeps roots", () => {
  assert.equal(trimTrailingSeparators("/a/b///"), "/a/b");
  assert.equal(trimTrailingSeparators("/"), "/");
  assert.equal(trimTrailingSeparators("C:\\"), "C:\\");
  assert.equal(trimTrailingSeparators("C:\\x\\"), "C:\\x");
  assert.equal(trimTrailingSeparators("D:/"), "D:/");
  assert.equal(trimTrailingSeparators("\\\\nas\\share\\"), "\\\\nas\\share");
});

test("pathsEqual ignores trailing separators, and case/slash style on Windows paths", () => {
  assert.ok(pathsEqual("/a/b", "/a/b/"));
  assert.ok(!pathsEqual("/a/b", "/A/b"));
  assert.ok(pathsEqual("D:\\Clips", "d:/clips/"));
  assert.ok(!pathsEqual("/a", "/b"));
  assert.ok(pathsEqual("  /a  ", "/a"));
});

test("parentFolder", () => {
  assert.equal(parentFolder("/a/b"), "/a");
  assert.equal(parentFolder("/a/b/"), "/a");
  assert.equal(parentFolder("/a"), "/");
  assert.equal(parentFolder("/"), null);
  assert.equal(parentFolder(""), null);
  assert.equal(parentFolder("D:\\Clips\\x"), "D:\\Clips");
  assert.equal(parentFolder("D:\\Clips"), "D:\\");
  assert.equal(parentFolder("D:\\"), null);
  assert.equal(parentFolder("D:/Clips"), "D:\\");
  assert.equal(parentFolder("\\\\nas\\share\\x\\y"), "\\\\nas\\share\\x");
  assert.equal(parentFolder("\\\\nas\\share\\x"), "\\\\nas\\share");
  assert.equal(parentFolder("\\\\nas\\share"), null);
});

test("lastSegment and joinPath", () => {
  assert.equal(lastSegment("/a/b/"), "b");
  assert.equal(lastSegment("D:\\Films\\Holiday"), "Holiday");
  assert.equal(lastSegment("/"), "");
  assert.equal(joinPath("/a/b/", "c"), "/a/b/c");
  assert.equal(joinPath("/", "c"), "/c");
  assert.equal(joinPath("C:\\", "c"), "C:\\c");
  assert.equal(joinPath("D:\\x", "c"), "D:\\x\\c");
});

test("addRecent: newest first, no duplicates, capped, ignores blanks", () => {
  assert.deepEqual(addRecent(["/a", "/b"], "/c"), ["/c", "/a", "/b"]);
  assert.deepEqual(addRecent(["/a", "/b"], "/b/"), ["/b", "/a"]);
  assert.deepEqual(addRecent(["/a"], "   "), ["/a"]);
  const many = addRecent(["/1", "/2", "/3", "/4", "/5"], "/6");
  assert.equal(many.length, MAX_RECENT_FOLDERS);
  assert.deepEqual(many, ["/6", "/1", "/2", "/3", "/4"]);
});

test("recent folders store notifies only on change", () => {
  _resetRecentFoldersForTests();
  let calls = 0;
  const off = subscribeRecentFolders(() => calls++);
  rememberFolder("/a");
  rememberFolder("/a/");
  rememberFolder("/b");
  rememberFolder("");
  assert.equal(calls, 2);
  assert.deepEqual([...getRecentFolders()], ["/b", "/a"]);
  off();
  _resetRecentFoldersForTests();
});

const status = (over: Partial<FolderStatus> = {}): FolderStatus => ({
  path: "/o", exists: true, writable: true, canCreate: false, freeBytes: 5 * 1024 ** 3, lowSpace: false, problem: null, ...over,
});
const ready = (over?: Partial<FolderStatus>): FolderCheckState => ({ status: "ready", result: status(over) });

test("formatBytes", () => {
  assert.equal(formatBytes(0), "0 B");
  assert.equal(formatBytes(1536), "1.5 KB");
  assert.equal(formatBytes(5 * 1024 ** 3), "5.0 GB");
  assert.equal(formatBytes(120 * 1024 ** 3), "120 GB");
  assert.equal(formatBytes(-1), "unknown");
});

test("describeFolder covers every state", () => {
  assert.equal(describeFolder({ status: "idle" }), null);
  assert.deepEqual(describeFolder({ status: "checking" }), { kind: "info", text: "Checking folder…" });
  assert.equal(describeFolder({ status: "error", message: "boom" })?.kind, "warning");
  assert.equal(describeFolder(ready())?.kind, "ok");
  assert.match(describeFolder(ready())!.text, /5\.0 GB free/);
  assert.equal(describeFolder(ready({ lowSpace: true, freeBytes: 100 * 1024 ** 2 }))?.kind, "warning");
  assert.equal(describeFolder(ready({ exists: false, writable: false, canCreate: true }))?.kind, "info");
  assert.match(describeFolder(ready({ exists: false, writable: false, canCreate: true }))!.text, /does not exist yet/);
  assert.deepEqual(describeFolder(ready({ writable: false, problem: "The folder is not writable." })), { kind: "error", text: "The folder is not writable." });
  assert.match(describeFolder(ready({ freeBytes: null }))!.text, /^Folder is ready and writable\.$/);
});

test("folderBlocker only reports problems from a finished check", () => {
  assert.equal(folderBlocker({ status: "idle" }), null);
  assert.equal(folderBlocker({ status: "checking" }), null);
  assert.equal(folderBlocker({ status: "error", message: "x" }), null);
  assert.equal(folderBlocker(ready()), null);
  assert.equal(folderBlocker(ready({ problem: "nope" })), "nope");
});

test("clearRecentFolders empties the list and notifies", async () => {
  const m = await import("./recentFolders.ts");
  m._resetRecentFoldersForTests();
  let n = 0;
  m.subscribeRecentFolders(() => n++);
  m.rememberFolder("/a");
  m.clearRecentFolders();
  m.clearRecentFolders();
  assert.deepEqual(m.getRecentFolders(), []);
  assert.equal(n, 2);
  m._resetRecentFoldersForTests();
});
