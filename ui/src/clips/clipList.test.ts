import { test } from "node:test";
import assert from "node:assert/strict";
import { clipListReducer as reduce, createClipList, validateRow, validRows, effectiveOut, sortByTime, FORMAT_HINT, type ClipListState } from "./clipList.ts";

const first = (s: ClipListState) => s.rows[0];

test("starts with one empty row", () => {
  const s = createClipList();
  assert.equal(s.rows.length, 1);
  assert.equal(validateRow(first(s), 100).status, "empty");
});

test("add and remove rows; removing the last row leaves a fresh empty row", () => {
  let s = createClipList();
  s = reduce(s, { type: "add" });
  assert.equal(s.rows.length, 2);
  assert.notEqual(s.rows[0].id, s.rows[1].id);
  assert.equal(s.activeRowId, s.rows[1].id);
  s = reduce(s, { type: "remove", id: s.rows[0].id });
  assert.equal(s.rows.length, 1);
  const lastId = s.rows[0].id;
  s = reduce(s, { type: "remove", id: lastId });
  assert.equal(s.rows.length, 1);
  assert.notEqual(s.rows[0].id, lastId);
  assert.equal(reduce(s, { type: "remove", id: "nope" }), s, "unknown id is a no-op");
});

test("typing then committing parses and normalizes the text", () => {
  let s = createClipList();
  const id = first(s).id;
  s = reduce(s, { type: "editText", id, field: "in", text: "1:05.5" });
  assert.equal(first(s).in, null, "not parsed until commit");
  s = reduce(s, { type: "commit", id, field: "in" });
  assert.equal(first(s).in, 65.5);
  assert.equal(first(s).inText, "00:01:05.500");
});

test("invalid text shows a format error and keeps the text for fixing", () => {
  let s = createClipList();
  const id = first(s).id;
  s = reduce(s, { type: "editText", id, field: "out", text: "59:60" });
  s = reduce(s, { type: "commit", id, field: "out" });
  assert.equal(first(s).outText, "59:60");
  assert.equal(first(s).out, null);
  const v = validateRow(first(s), 100);
  assert.equal(v.status, "invalid");
  assert.equal(v.outError, FORMAT_HINT);
  s = reduce(s, { type: "editText", id, field: "out", text: "" });
  s = reduce(s, { type: "commit", id, field: "out" });
  assert.equal(validateRow(first(s), 100).outError, null, "clearing removes the error");
});

test("setTime (grab current time) rounds to ms and clears errors", () => {
  let s = createClipList();
  const id = first(s).id;
  s = reduce(s, { type: "editText", id, field: "in", text: "bad" });
  s = reduce(s, { type: "commit", id, field: "in" });
  s = reduce(s, { type: "setTime", id, field: "in", seconds: 12.34567 });
  assert.equal(first(s).in, 12.346);
  assert.equal(first(s).inText, "00:00:12.346");
  assert.equal(first(s).inInvalid, false);
  assert.equal(reduce(s, { type: "setTime", id, field: "in", seconds: NaN }), s);
  assert.equal(reduce(s, { type: "setTime", id, field: "in", seconds: -1 }), s);
});

test("validation: valid, incomplete, Out not after In, past the end, unknown duration", () => {
  let s = createClipList();
  const id = first(s).id;
  s = reduce(s, { type: "setTime", id, field: "in", seconds: 10 });
  assert.equal(validateRow(first(s), 100).status, "incomplete");
  s = reduce(s, { type: "setTime", id, field: "out", seconds: 25.5 });
  assert.deepEqual(validateRow(first(s), 100), { status: "valid", inError: null, outError: null, rangeError: null, warning: null, duration: 15.5 });

  const eq = reduce(s, { type: "setTime", id, field: "out", seconds: 10 });
  assert.equal(validateRow(first(eq), 100).rangeError, "Out must be after In");
  const before = reduce(s, { type: "setTime", id, field: "out", seconds: 5 });
  assert.equal(validateRow(first(before), 100).status, "invalid");
  assert.equal(validateRow(first(before), 100).duration, null);

  const past = reduce(s, { type: "setTime", id, field: "out", seconds: 120 });
  const v = validateRow(first(past), 100);
  assert.equal(v.status, "valid", "an Out past the end is cut back, not refused");
  assert.match(v.warning ?? "", /Out is past the end of the video, so the clip will end at 00:01:40/);
  assert.equal(v.duration, 90, "length is shown for the cut-back clip");
  assert.equal(validateRow(first(past), 0).warning, null, "duration unknown: no end check");
  assert.equal(validateRow(first(past), 0).duration, 110);
});

test("a row with only a name is incomplete, not empty", () => {
  let s = createClipList();
  s = reduce(s, { type: "setName", id: first(s).id, name: "intro" });
  assert.equal(first(s).name, "intro");
  assert.equal(validateRow(first(s), 100).status, "incomplete");
});

test("validRows returns only complete, valid rows", () => {
  let s = createClipList();
  const a = first(s).id;
  s = reduce(s, { type: "setTime", id: a, field: "in", seconds: 1 });
  s = reduce(s, { type: "setTime", id: a, field: "out", seconds: 2 });
  s = reduce(s, { type: "add" });
  const b = s.rows[1].id;
  s = reduce(s, { type: "setTime", id: b, field: "in", seconds: 5 });
  s = reduce(s, { type: "add" });
  const c = s.rows[2].id;
  s = reduce(s, { type: "setTime", id: c, field: "in", seconds: 9 });
  s = reduce(s, { type: "setTime", id: c, field: "out", seconds: 3 });
  assert.deepEqual(validRows(s, 100).map((r) => r.id), [a]);
});

test("focus tracks the active row without churning state", () => {
  let s = createClipList();
  s = reduce(s, { type: "add" });
  const id = s.rows[0].id;
  s = reduce(s, { type: "focus", id });
  assert.equal(s.activeRowId, id);
  assert.equal(reduce(s, { type: "focus", id }), s);
  assert.equal(reduce(s, { type: "focus", id: "nope" }), s);
});

test("an Out within the tolerance of the end is not flagged", () => {
  let s = createClipList();
  const id = first(s).id;
  s = reduce(s, { type: "setTime", id, field: "in", seconds: 90 });
  s = reduce(s, { type: "setTime", id, field: "out", seconds: 100.4 });
  assert.equal(validateRow(first(s), 100).warning, null);
  assert.equal(effectiveOut(100.4, 100), 100.4);
  assert.equal(effectiveOut(100.6, 100), 100);
  assert.equal(effectiveOut(500, 0), 500);
});

test("an In at or after the end is an error", () => {
  let s = createClipList();
  const id = first(s).id;
  s = reduce(s, { type: "setTime", id, field: "in", seconds: 100 });
  s = reduce(s, { type: "setTime", id, field: "out", seconds: 120 });
  const v = validateRow(first(s), 100);
  assert.equal(v.status, "invalid");
  assert.match(v.inError ?? "", /Starts after the end of the video \(00:01:40\)/);
  assert.equal(v.warning, null);
});

test("very short clips are refused, 0.1 seconds is the minimum", () => {
  let s = createClipList();
  const id = first(s).id;
  s = reduce(s, { type: "setTime", id, field: "in", seconds: 10 });
  s = reduce(s, { type: "setTime", id, field: "out", seconds: 10.05 });
  assert.match(validateRow(first(s), 100).rangeError ?? "", /at least 0.1 seconds/);
  assert.equal(validateRow(first(s), 100).status, "invalid");
  s = reduce(s, { type: "setTime", id, field: "out", seconds: 10.1 });
  assert.equal(validateRow(first(s), 100).status, "valid");
  // cut back so far that nothing is left
  s = reduce(s, { type: "setTime", id, field: "in", seconds: 99.95 });
  s = reduce(s, { type: "setTime", id, field: "out", seconds: 130 });
  assert.match(validateRow(first(s), 100).rangeError ?? "", /at least 0.1 seconds/);
});

test("sortByTime: earliest In first, then Out, equal clips keep their order, input untouched", () => {
  const input = [
    { id: "a", in: 50, out: 60 }, { id: "b", in: 10, out: 40 }, { id: "c", in: 10, out: 20 },
    { id: "d", in: 10, out: 20 }, { id: "e", in: 0, out: 5 },
  ];
  const copy = [...input];
  assert.deepEqual(sortByTime(input).map((c) => c.id), ["e", "c", "d", "b", "a"]);
  assert.deepEqual(input, copy);
  assert.deepEqual(sortByTime([]), []);
});
