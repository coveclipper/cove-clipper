import { test } from "node:test";
import assert from "node:assert/strict";
import { openClipperTab } from "./openTab.ts";

const page = (label: string | null, spans: string[], click: () => void) => ({
  querySelectorAll: () => [{ getAttribute: (n: string) => (n === "aria-label" ? label : null), querySelectorAll: () => spans.map((textContent) => ({ textContent })), click }],
}) as never;

test("finds the Clipper tab by name in any of Cove's layouts, and is harmless without one", () => {
  let clicks = 0;
  const click = () => void clicks++;
  assert.ok(openClipperTab(page("Clipper", [], click)));
  assert.ok(openClipperTab(page(null, ["Clipper", "2"], click)));
  assert.ok(!openClipperTab(page("History", ["History"], click)));
  assert.equal(clicks, 2);
});
