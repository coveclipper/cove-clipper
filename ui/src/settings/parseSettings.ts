import { normalizeOptions, type ExportOptions } from "../options/options.ts";
import { normalizeStyles, type CustomStyle } from "../template/styles.ts";
import { normalizeGlobal, normalizePresets, pickDefaultId, type GlobalSettings, type Preset } from "../presets/presets.ts";

/** Everything `GET /settings` returns, complete and valid. */
export interface LoadedSettings {
  /** The global fields (folder, collision policy, name from) in the shape the options editors use. Mode/codec/resolution/template here are the built-in defaults and are not used. */
  options: ExportOptions;
  global: GlobalSettings;
  styles: CustomStyle[];
  presets: Preset[];
  defaultPresetId: string;
}

/** Turns server JSON into complete settings; anything missing or invalid falls back to a safe default. */
export function parseSettings(json: unknown): LoadedSettings {
  const obj = typeof json === "object" && json !== null ? (json as Record<string, unknown>) : {};
  const presets = normalizePresets(obj.presets);
  return {
    options: normalizeOptions(json),
    global: normalizeGlobal(json),
    styles: normalizeStyles(obj.customStyles),
    presets,
    defaultPresetId: pickDefaultId(presets, obj.defaultPresetId),
  };
}

/** The body for `PUT /settings`. The old top-level mode/codec/resolution/template mirror the default preset so older readers keep working. */
export function buildSettingsBody(s: Pick<LoadedSettings, "global" | "styles" | "presets" | "defaultPresetId">): Record<string, unknown> {
  const def = s.presets.find((p) => p.id === s.defaultPresetId) ?? s.presets[0];
  return {
    mode: def.mode,
    codec: def.codec,
    resolution: def.resolution,
    template: def.template,
    outputFolder: s.global.outputFolder.trim(),
    collisionPolicy: s.global.collisionPolicy,
    nameBase: s.global.nameBase,
    maxConcurrentJobs: s.global.maxConcurrentJobs,
    crfX264: s.global.crfX264,
    crfX265: s.global.crfX265,
    crfAv1: s.global.crfAv1,
    ffmpegPath: s.global.ffmpegPath.trim(),
    autoSegments: s.global.autoSegments,
    segmentTitleSource: s.global.segmentTitleSource,
    loadFromClipper: s.global.loadFromClipper,
    loadFromUser: s.global.loadFromUser,
    loadFromOtherExtensions: s.global.loadFromOtherExtensions,
    loadFromOther: s.global.loadFromOther,
    tagVideos: s.global.tagVideos,
    videoTagName: s.global.videoTagName,
    customStyles: s.styles,
    defaultPresetId: s.defaultPresetId,
    presets: s.presets.map((p) => ({
      id: p.id,
      name: p.name.trim(),
      mode: p.mode,
      codec: p.codec,
      resolution: p.resolution,
      crf: p.crf,
      outputFolder: p.outputFolder.trim() === "" ? null : p.outputFolder.trim(),
      template: p.template,
    })),
  };
}
