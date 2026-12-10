import { test } from "node:test";
import assert from "node:assert/strict";
import type { FolderCheckState } from "../folders/folders.ts";
import { effectiveOutputFolder, outputProblems } from "./outputState.ts";

const ok: FolderCheckState = { status: "ready", result: { path: "/o", exists: true, writable: true, canCreate: false, freeBytes: 1, lowSpace: false, problem: null } };
const bad: FolderCheckState = { status: "ready", result: { path: "/o", exists: true, writable: false, canCreate: false, freeBytes: 1, lowSpace: false, problem: "The folder is not writable." } };
const T = "{{source}}_{{nn}}";

test("no problems for a good template and folder", () => assert.deepEqual(outputProblems({ template: T, folder: "/o", check: ok }), []));
test("template errors block", () => assert.deepEqual(outputProblems({ template: "../{{nn}}", folder: "/o", check: ok }), ['Template must not contain ".." path segments.']));
test("missing folder blocks", () => assert.deepEqual(outputProblems({ template: T, folder: "  ", check: { status: "idle" } }), ["Output folder is not set."]));
test("folder problems block", () => assert.deepEqual(outputProblems({ template: T, folder: "/o", check: bad }), ["The folder is not writable."]));
test("a check still running or failed to run does not add a problem", () => {
  assert.deepEqual(outputProblems({ template: T, folder: "/o", check: { status: "checking" } }), []);
  assert.deepEqual(outputProblems({ template: T, folder: "/o", check: { status: "error", message: "x" } }), []);
});
test("template and folder problems are both reported", () => assert.equal(outputProblems({ template: "{{x}}", folder: "/o", check: bad }).length, 2));
test("effectiveOutputFolder prefers the user's choice over the default", () => {
  assert.equal(effectiveOutputFolder(" /mine ", "/def"), "/mine");
  assert.equal(effectiveOutputFolder("", "/def"), "/def");
  assert.equal(effectiveOutputFolder("  ", ""), "");
});
