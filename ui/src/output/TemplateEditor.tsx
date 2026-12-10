import { useEffect, useRef } from "@cove/runtime/react";
import type { OptionsEditorProps } from "../options/editorProps.ts";
import { matchStyle, type CustomStyle } from "../template/styles.ts";
import { COLLISION_CHOICES, NAME_BASE_CHOICES, isCollisionPolicy, isNameBase } from "../options/options.ts";
import { insertAtCursor } from "../template/insert.ts";
import { TEMPLATE_PRESETS } from "../template/presets.ts";
import { validateTemplate } from "../template/template.ts";
import { TEMPLATE_VARIABLES, type VariableGroup } from "../template/variables.ts";

const CUSTOM = "custom";
/** Option value of a saved style (built-in presets use their plain name). */
const mine = (name: string) => `my:${name}`;

const GROUPS: ReadonlyArray<{ group: VariableGroup; names: typeof TEMPLATE_VARIABLES }> = (() => {
  const order: VariableGroup[] = [];
  for (const v of TEMPLATE_VARIABLES) if (!order.includes(v.group)) order.push(v.group);
  return order.map((group) => ({ group, names: TEMPLATE_VARIABLES.filter((v) => v.group === group) }));
})();

/** File name / sub-folder template: built-in presets, variable chips that insert at the cursor, inline errors, collision policy. */
export interface TemplateEditorProps extends OptionsEditorProps {
  /** The user's saved styles, offered next to the built-in ones. */
  styles?: readonly CustomStyle[];
}

export function TemplateEditor({ value: options, onChange: setOptions, styles = [] }: TemplateEditorProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const pendingCaret = useRef<number | null>(null);
  const errors = validateTemplate(options.template);
  const matching = matchStyle(options.template, styles);
  const selected = matching === null ? CUSTOM : matching.kind === "custom" ? mine(matching.name) : matching.name;

  // After a chip inserts text, put the caret right behind it (the input re-renders with the new value first).
  useEffect(() => {
    const el = inputRef.current;
    if (pendingCaret.current !== null && el) {
      el.focus();
      el.setSelectionRange(pendingCaret.current, pendingCaret.current);
      pendingCaret.current = null;
    }
  }, [options.template]);

  const insert = (name: string) => {
    const el = inputRef.current;
    const start = el?.selectionStart ?? options.template.length;
    const end = el?.selectionEnd ?? start;
    const { text, caret } = insertAtCursor(options.template, start, end, `{{${name}}}`);
    pendingCaret.current = caret;
    setOptions({ template: text });
  };

  return (
    <section className="clipper-section" aria-label="File names">
      <div className="clipper-section-head">
        <h3 className="clipper-subtitle">File names</h3>
      </div>

      <div className="clipper-option-row">
        <label className="clipper-option-label" htmlFor="clipper-template-preset">
          Style
        </label>
        <select
          id="clipper-template-preset"
          className="clipper-input clipper-select"
          value={selected}
          onChange={(e) => {
            const v = e.target.value;
            const own = styles.find((s) => mine(s.name) === v);
            const preset = own ?? TEMPLATE_PRESETS.find((p) => p.name === v);
            if (preset) setOptions({ template: preset.template });
          }}
        >
          <optgroup label="Built-in">
            {TEMPLATE_PRESETS.map((p) => (
              <option key={p.name} value={p.name}>
                {p.name}
              </option>
            ))}
          </optgroup>
          {styles.length > 0 && (
            <optgroup label="My styles">
              {styles.map((s) => (
                <option key={s.name} value={mine(s.name)}>
                  {s.name}
                </option>
              ))}
            </optgroup>
          )}
          <option value={CUSTOM} disabled>
            Custom
          </option>
        </select>
      </div>

      <div className="clipper-option-row">
        <label className="clipper-option-label" htmlFor="clipper-name-base">
          Name from
        </label>
        <select
          id="clipper-name-base"
          className="clipper-input clipper-select"
          value={options.nameBase}
          aria-describedby="clipper-name-base-help"
          onChange={(e) => isNameBase(e.target.value) && setOptions({ nameBase: e.target.value })}
        >
          {NAME_BASE_CHOICES.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
      </div>
      <p id="clipper-name-base-help" className="clipper-small clipper-muted">
        What {"{{name}}"} stands for in your template. A video without a Cove title uses its file name.
      </p>

      <div className="clipper-option-row">
        <label className="clipper-option-label" htmlFor="clipper-template">
          Template
        </label>
        <input
          id="clipper-template"
          ref={inputRef}
          type="text"
          className="clipper-input clipper-mono"
          autoComplete="off"
          spellCheck={false}
          value={options.template}
          aria-invalid={errors.length > 0 || undefined}
          aria-describedby="clipper-template-help"
          onChange={(e) => setOptions({ template: e.target.value })}
        />
      </div>
      <p id="clipper-template-help" className="clipper-small clipper-muted">
        Use / to make sub-folders. The file extension is added automatically.
      </p>
      {errors.length > 0 && (
        <ul className="clipper-errors" role="alert">
          {errors.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      )}

      <details className="clipper-variables">
        <summary>Variables (click to insert)</summary>
        {GROUPS.map(({ group, names }) => (
          <div key={group} className="clipper-chip-group">
            <span className="clipper-small clipper-secondary">{group}</span>
            <div className="clipper-chips">
              {names.map((v) => (
                <button key={v.name} type="button" className="clipper-chip" title={v.description} onClick={() => insert(v.name)}>
                  {v.name}
                </button>
              ))}
            </div>
          </div>
        ))}
        <p className="clipper-small clipper-muted">
          Names are case-sensitive (MM is the month, mm the minutes). Conditionals: {"{{#if clip}}…{{else}}…{{/if}}"}.
        </p>
      </details>

      <div className="clipper-option-row">
        <label className="clipper-option-label" htmlFor="clipper-collision">
          If it exists
        </label>
        <select
          id="clipper-collision"
          className="clipper-input clipper-select"
          value={options.collisionPolicy}
          onChange={(e) => isCollisionPolicy(e.target.value) && setOptions({ collisionPolicy: e.target.value })}
        >
          {COLLISION_CHOICES.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
      </div>
    </section>
  );
}
