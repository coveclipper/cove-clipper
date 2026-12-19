/**
 * Template engine (pure): parse, validate and render filename/folder templates (master plan section 3).
 * Syntax: `{{variable}}`, `{{#if variable}} ... {{else}} ... {{/if}}`, `/` for subfolders.
 * The C# port is src/Clipper/Templates/TemplateEngine.cs; both run tests/vectors/template.json.
 */
import { asciiLower, isParentSegment, looksAbsolute, MAX_SEGMENT_LENGTH, sanitizeSegment, sanitizeValue } from "./sanitize.ts";
import { isKnownVariable, variableValue, type TemplateContext } from "./variables.ts";

export type TemplateNode =
  | { kind: "text"; text: string }
  | { kind: "var"; name: string }
  | { kind: "if"; name: string; then: TemplateNode[]; otherwise: TemplateNode[] };

export interface RenderResult {
  /** Forward-slash path relative to the output folder, extension included. Empty when `errors` is not empty. */
  relativePath: string;
  errors: string[];
  /** Things changed to make the name fit (a name cut to the length limit). Not errors. */
  notes: string[];
}

export const FILE_CUT_NOTE = `The file name (with its extension) is limited to ${MAX_SEGMENT_LENGTH} characters, so it was shortened.`;
export const FOLDER_CUT_NOTE = `A folder name is limited to ${MAX_SEGMENT_LENGTH} characters, so it was shortened.`;

const WHITESPACE = " \t\r\n";
function trimAscii(s: string): string {
  let a = 0;
  let b = s.length;
  while (a < b && WHITESPACE.includes(s[a])) a++;
  while (b > a && WHITESPACE.includes(s[b - 1])) b--;
  return s.slice(a, b);
}

function unique(items: string[]): string[] {
  return [...new Set(items)];
}

/** Splits a template into text, variables and if/else blocks. Returns syntax errors (not unknown variables). */
export function parseTemplate(template: string): { nodes: TemplateNode[]; errors: string[] } {
  const errors: string[] = [];
  const root: TemplateNode[] = [];
  type Frame = { node: Extract<TemplateNode, { kind: "if" }>; inElse: boolean };
  const stack: Frame[] = [];
  const target = (): TemplateNode[] => {
    const top = stack[stack.length - 1];
    return top ? (top.inElse ? top.node.otherwise : top.node.then) : root;
  };

  let text = "";
  const flush = () => {
    if (text !== "") target().push({ kind: "text", text });
    text = "";
  };

  let i = 0;
  while (i < template.length) {
    const open = template.indexOf("{{", i);
    if (open < 0) {
      text += template.slice(i);
      break;
    }
    text += template.slice(i, open);
    const close = template.indexOf("}}", open + 2);
    if (close < 0) {
      errors.push('Unclosed "{{" in template.');
      text += template.slice(open);
      break;
    }
    const inner = trimAscii(template.slice(open + 2, close));
    i = close + 2;
    flush();

    if (inner === "") {
      errors.push('Empty "{{}}" tag.');
    } else if (inner === "else") {
      const top = stack[stack.length - 1];
      if (!top) errors.push('"{{else}}" without a matching "{{#if}}".');
      else if (top.inElse) errors.push('"{{else}}" used twice in one "{{#if}}".');
      else top.inElse = true;
    } else if (inner === "/if") {
      if (stack.length === 0) errors.push('"{{/if}}" without a matching "{{#if}}".');
      else stack.pop();
    } else if (inner.startsWith("#if") && (inner.length === 3 || WHITESPACE.includes(inner[3]))) {
      const name = trimAscii(inner.slice(3));
      const bad = name === "" || name.split(/[ \t\r\n]/).length > 1;
      if (bad) errors.push('"{{#if}}" needs exactly one variable name.');
      // A malformed #if still opens a block (with an empty name) so its {{/if}} is not reported as stray.
      const node: Extract<TemplateNode, { kind: "if" }> = { kind: "if", name: bad ? "" : name, then: [], otherwise: [] };
      target().push(node);
      stack.push({ node, inElse: false });
    } else if ("#/^!>&@".includes(inner[0])) {
      errors.push(`Unsupported tag "{{${inner}}}".`);
    } else {
      target().push({ kind: "var", name: inner });
    }
  }
  flush();
  for (const frame of stack) errors.push(`Missing "{{/if}}" for "{{#if ${frame.node.name}}}".`);
  return { nodes: root, errors: unique(errors) };
}

function unknownVariables(nodes: TemplateNode[], out: string[]): void {
  for (const n of nodes) {
    if (n.kind === "var") {
      if (!isKnownVariable(n.name)) out.push(`Unknown variable "${n.name}".`);
    } else if (n.kind === "if") {
      if (n.name !== "" && !isKnownVariable(n.name)) out.push(`Unknown variable "${n.name}".`);
      unknownVariables(n.then, out);
      unknownVariables(n.otherwise, out);
    }
  }
}

type Branch = "real" | "then" | "else";

/** Joins the nodes into one string; `branch` forces every if-condition (validation) or evaluates it (real). */
function emit(nodes: TemplateNode[], value: (name: string) => string, isSet: (name: string) => boolean, branch: Branch): string {
  let out = "";
  for (const [i, n] of nodes.entries()) {
    if (n.kind === "text") {
      // A blank {{segment-title}} takes the separator typed just before it with it: "a_{{segment-title}}" gives "a", not "a_".
      const next = nodes[i + 1];
      const blankTitleNext = next?.kind === "var" && next.name === "segment-title" && value(next.name) === "";
      out += blankTitleNext ? n.text.replace(/[_\- ]+$/, "") : n.text;
    }
    else if (n.kind === "var") out += value(n.name);
    else {
      const take = branch === "then" ? true : branch === "else" ? false : isSet(n.name);
      out += emit(take ? n.then : n.otherwise, value, isSet, branch);
    }
  }
  return out;
}

const PLACEHOLDER = "\u0001";

/** `..` or absolute-path problems in the literal (non-variable) text of a joined skeleton. */
function structureErrors(skeleton: string): string[] {
  const errors: string[] = [];
  const path = skeleton.split("\\").join("/");
  if (looksAbsolute(path)) errors.push('Template must be relative (no leading "/" or "\\" and no drive letter).');
  if (path.split("/").some(isParentSegment)) errors.push('Template must not contain ".." path segments.');
  return errors;
}

/** Syntax, unknown variables, `..` segments and absolute paths. Returns readable messages (empty = valid). */
export function validateTemplate(template: string): string[] {
  const { nodes, errors } = parseTemplate(template);
  unknownVariables(nodes, errors);
  if (errors.length > 0) return unique(errors);
  const never = () => false;
  const placeholder = () => PLACEHOLDER;
  return unique([
    ...structureErrors(emit(nodes, placeholder, never, "then")),
    ...structureErrors(emit(nodes, placeholder, never, "else")),
  ]);
}

/**
 * Renders the template for one clip. The result is a relative path with `/` separators: every segment sanitized,
 * the extension appended once, and an empty file name replaced by `{{name}}_{{nn}}` (`clip_{{nn}}` without a name).
 */
export function renderTemplate(template: string, ctx: TemplateContext): RenderResult {
  const { nodes, errors } = parseTemplate(template);
  unknownVariables(nodes, errors);
  if (errors.length > 0) return { relativePath: "", errors: unique(errors), notes: [] };

  const raw = (name: string) => variableValue(name, ctx) ?? "";
  const isSet = (name: string) => sanitizeValue(raw(name)) !== "";

  // Check the literal text of the branches actually taken (variables stand in as a placeholder).
  const structure = structureErrors(emit(nodes, () => PLACEHOLDER, isSet, "real"));
  if (structure.length > 0) return { relativePath: "", errors: structure, notes: [] };

  const rendered = emit(nodes, (name) => sanitizeValue(raw(name)), isSet, "real").split("\\").join("/");
  const parts = rendered.split("/");
  const fileRaw = parts.pop() ?? "";
  const folders = parts.map((p) => sanitizeSegment(p)).filter((p) => p !== "");
  const notes: string[] = [];
  if (parts.some((p) => sanitizeSegment(p, Number.POSITIVE_INFINITY).length > MAX_SEGMENT_LENGTH)) notes.push(FOLDER_CUT_NOTE);

  const ext = sanitizeValue(ctx.ext).replace(/^\.+/, "");
  const suffix = ext === "" ? "" : `.${ext}`;
  const room = MAX_SEGMENT_LENGTH - suffix.length;

  let stemRaw = fileRaw;
  if (suffix !== "" && asciiLower(stemRaw).endsWith(asciiLower(suffix))) stemRaw = stemRaw.slice(0, stemRaw.length - suffix.length);
  let stem = sanitizeSegment(stemRaw, room);
  if (sanitizeSegment(stemRaw, Number.POSITIVE_INFINITY).length > room) notes.push(FILE_CUT_NOTE);
  if (stem === "") {
    const name = sanitizeValue(variableValue("name", ctx) ?? "");
    const nn = variableValue("nn", ctx) ?? "";
    stem = sanitizeSegment(`${name === "" ? "clip" : name}_${nn}`, room);
  }
  return { relativePath: [...folders, stem + suffix].join("/"), errors: [], notes };
}
