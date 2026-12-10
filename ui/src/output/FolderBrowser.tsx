import { useEffect, useState } from "@cove/runtime/react";
import { ArrowUp, Folder } from "@cove/runtime/lucide-react";
import { FolderApiError, browseFolders } from "../folders/folderApi.ts";
import { lastSegment, parentFolder } from "../folders/folderPath.ts";

export interface FolderBrowserProps {
  /** Folder to open first; missing folders fall back to their nearest existing parent. */
  start: string;
  onSelect: (folder: string) => void;
  onCancel: () => void;
}

type View = { status: "loading" } | { status: "ready"; path: string; folders: string[] } | { status: "error"; message: string };

/** Lists sub-folders through Cove's file browser API (the same server-side view Cove itself offers). */
export function FolderBrowser({ start, onSelect, onCancel }: FolderBrowserProps) {
  const [target, setTarget] = useState<string | undefined>(start.trim() || undefined);
  const [view, setView] = useState<View>({ status: "loading" });

  useEffect(() => {
    let alive = true;
    setView({ status: "loading" });
    (async () => {
      let path = target;
      // A typed folder may not exist yet: climb to the nearest parent that does.
      for (let i = 0; i < 16; i++) {
        try {
          const result = await browseFolders(path);
          if (alive) setView({ status: "ready", path: result.path, folders: result.folders });
          return;
        } catch (err) {
          if (err instanceof FolderApiError && err.kind === "notfound" && path) {
            path = parentFolder(path) ?? undefined;
            continue;
          }
          if (alive) setView({ status: "error", message: err instanceof Error ? err.message : String(err) });
          return;
        }
      }
      if (alive) setView({ status: "error", message: "Could not find a folder to open." });
    })();
    return () => {
      alive = false;
    };
  }, [target]);

  const path = view.status === "ready" ? view.path : "";
  const up = path ? parentFolder(path) : null;

  return (
    <div className="clipper-browser" role="dialog" aria-label="Choose output folder">
      <div className="clipper-browser-head">
        <button
          type="button"
          className="clipper-icon-button"
          title="Up one folder"
          aria-label="Up one folder"
          disabled={up === null}
          onClick={() => up !== null && setTarget(up)}
        >
          <ArrowUp className="clipper-icon" aria-hidden="true" />
        </button>
        <span className="clipper-mono clipper-small clipper-break" aria-live="polite">
          {view.status === "loading" ? "Loading…" : view.status === "error" ? "" : path || "Your home folder"}
        </span>
      </div>

      {view.status === "error" && (
        <p className="clipper-small clipper-danger" role="alert">
          {view.message}
        </p>
      )}
      {view.status === "ready" && (
        <ul className="clipper-browser-list">
          {view.folders.length === 0 && <li className="clipper-small clipper-muted">No sub-folders.</li>}
          {view.folders.map((f) => (
            <li key={f}>
              <button type="button" className="clipper-browser-item" onClick={() => setTarget(f)}>
                <Folder className="clipper-icon-sm" aria-hidden="true" />
                <span>{lastSegment(f) || f}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="clipper-browser-actions">
        <button type="button" className="clipper-button" data-variant="primary" disabled={!path} onClick={() => onSelect(path)}>
          Use this folder
        </button>
        <button type="button" className="clipper-button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
