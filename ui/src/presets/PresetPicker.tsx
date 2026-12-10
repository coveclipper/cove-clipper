import { useState, useSyncExternalStore } from "@cove/runtime/react";
import { useOptions } from "../options/useOptions.ts";
import { activePreset, getPresetState, subscribePresets } from "./presetsStore.ts";
import { presetDiffers } from "./presets.ts";
import { adoptSaved, resetToActivePreset, selectPreset, settingsWithActivePresetSaved } from "../settings/applySettings.ts";
import { loadSettings, saveSettings } from "../settings/settingsApi.ts";

/** Preset dropdown for the video tab, with a "modified" marker and Save changes / Discard changes. */
export function PresetPicker() {
  const state = useSyncExternalStore(subscribePresets, getPresetState, getPresetState);
  const options = useOptions();
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const active = activePreset(state);
  if (!state.loaded || !active) return null;
  const modified = presetDiffers(options, active, state.global);

  const save = async () => {
    setBusy(true);
    setErrors([]);
    try {
      // Save on top of what the server has now, so edits made elsewhere (other tab, settings page) are not overwritten.
      const fresh = await loadSettings();
      const toSave = settingsWithActivePresetSaved();
      if (!toSave) return;
      const mine = toSave.presets.find((p) => p.id === active.id);
      const merged = {
        ...fresh,
        presets: mine && fresh.presets.some((p) => p.id === active.id) ? fresh.presets.map((p) => (p.id === active.id ? mine : p)) : toSave.presets,
      };
      const result = await saveSettings(merged);
      if (!result.ok) setErrors(result.errors);
      else adoptSaved(result);
    } catch (err) {
      setErrors([err instanceof Error ? err.message : String(err)]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="clipper-section clipper-preset-picker" aria-label="Preset">
      <div className="clipper-option-row">
        <label className="clipper-option-label" htmlFor="clipper-preset">
          Preset
        </label>
        <select
          id="clipper-preset"
          className="clipper-input clipper-select"
          value={active.id}
          onChange={(e) => selectPreset(e.target.value)}
        >
          {state.presets.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
              {p.id === state.defaultId ? " (default)" : ""}
            </option>
          ))}
        </select>
        {modified && (
          <span className="clipper-small clipper-warning" role="status">
            modified
          </span>
        )}
      </div>
      {modified && (
        <div className="clipper-savebar">
          <button type="button" className="clipper-button" disabled={busy} onClick={save}>
            {busy ? "Saving…" : "Save changes to preset"}
          </button>
          <button type="button" className="clipper-button" disabled={busy} onClick={() => resetToActivePreset()}>
            Discard changes
          </button>
        </div>
      )}
      {errors.length > 0 && (
        <ul className="clipper-errors" role="alert">
          {errors.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
