/**
 * The single, shared `options` object for the next job. Module-level so the tab, hotkeys and the
 * job submit (Step 11) all read the same value. In memory only; it starts from the defaults saved in
 * Settings → Extensions → Clipper (see `seedOptions`).
 */
import { DEFAULT_OPTIONS, normalizeOptions, updateOptions, type ExportOptions } from "./options.ts";

let current: ExportOptions = DEFAULT_OPTIONS;
/** True once the user changed something by hand; saved defaults then no longer overwrite their choices. */
let touched = false;
const listeners = new Set<() => void>();

export function getOptions(): ExportOptions {
  return current;
}

function emit(): void {
  for (const l of [...listeners]) l();
}

/** A change made by the user (or a hotkey): updates the options and marks them as hand-edited. */
export function setOptions(patch: Partial<ExportOptions>): void {
  const next = updateOptions(current, patch);
  if (next === current) return;
  current = next;
  touched = true;
  emit();
}

/**
 * Starts from the saved defaults. Without `force` it only applies while the user has not changed anything
 * in this session (returns false then); with `force` (saving new defaults, or "Reset to defaults") it replaces everything.
 */
export function seedOptions(defaults: unknown, force = false): boolean {
  if (touched && !force) return false;
  const next = normalizeOptions(defaults);
  touched = false;
  if (next === current || updateOptions(current, next) === current) return true;
  current = next;
  emit();
  return true;
}

export function subscribeOptions(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Test helper. */
export function _resetOptionsForTests(): void {
  current = DEFAULT_OPTIONS;
  touched = false;
  listeners.clear();
}
