import { useState } from "@cove/runtime/react";
import {
  MAX_CUSTOM_STYLES, MAX_STYLE_NAME_LENGTH, addStyle, deleteStyle, renameStyle, updateStyleTemplate, validateStyleName, validateStyleTemplate,
  type CustomStyle, type StyleResult,
} from "../template/styles.ts";

export interface StyleManagerProps {
  styles: readonly CustomStyle[];
  onStylesChange: (styles: CustomStyle[]) => void;
  /** The template currently in the File names editor: what "Save as style" and "Update" store. */
  template: string;
  /** Puts a saved style's template into the editor. */
  onUse: (template: string) => void;
}

/** "My styles": save the current template under a name, then rename, update, use or delete saved styles. Saved with the page's Save button. */
export function StyleManager({ styles, onStylesChange, template, onUse }: StyleManagerProps) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<number | null>(null);
  const [renameText, setRenameText] = useState("");
  const [rowError, setRowError] = useState<{ index: number; text: string } | null>(null);

  const apply = (result: StyleResult, fail: (text: string) => void, ok: () => void) => {
    if (result.ok) {
      onStylesChange(result.styles);
      ok();
    } else fail(result.error);
  };

  const save = () =>
    apply(addStyle(styles, name, template), setError, () => {
      setName("");
      setError(null);
    });

  const nameProblem = name.trim() === "" ? null : validateStyleName(name, styles);
  const templateProblem = validateStyleTemplate(template);

  return (
    <section className="clipper-section" aria-label="My styles">
      <div className="clipper-section-head">
        <h3 className="clipper-subtitle">My styles</h3>
        <span className="clipper-small clipper-muted">
          {styles.length} of {MAX_CUSTOM_STYLES}
        </span>
      </div>
      <p className="clipper-small clipper-muted">
        Save the template above under a name and it shows up in the Style list on every video's Clipper tab. Changes here are saved with the Save button below.
      </p>

      <div className="clipper-folder-row">
        <input
          type="text"
          className="clipper-input"
          aria-label="New style name"
          placeholder="Name for the current template"
          maxLength={MAX_STYLE_NAME_LENGTH + 20}
          autoComplete="off"
          value={name}
          aria-invalid={nameProblem !== null || undefined}
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
          }}
          onKeyDown={(e) => e.key === "Enter" && save()}
        />
        <button type="button" className="clipper-button" disabled={name.trim() === "" || nameProblem !== null || templateProblem !== null} onClick={save}>
          Save as style
        </button>
      </div>
      {(error ?? nameProblem ?? (name.trim() !== "" ? templateProblem : null)) && (
        <p className="clipper-small" data-kind="error" role="alert">
          {error ?? nameProblem ?? templateProblem}
        </p>
      )}

      {styles.length === 0 ? (
        <p className="clipper-small clipper-secondary">No saved styles yet.</p>
      ) : (
        <ul className="clipper-style-list">
          {styles.map((s, i) => (
            <li key={s.name} className="clipper-style" aria-label={`Style ${s.name}`}>
              {renaming === i ? (
                <div className="clipper-folder-row">
                  <input
                    type="text"
                    className="clipper-input"
                    aria-label={`New name for ${s.name}`}
                    autoComplete="off"
                    autoFocus
                    value={renameText}
                    onChange={(e) => {
                      setRenameText(e.target.value);
                      setRowError(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") setRenaming(null);
                      if (e.key === "Enter")
                        apply(renameStyle(styles, i, renameText), (t) => setRowError({ index: i, text: t }), () => setRenaming(null));
                    }}
                  />
                  <button
                    type="button"
                    className="clipper-button"
                    onClick={() => apply(renameStyle(styles, i, renameText), (t) => setRowError({ index: i, text: t }), () => setRenaming(null))}
                  >
                    Rename
                  </button>
                  <button type="button" className="clipper-button" onClick={() => setRenaming(null)}>
                    Cancel
                  </button>
                </div>
              ) : (
                <strong className="clipper-style-name clipper-break">{s.name}</strong>
              )}
              <code className="clipper-mono clipper-small clipper-secondary clipper-break">{s.template}</code>
              {renaming !== i && (
                <div className="clipper-style-actions">
                  <button type="button" className="clipper-link" onClick={() => onUse(s.template)}>
                    Use
                  </button>
                  <button
                    type="button"
                    className="clipper-link"
                    onClick={() => {
                      setRenaming(i);
                      setRenameText(s.name);
                      setRowError(null);
                    }}
                  >
                    Rename
                  </button>
                  <button
                    type="button"
                    className="clipper-link"
                    title="Replace this style's template with the one in the editor"
                    disabled={templateProblem !== null || template === s.template}
                    onClick={() => apply(updateStyleTemplate(styles, i, template), (t) => setRowError({ index: i, text: t }), () => setRowError(null))}
                  >
                    Update to current template
                  </button>
                  <button type="button" className="clipper-link" data-variant="danger" onClick={() => onStylesChange(deleteStyle(styles, i))}>
                    Delete
                  </button>
                </div>
              )}
              {rowError?.index === i && (
                <p className="clipper-small" data-kind="error" role="alert">
                  {rowError.text}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
