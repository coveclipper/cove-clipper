/**
 * Built-in template presets (master plan section 3.4). They use `{{name}}`, which is the source file name or
 * Cove's title depending on the "Name from" setting.
 */
export interface TemplatePreset {
  name: string;
  template: string;
}

export const TEMPLATE_PRESETS: ReadonlyArray<TemplatePreset> = [
  { name: "Flat", template: "{{name}}_{{nn}}_{{in}}-{{out}}" },
  { name: "Folder per video", template: "{{name}}/{{name}}_{{nn}}_{{in}}-{{out}}" },
  { name: "By date", template: "{{y}}/{{y}}-{{MM}}-{{dd}}/{{name}}_{{nn}}" },
  { name: "Folder per video and date", template: "{{name}}/{{date}}/{{#if clip}}{{clip}}{{else}}clip_{{nn}}{{/if}}" },
  { name: "Descriptive", template: "{{#if clip}}{{clip}}{{else}}{{name}}_{{nn}}{{/if}}_{{codec}}_{{res}}" },
  { name: "With segment title", template: "{{name}}_{{in}}-{{out}}_{{segment-title}}" },
];

/** The default template: the "Flat" preset. */
export const DEFAULT_TEMPLATE = TEMPLATE_PRESETS[0].template;
