import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { _resetClipListsForTests, dispatchClipList, getClipList, subscribeClipLists } from "./clipStore.ts";

beforeEach(() => _resetClipListsForTests());

test("lists are per video, stable until changed, and notify on change only", () => {
  let calls = 0;
  subscribeClipLists(() => calls++);
  const a = getClipList(7);
  assert.equal(getClipList(7), a, "stable identity");
  dispatchClipList(7, { type: "setTime", id: a.rows[0].id, field: "in", seconds: 5 });
  assert.equal(calls, 1);
  assert.equal(getClipList(7).rows[0].in, 5);
  assert.equal(getClipList(99).rows[0].in, null, "other video unaffected");
  dispatchClipList(7, { type: "remove", id: "nope" });
  assert.equal(calls, 1, "no-op actions do not notify");
});
