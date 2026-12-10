import { Info } from "@cove/runtime/lucide-react";
import {
  CODEC_CHOICES,
  LOSSLESS_NOTE,
  MODE_CHOICES,
  RESOLUTION_CHOICES,
  codecReasons,
  isCodecKey,
  isLossless,
  isResolutionKey,
  maxCrf,
  resolveOptions,
} from "./options.ts";
import type { CodecKey } from "../capabilities/capabilities.ts";
import type { OptionsEditorProps } from "./editorProps.ts";
import { useCapabilities } from "./useOptions.ts";

/** Mode toggle plus codec and resolution dropdowns. */
export interface OutputOptionsProps extends OptionsEditorProps {
  /** The quality a job uses for a codec when the CRF box is empty (shown as the placeholder and in the help text). */
  defaultCrfFor?: (codec: CodecKey) => number;
}

export function OutputOptions({ value: options, onChange: setOptions, defaultCrfFor }: OutputOptionsProps) {
  const capState = useCapabilities();
  const caps = capState.caps;
  const lossless = isLossless(options);
  const reasons = codecReasons(caps);
  const resolved = resolveOptions(options, caps);
  // What the dropdown shows: the codec a job would really use (falls back to x264 when the choice is unavailable).
  const shownCodec = resolved?.codec ?? options.codec;
  const crfDefault = defaultCrfFor?.(shownCodec);
  const fellBack = !lossless && resolved !== null && resolved.codec !== options.codec;

  return (
    <section className="clipper-section" aria-label="Output options">
      <div className="clipper-section-head">
        <h3 className="clipper-subtitle">Output</h3>
      </div>

      <div className="clipper-option-row">
        <span className="clipper-option-label" id="clipper-mode-label">
          Mode
        </span>
        <div className="clipper-segmented" role="radiogroup" aria-labelledby="clipper-mode-label">
          {MODE_CHOICES.map((m) => (
            <label key={m.value} className="clipper-segment" data-checked={options.mode === m.value}>
              <input
                type="radio"
                name="clipper-mode"
                value={m.value}
                checked={options.mode === m.value}
                onChange={() => setOptions({ mode: m.value })}
              />
              {m.label}
            </label>
          ))}
        </div>
        <span className="clipper-info" title={LOSSLESS_NOTE} aria-label={LOSSLESS_NOTE} role="img">
          <Info className="clipper-icon-sm" aria-hidden="true" />
        </span>
      </div>

      <div className="clipper-option-row" data-dimmed={lossless} title={lossless ? LOSSLESS_NOTE : undefined}>
        <label className="clipper-option-label" htmlFor="clipper-codec">
          Codec
        </label>
        <select
          id="clipper-codec"
          className="clipper-input clipper-select"
          value={shownCodec}
          disabled={lossless}
          onChange={(e) => isCodecKey(e.target.value) && setOptions({ codec: e.target.value })}
        >
          {CODEC_CHOICES.map((c) => {
            const reason = reasons[c.value];
            return (
              <option key={c.value} value={c.value} disabled={reason !== null} title={reason ?? undefined}>
                {c.label}
                {reason !== null ? " (unavailable)" : ""}
              </option>
            );
          })}
        </select>
      </div>

      <div className="clipper-option-row" data-dimmed={lossless} title={lossless ? LOSSLESS_NOTE : undefined}>
        <label className="clipper-option-label" htmlFor="clipper-resolution">
          Resolution
        </label>
        <select
          id="clipper-resolution"
          className="clipper-input clipper-select"
          value={options.resolution}
          disabled={lossless}
          onChange={(e) => isResolutionKey(e.target.value) && setOptions({ resolution: e.target.value })}
        >
          {RESOLUTION_CHOICES.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </select>
      </div>

      <div className="clipper-option-row" data-dimmed={lossless} title={lossless ? LOSSLESS_NOTE : undefined}>
        <label className="clipper-option-label" htmlFor="clipper-crf">
          Quality (CRF)
        </label>
        <input
          id="clipper-crf"
          type="number"
          className="clipper-input clipper-crf"
          inputMode="numeric"
          min={0}
          max={maxCrf(shownCodec)}
          step={1}
          value={options.crf ?? ""}
          placeholder={crfDefault === undefined ? "Default" : String(crfDefault)}
          disabled={lossless}
          aria-describedby="clipper-crf-help"
          onChange={(e) => {
            const text = e.target.value.trim();
            setOptions({ crf: text === "" ? null : Number(text) });
          }}
        />
        <span id="clipper-crf-help" className="clipper-small clipper-muted">
          Lower = better quality and a bigger file. Empty = the default{crfDefault === undefined ? "" : ` (${crfDefault})`}.
        </span>
      </div>
      {!lossless && options.crf !== null && options.crf > maxCrf(shownCodec) && (
        <p className="clipper-small clipper-danger" role="alert">
          Quality (CRF) can be at most {maxCrf(shownCodec)} for {CODEC_CHOICES.find((c) => c.value === shownCodec)?.label}.
        </p>
      )}

      {lossless && (
        <p className="clipper-small clipper-secondary" role="note">
          {LOSSLESS_NOTE}
        </p>
      )}
      {fellBack && (
        <p className="clipper-small clipper-warning" role="status">
          {CODEC_CHOICES.find((c) => c.value === options.codec)?.label} is unavailable here, so x264 will be used.
        </p>
      )}
      {!lossless && resolved === null && caps && (
        <p className="clipper-small clipper-danger" role="alert">
          {caps.problem ?? "No usable video encoder was found."} Re-encoding is unavailable; Lossless still works if ffmpeg is installed.
        </p>
      )}
      {capState.status === "error" && (
        <p className="clipper-small clipper-warning" role="status">
          {capState.message} All codecs are shown as selectable until this is resolved.
        </p>
      )}
    </section>
  );
}
