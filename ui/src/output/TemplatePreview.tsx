import { useSyncExternalStore } from "@cove/runtime/react";
import { getPresetState, subscribePresets } from "../presets/presetsStore.ts";
import type { SegmentTitleSource } from "../clips/segmentTitle.ts";
import { resolveOptions, type ExportOptions } from "../options/options.ts";
import { useCapabilities, useOptions } from "../options/useOptions.ts";
import { effectiveOut, validRows } from "../clips/clipList.ts";
import { useClipList } from "../clips/useClipList.ts";
import type { VideoSource } from "../player/playerBridge.ts";
import { MAX_SEGMENT_LENGTH } from "../template/sanitize.ts";
import { buildPreview, type PreviewClip } from "../template/preview.ts";

export interface TemplatePreviewProps {
  videoId: number;
  source: VideoSource | null;
  /** Video duration in seconds (0 = unknown); decides which rows are valid. */
  duration: number;
}

/** Live list of the file names the current rows, options and template would produce. */
export function TemplatePreview({ videoId, source, duration }: TemplatePreviewProps) {
  const options = useOptions();
  const [state] = useClipList(videoId);
  const clips = validRows(state, duration).map((r) => ({ name: r.name, in: r.in ?? 0, out: effectiveOut(r.out ?? 0, duration), segmentTitle: r.segmentTitle }));
  const { global } = useSyncExternalStore(subscribePresets, getPresetState, getPresetState);
  return <PreviewPanel options={options} clips={clips} source={source} segmentTitleSource={global.segmentTitleSource} />;
}

export interface PreviewPanelProps {
  options: ExportOptions;
  clips: PreviewClip[];
  source: VideoSource | null;
  segmentTitleSource?: SegmentTitleSource;
}

/** The preview list itself. With no clips it shows made-up example rows (the settings page always does). */
export function PreviewPanel({ options, clips, source, segmentTitleSource }: PreviewPanelProps) {
  const { caps } = useCapabilities();
  // Show the codec a job would really use (an unavailable choice falls back to x264).
  const effective = resolveOptions(options, caps) ?? options;
  const preview = buildPreview({
    options: effective,
    clips,
    source: source ? { fileName: source.fileName, path: source.path, title: source.title } : null,
    now: new Date(),
    segmentTitleSource,
  });

  return (
    <section className="clipper-section" aria-label="File name preview">
      <div className="clipper-section-head">
        <h3 className="clipper-subtitle">Preview</h3>
        {preview.sample && preview.errors.length === 0 && <span className="clipper-small clipper-muted">Example, add clips to see yours</span>}
      </div>
      {preview.errors.length > 0 ? (
        <p className="clipper-small clipper-secondary">Fix the template to see a preview.</p>
      ) : (
        <ol className="clipper-preview">
          {preview.items.map((item) => (
            <li key={item.index} data-sample={preview.sample || undefined}>
              <span className="clipper-small clipper-secondary">#{item.index}</span>
              <span className="clipper-mono clipper-break">{item.relativePath}</span>
              {item.duplicateOf !== null && (
                <span className="clipper-small clipper-warning">same name as #{item.duplicateOf}, the collision setting applies</span>
              )}
              {item.notes.map((n) => (
                <span key={n} className="clipper-small clipper-warning">{n}</span>
              ))}
            </li>
          ))}
        </ol>
      )}
      <p className="clipper-small clipper-muted">Each file or folder name can have at most {MAX_SEGMENT_LENGTH} characters (the extension counts); longer names are shortened and marked here.</p>
    </section>
  );
}
