// Stand-in for @cove/runtime/components (harness only): a tiny copy of Cove's keyboard resolution rules.
//  - ignores typing in INPUT/TEXTAREA/SELECT/contenteditable, matches "Ctrl+i" as a different key than "i",
//  - highest surface priority wins (local 40 beats detail 20), like KeyboardShortcutProvider.
//  - window.__keyBindings = { "<action id>": ["u"] } simulates the user's rebinding in Cove's settings.
import { useEffect } from "./react.js";
const PRIORITY = { global: 0, page: 10, detail: 20, list: 30, player: 30, local: 40, viewer: 50, overlay: 60 };
window.__regs = window.__regs || new Set();
window.__coveKeys = window.__coveKeys || { i: 0, o: 0 };
// Cove's own detail-page shortcuts that collide with Clipper's defaults.
if (!window.__coveRegs) {
  window.__coveRegs = [
    { id: "detail.fileInfo", keys: "i", surface: "detail", action: () => window.__coveKeys.i++ },
    { id: "detail.favorite", keys: "o", surface: "detail", action: () => window.__coveKeys.o++ },
  ];
  for (const r of window.__coveRegs) window.__regs.add(r);
  window.addEventListener("keydown", (e) => {
    const t = e.target;
    if (t && (["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName) || t.isContentEditable)) return;
    const stroke = (e.ctrlKey || e.metaKey ? "Ctrl+" : "") + (e.altKey ? "Alt+" : "") + e.key;
    const hits = [...window.__regs].filter((r) => (r.id === undefined || r.id.startsWith("legacy:") || window.__declaredActions.has(r.id)) && ((window.__keyBindings || {})[r.id] ?? [r.keys]).includes(stroke));
    if (hits.length === 0) return;
    const top = Math.max(...hits.map((r) => PRIORITY[r.surface ?? "page"]));
    const winner = hits.filter((r) => PRIORITY[r.surface ?? "page"] === top).at(-1);
    e.preventDefault(); e.stopImmediatePropagation();
    winner.action();
  }, true);
}
// Like Cove's provider: a registration whose id is not a declared action (and not "legacy:") is ignored. Declared ids are the
// manifest ids WITH Cove's "extension:<extension id>:" prefix.
window.__declaredActions = window.__declaredActions || new Set(["extension:com.coveclipper.clipper:clipper.markIn", "extension:com.coveclipper.clipper:clipper.markOut", "detail.fileInfo", "detail.favorite"]);
export function useKeySequence(bindings, enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    const mine = bindings.map((b) => ({ ...b }));
    for (const r of mine) window.__regs.add(r);
    return () => { for (const r of mine) window.__regs.delete(r); };
  }, [bindings, enabled]);
}
