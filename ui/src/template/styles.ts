/**
 * Custom styles: named templates the user saves and picks later (Settings → Extensions → Clipper → "My styles").
 * Pure helpers; the server validates again (`ClipperSettings.Validate`), so keep the rules in step with it.
 */
import { TEMPLATE_PRESETS } from "./presets.ts";
import { validateTemplate } from "./template.ts";

export interface CustomStyle {
  name: string;
  template: string;
}

export const MAX_CUSTOM_STYLES = 50;
export const MAX_STYLE_NAME_LENGTH = 60;
export const MAX_TEMPLATE_LENGTH = 500;

/** Built-in preset names plus the dropdown's own "Custom" entry; saved styles cannot use them. */
export const RESERVED_STYLE_NAMES: ReadonlyArray<string> = [...TEMPLATE_PRESETS.map((p) => p.name), "Custom"];

const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;
const key = (name: string) => name.trim().toLowerCase();

/** A clean list from untrusted data (server JSON): valid-looking entries only, names trimmed. */
export function normalizeStyles(data: unknown): CustomStyle[] {
  if (!Array.isArray(data)) return [];
  const out: CustomStyle[] = [];
  for (const item of data) {
    if (typeof item !== "object" || item === null) continue;
    const { name, template } = item as Record<string, unknown>;
    if (typeof name === "string" && typeof template === "string" && name.trim() !== "") out.push({ name: name.trim(), template });
  }
  return out.slice(0, MAX_CUSTOM_STYLES);
}

/** Why `name` cannot be used (null = fine). `ignoreIndex` is the style being renamed. */
export function validateStyleName(name: string, styles: readonly CustomStyle[], ignoreIndex = -1): string | null {
  const n = name.trim();
  if (n === "") return "Give the style a name.";
  if (n.length > MAX_STYLE_NAME_LENGTH) return `The name is too long (at most ${MAX_STYLE_NAME_LENGTH} characters).`;
  if (CONTROL.test(n)) return "The name can't contain control characters.";
  if (RESERVED_STYLE_NAMES.some((r) => key(r) === key(n))) return `"${n}" is the name of a built-in style.`;
  if (styles.some((s, i) => i !== ignoreIndex && key(s.name) === key(n))) return `You already have a style called "${n}".`;
  return null;
}

/** Why `template` cannot be saved as a style (null = fine). */
export function validateStyleTemplate(template: string): string | null {
  if (template.trim() === "") return "The template is empty.";
  if (template.length > MAX_TEMPLATE_LENGTH) return `The template is too long (at most ${MAX_TEMPLATE_LENGTH} characters).`;
  const errors = validateTemplate(template);
  return errors.length > 0 ? `Fix the template first: ${errors[0]}` : null;
}

export type StyleResult = { ok: true; styles: CustomStyle[] } | { ok: false; error: string };

export function addStyle(styles: readonly CustomStyle[], name: string, template: string): StyleResult {
  if (styles.length >= MAX_CUSTOM_STYLES) return { ok: false, error: `You can save at most ${MAX_CUSTOM_STYLES} styles.` };
  const error = validateStyleName(name, styles) ?? validateStyleTemplate(template);
  return error ? { ok: false, error } : { ok: true, styles: [...styles, { name: name.trim(), template }] };
}

export function renameStyle(styles: readonly CustomStyle[], index: number, name: string): StyleResult {
  if (!styles[index]) return { ok: false, error: "That style no longer exists." };
  const error = validateStyleName(name, styles, index);
  return error ? { ok: false, error } : { ok: true, styles: styles.map((s, i) => (i === index ? { ...s, name: name.trim() } : s)) };
}

export function updateStyleTemplate(styles: readonly CustomStyle[], index: number, template: string): StyleResult {
  if (!styles[index]) return { ok: false, error: "That style no longer exists." };
  const error = validateStyleTemplate(template);
  return error ? { ok: false, error } : { ok: true, styles: styles.map((s, i) => (i === index ? { ...s, template } : s)) };
}

export function deleteStyle(styles: readonly CustomStyle[], index: number): CustomStyle[] {
  return styles.filter((_, i) => i !== index);
}

export function sameStyles(a: readonly CustomStyle[], b: readonly CustomStyle[]): boolean {
  return a.length === b.length && a.every((s, i) => s.name === b[i].name && s.template === b[i].template);
}

export type StyleMatch = { kind: "builtin" | "custom"; name: string };

/** Which style a template currently equals: a built-in first, then a saved one; null = a hand-edited ("Custom") template. */
export function matchStyle(template: string, styles: readonly CustomStyle[]): StyleMatch | null {
  const builtin = TEMPLATE_PRESETS.find((p) => p.template === template);
  if (builtin) return { kind: "builtin", name: builtin.name };
  const custom = styles.find((s) => s.template === template);
  return custom ? { kind: "custom", name: custom.name } : null;
}
