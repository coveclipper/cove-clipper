import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { clipListReducer, createClipList, type ClipListState } from "./clipList.ts";
import { _resetClipListsForTests, getClipList, markClipPoint, subscribeClipLists } from "./clipStore.ts";
import { markPoint } from "./hotkeys.ts";

const times = (s: ClipListState) => s.rows.map((r) => [r.in, r.out]);
const mark = (s: ClipListState, f: "in" | "out", t: number) => {
  const r = markPoint(s, f, t);
  assert.ok(r, "mark applied");
  return r;
};

beforeEach(() => _resetClipListsForTests());

test("first In and Out fill the single empty row", () => {
  const a = mark(createClipList(), "in", 12.25);
  assert.deepEqual(times(a.state), [[12.25, null]]);
  assert.equal(a.added, false);
  assert.equal(a.message, "Set In of Clip 1 to 00:00:12.250");
  const b = mark(a.state, "out", 20.5);
  assert.deepEqual(times(b.state), [[12.25, 20.5]]);
  assert.equal(b.message, "Set Out of Clip 1 to 00:00:20.500");
});

test("In on a complete active row adds a new row", () => {
  let s = mark(mark(createClipList(), "in", 10).state, "out", 20).state;
  const r = mark(s, "in", 30);
  assert.equal(r.added, true);
  assert.equal(r.rowNumber, 2);
  assert.deepEqual(times(r.state), [[10, 20], [30, null]]);
  assert.equal(r.state.activeRowId, r.rowId);
  assert.match(r.message, /\(new clip\)$/);
  s = mark(r.state, "out", 45).state;
  assert.deepEqual(times(s), [[10, 20], [30, 45]]);
});

test("In again on an incomplete row re-marks it instead of adding", () => {
  const a = mark(createClipList(), "in", 10).state;
  const b = mark(a, "in", 15);
  assert.equal(b.added, false);
  assert.deepEqual(times(b.state), [[15, null]]);
});

test("Out on a complete active row adjusts its end", () => {
  const s = mark(mark(createClipList(), "in", 10).state, "out", 20).state;
  const r = mark(s, "out", 25);
  assert.equal(r.added, false);
  assert.deepEqual(times(r.state), [[10, 25]]);
});

test("the active row is the last one touched, not the first incomplete", () => {
  let s = createClipList();
  s = clipListReducer(s, { type: "add" }); // r2 active
  s = clipListReducer(s, { type: "focus", id: "r1" });
  const r = mark(s, "in", 5);
  assert.equal(r.rowNumber, 1);
  s = clipListReducer(r.state, { type: "focus", id: "r2" });
  assert.equal(mark(s, "in", 7).rowNumber, 2);
});

test("with no active row the first incomplete row is used", () => {
  let s = createClipList();
  s = clipListReducer(s, { type: "setTime", id: "r1", field: "in", seconds: 1 });
  s = clipListReducer(s, { type: "setTime", id: "r1", field: "out", seconds: 2 });
  s = clipListReducer(s, { type: "add" });
  s = clipListReducer(s, { type: "add" });
  s = { ...s, activeRowId: null };
  const r = mark(s, "out", 9);
  assert.equal(r.rowNumber, 2);
  assert.deepEqual(times(r.state), [[1, 2], [null, 9], [null, null]]);
});

test("all rows complete and none active: In adds a row, Out adjusts the last row", () => {
  let s = createClipList();
  s = clipListReducer(s, { type: "setTime", id: "r1", field: "in", seconds: 1 });
  s = clipListReducer(s, { type: "setTime", id: "r1", field: "out", seconds: 2 });
  s = { ...s, activeRowId: null };
  assert.deepEqual(times(mark(s, "in", 5).state), [[1, 2], [5, null]]);
  assert.deepEqual(times(mark(s, "out", 8).state), [[1, 8]]);
});

test("a mark clears a previous text error on that field", () => {
  let s = createClipList();
  s = clipListReducer(s, { type: "editText", id: "r1", field: "in", text: "abc" });
  s = clipListReducer(s, { type: "commit", id: "r1", field: "in" });
  assert.equal(s.rows[0].inInvalid, true);
  const r = mark(s, "in", 3);
  assert.equal(r.state.rows[0].inInvalid, false);
  assert.equal(r.state.rows[0].inText, "00:00:03");
});

test("invalid times are ignored", () => {
  const s = createClipList();
  for (const t of [NaN, -1, Infinity]) assert.equal(markPoint(s, "in", t), null);
});

test("markClipPoint updates the per-video list and notifies once", () => {
  let calls = 0;
  subscribeClipLists(() => calls++);
  const r = markClipPoint(7, "in", 4.5);
  assert.ok(r);
  assert.equal(getClipList(7).rows[0].in, 4.5);
  assert.equal(calls, 1);
  assert.equal(getClipList(8).rows[0].in, null);
  assert.equal(markClipPoint(7, "in", NaN), null);
  assert.equal(calls, 1);
});
