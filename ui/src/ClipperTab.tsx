import { useEffect, useState, useSyncExternalStore } from "@cove/runtime/react";
import { ClipListEditor } from "./clips/ClipListEditor.tsx";
import { useMarkHotkeys } from "./clips/useMarkHotkeys.ts";
import { OutputOptions } from "./options/OutputOptions.tsx";
import { setOptions } from "./options/optionsStore.ts";
import { PresetPicker } from "./presets/PresetPicker.tsx";
import { applyLoadedSettings } from "./settings/applySettings.ts";
import { useOptions, useStyles } from "./options/useOptions.ts";
import { defaultCrfFor } from "./presets/presets.ts";
import { getPresetState, subscribePresets } from "./presets/presetsStore.ts";
import { loadSettings } from "./settings/settingsApi.ts";
import { OutputLocation } from "./output/OutputLocation.tsx";
import { TemplateEditor } from "./output/TemplateEditor.tsx";
import { TemplatePreview } from "./output/TemplatePreview.tsx";
import { usePlayerSnapshot, useVideoSource } from "./player/usePlayer.ts";
import { formatTime } from "./time/time.ts";
import { activeCount } from "./jobs/jobs.ts";
import { JobsPanel } from "./jobs/JobsPanel.tsx";
import { useSubmitBar } from "./jobs/SubmitBar.tsx";
import { useJobs } from "./jobs/useJobs.ts";

/** Props Cove passes to a video detail tab (see VideoDetailPage.tsx). */
export interface ClipperTabProps {
  entityId: number;
}

/** The Clipper tab: source/player status, then the clip editor. */
export function ClipperTab({ entityId }: ClipperTabProps) {
  const player = usePlayerSnapshot();
  const options = useOptions();
  const styles = useStyles();
  const presetGlobal = useSyncExternalStore(subscribePresets, getPresetState, getPresetState).global;
  const [defaultsError, setDefaultsError] = useState<string | null>(null);
  const [view, setView] = useState<"new" | "jobs">("new");
  const jobs = useJobs();
  const running = activeCount(jobs.jobs);
  // I / O hotkeys only while the New clips view is showing (the Jobs view has no clip fields to mark).
  const markFeedback = useMarkHotkeys(entityId, view === "new");
  const source = useVideoSource(entityId);
  const connected = player.videoId === entityId;
  const scanned = source.status === "ready" ? source.source.duration : 0;
  // Live player duration, else the scanned file duration while the player loads metadata.
  const duration = connected && player.duration > 0 ? player.duration : scanned;
  const submit = useSubmitBar({ videoId: entityId, duration, source, onSubmitted: () => setView("jobs") });

  // Start from the defaults saved in Settings → Extensions → Clipper (skipped once the user has edited by hand).
  useEffect(() => {
    let alive = true;
    loadSettings().then(
      (d) => alive && (applyLoadedSettings(d), setDefaultsError(null)),
      (err: unknown) => alive && setDefaultsError(err instanceof Error ? err.message : String(err)),
    );
    return () => {
      alive = false;
    };
  }, []);

  const resetToDefaults = () => {
    loadSettings().then(
      (d) => (applyLoadedSettings(d, true), setDefaultsError(null)),
      (err: unknown) => setDefaultsError(err instanceof Error ? err.message : String(err)),
    );
  };

  return (
    <div className="clipper-tab">
      <div className="clipper-header">
        <div className="clipper-header-row">
          <h2 className="clipper-title">Clipper</h2>
          <div className="clipper-mono" aria-live="off">
            {connected ? (
              <>
                <span>{formatTime(player.currentTime, { ms: "always" })}</span>
                <span className="clipper-secondary"> / {duration > 0 ? formatTime(duration) : "--:--:--"}</span>
              </>
            ) : (
              <span className="clipper-secondary">Player not ready</span>
            )}
          </div>
        </div>

        {source.status === "loading" && (
          <div className="clipper-skeleton-group" role="status" aria-label="Loading source file">
            <div className="clipper-skeleton" data-short="true" />
          </div>
        )}
        {source.status === "error" && <div className="clipper-small clipper-danger">{source.message}</div>}
        {source.status === "ready" && (
          <div className="clipper-small clipper-secondary">
            <span className="clipper-break clipper-mono" title={source.source.path}>
              {source.source.fileName}
            </span>
            {source.source.inArchive && (
              <div className="clipper-warning">This file is inside an archive and can't be clipped.</div>
            )}
            {!source.source.inArchive && !source.source.exists && (
              <div className="clipper-warning">The file is missing from disk (moved or unmounted?).</div>
            )}
          </div>
        )}
      </div>

      <div className="clipper-tabs" role="tablist" aria-label="Clipper">
        <button type="button" role="tab" id="clipper-tab-new" aria-selected={view === "new"} aria-controls="clipper-panel-new" onClick={() => setView("new")}>
          New clips
        </button>
        <button type="button" role="tab" id="clipper-tab-jobs" aria-selected={view === "jobs"} aria-controls="clipper-panel-jobs" onClick={() => setView("jobs")}>
          Jobs{running > 0 ? ` (${running} active)` : ""}
        </button>
      </div>

      <div className="clipper-tabpanel" role="tabpanel" id="clipper-panel-new" aria-labelledby="clipper-tab-new" hidden={view !== "new"}>
        <ClipListEditor videoId={entityId} duration={duration} currentTime={connected ? player.currentTime : null} onSeek={connected ? player.seek : null} feedback={markFeedback} actionsEnd={submit.button} rowExport={submit} notes={submit.notes} />

        <div className="clipper-small clipper-muted clipper-defaults-note">
          The default preset (Settings → Extensions → Clipper) is selected when this tab opens. Changes here apply to this job unless you save them to the preset.{" "}
          <button type="button" className="clipper-link" onClick={resetToDefaults}>
            Back to the default preset
          </button>
          {defaultsError && (
            <span className="clipper-warning" role="status">
              {" "}
              {defaultsError} Using built-in defaults.
            </span>
          )}
        </div>

        <PresetPicker />

        <OutputOptions value={options} onChange={setOptions} defaultCrfFor={(c) => defaultCrfFor(c, presetGlobal)} />

        <OutputLocation value={options} onChange={setOptions} sourcePath={source.status === "ready" ? source.source.path : null} />

        <TemplateEditor value={options} onChange={setOptions} styles={styles} />

        <TemplatePreview videoId={entityId} source={source.status === "ready" ? source.source : null} duration={duration} />
      </div>

      <div className="clipper-tabpanel" role="tabpanel" id="clipper-panel-jobs" aria-labelledby="clipper-tab-jobs" hidden={view !== "jobs"}>
        {view === "jobs" && <JobsPanel />}
      </div>
    </div>
  );
}
