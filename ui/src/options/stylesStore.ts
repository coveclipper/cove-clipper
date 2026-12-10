/** The user's saved custom styles, shared by the video tab's Style dropdown. Loaded from the saved settings; read-only here. */
import { sameStyles, type CustomStyle } from "../template/styles.ts";

let current: readonly CustomStyle[] = [];
const listeners = new Set<() => void>();

export function getStyles(): readonly CustomStyle[] {
  return current;
}

export function setStyles(styles: readonly CustomStyle[]): void {
  if (sameStyles(current, styles)) return;
  current = styles;
  for (const l of [...listeners]) l();
}

export function subscribeStyles(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Test helper. */
export function _resetStylesForTests(): void {
  current = [];
  listeners.clear();
}
