/**
 * The loaded presets and which one the video tab is using. Module-level, like the options store, so it survives
 * moving between videos. In memory only; the server is the source of truth (see settings/applySettings.ts).
 */
import { DEFAULT_GLOBAL, type GlobalSettings, type Preset } from "./presets.ts";

export interface PresetState {
  loaded: boolean;
  presets: readonly Preset[];
  defaultId: string;
  global: GlobalSettings;
  /** The preset the tab is currently based on ("" until loaded). */
  activeId: string;
}

const INITIAL: PresetState = { loaded: false, presets: [], defaultId: "", global: DEFAULT_GLOBAL, activeId: "" };

let current: PresetState = INITIAL;
const listeners = new Set<() => void>();

export function getPresetState(): PresetState {
  return current;
}

export function setPresetState(next: Partial<PresetState>): void {
  const merged = { ...current, ...next };
  if (Object.keys(merged).every((k) => merged[k as keyof PresetState] === current[k as keyof PresetState])) return;
  current = merged;
  for (const l of [...listeners]) l();
}

export function subscribePresets(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The preset the tab is based on, or null. */
export function activePreset(state: PresetState = current): Preset | null {
  return state.presets.find((p) => p.id === state.activeId) ?? null;
}

/** Test helper. */
export function _resetPresetsForTests(): void {
  current = INITIAL;
  listeners.clear();
}
