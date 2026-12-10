import { useState } from "@cove/runtime/react";
import { FolderOpen } from "@cove/runtime/lucide-react";
import { FolderBrowser } from "./FolderBrowser.tsx";
import { checkFolder } from "../folders/folderApi.ts";
import { parentFolder, pathsEqual } from "../folders/folderPath.ts";
import { describeFolder } from "../folders/folders.ts";
import { rememberFolder } from "../folders/recentFolders.ts";
import { useDefaultFolder, useFolderCheck, useRecentFolders } from "../folders/useFolders.ts";
import { effectiveOutputFolder } from "../options/outputState.ts";
import type { OptionsEditorProps } from "../options/editorProps.ts";

export interface OutputLocationProps extends OptionsEditorProps {
  /** Absolute path of the source video (for the "same folder as the source" warning), or null (settings page). */
  sourcePath?: string | null;
  /** Heading (default "Save to"). */
  title?: string;
  /** Extra explanation under the heading. */
  hint?: string;
  /** DOM id of the folder field; give each instance on one page its own. */
  inputId?: string;
  /** Accessible name of the folder field (default "Output folder"); make it distinct when two are on one page. */
  fieldLabel?: string;
}

/** "Save to" row: folder field, Browse, recent folders, server-side validation. Clips never go next to the source unless chosen. */
export function OutputLocation({ value: options, onChange: setOptions, sourcePath, title = "Save to", hint, inputId = "clipper-folder", fieldLabel = "Output folder" }: OutputLocationProps) {
  const defaults = useDefaultFolder();
  const recent = useRecentFolders();
  const [browsing, setBrowsing] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const effective = effectiveOutputFolder(options.outputFolder, defaults.path);
  const [check, refresh] = useFolderCheck(effective);
  const note = describeFolder(check);
  const sourceFolder = sourcePath ? parentFolder(sourcePath) : null;
  const isSourceFolder = effective !== "" && sourceFolder !== null && pathsEqual(effective, sourceFolder);
  const canCreate = check.status === "ready" && !check.result.exists && check.result.canCreate;

  const choose = (folder: string) => {
    setOptions({ outputFolder: folder });
    rememberFolder(folder);
    setBrowsing(false);
  };

  const create = async () => {
    setCreateError(null);
    try {
      const result = await checkFolder(effective, true);
      if (result.problem) setCreateError(result.problem);
      else rememberFolder(result.path);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : String(err));
    }
    refresh();
  };

  return (
    <section className="clipper-section" aria-label="Output location">
      <div className="clipper-section-head">
        <h3 className="clipper-subtitle">{title}</h3>
        <span className="clipper-small clipper-muted">{hint ?? "A folder on the computer running Cove"}</span>
      </div>

      <div className="clipper-folder-row">
        <input
          id={inputId}
          type="text"
          className="clipper-input clipper-mono"
          aria-label={fieldLabel}
          autoComplete="off"
          spellCheck={false}
          value={options.outputFolder}
          placeholder={defaults.path || "Full folder path, e.g. /home/me/Clips or D:\\Clips"}
          aria-invalid={check.status === "ready" && check.result.problem ? true : undefined}
          onChange={(e) => setOptions({ outputFolder: e.target.value })}
          onBlur={() => {
            if (options.outputFolder.trim() !== "" && check.status === "ready" && check.result.exists && !check.result.problem) {
              rememberFolder(check.result.path);
            }
          }}
        />
        <button type="button" className="clipper-button" onClick={() => setBrowsing((b) => !b)} aria-expanded={browsing}>
          <FolderOpen className="clipper-icon-sm" aria-hidden="true" />
          Browse
        </button>
      </div>

      {recent.length > 0 && (
        <select
          className="clipper-input clipper-select"
          aria-label="Recent folders"
          value=""
          onChange={(e) => e.target.value && choose(e.target.value)}
        >
          <option value="">Recent folders…</option>
          {recent.map((f) => (
            <option key={f} value={f}>
              {f}
            </option>
          ))}
        </select>
      )}

      {browsing && <FolderBrowser start={effective} onSelect={choose} onCancel={() => setBrowsing(false)} />}

      <div className="clipper-small clipper-secondary">
        Saving to:{" "}
        <span className="clipper-mono clipper-break">{effective || "(no folder set)"}</span>
        {options.outputFolder.trim() === "" && effective !== "" && <span className="clipper-muted"> (default)</span>}
      </div>

      {note && (
        <p className="clipper-small" data-kind={note.kind} role={note.kind === "error" ? "alert" : "status"}>
          {note.text}
          {canCreate && (
            <>
              {" "}
              <button type="button" className="clipper-link" onClick={create}>
                Create it now
              </button>
            </>
          )}
        </p>
      )}
      {createError && (
        <p className="clipper-small" data-kind="error" role="alert">
          {createError}
        </p>
      )}
      {isSourceFolder && (
        <p className="clipper-small" data-kind="warning" role="status">
          This is the source video's own folder, so the clips will be saved next to the original.
        </p>
      )}
      {defaults.status === "error" && (
        <p className="clipper-small" data-kind="warning" role="status">
          {defaults.message}
        </p>
      )}
    </section>
  );
}
