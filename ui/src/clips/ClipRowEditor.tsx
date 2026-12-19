import { Crosshair, Trash2 } from "@cove/runtime/lucide-react";
import { formatTime } from "../time/time.ts";
import type { ClipListAction, ClipRow, RowValidation, TimeField } from "./clipList.ts";


export interface ClipRowEditorProps {
  row: ClipRow;
  index: number;
  validation: RowValidation;
  dispatch: (action: ClipListAction) => void;
  /** Live player time, or null when the player is not connected (grab buttons disabled). */
  currentTime: number | null;
  active: boolean;
  /** Jumps the player to a time; null when the player is not connected (Go buttons disabled). */
  onSeek?: ((seconds: number) => void) | null;
  /** Which field to flash (a hotkey just set it), with a counter that changes on every mark. */
  flash?: { field: TimeField; seq: number } | null;
  /** Placeholder of the segment title box, or null when the box is not needed. */
  segmentTitleHint?: string | null;
  looping?: boolean;
  onExport?: (() => void) | null;
  exportBlockers?: string[];
  exportStatus?: string | null;
  onLoop?: (() => void) | null;
}

export function ClipRowEditor({ row, index, validation, dispatch, currentTime, active, onSeek, flash, segmentTitleHint, looping, onLoop, onExport, exportBlockers = [], exportStatus }: ClipRowEditorProps) {
  const label = `Clip ${index + 1}`;

  const timeField = (field: TimeField, title: string) => {
    const text = field === "in" ? row.inText : row.outText;
    const value = field === "in" ? row.in : row.out;
    const error = field === "in" ? validation.inError : validation.outError;
    const bad = !!error || !!validation.rangeError;
    const inputId = `clipper-${row.id}-${field}`;
    return (
      <div className="clipper-time-field">
        <label htmlFor={inputId} className="clipper-time-label">
          {title}
        </label>
        <input
          id={inputId}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          spellCheck={false}
          placeholder="hh:mm:ss"
          value={text}
          aria-invalid={bad || undefined}
          data-flash={flash && flash.field === field ? (flash.seq % 2 === 0 ? "a" : "b") : undefined}
          aria-label={`${label} ${title} time`}
          className="clipper-input clipper-mono"
          onFocus={() => dispatch({ type: "focus", id: row.id })}
          onChange={(e) => dispatch({ type: "editText", id: row.id, field, text: e.target.value })}
          onBlur={() => dispatch({ type: "commit", id: row.id, field })}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
        />
        <button
          type="button"
          className="clipper-text-button"
          disabled={!onSeek || value === null}
          title={!onSeek ? "Player not ready" : value === null ? `Set ${title} first` : `Jump the player to ${title} (${formatTime(value)})`}
          aria-label={`Jump the player to ${label} ${title}`}
          onClick={() => onSeek && value !== null && onSeek(value)}
        >
          Go
        </button>
        <button
          type="button"
          className="clipper-icon-button"
          disabled={currentTime === null}
          title={
            currentTime === null
              ? "Player not ready"
              : `Set ${title} to the current time (${formatTime(currentTime)})`
          }
          aria-label={`Set ${label} ${title} to the current time`}
          onClick={() => currentTime !== null && dispatch({ type: "setTime", id: row.id, field, seconds: currentTime })}
        >
          <Crosshair className="clipper-icon" aria-hidden="true" />
        </button>
      </div>
    );
  };

  const errors = [validation.inError && `In: ${validation.inError}`, validation.outError && `Out: ${validation.outError}`, validation.rangeError].filter(
    Boolean,
  ) as string[];

  const warning = validation.warning;

  return (
    <li
      className="clipper-row"
      data-active={active}
      aria-label={label}
    >
      <div className="clipper-row-head">
        <span className="clipper-row-index" aria-hidden="true">
          #{index + 1}
        </span>
        {onExport && (
          <button type="button" className="clipper-button" aria-label={`Export ${label}`} disabled={exportBlockers.length > 0}
            title={exportBlockers.join(" ") || "Export only this clip. The draft list stays as it is."} onClick={onExport}>
            Export clip
          </button>
        )}
        {exportStatus && <span className="clipper-small clipper-secondary" role="status">{exportStatus}</span>}
        <span className="clipper-length clipper-mono" title="Clip length">
          Length {validation.duration !== null ? formatTime(validation.duration) : "--:--:--"}
        </span>
        <button
          type="button"
          className="clipper-icon-button"
          data-variant="danger"
          title="Delete clip"
          aria-label={`Delete ${label}`}
          onClick={() => dispatch({ type: "remove", id: row.id })}
        >
          <Trash2 className="clipper-icon" aria-hidden="true" />
        </button>
      </div>
      <div className="clipper-row-times">
        {timeField("in", "In")}
        {timeField("out", "Out")}
      </div>
      <input
        type="text"
        placeholder="Clip name (optional)"
        aria-label={`${label} name`}
        value={row.name}
        maxLength={200}
        className="clipper-input"
        onFocus={() => dispatch({ type: "focus", id: row.id })}
        onChange={(e) => dispatch({ type: "setName", id: row.id, name: e.target.value })}
      />
      {onLoop && row.in !== null && row.out !== null && row.out > row.in && (
        <button type="button" className="clipper-link clipper-small" aria-pressed={looping} onClick={onLoop}>
          {looping ? "Stop loop" : "Loop preview"}
        </button>
      )}
      {segmentTitleHint && (
        <input
          type="text"
          placeholder={segmentTitleHint}
          aria-label={`${label} segment title`}
          value={row.segmentTitle}
          maxLength={200}
          className="clipper-input"
          onFocus={() => dispatch({ type: "focus", id: row.id })}
          onChange={(e) => dispatch({ type: "setSegmentTitle", id: row.id, title: e.target.value })}
        />
      )}
      {errors.length > 0 && (
        <ul className="clipper-errors" role="alert">
          {errors.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      )}
      {warning && (
        <p className="clipper-small clipper-warning" role="status">
          {warning}
        </p>
      )}
    </li>
  );
}
