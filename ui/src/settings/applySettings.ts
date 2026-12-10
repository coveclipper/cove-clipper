/**
 * Puts loaded settings into the shared stores. The video tab calls `applyLoadedSettings` on open (the default preset
 * becomes the starting options unless the user already edited by hand), the preset picker calls `selectPreset`, and
 * saving a preset calls `adoptSaved`.
 */
import { getOptions, seedOptions } from "../options/optionsStore.ts";
import { getStyles, setStyles } from "../options/stylesStore.ts";
import { getPresetState, setPresetState, activePreset } from "../presets/presetsStore.ts";
import { presetToOptions, presetWithOptions, replacePreset } from "../presets/presets.ts";
import type { LoadedSettings } from "./parseSettings.ts";

/** Loads presets and styles. Without `force` the options only change while the user has not edited them by hand. */
export function applyLoadedSettings(s: LoadedSettings, force = false): void {
  setStyles(s.styles);
  const previous = getPresetState();
  const def = s.presets.find((p) => p.id === s.defaultPresetId) ?? s.presets[0];
  const applied = seedOptions(presetToOptions(def, s.global), force);
  const keepActive = !applied && s.presets.some((p) => p.id === previous.activeId);
  setPresetState({
    loaded: true,
    presets: s.presets,
    defaultId: def.id,
    global: s.global,
    activeId: keepActive ? previous.activeId : def.id,
  });
}

/** Switches the tab to another preset, replacing the current options (including unsaved edits). */
export function selectPreset(id: string): boolean {
  const state = getPresetState();
  const preset = state.presets.find((p) => p.id === id);
  if (!preset) return false;
  seedOptions(presetToOptions(preset, state.global), true);
  setPresetState({ activeId: id });
  return true;
}

/** Throws away unsaved edits: the options go back to the active preset. */
export function resetToActivePreset(): boolean {
  const active = activePreset();
  return active ? selectPreset(active.id) : false;
}

/** The settings to save so the active preset holds the tab's current values, or null when there is no active preset. */
export function settingsWithActivePresetSaved(): Pick<LoadedSettings, "global" | "styles" | "presets" | "defaultPresetId"> | null {
  const state = getPresetState();
  const active = activePreset(state);
  if (!active) return null;
  return {
    global: state.global,
    styles: [...getStyles()],
    presets: replacePreset(state.presets, presetWithOptions(active, getOptions(), state.global)),
    defaultPresetId: state.defaultId,
  };
}

/** After a successful save from the tab: take the server's presets, keep the tab's current options and active preset. */
export function adoptSaved(s: LoadedSettings): void {
  const previous = getPresetState();
  setStyles(s.styles);
  setPresetState({
    presets: s.presets,
    defaultId: s.defaultPresetId,
    global: s.global,
    activeId: s.presets.some((p) => p.id === previous.activeId) ? previous.activeId : s.defaultPresetId,
  });
}
