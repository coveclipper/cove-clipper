import { useEffect, useState } from "@cove/runtime/react";
import { OutputOptions } from "../options/OutputOptions.tsx";
import { maxCrf, updateOptions, type ExportOptions } from "../options/options.ts";
import { StyleManager } from "./StyleManager.tsx";
import { OutputLocation } from "../output/OutputLocation.tsx";
import { PreviewPanel } from "../output/TemplatePreview.tsx";
import { TemplateEditor } from "../output/TemplateEditor.tsx";
import {
  MAX_CONCURRENT_JOBS,
  MAX_PRESETS,
  MIN_CONCURRENT_JOBS,
  addPreset,
  BUILT_IN_CRF,
  defaultCrfFor,
  duplicatePreset,
  resetPresets,
  presetNameProblem,
  presetToOptions,
  removePreset,
  replacePreset,
  splitPatch,
  type GlobalSettings,
  type Preset,
} from "../presets/presets.ts";
import { isSegmentTitleSource, SEGMENT_TITLE_CHOICES } from "../clips/segmentTitle.ts";
import { tagExistingVideos } from "../clips/segmentsApi.ts";
import { VERSION } from "../version.ts";
import { clearRecentFolders } from "../folders/recentFolders.ts";
import { backupFileName, buildBackup, parseBackup, MAX_BACKUP_BYTES, type ParsedBackup } from "./backup.ts";
import { applyLoadedSettings } from "./applySettings.ts";
import { buildSettingsBody, type LoadedSettings } from "./parseSettings.ts";
import { loadSettings, saveSettings } from "./settingsApi.ts";

type Load = { status: "loading" } | { status: "error"; message: string } | { status: "ready" };
type Save = { status: "idle" } | { status: "saving" } | { status: "saved" } | { status: "error"; errors: string[] };
type Draft = Pick<LoadedSettings, "global" | "styles" | "presets" | "defaultPresetId">;

const EMPTY: Draft = { global: { outputFolder: "", collisionPolicy: "addNumber", nameBase: "source", maxConcurrentJobs: 1, crfX264: null, crfX265: null, crfAv1: null, ffmpegPath: "", autoSegments: false, segmentTitleSource: "none", loadFromClipper: true, loadFromUser: false, loadFromOtherExtensions: false, loadFromOther: false, tagVideos: false, videoTagName: "cove-clipper_video" }, styles: [], presets: [], defaultPresetId: "" };

const sameDraft = (a: Draft, b: Draft) =>
  a.presets.length === 0 || b.presets.length === 0
    ? a.presets.length === b.presets.length
    : JSON.stringify(buildSettingsBody(a)) === JSON.stringify(buildSettingsBody(b));

const crfText = (v: number | null) => (v === null ? "" : String(v));
const parseCrf = (text: string, previous: number | null): number | null => {
  const t = text.trim();
  if (t === "") return null;
  const n = Number(t);
  return Number.isInteger(n) && n >= 0 && n <= 63 ? n : previous;
};

/**
 * Settings → Extensions → Clipper: presets (what the video tab starts from) and the settings every preset shares.
 * Nothing is saved until "Save"; the server checks everything again and answers with a list of problems.
 */
export function ClipperSettings() {
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [saved, setSaved] = useState<Draft>(EMPTY);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [editId, setEditId] = useState("");
  const [save, setSave] = useState<Save>({ status: "idle" });
  const [confirmReset, setConfirmReset] = useState(false);
  const [pendingImport, setPendingImport] = useState<(ParsedBackup & { ok: true }) | null>(null);
  const [backupMessage, setBackupMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const adopt = (s: LoadedSettings) => {
    const d: Draft = { global: s.global, styles: s.styles, presets: s.presets, defaultPresetId: s.defaultPresetId };
    setSaved(d);
    setDraft(d);
    setEditId((id) => (s.presets.some((p) => p.id === id) ? id : s.defaultPresetId));
  };

  useEffect(() => {
    let alive = true;
    loadSettings().then(
      (s) => {
        if (!alive) return;
        adopt(s);
        setLoad({ status: "ready" });
      },
      (err: unknown) => alive && setLoad({ status: "error", message: err instanceof Error ? err.message : String(err) }),
    );
    return () => {
      alive = false;
    };
  }, []);

  const edit = (next: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...next }));
    setSave({ status: "idle" });
  };
  const setGlobal = (patch: Partial<GlobalSettings>) => edit({ global: { ...draft.global, ...patch } });

  const selected: Preset | undefined = draft.presets.find((p) => p.id === editId) ?? draft.presets[0];
  const nameProblem = selected ? presetNameProblem(selected.name, draft.presets, selected.id) : null;
  const anyNameProblem = draft.presets.some((p) => presetNameProblem(p.name, draft.presets, p.id) !== null);
  const dirty = !sameDraft(draft, saved);
  const [tagging, setTagging] = useState(false);
  const [tagNote, setTagNote] = useState("");

  const editorValue = selected ? { ...presetToOptions(selected, draft.global), outputFolder: selected.outputFolder } : null;
  const onEditor = (patch: Partial<ExportOptions>) => {
    if (!selected || !editorValue) return;
    const { preset, global } = splitPatch(patch);
    const next = updateOptions(editorValue, preset);
    edit({
      presets: replacePreset(draft.presets, {
        ...selected, mode: next.mode, codec: next.codec, resolution: next.resolution, crf: next.crf,
        outputFolder: next.outputFolder, template: next.template,
      }),
      global: { ...draft.global, ...(global.collisionPolicy ? { collisionPolicy: global.collisionPolicy } : {}), ...(global.nameBase ? { nameBase: global.nameBase } : {}) },
    });
  };

  const doReset = () => {
    const r = resetPresets();
    clearRecentFolders();
    edit({ presets: r.presets, defaultPresetId: r.defaultPresetId });
    setEditId(r.defaultPresetId);
    setConfirmReset(false);
  };

  const exportBackup = () => {
    const iso = new Date().toISOString();
    const blob = new Blob([buildBackup(saved, iso)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = backupFileName(iso);
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setBackupMessage({ kind: "ok", text: `Saved ${a.download}${dirty ? " (the last saved settings; unsaved changes are not included)" : ""}.` });
  };

  const chooseImport = async (file: File | undefined) => {
    setPendingImport(null);
    setBackupMessage(null);
    if (!file) return;
    if (file.size > MAX_BACKUP_BYTES) {
      setBackupMessage({ kind: "error", text: "This file is too large to be a Clipper backup." });
      return;
    }
    try {
      const result = parseBackup(await file.text());
      if (!result.ok) setBackupMessage({ kind: "error", text: result.error });
      else setPendingImport(result);
    } catch {
      setBackupMessage({ kind: "error", text: "The file could not be read." });
    }
  };

  const applyImport = () => {
    if (!pendingImport) return;
    const { settings } = pendingImport;
    edit({
      presets: settings.presets,
      defaultPresetId: settings.defaultPresetId,
      styles: settings.styles,
      // The ffmpeg path stays as it is on this computer; it is never taken from a file.
      global: { ...settings.global, ffmpegPath: draft.global.ffmpegPath },
    });
    setEditId(settings.defaultPresetId);
    setBackupMessage({ kind: "ok", text: "Imported into the form. Press Save to keep it, or Discard changes to undo." });
    setPendingImport(null);
  };

  const onSave = async () => {
    setSave({ status: "saving" });
    try {
      const result = await saveSettings(draft);
      if (!result.ok) {
        setSave({ status: "error", errors: result.errors });
        return;
      }
      adopt(result);
      // Open video tabs and the next one start from the new default preset.
      applyLoadedSettings(result, true);
      setSave({ status: "saved" });
    } catch (err) {
      setSave({ status: "error", errors: [err instanceof Error ? err.message : String(err)] });
    }
  };

  if (load.status === "loading") return <div className="clipper-settings clipper-small clipper-muted">Loading Clipper settings…</div>;
  if (load.status === "error") {
    return (
      <div className="clipper-settings">
        <p className="clipper-small clipper-danger" role="alert">
          {load.message}
        </p>
      </div>
    );
  }
  if (!selected || !editorValue) return null;

  return (
    <div className="clipper-settings">
      <p className="clipper-small clipper-secondary">
        Clipper v{VERSION}. A preset is a saved set of output options. The default preset is selected on every video's Clipper tab; you can still pick another or change values there for one job.
      </p>

      <section className="clipper-section" aria-label="Default preset">
        <div className="clipper-section-head">
          <h3 className="clipper-subtitle">Default preset</h3>
        </div>
        <div className="clipper-option-row">
          <label className="clipper-option-label" htmlFor="clipper-default-preset">Default</label>
          <select id="clipper-default-preset" className="clipper-input clipper-select" value={draft.defaultPresetId} onChange={(e) => edit({ defaultPresetId: e.target.value })}>
            {draft.presets.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </div>
      </section>

      <section className="clipper-section" aria-label="Cove segments">
        <div className="clipper-section-head">
          <h3 className="clipper-subtitle">Cove segments</h3>
        </div>
        <label className="clipper-check-row">
          <input type="checkbox" checked={draft.global.autoSegments} onChange={(e) => setGlobal({ autoSegments: e.target.checked })} />
          Create a segment for every exported clip
        </label>
        <p className="clipper-small clipper-muted">
          Same In and Out as the clip, tagged cove-clipper_segment. Off by default.
        </p>
        <div className="clipper-option-row">
          <label className="clipper-option-label" htmlFor="clipper-segment-title">Blank title</label>
          <select id="clipper-segment-title" className="clipper-input clipper-select" value={draft.global.segmentTitleSource}
            onChange={(e) => isSegmentTitleSource(e.target.value) && setGlobal({ segmentTitleSource: e.target.value })}>
            {SEGMENT_TITLE_CHOICES.map((c) => (
              <option key={c.value} value={c.value}>{c.label}</option>
            ))}
          </select>
        </div>
        <p className="clipper-small clipper-muted">
          A title typed in the "Segment title" box under a clip always wins; this is used when the box is blank. To put the title in file names, add
          {" {{segment-title}} "}to the template (or pick the "With segment title" style). With "Clip filename", a blank box adds nothing to the file name.
        </p>
        <h4 className="clipper-subtitle">Load from segments uses</h4>
        {(
          [
            ["loadFromClipper", "Clipper's own segments"],
            ["loadFromUser", "Segments I made in Cove (provider User)"],
            ["loadFromOtherExtensions", "Segments from other extensions"],
            ["loadFromOther", "Everything else (imports and so on)"],
          ] as const
        ).map(([key, label]) => (
          <label key={key} className="clipper-check-row">
            <input
              type="checkbox"
              checked={draft.global[key]}
              // The last remaining source cannot be switched off.
              disabled={draft.global[key] && !(["loadFromClipper", "loadFromUser", "loadFromOtherExtensions", "loadFromOther"] as const).some((k) => k !== key && draft.global[k])}
              onChange={(e) => setGlobal({ [key]: e.target.checked })}
            />
            {label}
          </label>
        ))}
        <h4 className="clipper-subtitle">Video tag</h4>
        <label className="clipper-check-row">
          <input type="checkbox" checked={draft.global.tagVideos} onChange={(e) => setGlobal({ tagVideos: e.target.checked })} />
          Also tag each video that gets a Clipper segment
        </label>
        <div className="clipper-option-row">
          <label className="clipper-option-label" htmlFor="clipper-video-tag">Tag name</label>
          <input id="clipper-video-tag" type="text" className="clipper-input" maxLength={100} value={draft.global.videoTagName}
            onChange={(e) => setGlobal({ videoTagName: e.target.value })} />
        </div>
        <div className="clipper-job-actions">
          <button type="button" className="clipper-button" disabled={dirty || tagging || !saved.global.videoTagName.trim()}
            title={dirty ? "Save your changes first; this uses the saved tag name." : "Adds the tag to every video that already has a Clipper segment."}
            onClick={() => {
              setTagging(true);
              setTagNote("");
              tagExistingVideos().then(setTagNote, (e: unknown) => setTagNote(e instanceof Error ? e.message : String(e))).finally(() => setTagging(false));
            }}>
            Tag existing clipped videos
          </button>
        </div>
        {tagNote && <p className="clipper-small clipper-secondary" role="status">{tagNote}</p>}
        <p className="clipper-small clipper-muted">
          Lets you filter the Videos list by this tag. Changing the name later does not remove the old tag from videos; use the button to apply the new one.
        </p>
      </section>

      <section className="clipper-section" aria-label="Presets">
        <div className="clipper-section-head">
          <h3 className="clipper-subtitle">Presets</h3>
          <span className="clipper-small clipper-muted">Pick a preset to edit it</span>
        </div>
        <div className="clipper-option-row">
          <label className="clipper-option-label" htmlFor="clipper-edit-preset">Edit</label>
          <select id="clipper-edit-preset" className="clipper-input clipper-select" value={selected.id} onChange={(e) => setEditId(e.target.value)}>
            {draft.presets.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </div>
        <div className="clipper-preset-actions">
          <button type="button" className="clipper-button" disabled={draft.presets.length >= MAX_PRESETS}
            onClick={() => { const r = addPreset(draft.presets); edit({ presets: r.presets }); setEditId(r.added.id); }}>
            New preset
          </button>
          <button type="button" className="clipper-button" disabled={draft.presets.length >= MAX_PRESETS}
            onClick={() => { const r = duplicatePreset(draft.presets, selected.id); if (r) { edit({ presets: r.presets }); setEditId(r.added.id); } }}>
            Duplicate
          </button>
          <button type="button" className="clipper-button" disabled={draft.presets.length <= 1}
            title={draft.presets.length <= 1 ? "You need at least one preset" : undefined}
            onClick={() => {
              const r = removePreset(draft.presets, selected.id, draft.defaultPresetId);
              if (!r) return;
              edit({ presets: r.presets, defaultPresetId: r.defaultId });
              setEditId(r.presets[0].id);
            }}>
            Delete
          </button>
        </div>
        <div className="clipper-option-row">
          <label className="clipper-option-label" htmlFor="clipper-preset-name">Name</label>
          <input id="clipper-preset-name" type="text" className="clipper-input" maxLength={60} value={selected.name}
            aria-invalid={nameProblem ? true : undefined}
            onChange={(e) => edit({ presets: replacePreset(draft.presets, { ...selected, name: e.target.value }) })} />
        </div>
        {nameProblem && <p className="clipper-small clipper-field-error" role="alert">{nameProblem}</p>}

        <OutputOptions value={editorValue} onChange={onEditor} defaultCrfFor={(c) => defaultCrfFor(c, draft.global)} />
        <OutputLocation value={editorValue} onChange={onEditor} title="Save to (this preset)" inputId="clipper-preset-folder" fieldLabel="Preset output folder"
          hint="Leave empty to use the default folder below" />
        <TemplateEditor value={editorValue} onChange={onEditor} styles={draft.styles} />
        <StyleManager styles={draft.styles} onStylesChange={(styles) => edit({ styles })} template={editorValue.template} onUse={(template) => onEditor({ template })} />
        <PreviewPanel options={presetToOptions(selected, draft.global)} clips={[]} source={null} segmentTitleSource={draft.global.segmentTitleSource} />
      </section>

      <section className="clipper-section" aria-label="General settings">
        <div className="clipper-section-head">
          <h3 className="clipper-subtitle">All presets</h3>
        </div>
        <OutputLocation value={{ ...editorValue, outputFolder: draft.global.outputFolder }} onChange={(p) => typeof p.outputFolder === "string" && setGlobal({ outputFolder: p.outputFolder })}
          title="Default save folder" inputId="clipper-default-folder" fieldLabel="Default output folder" hint="Used by presets that have no folder of their own" />
        <p className="clipper-small clipper-muted">"If a file exists" and "Name from" (in the file names section above) also apply to every preset.</p>

        <div className="clipper-global-grid">
          <label className="clipper-option-label" htmlFor="clipper-concurrent">Jobs at once</label>
          <select id="clipper-concurrent" className="clipper-input clipper-select" value={draft.global.maxConcurrentJobs}
            onChange={(e) => setGlobal({ maxConcurrentJobs: Number(e.target.value) })}>
            {Array.from({ length: MAX_CONCURRENT_JOBS - MIN_CONCURRENT_JOBS + 1 }, (_, i) => MIN_CONCURRENT_JOBS + i).map((n) => (
              <option key={n} value={n}>{n === 1 ? "1 (one at a time)" : n}</option>
            ))}
          </select>

          {([["crfX264", "x264", "x264"], ["crfX265", "x265", "x265"], ["crfAv1", "av1", "AV1"]] as const).map(([key, codec, label]) => (
            <div key={key} className="clipper-contents">
              <label className="clipper-option-label" htmlFor={`clipper-${key}`}>Default CRF ({BUILT_IN_CRF[codec]}), {label}</label>
              <input id={`clipper-${key}`} type="number" className="clipper-input clipper-crf" min={0} max={maxCrf(codec)} placeholder={String(BUILT_IN_CRF[codec])}
                value={crfText(draft.global[key])} onChange={(e) => setGlobal({ [key]: parseCrf(e.target.value, draft.global[key]) })} />
            </div>
          ))}

          <label className="clipper-option-label" htmlFor="clipper-ffmpeg">ffmpeg path</label>
          <input id="clipper-ffmpeg" type="text" className="clipper-input clipper-mono" autoComplete="off" spellCheck={false}
            placeholder="Automatic (Cove's ffmpeg)" value={draft.global.ffmpegPath} onChange={(e) => setGlobal({ ffmpegPath: e.target.value })} />
        </div>
        <p className="clipper-small clipper-muted">
          More jobs at once is faster on a strong machine but slows everything else down. A CRF here applies to presets that set none (lower = better quality). The ffmpeg path must be the full path to a file named ffmpeg.
        </p>
      </section>

      <section className="clipper-section" aria-label="Backup">
        <div className="clipper-section-head">
          <h3 className="clipper-subtitle">Backup</h3>
        </div>
        <div className="clipper-preset-actions">
          <button type="button" className="clipper-button" onClick={exportBackup}>Export presets and settings</button>
          <label className="clipper-button clipper-file-button">
            Import presets and settings
            <input type="file" accept="application/json,.json" className="clipper-visually-hidden" aria-label="Import presets and settings file"
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void chooseImport(f); }} />
          </label>
        </div>
        <p className="clipper-small clipper-muted">
          Saves your presets, default preset, styles and the shared settings to a .json file you can keep as a backup or move to another Cove. The ffmpeg path is not included.
        </p>
        {backupMessage && (
          <p className="clipper-small" data-kind={backupMessage.kind} role={backupMessage.kind === "error" ? "alert" : "status"}>{backupMessage.text}</p>
        )}
        {pendingImport && (
          <div className="clipper-confirm" role="alertdialog" aria-modal="true" aria-labelledby="clipper-import-title" aria-describedby="clipper-import-text">
            <h4 id="clipper-import-title" className="clipper-subtitle">Import this backup?</h4>
            <p id="clipper-import-text" className="clipper-small">
              The file has {pendingImport.settings.presets.length} preset{pendingImport.settings.presets.length === 1 ? "" : "s"} and {pendingImport.settings.styles.length} saved style{pendingImport.settings.styles.length === 1 ? "" : "s"}.
              Importing replaces all your current presets, styles and shared settings in this form (your ffmpeg path stays). It takes effect when you press Save, and Discard changes undoes it.
            </p>
            {pendingImport.notes.length > 0 && (
              <ul className="clipper-small clipper-warning">{pendingImport.notes.map((n) => (<li key={n}>{n}</li>))}</ul>
            )}
            <div className="clipper-preset-actions">
              <button type="button" className="clipper-button" data-variant="primary" onClick={applyImport}>Replace my settings with this file</button>
              <button type="button" className="clipper-button" autoFocus onClick={() => setPendingImport(null)}>Cancel</button>
            </div>
          </div>
        )}
      </section>

      <section className="clipper-section" aria-label="Reset">
        <button type="button" className="clipper-button" onClick={() => setConfirmReset(true)}>
          Reset to defaults
        </button>
        <span className="clipper-small clipper-muted"> Restores the original presets and clears the recent folders list.</span>
        {confirmReset && (
          <div className="clipper-confirm" role="alertdialog" aria-modal="true" aria-labelledby="clipper-reset-title" aria-describedby="clipper-reset-text">
            <h4 id="clipper-reset-title" className="clipper-subtitle">Reset presets?</h4>
            <p id="clipper-reset-text" className="clipper-small">
              All custom presets will be deleted and the original presets restored (your edits to the built-in presets are lost too). The recent folders list is cleared. This takes effect when you press Save; Discard changes undoes it, except for the recent folders list.
            </p>
            <div className="clipper-preset-actions">
              <button type="button" className="clipper-button" data-variant="primary" onClick={doReset}>Delete custom presets and restore originals</button>
              <button type="button" className="clipper-button" autoFocus onClick={() => setConfirmReset(false)}>Cancel</button>
            </div>
          </div>
        )}
      </section>

      <div className="clipper-savebar" role="group" aria-label="Save settings">
        <button type="button" className="clipper-button" data-variant="primary" disabled={!dirty || anyNameProblem || !draft.global.videoTagName.trim() || save.status === "saving"} onClick={onSave}>
          {save.status === "saving" ? "Saving…" : "Save"}
        </button>
        <button type="button" className="clipper-button" disabled={!dirty || save.status === "saving"}
          onClick={() => { setDraft(saved); setEditId((id) => (saved.presets.some((p) => p.id === id) ? id : saved.defaultPresetId)); setSave({ status: "idle" }); }}>
          Discard changes
        </button>
        {dirty && save.status !== "saving" && <span className="clipper-small clipper-warning">Unsaved changes</span>}
        {save.status === "saved" && !dirty && <span className="clipper-small" data-kind="ok" role="status">Saved</span>}
      </div>
      {save.status === "error" && (
        <ul className="clipper-errors" role="alert">
          {save.errors.map((m) => (<li key={m}>{m}</li>))}
        </ul>
      )}
    </div>
  );
}
