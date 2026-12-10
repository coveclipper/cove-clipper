import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { DRAFT_KEY, MAX_DRAFT_VIDEOS, loadDraft, saveDraft, rowsFromStored, type DraftStorage } from "./drafts.ts";
import { createClipList } from "./clipList.ts";
import { _resetClipListsForTests, dispatchClipList, flushDrafts, getClipList } from "./clipStore.ts";

class MemStorage implements DraftStorage {
  data = new Map<string, string>();
  getItem(k: string) { return this.data.get(k) ?? null; }
  setItem(k: string, v: string) { this.data.set(k, v); }
  removeItem(k: string) { this.data.delete(k); }
}

let mem: MemStorage;
beforeEach(() => { mem = new MemStorage(); _resetClipListsForTests(mem); });

test("a draft survives a reload (fresh store, same storage)", () => {
  const id = getClipList(5).rows[0].id;
  dispatchClipList(5, { type: "setTime", id, field: "in", seconds: 12.5 });
  dispatchClipList(5, { type: "setTime", id, field: "out", seconds: 30 });
  dispatchClipList(5, { type: "setName", id, name: "intro" });
  flushDrafts();
  _resetClipListsForTests(mem); // the page reloads
  const row = getClipList(5).rows[0];
  assert.equal(row.in, 12.5);
  assert.equal(row.out, 30);
  assert.equal(row.name, "intro");
  assert.equal(row.inText, "00:00:12.500");
  assert.equal(getClipList(6).rows[0].in, null, "other videos unaffected");
});

test("writes are debounced until flushed", () => {
  const id = getClipList(1).rows[0].id;
  dispatchClipList(1, { type: "setName", id, name: "x" });
  assert.equal(mem.data.size, 0);
  flushDrafts();
  assert.equal(mem.data.size, 1);
});

test("an emptied list removes its draft", () => {
  const id = getClipList(2).rows[0].id;
  dispatchClipList(2, { type: "setName", id, name: "x" });
  flushDrafts();
  assert.ok(loadDraft(mem, 2));
  dispatchClipList(2, { type: "setName", id, name: "" });
  flushDrafts();
  assert.equal(loadDraft(mem, 2), null);
  assert.equal(mem.getItem(DRAFT_KEY), null);
});

test("unsaved text in a time field is kept as text", () => {
  const id = getClipList(3).rows[0].id;
  dispatchClipList(3, { type: "editText", id, field: "in", text: "1:2" });
  flushDrafts();
  _resetClipListsForTests(mem);
  const row = getClipList(3).rows[0];
  assert.equal(row.inText, "1:2");
  assert.equal(row.in, null);
});

test("only the most recently changed videos are kept", () => {
  const list = { ...createClipList(), rows: [{ ...createClipList().rows[0], name: "a" }] };
  for (let v = 1; v <= MAX_DRAFT_VIDEOS + 5; v++) saveDraft(mem, v, list, v);
  const stored = JSON.parse(mem.getItem(DRAFT_KEY)!);
  assert.equal(Object.keys(stored).length, MAX_DRAFT_VIDEOS);
  assert.equal(loadDraft(mem, 1), null, "oldest dropped");
  assert.ok(loadDraft(mem, MAX_DRAFT_VIDEOS + 5));
});

test("stored data is untrusted: bad shapes, huge or negative numbers, long text, too many rows", () => {
  assert.equal(rowsFromStored(null), null);
  assert.equal(rowsFromStored({ rows: "no" }), null);
  const rows = Array.from({ length: 500 }, () => ({ n: "x".repeat(1000), i: -5, o: 1e99, it: "y".repeat(1000), ot: 7 }));
  const state = rowsFromStored({ rows })!;
  assert.equal(state.rows.length, 200);
  assert.equal(state.rows[0].in, null);
  assert.equal(state.rows[0].out, null);
  assert.equal(state.rows[0].name.length, 200);
  assert.equal(state.rows[0].inText.length, 40);
  assert.equal(state.rows[0].outText, "");
  assert.equal(new Set(state.rows.map((r) => r.id)).size, 200, "ids are unique");
  assert.equal(state.nextId, 201);
});

test("broken or missing storage never throws", () => {
  const bad: DraftStorage = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("full"); }, removeItem() { throw new Error("x"); } };
  assert.equal(loadDraft(bad, 1), null);
  assert.doesNotThrow(() => saveDraft(bad, 1, createClipList()));
  assert.equal(loadDraft(null, 1), null);
  mem.setItem(DRAFT_KEY, "{not json");
  assert.equal(loadDraft(mem, 1), null);
  mem.setItem(DRAFT_KEY, JSON.stringify({ "../evil": { rows: [{ n: "a" }] }, "9": { rows: [{ n: "ok" }] } }));
  assert.equal(loadDraft(mem, 9)!.rows[0].name, "ok");
});
