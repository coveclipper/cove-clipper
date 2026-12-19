import { test } from "node:test";
import assert from "node:assert/strict";
import { clipListReducer, createClipList } from "./clipList.ts";
import { nudged } from "./nudge.ts";
import { _resetClipListsForTests, dispatchClipList, removalUndo, removeLastClip } from "./clipStore.ts";

test("loading clips replaces blank rows, keeps entered ones and skips repeats", () => {
  const clips = [{ name: "", segmentTitle: "Goal", in: 5, out: 9 }];
  const once = clipListReducer(createClipList(), { type: "load", clips });
  assert.deepEqual(once.rows.map((r) => [r.in, r.out, r.segmentTitle]), [[5, 9, "Goal"]]);
  assert.deepEqual([once.rows[0].inText, once.rows[0].outText], ["00:00:05", "00:00:09"]);
  assert.equal(clipListReducer(once, { type: "load", clips }).rows.length, 1);
});

test("nudge moves only the active row and never below zero", () => {
  let state = clipListReducer(createClipList(), { type: "setTime", id: "r1", field: "in", seconds: 0.5 });
  state = clipListReducer(state, { type: "focus", id: "r1" });
  assert.deepEqual(nudged(state, "in", -1), { id: "r1", seconds: 0 });
  assert.equal(nudged(state, "out", 1), null);
});

test("delete-last removes the final row and can be undone until something changes", () => {
  _resetClipListsForTests(null);
  assert.equal(removeLastClip(1), null);
  dispatchClipList(1, { type: "setName", id: "r1", name: "a" });
  dispatchClipList(1, { type: "add" });
  assert.equal(removeLastClip(1), 2);
  assert.equal(removalUndo(1)?.length, 2);
  dispatchClipList(1, { type: "setName", id: "r1", name: "b" });
  assert.equal(removalUndo(1), null);
});
