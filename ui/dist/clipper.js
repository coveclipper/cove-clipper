// src/openTab.ts
function openClipperTab(root = document) {
  const isClipper = (v) => v?.replace(/\s*\(\d+\)$/, "").trim() === "Clipper";
  const tab = Array.from(root.querySelectorAll('[role="tab"]')).find(
    (t) => [t.getAttribute("aria-label"), t.getAttribute("title"), ...Array.from(t.querySelectorAll("span"), (s) => s.textContent)].some(isClipper)
  );
  tab?.click();
  return !!tab;
}

// src/ClipperTab.tsx
import { useEffect as useEffect12, useState as useState12, useSyncExternalStore as useSyncExternalStore9 } from "@cove/runtime/react";

// src/clips/ClipListEditor.tsx
import { Plus } from "@cove/runtime/lucide-react";
import { useEffect as useEffect2, useRef, useState as useState2, useSyncExternalStore as useSyncExternalStore3 } from "@cove/runtime/react";

// src/options/useOptions.ts
import { useEffect, useState, useSyncExternalStore } from "@cove/runtime/react";

// src/capabilities/capabilitiesApi.ts
import { extensionFetch } from "@cove/runtime/api";
var API_BASE = "/api/ext/com.coveclipper.clipper";
var cached = null;
function loadCapabilities(refresh = false) {
  if (!cached || refresh) {
    const p = (async () => {
      const res = await extensionFetch(`${API_BASE}/capabilities${refresh ? "?refresh=true" : ""}`);
      if (!res.ok) throw new Error(`Could not check ffmpeg capabilities (HTTP ${res.status}).`);
      return await res.json();
    })();
    p.catch(() => {
      if (cached === p) cached = null;
    });
    cached = p;
  }
  return cached;
}

// src/capabilities/capabilities.ts
function codecAvailability(caps, codec) {
  switch (codec) {
    case "x264":
      return caps.x264;
    case "x265":
      return caps.x265;
    case "x265gpu":
      return caps.x265Gpu;
    case "av1":
      return caps.av1;
  }
}
function codecDisabledReason(caps, codec) {
  if (!caps) return null;
  const a = codecAvailability(caps, codec);
  return a.available ? null : a.reason ?? "Not available on this machine.";
}
function usableCodec(caps, wanted) {
  if (!caps || codecAvailability(caps, wanted).available) return wanted;
  return caps.x264.available ? "x264" : null;
}

// src/template/presets.ts
var TEMPLATE_PRESETS = [
  { name: "Flat", template: "{{name}}_{{nn}}_{{in}}-{{out}}" },
  { name: "Folder per video", template: "{{name}}/{{name}}_{{nn}}_{{in}}-{{out}}" },
  { name: "By date", template: "{{y}}/{{y}}-{{MM}}-{{dd}}/{{name}}_{{nn}}" },
  { name: "Folder per video and date", template: "{{name}}/{{date}}/{{#if clip}}{{clip}}{{else}}clip_{{nn}}{{/if}}" },
  { name: "Descriptive", template: "{{#if clip}}{{clip}}{{else}}{{name}}_{{nn}}{{/if}}_{{codec}}_{{res}}" },
  { name: "With segment title", template: "{{name}}_{{in}}-{{out}}_{{segment-title}}" }
];
var DEFAULT_TEMPLATE = TEMPLATE_PRESETS[0].template;

// src/template/sanitize.ts
var MAX_SEGMENT_LENGTH = 200;
var RESERVED = /* @__PURE__ */ new Set([
  "CON",
  "PRN",
  "AUX",
  "NUL",
  "COM1",
  "COM2",
  "COM3",
  "COM4",
  "COM5",
  "COM6",
  "COM7",
  "COM8",
  "COM9",
  "LPT1",
  "LPT2",
  "LPT3",
  "LPT4",
  "LPT5",
  "LPT6",
  "LPT7",
  "LPT8",
  "LPT9"
]);
var ILLEGAL = '<>:"|?*\\/';
function isControl(code) {
  return code <= 31 || code === 127;
}
function isSpace(code) {
  return code === 32 || code === 160 || code >= 8192 && code <= 8202 || code === 12288;
}
function asciiUpper(s) {
  let out = "";
  for (const ch of s) out += ch >= "a" && ch <= "z" ? ch.toUpperCase() : ch;
  return out;
}
function asciiLower(s) {
  let out = "";
  for (const ch of s) out += ch >= "A" && ch <= "Z" ? ch.toLowerCase() : ch;
  return out;
}
function sanitizeValue(value) {
  let out = "";
  let lastSpace = true;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (isControl(code) || isSpace(code)) {
      if (!lastSpace) out += " ";
      lastSpace = true;
      continue;
    }
    out += ILLEGAL.includes(value[i]) ? "_" : value[i];
    lastSpace = false;
  }
  return out.endsWith(" ") ? out.slice(0, -1) : out;
}
function trimTrailingDotsAndSpaces(s) {
  let end = s.length;
  while (end > 0 && (s[end - 1] === "." || s[end - 1] === " ")) end--;
  return s.slice(0, end);
}
function sanitizeSegment(segment, maxLength = MAX_SEGMENT_LENGTH) {
  let s = trimTrailingDotsAndSpaces(sanitizeValue(segment));
  const dot = s.indexOf(".");
  const baseName2 = trimTrailingDotsAndSpaces(dot >= 0 ? s.slice(0, dot) : s);
  if (RESERVED.has(asciiUpper(baseName2))) s = "_" + s;
  if (s.length > maxLength) {
    s = s.slice(0, Math.max(0, maxLength));
    const last = s.charCodeAt(s.length - 1);
    if (last >= 55296 && last <= 56319) s = s.slice(0, -1);
    s = trimTrailingDotsAndSpaces(s);
  }
  return s;
}
function looksAbsolute(path) {
  if (path.startsWith("/") || path.startsWith("\\")) return true;
  const c = path.charCodeAt(0);
  const isLetter = c >= 65 && c <= 90 || c >= 97 && c <= 122;
  return path.length >= 2 && isLetter && path[1] === ":";
}
function isParentSegment(segment) {
  return segment.split(" ").join("") === "..";
}

// src/template/resolve.ts
var DEFAULT_COLLISION_POLICY = "addNumber";

// src/options/options.ts
var DEFAULT_OPTIONS = {
  mode: "reencode",
  codec: "x264",
  resolution: "480p",
  crf: null,
  outputFolder: "",
  template: DEFAULT_TEMPLATE,
  collisionPolicy: DEFAULT_COLLISION_POLICY,
  nameBase: "source"
};
var NAME_BASE_CHOICES = [
  { value: "source", label: "Source file name" },
  { value: "title", label: "Cove title" }
];
function isNameBase(v) {
  return NAME_BASE_CHOICES.some((c) => c.value === v);
}
var COLLISION_CHOICES = [
  { value: "addNumber", label: "Add a number (name (2))" },
  { value: "skip", label: "Skip the clip" },
  { value: "overwrite", label: "Overwrite the file" }
];
function isCollisionPolicy(v) {
  return COLLISION_CHOICES.some((c) => c.value === v);
}
var MODE_CHOICES = [
  { value: "reencode", label: "Re-encode" },
  { value: "lossless", label: "Lossless" }
];
var CODEC_CHOICES = [
  { value: "x264", label: "x264" },
  { value: "x265", label: "x265 (CPU)" },
  { value: "x265gpu", label: "x265 (GPU)" },
  { value: "av1", label: "AV1 (CPU)" }
];
var RESOLUTION_CHOICES = [
  { value: "360p", label: "360p" },
  { value: "480p", label: "480p" },
  { value: "720p", label: "720p" },
  { value: "1080p", label: "1080p" },
  { value: "source", label: "No change" }
];
var LOSSLESS_NOTE = "Lossless copies the video without re-encoding, so cuts snap to the nearest preceding keyframe and the clip may start slightly early. Codec and resolution do not apply.";
function isCodecKey(v) {
  return CODEC_CHOICES.some((c) => c.value === v);
}
function isResolutionKey(v) {
  return RESOLUTION_CHOICES.some((c) => c.value === v);
}
function maxCrf(codec) {
  return codec === "av1" ? 63 : 51;
}
function validCrf(v) {
  if (v === null) return null;
  return typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 63 ? v : void 0;
}
function updateOptions(prev, patch) {
  const next = {
    mode: patch.mode === "reencode" || patch.mode === "lossless" ? patch.mode : prev.mode,
    codec: isCodecKey(patch.codec) ? patch.codec : prev.codec,
    resolution: isResolutionKey(patch.resolution) ? patch.resolution : prev.resolution,
    crf: validCrf(patch.crf) === void 0 ? prev.crf : validCrf(patch.crf),
    outputFolder: typeof patch.outputFolder === "string" ? patch.outputFolder : prev.outputFolder,
    template: typeof patch.template === "string" ? patch.template : prev.template,
    collisionPolicy: isCollisionPolicy(patch.collisionPolicy) ? patch.collisionPolicy : prev.collisionPolicy,
    nameBase: isNameBase(patch.nameBase) ? patch.nameBase : prev.nameBase
  };
  const same = next.mode === prev.mode && next.codec === prev.codec && next.resolution === prev.resolution && next.crf === prev.crf && next.outputFolder === prev.outputFolder && next.template === prev.template && next.collisionPolicy === prev.collisionPolicy && next.nameBase === prev.nameBase;
  return same ? prev : next;
}
function normalizeOptions(data) {
  return updateOptions(DEFAULT_OPTIONS, typeof data === "object" && data !== null ? data : {});
}
function isLossless(options) {
  return options.mode === "lossless";
}
function resolveOptions(options, caps) {
  if (isLossless(options)) return options;
  const codec = usableCodec(caps, options.codec);
  if (codec === null) return null;
  return codec === options.codec ? options : { ...options, codec };
}
function codecReasons(caps) {
  return {
    x264: codecDisabledReason(caps, "x264"),
    x265: codecDisabledReason(caps, "x265"),
    x265gpu: codecDisabledReason(caps, "x265gpu"),
    av1: codecDisabledReason(caps, "av1")
  };
}

// src/options/optionsStore.ts
var current = DEFAULT_OPTIONS;
var touched = false;
var listeners = /* @__PURE__ */ new Set();
function getOptions() {
  return current;
}
function emit() {
  for (const l of [...listeners]) l();
}
function setOptions(patch) {
  const next = updateOptions(current, patch);
  if (next === current) return;
  current = next;
  touched = true;
  emit();
}
function seedOptions(defaults, force = false) {
  if (touched && !force) return false;
  const next = normalizeOptions(defaults);
  touched = false;
  if (next === current || updateOptions(current, next) === current) return true;
  current = next;
  emit();
  return true;
}
function subscribeOptions(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// src/time/time.ts
var MS_PER_SECOND = 1e3;
function toMs(seconds) {
  return Math.round(seconds * MS_PER_SECOND);
}
var pad = (n, width = 2) => String(n).padStart(width, "0");
function formatTime(seconds, options = {}) {
  const total = Number.isFinite(seconds) && seconds > 0 ? toMs(seconds) : 0;
  const ms = total % 1e3;
  const s = Math.floor(total / 1e3) % 60;
  const m = Math.floor(total / 6e4) % 60;
  const h = Math.floor(total / 36e5);
  const base = `${pad(h)}:${pad(m)}:${pad(s)}`;
  return ms > 0 || options.ms === "always" ? `${base}.${pad(ms, 3)}` : base;
}
function formatTimeForFilename(seconds) {
  const total = Number.isFinite(seconds) && seconds > 0 ? Math.floor(toMs(seconds) / 1e3) : 0;
  const s = total % 60;
  const m = Math.floor(total / 60) % 60;
  const h = Math.floor(total / 3600);
  return `${pad(h)}h${pad(m)}m${pad(s)}s`;
}
var TIME_PATTERN = /^(\d+)(?::(\d{2}))?(?::(\d{2}))?(?:[.,](\d{1,3}))?$/;
function parseTime(input) {
  if (typeof input !== "string") return null;
  const match = TIME_PATTERN.exec(input.trim());
  if (!match) return null;
  const [, first, second, third, fraction2] = match;
  let hours = 0;
  let minutes = 0;
  let secs;
  if (third !== void 0) {
    hours = Number(first);
    minutes = Number(second);
    secs = Number(third);
  } else if (second !== void 0) {
    minutes = Number(first);
    secs = Number(second);
  } else {
    secs = Number(first);
  }
  if (second !== void 0 && secs > 59) return null;
  if (third !== void 0 && minutes > 59) return null;
  const ms = fraction2 !== void 0 ? Number(fraction2.padEnd(3, "0")) : 0;
  const totalMs = ((hours * 60 + minutes) * 60 + secs) * 1e3 + ms;
  return Number.isSafeInteger(totalMs) ? totalMs / 1e3 : null;
}

// src/template/variables.ts
function dateParts(d) {
  return { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate(), hour: d.getHours(), minute: d.getMinutes(), second: d.getSeconds() };
}
var TEMPLATE_VARIABLES = [
  { name: "source", group: "Source", description: "Source file name without extension" },
  { name: "sourceExt", group: "Source", description: "Source file extension" },
  { name: "sourceFolder", group: "Source", description: "Name of the source file's folder" },
  { name: "title", group: "Source", description: "Cove title (file name if the video has none)" },
  { name: "name", group: "Source", description: "File name or Cove title, per the Name from setting" },
  { name: "clip", group: "Clip", description: "Clip name (empty if none)" },
  { name: "n", group: "Clip", description: "Clip number (1, 2, ...)" },
  { name: "nn", group: "Clip", description: "Clip number, 2 digits" },
  { name: "nnn", group: "Clip", description: "Clip number, 3 digits" },
  { name: "segment-title", group: "Clip", description: "Segment title (a blank one also drops the _ or - before it)" },
  { name: "total", group: "Clip", description: "Number of clips in the job" },
  { name: "in", group: "Times", description: "In point, like 00h01m05s" },
  { name: "out", group: "Times", description: "Out point, like 00h02m10s" },
  { name: "inSec", group: "Times", description: "In point in whole seconds" },
  { name: "outSec", group: "Times", description: "Out point in whole seconds" },
  { name: "duration", group: "Times", description: "Clip length, like 1m05s" },
  { name: "mode", group: "Options", description: "lossless or reencode" },
  { name: "codec", group: "Options", description: "x264, x265, x265gpu, av1 or lossless" },
  { name: "res", group: "Options", description: "480p, 720p... or source" },
  { name: "y", group: "Date and time", description: "Year, 2026" },
  { name: "yy", group: "Date and time", description: "Year, 26" },
  { name: "M", group: "Date and time", description: "Month, 1-12" },
  { name: "MM", group: "Date and time", description: "Month, 01-12" },
  { name: "MMM", group: "Date and time", description: "Month, Jan" },
  { name: "MMMM", group: "Date and time", description: "Month, January" },
  { name: "d", group: "Date and time", description: "Day, 1-31" },
  { name: "dd", group: "Date and time", description: "Day, 01-31" },
  { name: "H", group: "Date and time", description: "Hour, 0-23" },
  { name: "HH", group: "Date and time", description: "Hour, 00-23" },
  { name: "m", group: "Date and time", description: "Minute, 0-59" },
  { name: "mm", group: "Date and time", description: "Minute, 00-59" },
  { name: "s", group: "Date and time", description: "Second, 0-59" },
  { name: "ss", group: "Date and time", description: "Second, 00-59" },
  { name: "date", group: "Date and time", description: "Date, like 2026-12-06" },
  { name: "time", group: "Date and time", description: "Time, like 14-30-05" },
  { name: "ext", group: "Misc", description: "Output extension" },
  { name: "preset", group: "Misc", description: "Active preset name" },
  { name: "jobId", group: "Misc", description: "Short job id" }
];
var KNOWN = new Set(TEMPLATE_VARIABLES.map((v) => v.name));
function isKnownVariable(name) {
  return KNOWN.has(name);
}
var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
var pad2 = (n, width) => String(Math.max(0, Math.trunc(n))).padStart(width, "0");
function wholeSeconds(seconds) {
  return Number.isFinite(seconds) && seconds > 0 ? Math.floor(toMs(seconds) / 1e3) : 0;
}
function formatDurationForFilename(seconds) {
  const total = Number.isFinite(seconds) && seconds > 0 ? Math.floor(toMs(seconds) / 1e3) : 0;
  const s = total % 60;
  const m = Math.floor(total / 60) % 60;
  const h = Math.floor(total / 3600);
  if (h > 0) return `${h}h${pad2(m, 2)}m${pad2(s, 2)}s`;
  if (m > 0) return `${m}m${pad2(s, 2)}s`;
  return `${s}s`;
}
function titleOrSource(ctx) {
  return sanitizeValue(ctx.title ?? "") === "" ? ctx.source : ctx.title;
}
function variableValue(name, ctx) {
  const d = ctx.date;
  const lossless = ctx.mode === "lossless";
  const month = MONTHS[d.month - 1] ?? "";
  switch (name) {
    case "source":
      return ctx.source;
    case "sourceExt":
      return ctx.sourceExt;
    case "sourceFolder":
      return ctx.sourceFolder;
    case "title":
      return titleOrSource(ctx);
    case "name":
      return ctx.nameBase === "title" ? titleOrSource(ctx) : ctx.source;
    case "clip":
      return ctx.clip;
    case "segment-title":
      return ctx.segmentTitle ?? "";
    case "n":
      return pad2(ctx.index, 1);
    case "nn":
      return pad2(ctx.index, 2);
    case "nnn":
      return pad2(ctx.index, 3);
    case "total":
      return pad2(ctx.total, 1);
    case "in":
      return formatTimeForFilename(ctx.inSec);
    case "out":
      return formatTimeForFilename(ctx.outSec);
    case "inSec":
      return String(wholeSeconds(ctx.inSec));
    case "outSec":
      return String(wholeSeconds(ctx.outSec));
    case "duration":
      return formatDurationForFilename(ctx.outSec - ctx.inSec);
    case "mode":
      return lossless ? "lossless" : "reencode";
    case "codec":
      return lossless ? "lossless" : ctx.codec;
    case "res":
      return lossless ? "source" : ctx.resolution;
    case "y":
      return String(d.year);
    case "yy":
      return pad2(d.year % 100, 2);
    case "M":
      return pad2(d.month, 1);
    case "MM":
      return pad2(d.month, 2);
    case "MMM":
      return month.slice(0, 3);
    case "MMMM":
      return month;
    case "d":
      return pad2(d.day, 1);
    case "dd":
      return pad2(d.day, 2);
    case "H":
      return pad2(d.hour, 1);
    case "HH":
      return pad2(d.hour, 2);
    case "m":
      return pad2(d.minute, 1);
    case "mm":
      return pad2(d.minute, 2);
    case "s":
      return pad2(d.second, 1);
    case "ss":
      return pad2(d.second, 2);
    case "date":
      return `${d.year}-${pad2(d.month, 2)}-${pad2(d.day, 2)}`;
    case "time":
      return `${pad2(d.hour, 2)}-${pad2(d.minute, 2)}-${pad2(d.second, 2)}`;
    case "ext":
      return ctx.ext;
    case "preset":
      return ctx.preset;
    case "jobId":
      return ctx.jobId;
    default:
      return void 0;
  }
}

// src/template/template.ts
var FILE_CUT_NOTE = `The file name (with its extension) is limited to ${MAX_SEGMENT_LENGTH} characters, so it was shortened.`;
var FOLDER_CUT_NOTE = `A folder name is limited to ${MAX_SEGMENT_LENGTH} characters, so it was shortened.`;
var WHITESPACE = " 	\r\n";
function trimAscii(s) {
  let a = 0;
  let b = s.length;
  while (a < b && WHITESPACE.includes(s[a])) a++;
  while (b > a && WHITESPACE.includes(s[b - 1])) b--;
  return s.slice(a, b);
}
function unique(items) {
  return [...new Set(items)];
}
function parseTemplate(template) {
  const errors = [];
  const root = [];
  const stack = [];
  const target = () => {
    const top = stack[stack.length - 1];
    return top ? top.inElse ? top.node.otherwise : top.node.then : root;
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
      const node = { kind: "if", name: bad ? "" : name, then: [], otherwise: [] };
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
function unknownVariables(nodes, out) {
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
function emit2(nodes, value, isSet, branch) {
  let out = "";
  for (const [i, n] of nodes.entries()) {
    if (n.kind === "text") {
      const next = nodes[i + 1];
      const blankTitleNext = next?.kind === "var" && next.name === "segment-title" && value(next.name) === "";
      out += blankTitleNext ? n.text.replace(/[_\- ]+$/, "") : n.text;
    } else if (n.kind === "var") out += value(n.name);
    else {
      const take = branch === "then" ? true : branch === "else" ? false : isSet(n.name);
      out += emit2(take ? n.then : n.otherwise, value, isSet, branch);
    }
  }
  return out;
}
var PLACEHOLDER = "";
function structureErrors(skeleton) {
  const errors = [];
  const path = skeleton.split("\\").join("/");
  if (looksAbsolute(path)) errors.push('Template must be relative (no leading "/" or "\\" and no drive letter).');
  if (path.split("/").some(isParentSegment)) errors.push('Template must not contain ".." path segments.');
  return errors;
}
function validateTemplate(template) {
  const { nodes, errors } = parseTemplate(template);
  unknownVariables(nodes, errors);
  if (errors.length > 0) return unique(errors);
  const never = () => false;
  const placeholder = () => PLACEHOLDER;
  return unique([
    ...structureErrors(emit2(nodes, placeholder, never, "then")),
    ...structureErrors(emit2(nodes, placeholder, never, "else"))
  ]);
}
function renderTemplate(template, ctx) {
  const { nodes, errors } = parseTemplate(template);
  unknownVariables(nodes, errors);
  if (errors.length > 0) return { relativePath: "", errors: unique(errors), notes: [] };
  const raw = (name) => variableValue(name, ctx) ?? "";
  const isSet = (name) => sanitizeValue(raw(name)) !== "";
  const structure = structureErrors(emit2(nodes, () => PLACEHOLDER, isSet, "real"));
  if (structure.length > 0) return { relativePath: "", errors: structure, notes: [] };
  const rendered = emit2(nodes, (name) => sanitizeValue(raw(name)), isSet, "real").split("\\").join("/");
  const parts = rendered.split("/");
  const fileRaw = parts.pop() ?? "";
  const folders = parts.map((p) => sanitizeSegment(p)).filter((p) => p !== "");
  const notes = [];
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

// src/template/styles.ts
var MAX_CUSTOM_STYLES = 50;
var MAX_STYLE_NAME_LENGTH = 60;
var MAX_TEMPLATE_LENGTH = 500;
var RESERVED_STYLE_NAMES = [...TEMPLATE_PRESETS.map((p) => p.name), "Custom"];
var CONTROL = /[\u0000-\u001f\u007f-\u009f]/;
var key = (name) => name.trim().toLowerCase();
function normalizeStyles(data) {
  if (!Array.isArray(data)) return [];
  const out = [];
  for (const item of data) {
    if (typeof item !== "object" || item === null) continue;
    const { name, template } = item;
    if (typeof name === "string" && typeof template === "string" && name.trim() !== "") out.push({ name: name.trim(), template });
  }
  return out.slice(0, MAX_CUSTOM_STYLES);
}
function validateStyleName(name, styles, ignoreIndex = -1) {
  const n = name.trim();
  if (n === "") return "Give the style a name.";
  if (n.length > MAX_STYLE_NAME_LENGTH) return `The name is too long (at most ${MAX_STYLE_NAME_LENGTH} characters).`;
  if (CONTROL.test(n)) return "The name can't contain control characters.";
  if (RESERVED_STYLE_NAMES.some((r) => key(r) === key(n))) return `"${n}" is the name of a built-in style.`;
  if (styles.some((s, i) => i !== ignoreIndex && key(s.name) === key(n))) return `You already have a style called "${n}".`;
  return null;
}
function validateStyleTemplate(template) {
  if (template.trim() === "") return "The template is empty.";
  if (template.length > MAX_TEMPLATE_LENGTH) return `The template is too long (at most ${MAX_TEMPLATE_LENGTH} characters).`;
  const errors = validateTemplate(template);
  return errors.length > 0 ? `Fix the template first: ${errors[0]}` : null;
}
function addStyle(styles, name, template) {
  if (styles.length >= MAX_CUSTOM_STYLES) return { ok: false, error: `You can save at most ${MAX_CUSTOM_STYLES} styles.` };
  const error = validateStyleName(name, styles) ?? validateStyleTemplate(template);
  return error ? { ok: false, error } : { ok: true, styles: [...styles, { name: name.trim(), template }] };
}
function renameStyle(styles, index, name) {
  if (!styles[index]) return { ok: false, error: "That style no longer exists." };
  const error = validateStyleName(name, styles, index);
  return error ? { ok: false, error } : { ok: true, styles: styles.map((s, i) => i === index ? { ...s, name: name.trim() } : s) };
}
function updateStyleTemplate(styles, index, template) {
  if (!styles[index]) return { ok: false, error: "That style no longer exists." };
  const error = validateStyleTemplate(template);
  return error ? { ok: false, error } : { ok: true, styles: styles.map((s, i) => i === index ? { ...s, template } : s) };
}
function deleteStyle(styles, index) {
  return styles.filter((_, i) => i !== index);
}
function sameStyles(a, b) {
  return a.length === b.length && a.every((s, i) => s.name === b[i].name && s.template === b[i].template);
}
function matchStyle(template, styles) {
  const builtin = TEMPLATE_PRESETS.find((p) => p.template === template);
  if (builtin) return { kind: "builtin", name: builtin.name };
  const custom = styles.find((s) => s.template === template);
  return custom ? { kind: "custom", name: custom.name } : null;
}

// src/options/stylesStore.ts
var current2 = [];
var listeners2 = /* @__PURE__ */ new Set();
function getStyles() {
  return current2;
}
function setStyles(styles) {
  if (sameStyles(current2, styles)) return;
  current2 = styles;
  for (const l of [...listeners2]) l();
}
function subscribeStyles(listener) {
  listeners2.add(listener);
  return () => listeners2.delete(listener);
}

// src/options/useOptions.ts
function useOptions() {
  return useSyncExternalStore(subscribeOptions, getOptions, getOptions);
}
function useStyles() {
  return useSyncExternalStore(subscribeStyles, getStyles, getStyles);
}
function useCapabilities() {
  const [state, setState] = useState({ status: "loading", caps: null });
  useEffect(() => {
    let alive = true;
    loadCapabilities().then(
      (caps) => alive && setState({ status: "ready", caps }),
      (err) => alive && setState({ status: "error", caps: null, message: err instanceof Error ? err.message : String(err) })
    );
    return () => {
      alive = false;
    };
  }, []);
  return state;
}

// src/clips/segmentTitle.ts
var SEGMENT_TITLE_CHOICES = [
  { value: "none", label: "No title" },
  { value: "filename", label: "Clip filename" },
  { value: "clipName", label: "Clip name" }
];
function isSegmentTitleSource(v) {
  return SEGMENT_TITLE_CHOICES.some((c) => c.value === v);
}
function templateSegmentTitle(typed, clipName, source) {
  const title = typed.trim();
  return title !== "" ? title : source === "clipName" ? clipName.trim() : "";
}
function usesSegmentTitle(template) {
  return /\{\{\s*(#if\s+)?segment-title\s*\}\}/.test(template);
}
function segmentTitlePlaceholder(autoSegments, source) {
  if (source === "clipName") return "Segment title (blank: clip name)";
  if (source === "filename" && autoSegments) return "Segment title (blank: clip filename)";
  return "Segment title (optional)";
}

// src/presets/presets.ts
var MAX_PRESETS = 50;
var MAX_PRESET_NAME = 60;
var MIN_CONCURRENT_JOBS = 1;
var MAX_CONCURRENT_JOBS = 4;
var DEFAULT_VIDEO_TAG = "cove-clipper_video";
var DEFAULT_GLOBAL = {
  outputFolder: "",
  collisionPolicy: "addNumber",
  nameBase: "source",
  maxConcurrentJobs: 1,
  crfX264: null,
  crfX265: null,
  crfAv1: null,
  ffmpegPath: "",
  autoSegments: false,
  segmentTitleSource: "none",
  loadFromClipper: true,
  loadFromUser: false,
  loadFromOtherExtensions: false,
  loadFromOther: false,
  tagVideos: false,
  videoTagName: DEFAULT_VIDEO_TAG
};
var BUILT_IN_PRESETS = [
  { id: "builtin-quick", name: "Quick share: x264 480p", mode: "reencode", codec: "x264", resolution: "480p", crf: null, outputFolder: "", template: DEFAULT_TEMPLATE },
  { id: "builtin-archive", name: "Archive: x265 1080p", mode: "reencode", codec: "x265", resolution: "1080p", crf: null, outputFolder: "", template: DEFAULT_TEMPLATE },
  { id: "builtin-lossless", name: "Lossless cut", mode: "lossless", codec: "x264", resolution: "source", crf: null, outputFolder: "", template: DEFAULT_TEMPLATE }
];
var BUILT_IN_CRF = { x264: 23, x265: 28, av1: 35 };
function defaultCrfFor(codec, global) {
  switch (codec) {
    case "x264":
      return global.crfX264 ?? BUILT_IN_CRF.x264;
    case "x265":
    case "x265gpu":
      return global.crfX265 ?? BUILT_IN_CRF.x265;
    case "av1":
      return global.crfAv1 ?? BUILT_IN_CRF.av1;
  }
}
function resetPresets() {
  return { presets: BUILT_IN_PRESETS.map((p) => ({ ...p })), defaultPresetId: BUILT_IN_PRESETS[0].id };
}
var str = (v, fallback = "") => typeof v === "string" ? v : fallback;
var crfOrNull = (v) => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 63 ? v : null;
function normalizePreset(raw) {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw;
  const id = str(r.id).trim();
  const name = str(r.name).trim();
  if (id === "" || name === "") return null;
  return {
    id,
    name,
    mode: r.mode === "lossless" ? "lossless" : "reencode",
    codec: isCodecKey(r.codec) ? r.codec : "x264",
    resolution: isResolutionKey(r.resolution) ? r.resolution : "480p",
    crf: crfOrNull(r.crf),
    outputFolder: str(r.outputFolder).trim(),
    template: str(r.template, DEFAULT_TEMPLATE)
  };
}
function normalizePresets(raw) {
  const list = Array.isArray(raw) ? raw.map(normalizePreset).filter((p) => p !== null) : [];
  const seen = /* @__PURE__ */ new Set();
  const unique2 = list.filter((p) => !seen.has(p.id) && (seen.add(p.id), true));
  return unique2.length > 0 ? unique2 : BUILT_IN_PRESETS.map((p) => ({ ...p }));
}
function pickDefaultId(presets, saved) {
  return typeof saved === "string" && presets.some((p) => p.id === saved) ? saved : presets[0].id;
}
function normalizeGlobal(raw) {
  const r = typeof raw === "object" && raw !== null ? raw : {};
  const jobs = r.maxConcurrentJobs;
  return {
    outputFolder: str(r.outputFolder).trim(),
    collisionPolicy: isCollisionPolicy(r.collisionPolicy) ? r.collisionPolicy : DEFAULT_GLOBAL.collisionPolicy,
    nameBase: isNameBase(r.nameBase) ? r.nameBase : DEFAULT_GLOBAL.nameBase,
    maxConcurrentJobs: typeof jobs === "number" && Number.isInteger(jobs) && jobs >= MIN_CONCURRENT_JOBS && jobs <= MAX_CONCURRENT_JOBS ? jobs : 1,
    crfX264: crfOrNull(r.crfX264),
    crfX265: crfOrNull(r.crfX265),
    crfAv1: crfOrNull(r.crfAv1),
    ffmpegPath: str(r.ffmpegPath).trim(),
    autoSegments: r.autoSegments === true,
    segmentTitleSource: isSegmentTitleSource(r.segmentTitleSource) ? r.segmentTitleSource : "none",
    ...loadSources(r),
    tagVideos: r.tagVideos === true,
    videoTagName: str(r.videoTagName).trim().slice(0, 100) || DEFAULT_VIDEO_TAG
  };
}
function presetToOptions(preset, global) {
  return {
    mode: preset.mode,
    codec: preset.codec,
    resolution: preset.resolution,
    crf: preset.crf,
    outputFolder: preset.outputFolder.trim() !== "" ? preset.outputFolder.trim() : global.outputFolder,
    template: preset.template,
    collisionPolicy: global.collisionPolicy,
    nameBase: global.nameBase
  };
}
function presetDiffers(options, preset, global) {
  const base = presetToOptions(preset, global);
  return options.mode !== base.mode || options.codec !== base.codec || options.resolution !== base.resolution || options.crf !== base.crf || options.outputFolder.trim() !== base.outputFolder || options.template !== base.template;
}
function presetWithOptions(preset, options, global) {
  const folder = options.outputFolder.trim();
  return {
    ...preset,
    mode: options.mode,
    codec: options.codec,
    resolution: options.resolution,
    crf: options.crf,
    outputFolder: folder === global.outputFolder ? "" : folder,
    template: options.template
  };
}
function splitPatch(patch) {
  const { collisionPolicy, nameBase, ...rest } = patch;
  const global = {};
  if (collisionPolicy !== void 0) global.collisionPolicy = collisionPolicy;
  if (nameBase !== void 0) global.nameBase = nameBase;
  return { preset: rest, global };
}
function newPresetId(presets) {
  const taken = new Set(presets.map((p) => p.id));
  for (let n = presets.length + 1; ; n++) if (!taken.has(`preset-${n}`)) return `preset-${n}`;
}
function uniqueName(base, presets) {
  const taken = new Set(presets.map((p) => p.name.trim().toLowerCase()));
  const root = base.trim().slice(0, MAX_PRESET_NAME - 4) || "Preset";
  if (!taken.has(root.toLowerCase())) return root;
  for (let n = 2; ; n++) {
    const candidate = `${root} (${n})`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
}
function addPreset(presets) {
  const added = { ...BUILT_IN_PRESETS[0], id: newPresetId(presets), name: uniqueName("New preset", presets) };
  return { presets: [...presets, added], added };
}
function duplicatePreset(presets, id) {
  const index = presets.findIndex((p) => p.id === id);
  if (index < 0) return null;
  const source = presets[index];
  const added = { ...source, id: newPresetId(presets), name: uniqueName(`${source.name} copy`, presets) };
  const next = [...presets];
  next.splice(index + 1, 0, added);
  return { presets: next, added };
}
function removePreset(presets, id, defaultId) {
  if (presets.length <= 1 || !presets.some((p) => p.id === id)) return null;
  const next = presets.filter((p) => p.id !== id);
  return { presets: next, defaultId: defaultId === id ? next[0].id : defaultId };
}
function replacePreset(presets, updated) {
  return presets.map((p) => p.id === updated.id ? updated : p);
}
function presetNameProblem(name, presets, id) {
  const trimmed = name.trim();
  if (trimmed === "") return "Give the preset a name.";
  if (trimmed.length > MAX_PRESET_NAME) return `The name can have at most ${MAX_PRESET_NAME} characters.`;
  if (presets.some((p) => p.id !== id && p.name.trim().toLowerCase() === trimmed.toLowerCase())) return "Another preset already has this name.";
  return null;
}
function loadSources(r) {
  const s = {
    loadFromClipper: r.loadFromClipper !== false,
    loadFromUser: r.loadFromUser === true,
    loadFromOtherExtensions: r.loadFromOtherExtensions === true,
    loadFromOther: r.loadFromOther === true
  };
  return Object.values(s).some(Boolean) ? s : { ...s, loadFromClipper: true };
}

// src/presets/presetsStore.ts
var INITIAL = { loaded: false, presets: [], defaultId: "", global: DEFAULT_GLOBAL, activeId: "" };
var current3 = INITIAL;
var listeners3 = /* @__PURE__ */ new Set();
function getPresetState() {
  return current3;
}
function setPresetState(next) {
  const merged = { ...current3, ...next };
  if (Object.keys(merged).every((k) => merged[k] === current3[k])) return;
  current3 = merged;
  for (const l of [...listeners3]) l();
}
function subscribePresets(listener) {
  listeners3.add(listener);
  return () => listeners3.delete(listener);
}
function activePreset(state = current3) {
  return state.presets.find((p) => p.id === state.activeId) ?? null;
}

// src/clips/clipList.ts
var emptyRow = (id) => ({
  id,
  inText: "",
  outText: "",
  in: null,
  out: null,
  inInvalid: false,
  outInvalid: false,
  name: "",
  segmentTitle: ""
});
function createClipList() {
  return { rows: [emptyRow("r1")], activeRowId: null, nextId: 2 };
}
var textKey = (f) => f === "in" ? "inText" : "outText";
var invalidKey = (f) => f === "in" ? "inInvalid" : "outInvalid";
function updateRow(state, id, fn) {
  let found = false;
  const rows = state.rows.map((r) => {
    if (r.id !== id) return r;
    found = true;
    return fn(r);
  });
  return found ? { ...state, rows, activeRowId: id } : state;
}
function clipListReducer(state, action) {
  switch (action.type) {
    case "load": {
      const rows = state.rows.filter((r) => r.in !== null || r.out !== null || r.name || r.segmentTitle);
      let nextId = state.nextId;
      for (const c of action.clips) {
        if (rows.some((r) => r.in === c.in && r.out === c.out && r.segmentTitle === c.segmentTitle)) continue;
        rows.push({
          ...emptyRow(`r${nextId++}`),
          name: c.name,
          segmentTitle: c.segmentTitle,
          in: c.in,
          out: c.out,
          inText: formatTime(c.in),
          outText: formatTime(c.out)
        });
      }
      return rows.length ? { rows, activeRowId: null, nextId } : state;
    }
    case "clear": {
      const id = `r${state.nextId}`;
      return { rows: [emptyRow(id)], activeRowId: null, nextId: state.nextId + 1 };
    }
    case "restore":
      return action.rows.length > 0 ? { ...state, rows: action.rows, activeRowId: null } : state;
    case "add": {
      const id = `r${state.nextId}`;
      return { rows: [...state.rows, emptyRow(id)], activeRowId: id, nextId: state.nextId + 1 };
    }
    case "remove": {
      if (!state.rows.some((r) => r.id === action.id)) return state;
      const rows = state.rows.filter((r) => r.id !== action.id);
      if (rows.length === 0) {
        const id = `r${state.nextId}`;
        return { rows: [emptyRow(id)], activeRowId: null, nextId: state.nextId + 1 };
      }
      return { ...state, rows, activeRowId: state.activeRowId === action.id ? null : state.activeRowId };
    }
    case "editText":
      return updateRow(state, action.id, (r) => ({ ...r, [textKey(action.field)]: action.text }));
    case "commit":
      return updateRow(state, action.id, (r) => {
        const text = r[textKey(action.field)].trim();
        if (text === "") return { ...r, [action.field]: null, [textKey(action.field)]: "", [invalidKey(action.field)]: false };
        const seconds = parseTime(text);
        if (seconds === null) return { ...r, [action.field]: null, [invalidKey(action.field)]: true };
        return { ...r, [action.field]: seconds, [textKey(action.field)]: formatTime(seconds), [invalidKey(action.field)]: false };
      });
    case "setTime": {
      if (!Number.isFinite(action.seconds) || action.seconds < 0) return state;
      const seconds = Math.round(action.seconds * 1e3) / 1e3;
      return updateRow(state, action.id, (r) => ({
        ...r,
        [action.field]: seconds,
        [textKey(action.field)]: formatTime(seconds),
        [invalidKey(action.field)]: false
      }));
    }
    case "setName":
      return updateRow(state, action.id, (r) => ({ ...r, name: action.name }));
    case "setSegmentTitle":
      return updateRow(state, action.id, (r) => ({ ...r, segmentTitle: action.title }));
    case "focus":
      return state.rows.some((r) => r.id === action.id) && state.activeRowId !== action.id ? { ...state, activeRowId: action.id } : state;
  }
}
var FORMAT_HINT = "Use hh:mm:ss or hh:mm:ss.mmm";
var MIN_CLIP_SECONDS = 0.1;
var DURATION_TOLERANCE = 0.5;
function fieldError(field, invalid, value, videoDuration) {
  if (invalid) return FORMAT_HINT;
  if (value === null) return null;
  if (field === "in" && videoDuration > 0 && toMs2(value) >= toMs2(videoDuration)) return `Starts after the end of the video (${formatTime(videoDuration)})`;
  return null;
}
var toMs2 = (s) => Math.round(s * 1e3);
function effectiveOut(out, videoDuration) {
  return videoDuration > 0 && out > videoDuration + DURATION_TOLERANCE ? videoDuration : out;
}
function validateRow(row, videoDuration) {
  const inError = fieldError("in", row.inInvalid, row.in, videoDuration);
  const outError = fieldError("out", row.outInvalid, row.out, videoDuration);
  const bothSet = row.in !== null && row.out !== null;
  const cut = bothSet && !inError && !outError ? effectiveOut(row.out, videoDuration) : null;
  let rangeError = null;
  if (bothSet && row.out <= row.in) rangeError = "Out must be after In";
  else if (bothSet && !inError && cut !== null && cut - row.in < MIN_CLIP_SECONDS - 1e-9) {
    rangeError = `The clip must be at least ${MIN_CLIP_SECONDS} seconds long`;
  }
  const warning = cut !== null && row.out !== null && cut < row.out && !rangeError ? `Out is past the end of the video, so the clip will end at ${formatTime(videoDuration)}.` : null;
  const duration = bothSet && cut !== null && !inError && !outError && !rangeError ? Math.round((cut - row.in) * 1e3) / 1e3 : null;
  let status;
  if (inError || outError || rangeError) status = "invalid";
  else if (row.in !== null && row.out !== null) status = "valid";
  else if (row.in === null && row.out === null && !row.inText.trim() && !row.outText.trim() && !row.name.trim() && !row.segmentTitle.trim()) status = "empty";
  else status = "incomplete";
  return { status, inError, outError, rangeError, warning, duration };
}
function validRows(state, videoDuration) {
  return state.rows.filter((r) => validateRow(r, videoDuration).status === "valid");
}
function sortByTime(clips) {
  return clips.map((clip, index) => ({ clip, index })).sort((a, b) => a.clip.in - b.clip.in || a.clip.out - b.clip.out || a.index - b.index).map((x) => x.clip);
}

// src/clips/drafts.ts
var DRAFT_KEY = "clipper:drafts:v1";
var MAX_DRAFT_VIDEOS = 30;
var MAX_DRAFT_ROWS = 200;
var MAX_TEXT = 40;
var MAX_NAME = 200;
var MAX_SECONDS = 10 * 365 * 24 * 3600;
var MAX_STORED_CHARS = 1e6;
var rowIsEmpty = (r) => r.name === "" && r.segmentTitle === "" && r.in === null && r.out === null && r.inText.trim() === "" && r.outText.trim() === "";
function isEmptyDraft(state) {
  return state.rows.every(rowIsEmpty);
}
var goodSeconds = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= MAX_SECONDS ? Math.round(v * 1e3) / 1e3 : null;
var goodText = (v, max) => typeof v === "string" ? v.slice(0, max) : "";
function toStoredRow(r) {
  return { n: r.name, ...r.segmentTitle ? { s: r.segmentTitle } : {}, i: r.in, o: r.out, it: r.in === null ? r.inText : "", ot: r.out === null ? r.outText : "" };
}
function rowsFromStored(value) {
  if (!value || typeof value !== "object") return null;
  const rows = value.rows;
  if (!Array.isArray(rows)) return null;
  const out = [];
  for (const raw of rows.slice(0, MAX_DRAFT_ROWS)) {
    if (!raw || typeof raw !== "object") continue;
    const s = raw;
    const inSec = goodSeconds(s.i);
    const outSec = goodSeconds(s.o);
    const row = {
      id: `r${out.length + 1}`,
      in: inSec,
      out: outSec,
      inText: inSec !== null ? formatTime(inSec) : goodText(s.it, MAX_TEXT),
      outText: outSec !== null ? formatTime(outSec) : goodText(s.ot, MAX_TEXT),
      inInvalid: false,
      outInvalid: false,
      name: goodText(s.n, MAX_NAME),
      segmentTitle: goodText(s.s, MAX_NAME)
    };
    out.push(row);
  }
  if (out.length === 0) return null;
  const state = { rows: out, activeRowId: null, nextId: out.length + 1 };
  return isEmptyDraft(state) ? null : state;
}
function readAll(storage2) {
  if (!storage2) return {};
  try {
    const text = storage2.getItem(DRAFT_KEY);
    if (!text || text.length > MAX_STORED_CHARS) return {};
    const data = JSON.parse(text);
    if (!data || typeof data !== "object" || Array.isArray(data)) return {};
    const result = {};
    for (const [k, v] of Object.entries(data)) {
      if (/^\d{1,12}$/.test(k) && v && typeof v === "object" && Array.isArray(v.rows)) {
        const t = v.t;
        result[k] = { t: typeof t === "number" && Number.isFinite(t) ? t : 0, rows: v.rows };
      }
    }
    return result;
  } catch {
    return {};
  }
}
function loadDraft(storage2, videoId) {
  return rowsFromStored(readAll(storage2)[String(videoId)]);
}
function saveDraft(storage2, videoId, state, now = Date.now()) {
  if (!storage2) return;
  try {
    const all = readAll(storage2);
    const key2 = String(videoId);
    if (isEmptyDraft(state)) delete all[key2];
    else all[key2] = { t: now, rows: state.rows.slice(0, MAX_DRAFT_ROWS).map(toStoredRow) };
    const keys = Object.keys(all).sort((a, b) => all[b].t - all[a].t).slice(0, MAX_DRAFT_VIDEOS);
    const kept = {};
    for (const k of keys) kept[k] = all[k];
    if (keys.length === 0) storage2.removeItem(DRAFT_KEY);
    else storage2.setItem(DRAFT_KEY, JSON.stringify(kept));
  } catch {
  }
}
function browserStorage() {
  try {
    const s = globalThis.localStorage;
    return s ?? null;
  } catch {
    return null;
  }
}

// src/clips/hotkeys.ts
var isComplete = (row) => row.in !== null && row.out !== null;
function markPoint(state, field, seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return null;
  const active = state.activeRowId !== null ? state.rows.find((r) => r.id === state.activeRowId) : void 0;
  let target = active ?? state.rows.find((r) => !isComplete(r));
  let next = state;
  let added = false;
  if (target === void 0) {
    if (field === "in") added = true;
    else target = state.rows[state.rows.length - 1];
  } else if (field === "in" && isComplete(target)) {
    added = true;
  }
  if (added) {
    next = clipListReducer(next, { type: "add" });
    target = next.rows.find((r) => r.id === next.activeRowId);
  }
  if (target === void 0) return null;
  next = clipListReducer(next, { type: "setTime", id: target.id, field, seconds });
  if (next === state) return null;
  const rowNumber = next.rows.findIndex((r) => r.id === target.id) + 1;
  const name = field === "in" ? "In" : "Out";
  return {
    state: next,
    rowId: target.id,
    rowNumber,
    field,
    added,
    message: `Set ${name} of Clip ${rowNumber} to ${formatTime(seconds)}${added ? " (new clip)" : ""}`
  };
}

// src/clips/clipStore.ts
var lists = /* @__PURE__ */ new Map();
var listeners4 = /* @__PURE__ */ new Set();
var SAVE_DELAY_MS = 300;
var storage;
var dirty = /* @__PURE__ */ new Set();
var timer = null;
var currentStorage = () => storage === void 0 ? storage = browserStorage() : storage;
function flushDrafts() {
  if (timer !== null) {
    clearTimeout(timer);
    timer = null;
  }
  const ids = [...dirty];
  dirty.clear();
  for (const id of ids) {
    const state = lists.get(id);
    if (state) saveDraft(currentStorage(), id, state);
  }
}
function scheduleSave(videoId) {
  dirty.add(videoId);
  if (timer === null) timer = setTimeout(flushDrafts, SAVE_DELAY_MS);
}
if (typeof addEventListener === "function") {
  addEventListener("pagehide", flushDrafts);
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && flushDrafts());
}
function getClipList(videoId) {
  let state = lists.get(videoId);
  if (!state) {
    state = loadDraft(currentStorage(), videoId) ?? createClipList();
    lists.set(videoId, state);
  }
  return state;
}
function dispatchClipList(videoId, action) {
  const prev = getClipList(videoId);
  const next = clipListReducer(prev, action);
  if (next === prev) return;
  lists.set(videoId, next);
  scheduleSave(videoId);
  for (const l of [...listeners4]) l();
}
function markClipPoint(videoId, field, seconds) {
  const result = markPoint(getClipList(videoId), field, seconds);
  if (!result) return null;
  lists.set(videoId, result.state);
  scheduleSave(videoId);
  for (const l of [...listeners4]) l();
  return result;
}
var removals = /* @__PURE__ */ new Map();
function removeLastClip(videoId) {
  const before = getClipList(videoId).rows;
  const last = before[before.length - 1];
  if (before.length === 1 && last.in === null && last.out === null && !last.name && !last.segmentTitle) return null;
  removals.set(videoId, { before, after: [] });
  dispatchClipList(videoId, { type: "remove", id: last.id });
  removals.set(videoId, { before, after: getClipList(videoId).rows });
  return before.length;
}
function removalUndo(videoId) {
  const r = removals.get(videoId);
  return r && r.after === getClipList(videoId).rows ? r.before : null;
}
function subscribeClipLists(listener) {
  listeners4.add(listener);
  return () => listeners4.delete(listener);
}

// src/clips/segmentsApi.ts
import { extensionFetch as extensionFetch2 } from "@cove/runtime/api";

// src/clips/segmentSources.ts
var CLIPPER_KEYS = ["ext:cove-clipper", "ext:com.coveclipper.clipper", "ext:community.clipper"];
function sourceGroup(sourceKey) {
  if (CLIPPER_KEYS.includes(sourceKey)) return "loadFromClipper";
  if (sourceKey === "user") return "loadFromUser";
  return typeof sourceKey === "string" && sourceKey.startsWith("ext:") ? "loadFromOtherExtensions" : "loadFromOther";
}
function segmentsToClips(json, sources2) {
  const found = /* @__PURE__ */ new Map();
  let skipped = 0;
  for (const s of Array.isArray(json) ? json : []) {
    const start = s?.startSec, end = s?.endSec;
    if (typeof start !== "number" || typeof end !== "number" || !(end > start)) continue;
    if (!sources2[sourceGroup(s.sourceKey)]) {
      skipped++;
      continue;
    }
    const title = typeof s.title === "string" ? s.title.slice(0, 200) : "";
    if (!found.get(`${start}:${end}`)?.segmentTitle) found.set(`${start}:${end}`, { name: "", segmentTitle: title, in: start, out: end });
  }
  return { clips: [...found.values()].sort((a, b) => a.in - b.in || a.out - b.out), skipped };
}

// src/clips/segmentsApi.ts
async function loadVideoSegments(videoId, sources2) {
  const res = await extensionFetch2(`/api/videos/${videoId}/segments`);
  if (!res.ok) throw new Error(`Could not load segments (HTTP ${res.status}).`);
  return segmentsToClips(await res.json(), sources2);
}
async function saveSegmentsOnly(videoId, clips) {
  const res = await extensionFetch2(`/api/ext/com.coveclipper.clipper/videos/${videoId}/segments`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ clips })
  });
  if (!res.ok) throw new Error(res.status === 403 ? "You don't have permission to write segments." : `Could not save segments (HTTP ${res.status}).`);
  const r = await res.json();
  return `${r.created} segment(s) saved, ${r.skipped} already there.`;
}
async function tagExistingVideos() {
  const res = await extensionFetch2("/api/ext/com.coveclipper.clipper/tag-videos", { method: "POST" });
  if (!res.ok) throw new Error(res.status === 403 ? "You don't have permission to tag videos." : `Could not tag videos (HTTP ${res.status}).`);
  const r = await res.json();
  return `${r.tagged} video(s) tagged, ${r.alreadyTagged} already had the tag${r.missing ? `, ${r.missing} could not be found` : ""}.`;
}

// src/clips/ClipRowEditor.tsx
import { Crosshair, Trash2 } from "@cove/runtime/lucide-react";
import { jsx, jsxs } from "@cove/runtime/react-jsx-runtime";
function ClipRowEditor({ row, index, validation, dispatch, currentTime, active, onSeek, flash, segmentTitleHint, looping, onLoop, onExport, exportBlockers = [], exportStatus }) {
  const label = `Clip ${index + 1}`;
  const timeField = (field, title) => {
    const text = field === "in" ? row.inText : row.outText;
    const value = field === "in" ? row.in : row.out;
    const error = field === "in" ? validation.inError : validation.outError;
    const bad = !!error || !!validation.rangeError;
    const inputId = `clipper-${row.id}-${field}`;
    return /* @__PURE__ */ jsxs("div", { className: "clipper-time-field", children: [
      /* @__PURE__ */ jsx("label", { htmlFor: inputId, className: "clipper-time-label", children: title }),
      /* @__PURE__ */ jsx(
        "input",
        {
          id: inputId,
          type: "text",
          inputMode: "decimal",
          autoComplete: "off",
          spellCheck: false,
          placeholder: "hh:mm:ss",
          value: text,
          "aria-invalid": bad || void 0,
          "data-flash": flash && flash.field === field ? flash.seq % 2 === 0 ? "a" : "b" : void 0,
          "aria-label": `${label} ${title} time`,
          className: "clipper-input clipper-mono",
          onFocus: () => dispatch({ type: "focus", id: row.id }),
          onChange: (e) => dispatch({ type: "editText", id: row.id, field, text: e.target.value }),
          onBlur: () => dispatch({ type: "commit", id: row.id, field }),
          onKeyDown: (e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }
        }
      ),
      /* @__PURE__ */ jsx(
        "button",
        {
          type: "button",
          className: "clipper-text-button",
          disabled: !onSeek || value === null,
          title: !onSeek ? "Player not ready" : value === null ? `Set ${title} first` : `Jump the player to ${title} (${formatTime(value)})`,
          "aria-label": `Jump the player to ${label} ${title}`,
          onClick: () => onSeek && value !== null && onSeek(value),
          children: "Go"
        }
      ),
      /* @__PURE__ */ jsx(
        "button",
        {
          type: "button",
          className: "clipper-icon-button",
          disabled: currentTime === null,
          title: currentTime === null ? "Player not ready" : `Set ${title} to the current time (${formatTime(currentTime)})`,
          "aria-label": `Set ${label} ${title} to the current time`,
          onClick: () => currentTime !== null && dispatch({ type: "setTime", id: row.id, field, seconds: currentTime }),
          children: /* @__PURE__ */ jsx(Crosshair, { className: "clipper-icon", "aria-hidden": "true" })
        }
      )
    ] });
  };
  const errors = [validation.inError && `In: ${validation.inError}`, validation.outError && `Out: ${validation.outError}`, validation.rangeError].filter(
    Boolean
  );
  const warning = validation.warning;
  return /* @__PURE__ */ jsxs(
    "li",
    {
      className: "clipper-row",
      "data-active": active,
      "aria-label": label,
      children: [
        /* @__PURE__ */ jsxs("div", { className: "clipper-row-head", children: [
          /* @__PURE__ */ jsxs("span", { className: "clipper-row-index", "aria-hidden": "true", children: [
            "#",
            index + 1
          ] }),
          onExport && /* @__PURE__ */ jsx(
            "button",
            {
              type: "button",
              className: "clipper-button",
              "aria-label": `Export ${label}`,
              disabled: exportBlockers.length > 0,
              title: exportBlockers.join(" ") || "Export only this clip. The draft list stays as it is.",
              onClick: onExport,
              children: "Export clip"
            }
          ),
          exportStatus && /* @__PURE__ */ jsx("span", { className: "clipper-small clipper-secondary", role: "status", children: exportStatus }),
          /* @__PURE__ */ jsxs("span", { className: "clipper-length clipper-mono", title: "Clip length", children: [
            "Length ",
            validation.duration !== null ? formatTime(validation.duration) : "--:--:--"
          ] }),
          /* @__PURE__ */ jsx(
            "button",
            {
              type: "button",
              className: "clipper-icon-button",
              "data-variant": "danger",
              title: "Delete clip",
              "aria-label": `Delete ${label}`,
              onClick: () => dispatch({ type: "remove", id: row.id }),
              children: /* @__PURE__ */ jsx(Trash2, { className: "clipper-icon", "aria-hidden": "true" })
            }
          )
        ] }),
        /* @__PURE__ */ jsxs("div", { className: "clipper-row-times", children: [
          timeField("in", "In"),
          timeField("out", "Out")
        ] }),
        /* @__PURE__ */ jsx(
          "input",
          {
            type: "text",
            placeholder: "Clip name (optional)",
            "aria-label": `${label} name`,
            value: row.name,
            maxLength: 200,
            className: "clipper-input",
            onFocus: () => dispatch({ type: "focus", id: row.id }),
            onChange: (e) => dispatch({ type: "setName", id: row.id, name: e.target.value })
          }
        ),
        onLoop && row.in !== null && row.out !== null && row.out > row.in && /* @__PURE__ */ jsx("button", { type: "button", className: "clipper-link clipper-small", "aria-pressed": looping, onClick: onLoop, children: looping ? "Stop loop" : "Loop preview" }),
        segmentTitleHint && /* @__PURE__ */ jsx(
          "input",
          {
            type: "text",
            placeholder: segmentTitleHint,
            "aria-label": `${label} segment title`,
            value: row.segmentTitle,
            maxLength: 200,
            className: "clipper-input",
            onFocus: () => dispatch({ type: "focus", id: row.id }),
            onChange: (e) => dispatch({ type: "setSegmentTitle", id: row.id, title: e.target.value })
          }
        ),
        errors.length > 0 && /* @__PURE__ */ jsx("ul", { className: "clipper-errors", role: "alert", children: errors.map((m) => /* @__PURE__ */ jsx("li", { children: m }, m)) }),
        warning && /* @__PURE__ */ jsx("p", { className: "clipper-small clipper-warning", role: "status", children: warning })
      ]
    }
  );
}

// src/clips/useClipList.ts
import { useCallback, useSyncExternalStore as useSyncExternalStore2 } from "@cove/runtime/react";
function useClipList(videoId) {
  const getSnapshot2 = useCallback(() => getClipList(videoId), [videoId]);
  const state = useSyncExternalStore2(subscribeClipLists, getSnapshot2, getSnapshot2);
  const dispatch = useCallback((action) => dispatchClipList(videoId, action), [videoId]);
  return [state, dispatch];
}

// src/clips/ClipListEditor.tsx
import { jsx as jsx2, jsxs as jsxs2 } from "@cove/runtime/react-jsx-runtime";
function ClipListEditor({ videoId, duration, currentTime, onSeek, feedback, actionsEnd, notes, rowExport }) {
  const [state, dispatch] = useClipList(videoId);
  const { template } = useOptions();
  const { global } = useSyncExternalStore3(subscribePresets, getPresetState, getPresetState);
  const segmentTitleHint = global.autoSegments || usesSegmentTitle(template) || state.rows.some((r) => r.segmentTitle) ? segmentTitlePlaceholder(global.autoSegments, global.segmentTitleSource) : null;
  const [cleared, setCleared] = useState2(null);
  const empty = isEmptyDraft(state);
  useEffect2(() => {
    if (!empty) setCleared(null);
  }, [empty]);
  const undo = empty && cleared && cleared.videoId === videoId ? cleared.rows : null;
  const [note, setNote] = useState2("");
  const [busy, setBusy] = useState2(false);
  const run = (work) => {
    setBusy(true);
    setNote("");
    work().then(setNote, (e) => setNote(e instanceof Error ? e.message : String(e))).finally(() => setBusy(false));
  };
  const loadSegments = () => run(async () => {
    const { clips, skipped } = await loadVideoSegments(videoId, global);
    const other = skipped > 0 ? ` ${skipped} from other sources skipped (change the sources in Clipper settings).` : "";
    if (clips.length === 0) return `No segments from your chosen sources.${other}`;
    dispatch({ type: "load", clips });
    return `Loaded ${clips.length} segment(s) as clips.${other}`;
  });
  const ready = state.rows.filter((r) => r.in !== null && r.out !== null && r.out > r.in);
  const saveSegments = () => run(() => saveSegmentsOnly(videoId, ready.map((r) => ({ name: r.name.trim(), in: r.in, out: r.out, segmentTitle: r.segmentTitle.trim() }))));
  const [loopId, setLoopId] = useState2(null);
  const loop = state.rows.find((r) => r.id === loopId && r.in !== null && r.out !== null && r.out > r.in);
  useEffect2(() => {
    if (!loop || !onSeek || currentTime === null) return;
    if (currentTime >= loop.out || currentTime < loop.in - 1) onSeek(loop.in);
  }, [currentTime, loop?.in, loop?.out]);
  const toggleLoop = (row) => {
    const on = loopId !== row.id;
    setLoopId(on ? row.id : null);
    if (on && row.in !== null) onSeek?.(row.in);
  };
  const removed = removalUndo(videoId);
  const validations = state.rows.map((r) => validateRow(r, duration));
  const validCount = validations.filter((v) => v.status === "valid").length;
  const listRef = useRef(null);
  const rowCount = useRef(state.rows.length);
  useEffect2(() => {
    const grew = state.rows.length > rowCount.current;
    rowCount.current = state.rows.length;
    if (!grew) return;
    const last = listRef.current?.lastElementChild;
    if (last && typeof last.scrollIntoView === "function") {
      const calm = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
      last.scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" });
    }
  }, [state.rows.length]);
  return /* @__PURE__ */ jsxs2("section", { className: "clipper-section", "aria-label": "Clips", children: [
    /* @__PURE__ */ jsxs2("div", { className: "clipper-section-head", children: [
      /* @__PURE__ */ jsx2("h3", { className: "clipper-subtitle", children: "Clips" }),
      /* @__PURE__ */ jsxs2("div", { className: "clipper-job-actions", children: [
        /* @__PURE__ */ jsxs2("span", { className: "clipper-small clipper-secondary", children: [
          validCount,
          " of ",
          state.rows.length,
          " ready"
        ] }),
        !empty && /* @__PURE__ */ jsx2(
          "button",
          {
            type: "button",
            className: "clipper-link clipper-small",
            title: "Removes every clip row for this video. Exported files and Cove segments are not touched.",
            onClick: () => {
              setCleared({ videoId, rows: state.rows });
              dispatch({ type: "clear" });
            },
            children: "Clear draft clips"
          }
        )
      ] })
    ] }),
    /* @__PURE__ */ jsxs2("div", { className: "clipper-job-actions", children: [
      /* @__PURE__ */ jsx2("button", { type: "button", className: "clipper-link clipper-small", disabled: busy, onClick: loadSegments, children: "Load from segments" }),
      /* @__PURE__ */ jsx2("button", { type: "button", className: "clipper-link clipper-small", disabled: busy || ready.length === 0, onClick: saveSegments, children: "Save as segments only" })
    ] }),
    note && /* @__PURE__ */ jsx2("p", { className: "clipper-small clipper-secondary", role: "status", children: note }),
    removed && /* @__PURE__ */ jsxs2("p", { className: "clipper-small clipper-secondary", role: "status", children: [
      "Deleted the last clip.",
      " ",
      /* @__PURE__ */ jsx2("button", { type: "button", className: "clipper-link", onClick: () => dispatch({ type: "restore", rows: removed }), children: "Undo" })
    ] }),
    undo && /* @__PURE__ */ jsxs2("p", { className: "clipper-small clipper-secondary", role: "status", children: [
      "Draft clips cleared.",
      " ",
      /* @__PURE__ */ jsx2("button", { type: "button", className: "clipper-link", onClick: () => {
        dispatch({ type: "restore", rows: undo });
        setCleared(null);
      }, children: "Undo" })
    ] }),
    /* @__PURE__ */ jsxs2("p", { className: "clipper-small clipper-muted", children: [
      "Press ",
      /* @__PURE__ */ jsx2("kbd", { className: "clipper-kbd", children: "I" }),
      " to mark In and ",
      /* @__PURE__ */ jsx2("kbd", { className: "clipper-kbd", children: "O" }),
      " to mark Out at the player's current time (change the keys in Settings \u2192 Keyboard shortcuts)."
    ] }),
    /* @__PURE__ */ jsx2("p", { className: "clipper-small clipper-secondary clipper-mark-status", role: "status", "aria-live": "polite", children: feedback?.message ?? "" }),
    /* @__PURE__ */ jsx2("ol", { className: "clipper-list", ref: listRef, children: state.rows.map((row, i) => /* @__PURE__ */ jsx2(
      ClipRowEditor,
      {
        row,
        index: i,
        validation: validations[i],
        dispatch,
        currentTime,
        onSeek,
        segmentTitleHint,
        onExport: rowExport ? () => rowExport.exportRow(row.id) : null,
        exportBlockers: rowExport?.rowBlockers(row.id) ?? [],
        exportStatus: rowExport?.rowStatus?.rowId === row.id ? rowExport.rowStatus.text : null,
        looping: loopId === row.id,
        onLoop: onSeek ? () => toggleLoop(row) : null,
        active: state.activeRowId === row.id,
        flash: feedback && feedback.rowId === row.id ? { field: feedback.field, seq: feedback.seq } : null
      },
      row.id
    )) }),
    /* @__PURE__ */ jsxs2("div", { className: "clipper-add-row", children: [
      /* @__PURE__ */ jsxs2("button", { type: "button", className: "clipper-button", onClick: () => dispatch({ type: "add" }), children: [
        /* @__PURE__ */ jsx2(Plus, { className: "clipper-icon-sm", "aria-hidden": "true" }),
        "Add clip"
      ] }),
      actionsEnd
    ] }),
    notes
  ] });
}

// src/clips/useMarkHotkeys.ts
import { useCallback as useCallback2, useEffect as useEffect3, useMemo, useRef as useRef2, useState as useState3 } from "@cove/runtime/react";
import { useKeySequence } from "@cove/runtime/components";

// src/clips/nudge.ts
var FRAME_SEC = 1 / 30;
var NUDGES = [
  ["in.back", "in", -FRAME_SEC, ","],
  ["in.fwd", "in", FRAME_SEC, "."],
  ["out.back", "out", -FRAME_SEC, ";"],
  ["out.fwd", "out", FRAME_SEC, "'"],
  ["in.back4", "in", -4 * FRAME_SEC, "t"],
  ["in.fwd4", "in", 4 * FRAME_SEC, "y"],
  ["out.back4", "out", -4 * FRAME_SEC, "5"],
  ["out.fwd4", "out", 4 * FRAME_SEC, "6"],
  ["in.back1s", "in", -1, "["],
  ["in.fwd1s", "in", 1, "]"],
  ["out.back1s", "out", -1, "-"],
  ["out.fwd1s", "out", 1, "="]
].map(([id, field, delta, key2]) => ({ id: `extension:com.coveclipper.clipper:clipper.nudge.${id}`, field, delta, key: key2 }));
function nudged(state, field, delta) {
  const row = state.rows.find((r) => r.id === state.activeRowId);
  const value = row?.[field];
  if (!row || value === null || value === void 0) return null;
  return { id: row.id, seconds: Math.round(Math.max(0, value + delta) * 1e3) / 1e3 };
}

// src/player/playerBridge.ts
var BRIDGE_SURFACE = "detail";
var EMPTY_SNAPSHOT = Object.freeze({
  videoId: null,
  currentTime: 0,
  duration: 0,
  playing: false,
  seek: null
});
var finiteOrZero = (n) => Number.isFinite(n) && n > 0 ? n : 0;
var snapshot = EMPTY_SNAPSHOT;
var listeners5 = /* @__PURE__ */ new Set();
var videoListeners = /* @__PURE__ */ new Set();
var sources = /* @__PURE__ */ new Map();
function setSnapshot(next) {
  const prev = snapshot;
  if (prev.videoId === next.videoId && prev.currentTime === next.currentTime && prev.duration === next.duration && prev.playing === next.playing && prev.seek === next.seek) {
    return;
  }
  snapshot = next;
  for (const l of [...listeners5]) l();
  if (prev.videoId !== next.videoId) {
    for (const l of [...videoListeners]) l(next.videoId);
  }
}
function publish(ctx) {
  if (ctx.surface !== BRIDGE_SURFACE || !Number.isInteger(ctx.hostId) || ctx.hostId <= 0) return;
  setSnapshot({
    videoId: ctx.hostId,
    currentTime: finiteOrZero(ctx.currentTime),
    duration: finiteOrZero(ctx.duration),
    playing: !!ctx.playing,
    seek: typeof ctx.seek === "function" ? ctx.seek : null
  });
}
function release(videoId) {
  if (snapshot.videoId === videoId) setSnapshot(EMPTY_SNAPSHOT);
}
function getSnapshot() {
  return snapshot;
}
function subscribe(listener) {
  listeners5.add(listener);
  return () => listeners5.delete(listener);
}
function setSource(source) {
  sources.set(source.videoId, source);
  for (const l of [...listeners5]) l();
}
function getSource(videoId) {
  return sources.get(videoId) ?? null;
}

// src/clips/useMarkHotkeys.ts
var EXTENSION_ID = "com.coveclipper.clipper";
var MARK_IN_ACTION = `extension:${EXTENSION_ID}:clipper.markIn`;
var MARK_OUT_ACTION = `extension:${EXTENSION_ID}:clipper.markOut`;
var FEEDBACK_MS = 2500;
function useMarkHotkeys(videoId, enabled) {
  const [feedback, setFeedback] = useState3(null);
  const seq = useRef2(0);
  const timer2 = useRef2(null);
  useEffect3(() => () => {
    if (timer2.current) clearTimeout(timer2.current);
  }, []);
  const show = useCallback2((fb) => {
    seq.current += 1;
    setFeedback({ ...fb, seq: seq.current });
    if (timer2.current) clearTimeout(timer2.current);
    timer2.current = setTimeout(() => setFeedback(null), FEEDBACK_MS);
  }, []);
  const mark = useCallback2(
    (field) => {
      const player = getSnapshot();
      if (player.videoId !== videoId) {
        show({ rowId: "", field, message: "The player is not ready yet. Start the video, then try again." });
        return;
      }
      const result = markClipPoint(videoId, field, player.currentTime);
      if (result) show({ rowId: result.rowId, field, message: result.message });
    },
    [videoId, show]
  );
  const nudge = useCallback2(
    (field, delta) => {
      const next = nudged(getClipList(videoId), field, delta);
      if (!next) return;
      dispatchClipList(videoId, { type: "setTime", id: next.id, field, seconds: next.seconds });
      const player = getSnapshot();
      if (player.videoId === videoId) player.seek?.(next.seconds);
    },
    [videoId]
  );
  const deleteLast = useCallback2(() => {
    const n = removeLastClip(videoId);
    if (n !== null) show({ rowId: "", field: "in", message: `Deleted Clip ${n}` });
  }, [videoId, show]);
  const bindings = useMemo(
    () => [
      { id: MARK_IN_ACTION, keys: "i", surface: "local", action: () => mark("in") },
      { id: MARK_OUT_ACTION, keys: "o", surface: "local", action: () => mark("out") },
      { id: "extension:com.coveclipper.clipper:clipper.deleteLast", keys: "/", surface: "local", action: deleteLast },
      ...NUDGES.map((n) => ({ id: n.id, keys: n.key, surface: "local", action: () => nudge(n.field, n.delta) }))
    ],
    [mark, nudge, deleteLast]
  );
  useKeySequence(bindings, enabled);
  return feedback;
}

// src/options/OutputOptions.tsx
import { Info } from "@cove/runtime/lucide-react";
import { jsx as jsx3, jsxs as jsxs3 } from "@cove/runtime/react-jsx-runtime";
function OutputOptions({ value: options, onChange: setOptions2, defaultCrfFor: defaultCrfFor2 }) {
  const capState = useCapabilities();
  const caps = capState.caps;
  const lossless = isLossless(options);
  const reasons = codecReasons(caps);
  const resolved = resolveOptions(options, caps);
  const shownCodec = resolved?.codec ?? options.codec;
  const crfDefault = defaultCrfFor2?.(shownCodec);
  const fellBack = !lossless && resolved !== null && resolved.codec !== options.codec;
  return /* @__PURE__ */ jsxs3("section", { className: "clipper-section", "aria-label": "Output options", children: [
    /* @__PURE__ */ jsx3("div", { className: "clipper-section-head", children: /* @__PURE__ */ jsx3("h3", { className: "clipper-subtitle", children: "Output" }) }),
    /* @__PURE__ */ jsxs3("div", { className: "clipper-option-row", children: [
      /* @__PURE__ */ jsx3("span", { className: "clipper-option-label", id: "clipper-mode-label", children: "Mode" }),
      /* @__PURE__ */ jsx3("div", { className: "clipper-segmented", role: "radiogroup", "aria-labelledby": "clipper-mode-label", children: MODE_CHOICES.map((m) => /* @__PURE__ */ jsxs3("label", { className: "clipper-segment", "data-checked": options.mode === m.value, children: [
        /* @__PURE__ */ jsx3(
          "input",
          {
            type: "radio",
            name: "clipper-mode",
            value: m.value,
            checked: options.mode === m.value,
            onChange: () => setOptions2({ mode: m.value })
          }
        ),
        m.label
      ] }, m.value)) }),
      /* @__PURE__ */ jsx3("span", { className: "clipper-info", title: LOSSLESS_NOTE, "aria-label": LOSSLESS_NOTE, role: "img", children: /* @__PURE__ */ jsx3(Info, { className: "clipper-icon-sm", "aria-hidden": "true" }) })
    ] }),
    /* @__PURE__ */ jsxs3("div", { className: "clipper-option-row", "data-dimmed": lossless, title: lossless ? LOSSLESS_NOTE : void 0, children: [
      /* @__PURE__ */ jsx3("label", { className: "clipper-option-label", htmlFor: "clipper-codec", children: "Codec" }),
      /* @__PURE__ */ jsx3(
        "select",
        {
          id: "clipper-codec",
          className: "clipper-input clipper-select",
          value: shownCodec,
          disabled: lossless,
          onChange: (e) => isCodecKey(e.target.value) && setOptions2({ codec: e.target.value }),
          children: CODEC_CHOICES.map((c) => {
            const reason = reasons[c.value];
            return /* @__PURE__ */ jsxs3("option", { value: c.value, disabled: reason !== null, title: reason ?? void 0, children: [
              c.label,
              reason !== null ? " (unavailable)" : ""
            ] }, c.value);
          })
        }
      )
    ] }),
    /* @__PURE__ */ jsxs3("div", { className: "clipper-option-row", "data-dimmed": lossless, title: lossless ? LOSSLESS_NOTE : void 0, children: [
      /* @__PURE__ */ jsx3("label", { className: "clipper-option-label", htmlFor: "clipper-resolution", children: "Resolution" }),
      /* @__PURE__ */ jsx3(
        "select",
        {
          id: "clipper-resolution",
          className: "clipper-input clipper-select",
          value: options.resolution,
          disabled: lossless,
          onChange: (e) => isResolutionKey(e.target.value) && setOptions2({ resolution: e.target.value }),
          children: RESOLUTION_CHOICES.map((r) => /* @__PURE__ */ jsx3("option", { value: r.value, children: r.label }, r.value))
        }
      )
    ] }),
    /* @__PURE__ */ jsxs3("div", { className: "clipper-option-row", "data-dimmed": lossless, title: lossless ? LOSSLESS_NOTE : void 0, children: [
      /* @__PURE__ */ jsx3("label", { className: "clipper-option-label", htmlFor: "clipper-crf", children: "Quality (CRF)" }),
      /* @__PURE__ */ jsx3(
        "input",
        {
          id: "clipper-crf",
          type: "number",
          className: "clipper-input clipper-crf",
          inputMode: "numeric",
          min: 0,
          max: maxCrf(shownCodec),
          step: 1,
          value: options.crf ?? "",
          placeholder: crfDefault === void 0 ? "Default" : String(crfDefault),
          disabled: lossless,
          "aria-describedby": "clipper-crf-help",
          onChange: (e) => {
            const text = e.target.value.trim();
            setOptions2({ crf: text === "" ? null : Number(text) });
          }
        }
      ),
      /* @__PURE__ */ jsxs3("span", { id: "clipper-crf-help", className: "clipper-small clipper-muted", children: [
        "Lower = better quality and a bigger file. Empty = the default",
        crfDefault === void 0 ? "" : ` (${crfDefault})`,
        "."
      ] })
    ] }),
    !lossless && options.crf !== null && options.crf > maxCrf(shownCodec) && /* @__PURE__ */ jsxs3("p", { className: "clipper-small clipper-danger", role: "alert", children: [
      "Quality (CRF) can be at most ",
      maxCrf(shownCodec),
      " for ",
      CODEC_CHOICES.find((c) => c.value === shownCodec)?.label,
      "."
    ] }),
    lossless && /* @__PURE__ */ jsx3("p", { className: "clipper-small clipper-secondary", role: "note", children: LOSSLESS_NOTE }),
    fellBack && /* @__PURE__ */ jsxs3("p", { className: "clipper-small clipper-warning", role: "status", children: [
      CODEC_CHOICES.find((c) => c.value === options.codec)?.label,
      " is unavailable here, so x264 will be used."
    ] }),
    !lossless && resolved === null && caps && /* @__PURE__ */ jsxs3("p", { className: "clipper-small clipper-danger", role: "alert", children: [
      caps.problem ?? "No usable video encoder was found.",
      " Re-encoding is unavailable; Lossless still works if ffmpeg is installed."
    ] }),
    capState.status === "error" && /* @__PURE__ */ jsxs3("p", { className: "clipper-small clipper-warning", role: "status", children: [
      capState.message,
      " All codecs are shown as selectable until this is resolved."
    ] })
  ] });
}

// src/presets/PresetPicker.tsx
import { useState as useState4, useSyncExternalStore as useSyncExternalStore4 } from "@cove/runtime/react";

// src/settings/applySettings.ts
function applyLoadedSettings(s, force = false) {
  setStyles(s.styles);
  const previous = getPresetState();
  const def = s.presets.find((p) => p.id === s.defaultPresetId) ?? s.presets[0];
  const applied = seedOptions(presetToOptions(def, s.global), force);
  const keepActive = !applied && s.presets.some((p) => p.id === previous.activeId);
  setPresetState({
    loaded: true,
    presets: s.presets,
    defaultId: def.id,
    global: s.global,
    activeId: keepActive ? previous.activeId : def.id
  });
}
function selectPreset(id) {
  const state = getPresetState();
  const preset = state.presets.find((p) => p.id === id);
  if (!preset) return false;
  seedOptions(presetToOptions(preset, state.global), true);
  setPresetState({ activeId: id });
  return true;
}
function resetToActivePreset() {
  const active = activePreset();
  return active ? selectPreset(active.id) : false;
}
function settingsWithActivePresetSaved() {
  const state = getPresetState();
  const active = activePreset(state);
  if (!active) return null;
  return {
    global: state.global,
    styles: [...getStyles()],
    presets: replacePreset(state.presets, presetWithOptions(active, getOptions(), state.global)),
    defaultPresetId: state.defaultId
  };
}
function adoptSaved(s) {
  const previous = getPresetState();
  setStyles(s.styles);
  setPresetState({
    presets: s.presets,
    defaultId: s.defaultPresetId,
    global: s.global,
    activeId: s.presets.some((p) => p.id === previous.activeId) ? previous.activeId : s.defaultPresetId
  });
}

// src/settings/settingsApi.ts
import { extensionFetch as extensionFetch3 } from "@cove/runtime/api";

// src/settings/parseSettings.ts
function parseSettings(json) {
  const obj = typeof json === "object" && json !== null ? json : {};
  const presets = normalizePresets(obj.presets);
  return {
    options: normalizeOptions(json),
    global: normalizeGlobal(json),
    styles: normalizeStyles(obj.customStyles),
    presets,
    defaultPresetId: pickDefaultId(presets, obj.defaultPresetId)
  };
}
function buildSettingsBody(s) {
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
      template: p.template
    }))
  };
}

// src/settings/settingsApi.ts
var API_BASE2 = "/api/ext/com.coveclipper.clipper";
async function loadSettings() {
  const res = await extensionFetch3(`${API_BASE2}/settings`);
  if (!res.ok) {
    throw new Error(
      res.status === 401 || res.status === 403 ? "You don't have permission to read Clipper's saved defaults." : `Could not load Clipper's saved defaults (HTTP ${res.status}).`
    );
  }
  return parseSettings(await res.json());
}
async function saveSettings(settings) {
  const res = await extensionFetch3(`${API_BASE2}/settings`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(buildSettingsBody(settings))
  });
  if (res.ok) return { ok: true, ...parseSettings(await res.json()) };
  if (res.status === 400) {
    try {
      const body = await res.json();
      if (Array.isArray(body.errors) && body.errors.length > 0) return { ok: false, errors: body.errors.map(String) };
    } catch {
    }
    return { ok: false, errors: ["The server rejected these settings."] };
  }
  if (res.status === 401 || res.status === 403) {
    return { ok: false, errors: ["You don't have permission to change extension settings."] };
  }
  return { ok: false, errors: [`Could not save (HTTP ${res.status}).`] };
}

// src/presets/PresetPicker.tsx
import { jsx as jsx4, jsxs as jsxs4 } from "@cove/runtime/react-jsx-runtime";
function PresetPicker() {
  const state = useSyncExternalStore4(subscribePresets, getPresetState, getPresetState);
  const options = useOptions();
  const [busy, setBusy] = useState4(false);
  const [errors, setErrors] = useState4([]);
  const active = activePreset(state);
  if (!state.loaded || !active) return null;
  const modified = presetDiffers(options, active, state.global);
  const save = async () => {
    setBusy(true);
    setErrors([]);
    try {
      const fresh = await loadSettings();
      const toSave = settingsWithActivePresetSaved();
      if (!toSave) return;
      const mine2 = toSave.presets.find((p) => p.id === active.id);
      const merged = {
        ...fresh,
        presets: mine2 && fresh.presets.some((p) => p.id === active.id) ? fresh.presets.map((p) => p.id === active.id ? mine2 : p) : toSave.presets
      };
      const result = await saveSettings(merged);
      if (!result.ok) setErrors(result.errors);
      else adoptSaved(result);
    } catch (err) {
      setErrors([err instanceof Error ? err.message : String(err)]);
    } finally {
      setBusy(false);
    }
  };
  return /* @__PURE__ */ jsxs4("section", { className: "clipper-section clipper-preset-picker", "aria-label": "Preset", children: [
    /* @__PURE__ */ jsxs4("div", { className: "clipper-option-row", children: [
      /* @__PURE__ */ jsx4("label", { className: "clipper-option-label", htmlFor: "clipper-preset", children: "Preset" }),
      /* @__PURE__ */ jsx4(
        "select",
        {
          id: "clipper-preset",
          className: "clipper-input clipper-select",
          value: active.id,
          onChange: (e) => selectPreset(e.target.value),
          children: state.presets.map((p) => /* @__PURE__ */ jsxs4("option", { value: p.id, children: [
            p.name,
            p.id === state.defaultId ? " (default)" : ""
          ] }, p.id))
        }
      ),
      modified && /* @__PURE__ */ jsx4("span", { className: "clipper-small clipper-warning", role: "status", children: "modified" })
    ] }),
    modified && /* @__PURE__ */ jsxs4("div", { className: "clipper-savebar", children: [
      /* @__PURE__ */ jsx4("button", { type: "button", className: "clipper-button", disabled: busy, onClick: save, children: busy ? "Saving\u2026" : "Save changes to preset" }),
      /* @__PURE__ */ jsx4("button", { type: "button", className: "clipper-button", disabled: busy, onClick: () => resetToActivePreset(), children: "Discard changes" })
    ] }),
    errors.length > 0 && /* @__PURE__ */ jsx4("ul", { className: "clipper-errors", role: "alert", children: errors.map((m) => /* @__PURE__ */ jsx4("li", { children: m }, m)) })
  ] });
}

// src/output/OutputLocation.tsx
import { useState as useState7 } from "@cove/runtime/react";
import { FolderOpen } from "@cove/runtime/lucide-react";

// src/output/FolderBrowser.tsx
import { useEffect as useEffect4, useState as useState5 } from "@cove/runtime/react";
import { ArrowUp, Folder } from "@cove/runtime/lucide-react";

// src/folders/folderApi.ts
import { extensionFetch as extensionFetch4 } from "@cove/runtime/api";

// src/folders/folderPath.ts
var isSep = (c) => c === "/" || c === "\\";
function isWindowsStyle(path) {
  return /^[A-Za-z]:/.test(path) || path.startsWith("\\\\") || path.includes("\\") && !path.includes("/");
}
function trimTrailingSeparators(path) {
  let end = path.length;
  while (end > 1 && isSep(path[end - 1])) end--;
  const out = path.slice(0, end);
  return /^[A-Za-z]:$/.test(out) ? out + (path[2] ?? "\\") : out;
}
function pathsEqual(a, b) {
  const ta = trimTrailingSeparators(a.trim());
  const tb = trimTrailingSeparators(b.trim());
  if (isWindowsStyle(ta) || isWindowsStyle(tb)) {
    const norm = (s) => s.replace(/\//g, "\\").toLowerCase();
    return norm(ta) === norm(tb);
  }
  return ta === tb;
}
function parentFolder(path) {
  const p = trimTrailingSeparators(path.trim());
  if (p === "" || p === "/") return null;
  if (isWindowsStyle(p)) {
    const n = p.replace(/\//g, "\\");
    if (/^[A-Za-z]:\\?$/.test(n)) return null;
    if (n.startsWith("\\\\")) {
      const parts = n.slice(2).split("\\");
      return parts.length <= 2 ? null : "\\\\" + parts.slice(0, -1).join("\\");
    }
    const idx2 = n.lastIndexOf("\\");
    if (idx2 < 0) return null;
    const parent = n.slice(0, idx2);
    return /^[A-Za-z]:$/.test(parent) ? parent + "\\" : parent;
  }
  const idx = p.lastIndexOf("/");
  return idx <= 0 ? "/" : p.slice(0, idx);
}
function lastSegment(path) {
  const parts = trimTrailingSeparators(path.trim()).split(/[\\/]/).filter((s) => s !== "");
  return parts.length > 0 ? parts[parts.length - 1] : "";
}

// src/folders/folderApi.ts
var API_BASE3 = "/api/ext/com.coveclipper.clipper";
var FolderApiError = class extends Error {
  kind;
  constructor(kind, message) {
    super(message);
    this.kind = kind;
  }
};
var defaultFolder = null;
function getDefaultFolder() {
  if (!defaultFolder) {
    const p = (async () => {
      const res = await extensionFetch4(`${API_BASE3}/output-folder/default`);
      if (!res.ok) throw new FolderApiError(res.status === 403 ? "forbidden" : "other", folderErrorText(res.status));
      return (await res.json()).path ?? "";
    })();
    p.catch(() => {
      if (defaultFolder === p) defaultFolder = null;
    });
    defaultFolder = p;
  }
  return defaultFolder;
}
function folderErrorText(status) {
  if (status === 401 || status === 403) return "You don't have permission to check output folders (it needs the right to run jobs).";
  return `Could not check the folder (HTTP ${status}).`;
}
async function checkFolder(path, create = false) {
  const res = await extensionFetch4(`${API_BASE3}/output-folder/check`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path, create })
  });
  if (!res.ok) throw new FolderApiError(res.status === 403 || res.status === 401 ? "forbidden" : "other", folderErrorText(res.status));
  return await res.json();
}
async function browseFolders(path) {
  const query = path ? `?path=${encodeURIComponent(path)}` : "";
  const res = await extensionFetch4(`/api/files/browse${query}`);
  if (res.status === 401 || res.status === 403) {
    throw new FolderApiError("forbidden", "You don't have access to Cove's folder browser. Type the folder path instead.");
  }
  if (res.status === 404) throw new FolderApiError("notfound", "That folder does not exist.");
  if (!res.ok) throw new FolderApiError("other", `Could not list folders (HTTP ${res.status}).`);
  const entries = await res.json();
  const folders = entries.filter((e) => e.isDirectory).map((e) => e.path);
  const inferred = entries.length > 0 ? parentFolder(entries[0].path) ?? "" : "";
  return { path: path ?? inferred, folders };
}

// src/output/FolderBrowser.tsx
import { jsx as jsx5, jsxs as jsxs5 } from "@cove/runtime/react-jsx-runtime";
function FolderBrowser({ start, onSelect, onCancel }) {
  const [target, setTarget] = useState5(start.trim() || void 0);
  const [view, setView] = useState5({ status: "loading" });
  useEffect4(() => {
    let alive = true;
    setView({ status: "loading" });
    (async () => {
      let path2 = target;
      for (let i = 0; i < 16; i++) {
        try {
          const result = await browseFolders(path2);
          if (alive) setView({ status: "ready", path: result.path, folders: result.folders });
          return;
        } catch (err) {
          if (err instanceof FolderApiError && err.kind === "notfound" && path2) {
            path2 = parentFolder(path2) ?? void 0;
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
  return /* @__PURE__ */ jsxs5("div", { className: "clipper-browser", role: "dialog", "aria-label": "Choose output folder", children: [
    /* @__PURE__ */ jsxs5("div", { className: "clipper-browser-head", children: [
      /* @__PURE__ */ jsx5(
        "button",
        {
          type: "button",
          className: "clipper-icon-button",
          title: "Up one folder",
          "aria-label": "Up one folder",
          disabled: up === null,
          onClick: () => up !== null && setTarget(up),
          children: /* @__PURE__ */ jsx5(ArrowUp, { className: "clipper-icon", "aria-hidden": "true" })
        }
      ),
      /* @__PURE__ */ jsx5("span", { className: "clipper-mono clipper-small clipper-break", "aria-live": "polite", children: view.status === "loading" ? "Loading\u2026" : view.status === "error" ? "" : path || "Your home folder" })
    ] }),
    view.status === "error" && /* @__PURE__ */ jsx5("p", { className: "clipper-small clipper-danger", role: "alert", children: view.message }),
    view.status === "ready" && /* @__PURE__ */ jsxs5("ul", { className: "clipper-browser-list", children: [
      view.folders.length === 0 && /* @__PURE__ */ jsx5("li", { className: "clipper-small clipper-muted", children: "No sub-folders." }),
      view.folders.map((f) => /* @__PURE__ */ jsx5("li", { children: /* @__PURE__ */ jsxs5("button", { type: "button", className: "clipper-browser-item", onClick: () => setTarget(f), children: [
        /* @__PURE__ */ jsx5(Folder, { className: "clipper-icon-sm", "aria-hidden": "true" }),
        /* @__PURE__ */ jsx5("span", { children: lastSegment(f) || f })
      ] }) }, f))
    ] }),
    /* @__PURE__ */ jsxs5("div", { className: "clipper-browser-actions", children: [
      /* @__PURE__ */ jsx5("button", { type: "button", className: "clipper-button", "data-variant": "primary", disabled: !path, onClick: () => onSelect(path), children: "Use this folder" }),
      /* @__PURE__ */ jsx5("button", { type: "button", className: "clipper-button", onClick: onCancel, children: "Cancel" })
    ] })
  ] });
}

// src/folders/folders.ts
function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return "unknown";
  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  let value = bytes;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i++;
  }
  return `${i === 0 || value >= 10 ? Math.round(value) : value.toFixed(1)} ${units[i]}`;
}
function describeFolder(state) {
  switch (state.status) {
    case "idle":
      return null;
    case "checking":
      return { kind: "info", text: "Checking folder\u2026" };
    case "error":
      return { kind: "warning", text: state.message };
    case "ready": {
      const r = state.result;
      if (r.problem) return { kind: "error", text: r.problem };
      const space = r.freeBytes !== null ? ` ${formatBytes(r.freeBytes)} free.` : "";
      if (!r.exists) return { kind: "info", text: `This folder does not exist yet; it will be created when you export.${space}` };
      if (r.lowSpace) return { kind: "warning", text: `Low disk space.${space}` };
      return { kind: "ok", text: `Folder is ready and writable.${space}` };
    }
  }
}
function folderBlocker(state) {
  return state.status === "ready" ? state.result.problem : null;
}

// src/folders/recentFolders.ts
var MAX_RECENT_FOLDERS = 5;
function addRecent(list, folder, max = MAX_RECENT_FOLDERS) {
  const f = trimTrailingSeparators(folder.trim());
  if (f === "") return [...list];
  return [f, ...list.filter((x) => !pathsEqual(x, f))].slice(0, max);
}
var recent = [];
var listeners6 = /* @__PURE__ */ new Set();
function getRecentFolders() {
  return recent;
}
function rememberFolder(folder) {
  const next = addRecent(recent, folder);
  if (next.length === recent.length && next.every((x, i) => x === recent[i])) return;
  recent = next;
  for (const l of [...listeners6]) l();
}
function clearRecentFolders() {
  if (recent.length === 0) return;
  recent = [];
  for (const l of [...listeners6]) l();
}
function subscribeRecentFolders(listener) {
  listeners6.add(listener);
  return () => listeners6.delete(listener);
}

// src/folders/useFolders.ts
import { useCallback as useCallback3, useEffect as useEffect5, useState as useState6, useSyncExternalStore as useSyncExternalStore5 } from "@cove/runtime/react";
function useDefaultFolder() {
  const [state, setState] = useState6({ status: "loading", path: "" });
  useEffect5(() => {
    let alive = true;
    getDefaultFolder().then(
      (path) => alive && setState({ status: "ready", path }),
      (err) => alive && setState({ status: "error", path: "", message: err instanceof Error ? err.message : String(err) })
    );
    return () => {
      alive = false;
    };
  }, []);
  return state;
}
function useFolderCheck(folder, debounceMs = 350) {
  const [state, setState] = useState6({ status: "idle" });
  const [tick, setTick] = useState6(0);
  const refresh = useCallback3(() => setTick((t) => t + 1), []);
  useEffect5(() => {
    const path = folder.trim();
    if (path === "") {
      setState({ status: "idle" });
      return;
    }
    let alive = true;
    setState({ status: "checking" });
    const timer2 = setTimeout(() => {
      checkFolder(path).then(
        (result) => alive && setState({ status: "ready", result }),
        (err) => alive && setState({ status: "error", message: err instanceof Error ? err.message : String(err) })
      );
    }, debounceMs);
    return () => {
      alive = false;
      clearTimeout(timer2);
    };
  }, [folder, tick, debounceMs]);
  return [state, refresh];
}
function useRecentFolders() {
  return useSyncExternalStore5(subscribeRecentFolders, getRecentFolders, getRecentFolders);
}

// src/options/outputState.ts
function outputProblems({ template, folder, check }) {
  const problems = validateTemplate(template);
  if (folder.trim() === "") problems.push("Output folder is not set.");
  else {
    const blocker = folderBlocker(check);
    if (blocker) problems.push(blocker);
  }
  return problems;
}
function effectiveOutputFolder(chosen, defaultFolder2) {
  return chosen.trim() !== "" ? chosen.trim() : defaultFolder2.trim();
}

// src/output/OutputLocation.tsx
import { Fragment, jsx as jsx6, jsxs as jsxs6 } from "@cove/runtime/react-jsx-runtime";
function OutputLocation({ value: options, onChange: setOptions2, sourcePath, title = "Save to", hint, inputId = "clipper-folder", fieldLabel = "Output folder" }) {
  const defaults = useDefaultFolder();
  const recent2 = useRecentFolders();
  const [browsing, setBrowsing] = useState7(false);
  const [createError, setCreateError] = useState7(null);
  const effective = effectiveOutputFolder(options.outputFolder, defaults.path);
  const [check, refresh] = useFolderCheck(effective);
  const note = describeFolder(check);
  const sourceFolder = sourcePath ? parentFolder(sourcePath) : null;
  const isSourceFolder = effective !== "" && sourceFolder !== null && pathsEqual(effective, sourceFolder);
  const canCreate = check.status === "ready" && !check.result.exists && check.result.canCreate;
  const choose = (folder) => {
    setOptions2({ outputFolder: folder });
    rememberFolder(folder);
    setBrowsing(false);
  };
  const create = async () => {
    setCreateError(null);
    try {
      const result = await checkFolder(effective, true);
      if (result.problem) setCreateError(result.problem);
      else rememberFolder(result.path);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : String(err));
    }
    refresh();
  };
  return /* @__PURE__ */ jsxs6("section", { className: "clipper-section", "aria-label": "Output location", children: [
    /* @__PURE__ */ jsxs6("div", { className: "clipper-section-head", children: [
      /* @__PURE__ */ jsx6("h3", { className: "clipper-subtitle", children: title }),
      /* @__PURE__ */ jsx6("span", { className: "clipper-small clipper-muted", children: hint ?? "A folder on the computer running Cove" })
    ] }),
    /* @__PURE__ */ jsxs6("div", { className: "clipper-folder-row", children: [
      /* @__PURE__ */ jsx6(
        "input",
        {
          id: inputId,
          type: "text",
          className: "clipper-input clipper-mono",
          "aria-label": fieldLabel,
          autoComplete: "off",
          spellCheck: false,
          value: options.outputFolder,
          placeholder: defaults.path || "Full folder path, e.g. /home/me/Clips or D:\\Clips",
          "aria-invalid": check.status === "ready" && check.result.problem ? true : void 0,
          onChange: (e) => setOptions2({ outputFolder: e.target.value }),
          onBlur: () => {
            if (options.outputFolder.trim() !== "" && check.status === "ready" && check.result.exists && !check.result.problem) {
              rememberFolder(check.result.path);
            }
          }
        }
      ),
      /* @__PURE__ */ jsxs6("button", { type: "button", className: "clipper-button", onClick: () => setBrowsing((b) => !b), "aria-expanded": browsing, children: [
        /* @__PURE__ */ jsx6(FolderOpen, { className: "clipper-icon-sm", "aria-hidden": "true" }),
        "Browse"
      ] })
    ] }),
    recent2.length > 0 && /* @__PURE__ */ jsxs6(
      "select",
      {
        className: "clipper-input clipper-select",
        "aria-label": "Recent folders",
        value: "",
        onChange: (e) => e.target.value && choose(e.target.value),
        children: [
          /* @__PURE__ */ jsx6("option", { value: "", children: "Recent folders\u2026" }),
          recent2.map((f) => /* @__PURE__ */ jsx6("option", { value: f, children: f }, f))
        ]
      }
    ),
    browsing && /* @__PURE__ */ jsx6(FolderBrowser, { start: effective, onSelect: choose, onCancel: () => setBrowsing(false) }),
    /* @__PURE__ */ jsxs6("div", { className: "clipper-small clipper-secondary", children: [
      "Saving to:",
      " ",
      /* @__PURE__ */ jsx6("span", { className: "clipper-mono clipper-break", children: effective || "(no folder set)" }),
      options.outputFolder.trim() === "" && effective !== "" && /* @__PURE__ */ jsx6("span", { className: "clipper-muted", children: " (default)" })
    ] }),
    note && /* @__PURE__ */ jsxs6("p", { className: "clipper-small", "data-kind": note.kind, role: note.kind === "error" ? "alert" : "status", children: [
      note.text,
      canCreate && /* @__PURE__ */ jsxs6(Fragment, { children: [
        " ",
        /* @__PURE__ */ jsx6("button", { type: "button", className: "clipper-link", onClick: create, children: "Create it now" })
      ] })
    ] }),
    createError && /* @__PURE__ */ jsx6("p", { className: "clipper-small", "data-kind": "error", role: "alert", children: createError }),
    isSourceFolder && /* @__PURE__ */ jsx6("p", { className: "clipper-small", "data-kind": "warning", role: "status", children: "This is the source video's own folder, so the clips will be saved next to the original." }),
    defaults.status === "error" && /* @__PURE__ */ jsx6("p", { className: "clipper-small", "data-kind": "warning", role: "status", children: defaults.message })
  ] });
}

// src/output/TemplateEditor.tsx
import { useEffect as useEffect6, useRef as useRef3 } from "@cove/runtime/react";

// src/template/insert.ts
function insertAtCursor(text, selectionStart, selectionEnd, insert) {
  const a = Math.max(0, Math.min(selectionStart, text.length));
  const b = Math.max(a, Math.min(selectionEnd, text.length));
  return { text: text.slice(0, a) + insert + text.slice(b), caret: a + insert.length };
}

// src/output/TemplateEditor.tsx
import { jsx as jsx7, jsxs as jsxs7 } from "@cove/runtime/react-jsx-runtime";
var CUSTOM = "custom";
var mine = (name) => `my:${name}`;
var GROUPS = (() => {
  const order = [];
  for (const v of TEMPLATE_VARIABLES) if (!order.includes(v.group)) order.push(v.group);
  return order.map((group) => ({ group, names: TEMPLATE_VARIABLES.filter((v) => v.group === group) }));
})();
function TemplateEditor({ value: options, onChange: setOptions2, styles = [] }) {
  const inputRef = useRef3(null);
  const pendingCaret = useRef3(null);
  const errors = validateTemplate(options.template);
  const matching = matchStyle(options.template, styles);
  const selected = matching === null ? CUSTOM : matching.kind === "custom" ? mine(matching.name) : matching.name;
  useEffect6(() => {
    const el = inputRef.current;
    if (pendingCaret.current !== null && el) {
      el.focus();
      el.setSelectionRange(pendingCaret.current, pendingCaret.current);
      pendingCaret.current = null;
    }
  }, [options.template]);
  const insert = (name) => {
    const el = inputRef.current;
    const start = el?.selectionStart ?? options.template.length;
    const end = el?.selectionEnd ?? start;
    const { text, caret } = insertAtCursor(options.template, start, end, `{{${name}}}`);
    pendingCaret.current = caret;
    setOptions2({ template: text });
  };
  return /* @__PURE__ */ jsxs7("section", { className: "clipper-section", "aria-label": "File names", children: [
    /* @__PURE__ */ jsx7("div", { className: "clipper-section-head", children: /* @__PURE__ */ jsx7("h3", { className: "clipper-subtitle", children: "File names" }) }),
    /* @__PURE__ */ jsxs7("div", { className: "clipper-option-row", children: [
      /* @__PURE__ */ jsx7("label", { className: "clipper-option-label", htmlFor: "clipper-template-preset", children: "Style" }),
      /* @__PURE__ */ jsxs7(
        "select",
        {
          id: "clipper-template-preset",
          className: "clipper-input clipper-select",
          value: selected,
          onChange: (e) => {
            const v = e.target.value;
            const own = styles.find((s) => mine(s.name) === v);
            const preset = own ?? TEMPLATE_PRESETS.find((p) => p.name === v);
            if (preset) setOptions2({ template: preset.template });
          },
          children: [
            /* @__PURE__ */ jsx7("optgroup", { label: "Built-in", children: TEMPLATE_PRESETS.map((p) => /* @__PURE__ */ jsx7("option", { value: p.name, children: p.name }, p.name)) }),
            styles.length > 0 && /* @__PURE__ */ jsx7("optgroup", { label: "My styles", children: styles.map((s) => /* @__PURE__ */ jsx7("option", { value: mine(s.name), children: s.name }, s.name)) }),
            /* @__PURE__ */ jsx7("option", { value: CUSTOM, disabled: true, children: "Custom" })
          ]
        }
      )
    ] }),
    /* @__PURE__ */ jsxs7("div", { className: "clipper-option-row", children: [
      /* @__PURE__ */ jsx7("label", { className: "clipper-option-label", htmlFor: "clipper-name-base", children: "Name from" }),
      /* @__PURE__ */ jsx7(
        "select",
        {
          id: "clipper-name-base",
          className: "clipper-input clipper-select",
          value: options.nameBase,
          "aria-describedby": "clipper-name-base-help",
          onChange: (e) => isNameBase(e.target.value) && setOptions2({ nameBase: e.target.value }),
          children: NAME_BASE_CHOICES.map((c) => /* @__PURE__ */ jsx7("option", { value: c.value, children: c.label }, c.value))
        }
      )
    ] }),
    /* @__PURE__ */ jsxs7("p", { id: "clipper-name-base-help", className: "clipper-small clipper-muted", children: [
      "What ",
      "{{name}}",
      " stands for in your template. A video without a Cove title uses its file name."
    ] }),
    /* @__PURE__ */ jsxs7("div", { className: "clipper-option-row", children: [
      /* @__PURE__ */ jsx7("label", { className: "clipper-option-label", htmlFor: "clipper-template", children: "Template" }),
      /* @__PURE__ */ jsx7(
        "input",
        {
          id: "clipper-template",
          ref: inputRef,
          type: "text",
          className: "clipper-input clipper-mono",
          autoComplete: "off",
          spellCheck: false,
          value: options.template,
          "aria-invalid": errors.length > 0 || void 0,
          "aria-describedby": "clipper-template-help",
          onChange: (e) => setOptions2({ template: e.target.value })
        }
      )
    ] }),
    /* @__PURE__ */ jsx7("p", { id: "clipper-template-help", className: "clipper-small clipper-muted", children: "Use / to make sub-folders. The file extension is added automatically." }),
    errors.length > 0 && /* @__PURE__ */ jsx7("ul", { className: "clipper-errors", role: "alert", children: errors.map((m) => /* @__PURE__ */ jsx7("li", { children: m }, m)) }),
    /* @__PURE__ */ jsxs7("details", { className: "clipper-variables", children: [
      /* @__PURE__ */ jsx7("summary", { children: "Variables (click to insert)" }),
      GROUPS.map(({ group, names }) => /* @__PURE__ */ jsxs7("div", { className: "clipper-chip-group", children: [
        /* @__PURE__ */ jsx7("span", { className: "clipper-small clipper-secondary", children: group }),
        /* @__PURE__ */ jsx7("div", { className: "clipper-chips", children: names.map((v) => /* @__PURE__ */ jsx7("button", { type: "button", className: "clipper-chip", title: v.description, onClick: () => insert(v.name), children: v.name }, v.name)) })
      ] }, group)),
      /* @__PURE__ */ jsxs7("p", { className: "clipper-small clipper-muted", children: [
        "Names are case-sensitive (MM is the month, mm the minutes). Conditionals: ",
        "{{#if clip}}\u2026{{else}}\u2026{{/if}}",
        "."
      ] })
    ] }),
    /* @__PURE__ */ jsxs7("div", { className: "clipper-option-row", children: [
      /* @__PURE__ */ jsx7("label", { className: "clipper-option-label", htmlFor: "clipper-collision", children: "If it exists" }),
      /* @__PURE__ */ jsx7(
        "select",
        {
          id: "clipper-collision",
          className: "clipper-input clipper-select",
          value: options.collisionPolicy,
          onChange: (e) => isCollisionPolicy(e.target.value) && setOptions2({ collisionPolicy: e.target.value }),
          children: COLLISION_CHOICES.map((c) => /* @__PURE__ */ jsx7("option", { value: c.value, children: c.label }, c.value))
        }
      )
    ] })
  ] });
}

// src/output/TemplatePreview.tsx
import { useSyncExternalStore as useSyncExternalStore6 } from "@cove/runtime/react";

// src/template/preview.ts
var SAMPLE_SOURCE = { fileName: "My video.mp4", path: "/videos/Holiday/My video.mp4", title: "Summer Holiday" };
var SAMPLE_CLIPS = [
  { name: "", in: 10, out: 65 },
  { name: "Highlight", in: 120, out: 185.5, segmentTitle: "Best moment" }
];
function splitSource(source) {
  const dot = source.fileName.lastIndexOf(".");
  const hasExt = dot > 0;
  const parent = parentFolder(source.path);
  return {
    source: hasExt ? source.fileName.slice(0, dot) : source.fileName,
    sourceExt: hasExt ? source.fileName.slice(dot + 1) : "",
    sourceFolder: parent === null ? "" : lastSegment(parent),
    title: source.title ?? ""
  };
}
function buildPreview(input) {
  const { options } = input;
  const sample = input.clips.length === 0;
  const clips = sample ? SAMPLE_CLIPS : sortByTime(input.clips);
  const errors = validateTemplate(options.template);
  if (errors.length > 0) return { sample, errors, items: [] };
  const parts = splitSource(input.source ?? SAMPLE_SOURCE);
  const first = /* @__PURE__ */ new Map();
  const items = clips.map((clip, i) => {
    const ctx = {
      ...parts,
      nameBase: options.nameBase,
      clip: clip.name,
      index: i + 1,
      total: clips.length,
      inSec: clip.in,
      outSec: clip.out,
      mode: options.mode,
      codec: options.codec,
      resolution: options.resolution,
      // Re-encode writes mp4; lossless keeps the source container.
      ext: options.mode === "lossless" ? parts.sourceExt || "mkv" : "mp4",
      preset: input.presetName ?? "Default",
      jobId: input.jobId ?? "a1b2c3",
      date: dateParts(input.now),
      segmentTitle: templateSegmentTitle(clip.segmentTitle ?? "", clip.name, input.segmentTitleSource ?? "none")
    };
    const { relativePath, notes } = renderTemplate(options.template, ctx);
    const key2 = relativePath.toLowerCase();
    const earlier = first.get(key2);
    if (earlier === void 0) first.set(key2, i + 1);
    return { index: i + 1, clip: clip.name, relativePath, duplicateOf: earlier ?? null, notes };
  });
  return { sample, errors: [], items };
}

// src/output/TemplatePreview.tsx
import { jsx as jsx8, jsxs as jsxs8 } from "@cove/runtime/react-jsx-runtime";
function TemplatePreview({ videoId, source, duration }) {
  const options = useOptions();
  const [state] = useClipList(videoId);
  const clips = validRows(state, duration).map((r) => ({ name: r.name, in: r.in ?? 0, out: effectiveOut(r.out ?? 0, duration), segmentTitle: r.segmentTitle }));
  const { global } = useSyncExternalStore6(subscribePresets, getPresetState, getPresetState);
  return /* @__PURE__ */ jsx8(PreviewPanel, { options, clips, source, segmentTitleSource: global.segmentTitleSource });
}
function PreviewPanel({ options, clips, source, segmentTitleSource }) {
  const { caps } = useCapabilities();
  const effective = resolveOptions(options, caps) ?? options;
  const preview = buildPreview({
    options: effective,
    clips,
    source: source ? { fileName: source.fileName, path: source.path, title: source.title } : null,
    now: /* @__PURE__ */ new Date(),
    segmentTitleSource
  });
  return /* @__PURE__ */ jsxs8("section", { className: "clipper-section", "aria-label": "File name preview", children: [
    /* @__PURE__ */ jsxs8("div", { className: "clipper-section-head", children: [
      /* @__PURE__ */ jsx8("h3", { className: "clipper-subtitle", children: "Preview" }),
      preview.sample && preview.errors.length === 0 && /* @__PURE__ */ jsx8("span", { className: "clipper-small clipper-muted", children: "Example, add clips to see yours" })
    ] }),
    preview.errors.length > 0 ? /* @__PURE__ */ jsx8("p", { className: "clipper-small clipper-secondary", children: "Fix the template to see a preview." }) : /* @__PURE__ */ jsx8("ol", { className: "clipper-preview", children: preview.items.map((item) => /* @__PURE__ */ jsxs8("li", { "data-sample": preview.sample || void 0, children: [
      /* @__PURE__ */ jsxs8("span", { className: "clipper-small clipper-secondary", children: [
        "#",
        item.index
      ] }),
      /* @__PURE__ */ jsx8("span", { className: "clipper-mono clipper-break", children: item.relativePath }),
      item.duplicateOf !== null && /* @__PURE__ */ jsxs8("span", { className: "clipper-small clipper-warning", children: [
        "same name as #",
        item.duplicateOf,
        ", the collision setting applies"
      ] }),
      item.notes.map((n) => /* @__PURE__ */ jsx8("span", { className: "clipper-small clipper-warning", children: n }, n))
    ] }, item.index)) }),
    /* @__PURE__ */ jsxs8("p", { className: "clipper-small clipper-muted", children: [
      "Each file or folder name can have at most ",
      MAX_SEGMENT_LENGTH,
      " characters (the extension counts); longer names are shortened and marked here."
    ] })
  ] });
}

// src/player/usePlayer.ts
import { useEffect as useEffect7, useState as useState8, useSyncExternalStore as useSyncExternalStore7 } from "@cove/runtime/react";

// src/player/sourceApi.ts
import { extensionFetch as extensionFetch5 } from "@cove/runtime/api";
var API_BASE4 = "/api/ext/com.coveclipper.clipper";
var inflight = /* @__PURE__ */ new Map();
function loadSource(videoId) {
  let p = inflight.get(videoId);
  if (!p) {
    p = (async () => {
      const res = await extensionFetch5(`${API_BASE4}/videos/${videoId}/source`);
      if (!res.ok) {
        let message = `Could not load the source file (HTTP ${res.status}).`;
        try {
          const body = await res.json();
          if (body?.error) message = body.error;
        } catch {
        }
        throw new Error(message);
      }
      const source = await res.json();
      setSource(source);
      return source;
    })();
    p.catch(() => inflight.delete(videoId));
    inflight.set(videoId, p);
  }
  return p;
}

// src/player/usePlayer.ts
function usePlayerSnapshot() {
  return useSyncExternalStore7(subscribe, getSnapshot, getSnapshot);
}
function useVideoSource(videoId) {
  const cached2 = videoId !== null ? getSource(videoId) : null;
  const [state, setState] = useState8(
    cached2 ? { status: "ready", source: cached2 } : { status: "loading" }
  );
  useEffect7(() => {
    if (videoId === null) return;
    let alive = true;
    const hit = getSource(videoId);
    setState(hit ? { status: "ready", source: hit } : { status: "loading" });
    if (!hit) {
      loadSource(videoId).then(
        (source) => alive && setState({ status: "ready", source }),
        (err) => alive && setState({ status: "error", message: err instanceof Error ? err.message : String(err) })
      );
    }
    return () => {
      alive = false;
    };
  }, [videoId]);
  return state;
}

// src/jobs/jobs.ts
var JOB_STATES = ["queued", "running", "completed", "failed", "canceled"];
var CLIP_STATES = ["queued", "running", "done", "failed", "skipped", "canceled"];
function isActiveJob(job) {
  return job.state === "queued" || job.state === "running";
}
var str2 = (v, fallback = "") => typeof v === "string" ? v : fallback;
var strOrNull = (v) => typeof v === "string" && v !== "" ? v : null;
var num = (v, fallback = 0) => typeof v === "number" && Number.isFinite(v) ? v : fallback;
var fraction = (v) => Math.min(1, Math.max(0, num(v)));
function parseClip(json) {
  if (typeof json !== "object" || json === null) return null;
  const c = json;
  const state = CLIP_STATES.find((s) => s === c.state);
  if (!state) return null;
  return {
    index: num(c.index),
    name: str2(c.name),
    segmentTitle: str2(c.segmentTitle),
    inSec: num(c.inSec),
    outSec: num(c.outSec),
    state,
    progress: fraction(c.progress),
    relativePath: str2(c.relativePath),
    outputPath: strOrNull(c.outputPath),
    error: strOrNull(c.error)
  };
}
function parseJob(json) {
  if (typeof json !== "object" || json === null) return null;
  const j = json;
  const state = JOB_STATES.find((s) => s === j.state);
  if (typeof j.id !== "string" || j.id === "" || !state) return null;
  const clips = Array.isArray(j.clips) ? j.clips.map(parseClip).filter((c) => c !== null) : [];
  return {
    id: j.id,
    hostJobId: strOrNull(j.hostJobId),
    videoId: num(j.videoId),
    sourceName: str2(j.sourceName),
    state,
    progress: fraction(j.progress),
    error: strOrNull(j.error),
    outputFolder: str2(j.outputFolder),
    mode: str2(j.mode),
    codec: str2(j.codec),
    resolution: str2(j.resolution),
    createdAt: str2(j.createdAt),
    startedAt: strOrNull(j.startedAt),
    finishedAt: strOrNull(j.finishedAt),
    warnings: Array.isArray(j.warnings) ? j.warnings.filter((w) => typeof w === "string") : [],
    clips
  };
}
function parseJobList(json) {
  return Array.isArray(json) ? json.map(parseJob).filter((j) => j !== null) : [];
}
function sortJobs(jobs) {
  return [...jobs].sort((a, b) => a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0);
}
function upsertJob(jobs, job) {
  return sortJobs([...jobs.filter((j) => j.id !== job.id), job]);
}
function buildSubmitRequest(rows, videoDuration, options) {
  const clips = [];
  for (const row of rows) {
    if (validateRow(row, videoDuration).status !== "valid" || row.in === null || row.out === null) continue;
    const segmentTitle = row.segmentTitle.trim();
    clips.push({ name: row.name.trim(), in: row.in, out: effectiveOut(row.out, videoDuration), ...segmentTitle ? { segmentTitle } : {} });
  }
  return {
    clips,
    options: {
      mode: options.mode,
      codec: options.codec,
      resolution: options.resolution,
      // Lossless ignores quality; null lets the server apply the saved per-codec default.
      crf: options.mode === "reencode" ? options.crf : null,
      outputFolder: options.outputFolder.trim(),
      template: options.template,
      collisionPolicy: options.collisionPolicy,
      nameBase: options.nameBase
    }
  };
}
function submitBlockers(input) {
  const out = [];
  switch (input.source.status) {
    case "loading":
      out.push("Loading the source file\u2026");
      break;
    case "error":
      out.push(input.source.message);
      break;
    case "ready":
      if (input.source.source.inArchive) out.push("This file is inside an archive and can't be clipped.");
      else if (!input.source.source.exists) out.push("The source file is missing from disk.");
      break;
  }
  let valid = 0;
  input.rows.forEach((row, i) => {
    const v = validateRow(row, input.videoDuration);
    if (v.status === "valid") valid++;
    else if (v.status === "invalid") out.push(`Clip ${i + 1}: ${v.inError ?? v.outError ?? v.rangeError ?? "fix the times."}`);
    else if (v.status === "incomplete") out.push(`Clip ${i + 1} needs both an In and an Out time.`);
  });
  if (valid === 0 && !out.some((m) => m.startsWith("Clip "))) out.push("Add at least one clip with an In and an Out time.");
  switch (input.caps.status) {
    case "loading":
      out.push("Checking ffmpeg\u2026");
      break;
    case "error":
      out.push(input.caps.message);
      break;
    case "ready":
      if (!input.caps.caps.ffmpegFound) out.push(input.caps.caps.problem ?? "ffmpeg was not found.");
      else if (resolveOptions(input.options, input.caps.caps) === null) out.push("No video encoder is available (x264 is missing). Use Lossless instead.");
      break;
  }
  const used = resolveOptions(input.options, input.caps.status === "ready" ? input.caps.caps : null) ?? input.options;
  if (used.mode === "reencode" && used.crf !== null && used.crf > maxCrf(used.codec)) {
    out.push(`Quality (CRF) can be at most ${maxCrf(used.codec)} for ${used.codec}.`);
  }
  out.push(...input.outputProblems);
  if (input.folderChecking) out.push("Checking the output folder\u2026");
  if (input.submitting) out.push("Sending the job\u2026");
  return out;
}
function codecFallbackNote(options, caps) {
  if (options.mode === "lossless") return null;
  const used = resolveOptions(options, caps);
  return used !== null && used.codec !== options.codec ? `${options.codec} is not available here, so this job will use ${used.codec}.` : null;
}
function submitFailureMessages(status, body) {
  if (status === 401 || status === 403) return ["You don't have permission to create clips (it needs the right to run jobs)."];
  const b = typeof body === "object" && body !== null ? body : {};
  if (Array.isArray(b.errors)) {
    const list = b.errors.filter((e) => typeof e === "string" && e !== "");
    if (list.length > 0) return list;
  }
  if (typeof b.error === "string" && b.error !== "") return [b.error];
  return [`The server could not start the job (HTTP ${status}).`];
}
function revealFailureMessage(status, body) {
  if (status === 401 || status === 403) return "You don't have permission to open folders (it needs the right to run and read jobs).";
  if (status === 404) return "That job no longer exists.";
  const error = typeof body === "object" && body !== null ? body.error : void 0;
  if (typeof error === "string" && error !== "") return error;
  return `Could not open the folder (HTTP ${status}).`;
}
var JOB_STATE_LABEL = {
  queued: "Waiting",
  running: "Running",
  completed: "Done",
  failed: "Failed",
  canceled: "Canceled"
};
var CLIP_STATE_LABEL = {
  queued: "Waiting",
  running: "Encoding",
  done: "Done",
  failed: "Failed",
  skipped: "Skipped",
  canceled: "Canceled"
};
function percent(fractionValue) {
  return Math.round(Math.min(1, Math.max(0, Number.isFinite(fractionValue) ? fractionValue : 0)) * 100);
}
function describeClipCounts(job) {
  const total = job.clips.length;
  const count = (s) => job.clips.filter((c) => c.state === s).length;
  const done = count("done");
  const parts = [`${done} of ${total} ${total === 1 ? "clip" : "clips"} done`];
  if (count("skipped") > 0) parts.push(`${count("skipped")} skipped`);
  if (count("failed") > 0) parts.push(`${count("failed")} failed`);
  if (count("canceled") > 0) parts.push(`${count("canceled")} canceled`);
  return parts.join(", ");
}
function formatElapsed(ms) {
  const total = Math.max(0, Math.floor((Number.isFinite(ms) ? ms : 0) / 1e3));
  const h = Math.floor(total / 3600);
  const m = Math.floor(total % 3600 / 60);
  const s = total % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
  if (m > 0) return `${m}m ${String(s).padStart(2, "0")}s`;
  return `${s}s`;
}
function describeTiming(job, nowMs) {
  const start = job.startedAt ? Date.parse(job.startedAt) : NaN;
  if (!Number.isFinite(start)) return job.state === "queued" ? "Waiting for its turn" : "";
  const end = job.finishedAt ? Date.parse(job.finishedAt) : NaN;
  if (Number.isFinite(end)) return `Took ${formatElapsed(end - start)}`;
  return `Running for ${formatElapsed(nowMs - start)}`;
}
function baseName(path) {
  const parts = path.split(/[\\/]/);
  return parts[parts.length - 1] ?? path;
}
function jobProblemLines(job) {
  const lines = [];
  if (job.error) lines.push(job.error);
  for (const c of job.clips) if (c.error) lines.push(`Clip ${c.index}${c.name ? ` (${c.name})` : ""}: ${c.error}`);
  return lines;
}
function activeCount(jobs) {
  return jobs.reduce((n, j) => n + (isActiveJob(j) ? 1 : 0), 0);
}

// src/jobs/jobsApi.ts
import { extensionFetch as extensionFetch6 } from "@cove/runtime/api";
var API_BASE5 = "/api/ext/com.coveclipper.clipper";
async function readJson(res) {
  try {
    return await res.json();
  } catch {
    return null;
  }
}
async function submitJob(videoId, request) {
  let res;
  try {
    res = await extensionFetch6(`${API_BASE5}/videos/${videoId}/jobs`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request)
    });
  } catch (e) {
    return { ok: false, errors: [`Could not reach Cove: ${e instanceof Error ? e.message : String(e)}`] };
  }
  const body = await readJson(res);
  if (res.ok) {
    const job = parseJob(body);
    return job ? { ok: true, job } : { ok: false, errors: ["The server answered, but not with a job. Check the Jobs list."] };
  }
  return { ok: false, errors: submitFailureMessages(res.status, body) };
}
async function listJobs() {
  const res = await extensionFetch6(`${API_BASE5}/jobs`);
  if (res.status === 401 || res.status === 403) {
    throw new Error("You don't have permission to see jobs (it needs the right to read jobs).");
  }
  if (!res.ok) throw new Error(`Could not load the jobs (HTTP ${res.status}).`);
  return parseJobList(await readJson(res));
}
async function cancelJob(jobId) {
  const res = await extensionFetch6(`${API_BASE5}/jobs/${encodeURIComponent(jobId)}/cancel`, { method: "POST" });
  const body = await readJson(res);
  if (res.ok) {
    const job = parseJob(body);
    return job ? { ok: true, job } : { ok: false, message: "The server answered, but not with a job." };
  }
  if (res.status === 401 || res.status === 403) return { ok: false, message: "You don't have permission to cancel jobs." };
  if (res.status === 404) return { ok: false, message: "That job no longer exists." };
  if (res.status === 409) {
    const job = parseJob(body?.job);
    return { ok: false, message: "The job had already finished.", ...job ? { job } : {} };
  }
  return { ok: false, message: `Could not cancel the job (HTTP ${res.status}).` };
}
async function revealJobFolder(jobId) {
  let res;
  try {
    res = await extensionFetch6(`${API_BASE5}/jobs/${encodeURIComponent(jobId)}/reveal`, { method: "POST" });
  } catch (e) {
    return { ok: false, message: `Could not reach Cove: ${e instanceof Error ? e.message : String(e)}` };
  }
  if (res.ok) return { ok: true };
  return { ok: false, message: revealFailureMessage(res.status, await readJson(res)) };
}
async function clearFinishedJobs() {
  let res;
  try {
    res = await extensionFetch6(`${API_BASE5}/jobs/finished`, { method: "DELETE" });
  } catch (e) {
    return { ok: false, message: `Could not reach Cove: ${e instanceof Error ? e.message : String(e)}` };
  }
  if (res.ok) {
    const body = await readJson(res);
    return { ok: true, cleared: typeof body?.cleared === "number" ? body.cleared : 0 };
  }
  if (res.status === 401 || res.status === 403) return { ok: false, message: "You don't have permission to clear jobs (it needs the right to read and cancel jobs)." };
  return { ok: false, message: `Could not clear the jobs (HTTP ${res.status}).` };
}

// src/jobs/jobsStore.ts
var ACTIVE_POLL_MS = 1e3;
var IDLE_POLL_MS = 1e4;
var ERROR_POLL_MS = 5e3;
var errorText = (e) => e instanceof Error ? e.message : String(e);
function createJobsStore(api, scheduler) {
  let snap = { jobs: [], loaded: false, error: null, notice: null, cancelling: [] };
  const listeners7 = /* @__PURE__ */ new Set();
  const pending = /* @__PURE__ */ new Map();
  let users = 0;
  let timer2 = null;
  let inflight2 = null;
  const set = (patch) => {
    snap = { ...snap, ...patch };
    for (const l of [...listeners7]) l();
  };
  function schedule(ms) {
    if (timer2 !== null) scheduler.clearTimeout(timer2);
    timer2 = scheduler.setTimeout(() => {
      timer2 = null;
      void run(false);
    }, ms);
  }
  function nextDelay() {
    if (snap.error) return ERROR_POLL_MS;
    return activeCount(snap.jobs) > 0 ? ACTIVE_POLL_MS : IDLE_POLL_MS;
  }
  async function run(force) {
    if (users === 0) return;
    if (force || !scheduler.hidden()) await refresh();
    if (users > 0) schedule(nextDelay());
  }
  function refresh() {
    if (inflight2) return inflight2;
    inflight2 = (async () => {
      try {
        const list = await api.list();
        const ids = new Set(list.map((j) => j.id));
        let merged = list;
        for (const [id, job] of [...pending]) {
          if (ids.has(id)) pending.delete(id);
          else merged = upsertJob(merged, job);
        }
        set({ jobs: merged, loaded: true, error: null });
      } catch (e) {
        set({ error: errorText(e) });
      } finally {
        inflight2 = null;
      }
    })();
    return inflight2;
  }
  return {
    get: () => snap,
    subscribe(listener) {
      listeners7.add(listener);
      return () => listeners7.delete(listener);
    },
    /** Starts polling (first subscriber) and returns the function that releases it. */
    acquire() {
      users++;
      if (users === 1) void run(true);
      let released = false;
      return () => {
        if (released) return;
        released = true;
        users--;
        if (users === 0 && timer2 !== null) {
          scheduler.clearTimeout(timer2);
          timer2 = null;
        }
      };
    },
    refresh,
    /** Adds a job the server just accepted, so it shows at once, and speeds polling up. */
    track(job) {
      pending.set(job.id, job);
      set({ jobs: upsertJob(snap.jobs, job), notice: null });
      if (users > 0) schedule(ACTIVE_POLL_MS);
    },
    async cancel(jobId) {
      if (snap.cancelling.includes(jobId)) return { ok: false, message: "Cancel is already in progress." };
      set({ cancelling: [...snap.cancelling, jobId], notice: null });
      let result;
      try {
        result = await api.cancel(jobId);
      } catch (e) {
        result = { ok: false, message: errorText(e) };
      }
      const cancelling = snap.cancelling.filter((id) => id !== jobId);
      const job = result.job;
      set({ cancelling, jobs: job ? upsertJob(snap.jobs, job) : snap.jobs, notice: result.ok ? null : result.message });
      if (users > 0) schedule(ACTIVE_POLL_MS);
      return result;
    },
    /** Removes the finished jobs from the list and the saved history (running jobs stay; files are never touched). */
    async clearFinished() {
      set({ notice: null });
      let result;
      try {
        result = await api.clearFinished();
      } catch (e) {
        result = { ok: false, message: errorText(e) };
      }
      if (result.ok) {
        for (const [id, job] of [...pending]) if (!isActiveJob(job)) pending.delete(id);
        set({ jobs: snap.jobs.filter((j) => isActiveJob(j)) });
        void refresh();
      } else {
        set({ notice: result.message });
      }
      return result;
    },
    dismissNotice() {
      if (snap.notice !== null) set({ notice: null });
    }
  };
}

// src/jobs/jobsInstance.ts
var jobsStore = createJobsStore(
  { list: listJobs, cancel: cancelJob, clearFinished: clearFinishedJobs },
  {
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (h) => clearTimeout(h),
    hidden: () => typeof document !== "undefined" && document.hidden
  }
);

// src/jobs/JobCard.tsx
import { useEffect as useEffect9, useState as useState10 } from "@cove/runtime/react";
import { FolderOpen as FolderOpen2 } from "@cove/runtime/lucide-react";

// src/jobs/CopyButton.tsx
import { useEffect as useEffect8, useRef as useRef4, useState as useState9 } from "@cove/runtime/react";

// src/jobs/clipboard.ts
async function copyText(text) {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

// src/jobs/CopyButton.tsx
import { jsx as jsx9 } from "@cove/runtime/react-jsx-runtime";
function CopyButton({ text, label, ariaLabel }) {
  const [state, setState] = useState9("idle");
  const timer2 = useRef4(null);
  useEffect8(() => () => {
    if (timer2.current) clearTimeout(timer2.current);
  }, []);
  const onClick = async () => {
    const ok = await copyText(text);
    setState(ok ? "copied" : "failed");
    if (timer2.current) clearTimeout(timer2.current);
    timer2.current = setTimeout(() => setState("idle"), 2e3);
  };
  return /* @__PURE__ */ jsx9("button", { type: "button", className: "clipper-link clipper-small", "aria-label": ariaLabel, title: text, onClick, children: state === "copied" ? "Copied" : state === "failed" ? "Copy failed" : label });
}

// src/jobs/JobCard.tsx
import { jsx as jsx10, jsxs as jsxs9 } from "@cove/runtime/react-jsx-runtime";
function useNow(active) {
  const [now, setNow] = useState10(() => Date.now());
  useEffect9(() => {
    if (!active) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1e3);
    return () => clearInterval(id);
  }, [active]);
  return now;
}
function modeSummary(job) {
  if (job.mode === "lossless") return "Lossless";
  return `${job.codec} \xB7 ${job.resolution === "source" ? "original size" : job.resolution}`;
}
function firstLine(text, max = 140) {
  const line = text.split(/\r?\n/).find((l) => l.trim() !== "") ?? text;
  return line.length > max ? `${line.slice(0, max - 1)}\u2026` : line;
}
function ClipLine({ clip }) {
  const label = clip.name || `Clip ${clip.index}`;
  return /* @__PURE__ */ jsxs9("li", { className: "clipper-job-clip", "data-state": clip.state, "aria-label": `Clip ${clip.index}`, children: [
    /* @__PURE__ */ jsxs9("span", { className: "clipper-row-index", "aria-hidden": "true", children: [
      "#",
      clip.index
    ] }),
    /* @__PURE__ */ jsxs9("div", { className: "clipper-job-clip-main", children: [
      /* @__PURE__ */ jsxs9("div", { className: "clipper-job-clip-head", children: [
        /* @__PURE__ */ jsx10("span", { className: "clipper-small clipper-break", children: label }),
        /* @__PURE__ */ jsxs9("span", { className: "clipper-badge", "data-state": clip.state, children: [
          CLIP_STATE_LABEL[clip.state],
          clip.state === "running" ? ` ${percent(clip.progress)}%` : ""
        ] })
      ] }),
      clip.state === "done" && /* @__PURE__ */ jsxs9("div", { className: "clipper-job-file", children: [
        /* @__PURE__ */ jsx10("span", { className: "clipper-small clipper-mono clipper-break", title: clip.outputPath ?? void 0, children: clip.relativePath || (clip.outputPath ? baseName(clip.outputPath) : "") }),
        clip.outputPath && /* @__PURE__ */ jsx10(CopyButton, { text: clip.outputPath, label: "Copy path", ariaLabel: `Copy the full path of clip ${clip.index}` })
      ] }),
      clip.state === "skipped" && /* @__PURE__ */ jsx10("span", { className: "clipper-small clipper-secondary", children: clip.error ?? "Skipped: a file with this name already exists." }),
      clip.state === "failed" && clip.error && /* @__PURE__ */ jsx10("span", { className: "clipper-small clipper-danger", children: firstLine(clip.error) }),
      clip.state === "running" && /* @__PURE__ */ jsx10("div", { className: "clipper-progress clipper-progress-small", role: "progressbar", "aria-label": `Clip ${clip.index} progress`, "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": percent(clip.progress), children: /* @__PURE__ */ jsx10("div", { className: "clipper-progress-fill", style: { width: `${percent(clip.progress)}%` } }) })
    ] })
  ] });
}
function JobCard({ job, cancelling, onCancel }) {
  const active = isActiveJob(job);
  const now = useNow(active);
  const problems = jobProblemLines(job);
  const pct = percent(job.progress);
  const timing = describeTiming(job, now);
  const [revealing, setRevealing] = useState10(false);
  const [revealError, setRevealError] = useState10(null);
  const reveal = async () => {
    setRevealing(true);
    setRevealError(null);
    const result = await revealJobFolder(job.id);
    setRevealing(false);
    if (!result.ok) setRevealError(result.message);
  };
  return /* @__PURE__ */ jsxs9("li", { className: "clipper-job", "data-state": job.state, "aria-label": `Job for ${job.sourceName}`, children: [
    /* @__PURE__ */ jsxs9("div", { className: "clipper-job-head", children: [
      /* @__PURE__ */ jsx10("span", { className: "clipper-job-title clipper-break", title: job.sourceName, children: job.sourceName || "Video" }),
      /* @__PURE__ */ jsx10("span", { className: "clipper-badge", "data-state": job.state, children: JOB_STATE_LABEL[job.state] })
    ] }),
    /* @__PURE__ */ jsx10("div", { className: "clipper-small clipper-secondary", children: [modeSummary(job), describeClipCounts(job), timing].filter(Boolean).join(" \xB7 ") }),
    /* @__PURE__ */ jsx10("div", { className: "clipper-progress", "data-state": job.state, role: "progressbar", "aria-label": "Overall progress", "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": pct, children: /* @__PURE__ */ jsx10("div", { className: "clipper-progress-fill", style: { width: `${pct}%` } }) }),
    /* @__PURE__ */ jsxs9("div", { className: "clipper-small clipper-mono clipper-secondary", children: [
      pct,
      "%"
    ] }),
    job.warnings.length > 0 && /* @__PURE__ */ jsx10("ul", { className: "clipper-job-warnings clipper-small", children: job.warnings.map((w) => /* @__PURE__ */ jsx10("li", { className: "clipper-warning", children: w }, w)) }),
    job.error && /* @__PURE__ */ jsx10("p", { className: "clipper-small clipper-danger", role: "alert", children: firstLine(job.error, 240) }),
    job.clips.length > 0 && /* @__PURE__ */ jsx10("ol", { className: "clipper-job-clips", children: job.clips.map((c) => /* @__PURE__ */ jsx10(ClipLine, { clip: c }, c.index)) }),
    /* @__PURE__ */ jsxs9("div", { className: "clipper-job-foot", children: [
      /* @__PURE__ */ jsxs9("span", { className: "clipper-small clipper-secondary clipper-break", children: [
        "Saved in ",
        /* @__PURE__ */ jsx10("span", { className: "clipper-mono", children: job.outputFolder })
      ] }),
      /* @__PURE__ */ jsxs9("div", { className: "clipper-job-actions", children: [
        active && /* @__PURE__ */ jsx10("button", { type: "button", className: "clipper-button", "data-variant": "danger", disabled: cancelling, onClick: () => onCancel(job.id), children: cancelling ? "Canceling\u2026" : "Cancel" }),
        !active && /* @__PURE__ */ jsx10(
          "button",
          {
            type: "button",
            className: "clipper-button",
            title: "Adds this job's clips to its video's draft list, to edit or export again.",
            onClick: () => dispatchClipList(job.videoId, {
              type: "load",
              clips: job.clips.map((c) => ({ name: c.name, segmentTitle: c.segmentTitle ?? "", in: c.inSec, out: c.outSec }))
            }),
            children: "Reuse clips"
          }
        ),
        job.outputFolder && /* @__PURE__ */ jsx10(CopyButton, { text: job.outputFolder, label: "Copy folder path", ariaLabel: "Copy the output folder path" }),
        job.outputFolder && /* @__PURE__ */ jsxs9(
          "button",
          {
            type: "button",
            className: "clipper-button",
            disabled: revealing,
            title: "Open the output folder on the computer running Cove",
            "aria-label": "Reveal the output folder",
            onClick: () => void reveal(),
            children: [
              /* @__PURE__ */ jsx10(FolderOpen2, { className: "clipper-icon-sm", "aria-hidden": "true" }),
              "Reveal"
            ]
          }
        )
      ] })
    ] }),
    revealError && /* @__PURE__ */ jsx10("p", { className: "clipper-small clipper-warning", role: "alert", children: revealError }),
    problems.length > 0 && /* @__PURE__ */ jsxs9("details", { className: "clipper-job-details", children: [
      /* @__PURE__ */ jsx10("summary", { className: "clipper-small", children: "Show error details" }),
      /* @__PURE__ */ jsx10("pre", { className: "clipper-pre clipper-small", children: problems.join("\n") })
    ] })
  ] });
}

// src/jobs/useJobs.ts
import { useEffect as useEffect10, useSyncExternalStore as useSyncExternalStore8 } from "@cove/runtime/react";
function useJobs() {
  useEffect10(() => jobsStore.acquire(), []);
  return useSyncExternalStore8(jobsStore.subscribe, jobsStore.get, jobsStore.get);
}

// src/jobs/JobsPanel.tsx
import { jsx as jsx11, jsxs as jsxs10 } from "@cove/runtime/react-jsx-runtime";
function JobsPanel() {
  const { jobs, loaded, error, notice, cancelling } = useJobs();
  return /* @__PURE__ */ jsxs10("section", { className: "clipper-section", "aria-label": "Jobs", children: [
    /* @__PURE__ */ jsxs10("div", { className: "clipper-section-head", children: [
      /* @__PURE__ */ jsx11("h3", { className: "clipper-subtitle", children: "Jobs" }),
      /* @__PURE__ */ jsxs10("div", { className: "clipper-job-actions", children: [
        jobs.some((j) => !isActiveJob(j)) && /* @__PURE__ */ jsx11(
          "button",
          {
            type: "button",
            className: "clipper-link clipper-small",
            title: "Removes finished, failed and canceled jobs from this list. Running jobs stay. The clip files are not deleted.",
            onClick: () => void jobsStore.clearFinished(),
            children: "Clear job history"
          }
        ),
        /* @__PURE__ */ jsx11("button", { type: "button", className: "clipper-link clipper-small", onClick: () => void jobsStore.refresh(), children: "Refresh" })
      ] })
    ] }),
    notice && /* @__PURE__ */ jsxs10("p", { className: "clipper-small clipper-warning", role: "alert", children: [
      notice,
      " ",
      /* @__PURE__ */ jsx11("button", { type: "button", className: "clipper-link", onClick: () => jobsStore.dismissNotice(), children: "Dismiss" })
    ] }),
    error && /* @__PURE__ */ jsxs10("p", { className: "clipper-small clipper-danger", role: "status", children: [
      error,
      " ",
      jobs.length > 0 ? "Showing the last list we got." : ""
    ] }),
    !loaded && !error && /* @__PURE__ */ jsxs10("div", { className: "clipper-skeleton-group", role: "status", "aria-label": "Loading jobs", children: [
      /* @__PURE__ */ jsx11("div", { className: "clipper-skeleton" }),
      /* @__PURE__ */ jsx11("div", { className: "clipper-skeleton" })
    ] }),
    loaded && jobs.length === 0 && /* @__PURE__ */ jsx11("p", { className: "clipper-small clipper-muted", children: "No jobs yet. Add clips on the New clips tab and press Create clips." }),
    jobs.length > 0 && /* @__PURE__ */ jsx11("ol", { className: "clipper-list", children: jobs.map((job) => /* @__PURE__ */ jsx11(JobCard, { job, cancelling: cancelling.includes(job.id), onCancel: (id) => void jobsStore.cancel(id) }, job.id)) })
  ] });
}

// src/jobs/SubmitBar.tsx
import { useEffect as useEffect11, useRef as useRef5, useState as useState11 } from "@cove/runtime/react";
import { jsx as jsx12, jsxs as jsxs11 } from "@cove/runtime/react-jsx-runtime";
function useSubmitBar({ videoId, duration, source, onSubmitted }) {
  const [list] = useClipList(videoId);
  const options = useOptions();
  const caps = useCapabilities();
  const defaults = useDefaultFolder();
  const folder = effectiveOutputFolder(options.outputFolder, defaults.path);
  const [check] = useFolderCheck(folder);
  const [submitting, setSubmitting] = useState11(false);
  const [errors, setErrors] = useState11([]);
  const [started, setStarted] = useState11(false);
  const [rowStatus, setRowStatus] = useState11(null);
  const alive = useRef5(true);
  useEffect11(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const problems = outputProblems({ template: options.template, folder, check });
  const blockersFor = (rows) => submitBlockers({
    rows,
    videoDuration: duration,
    source,
    caps: caps.status === "ready" ? { status: "ready", caps: caps.caps } : caps.status === "error" ? { status: "error", message: caps.message } : { status: "loading" },
    options,
    outputProblems: problems,
    folderChecking: check.status === "checking",
    submitting
  });
  const blockers = blockersFor(list.rows);
  const rowBlockers = (rowId) => blockersFor(list.rows.filter((r) => r.id === rowId));
  const readyCount = buildSubmitRequest(list.rows, duration, options).clips.length;
  const fallback = codecFallbackNote(options, caps.status === "ready" ? caps.caps : null);
  const submit = async (rowId) => {
    if ((rowId ? rowBlockers(rowId) : blockers).length > 0 || submitting) return;
    const rows = rowId ? list.rows.filter((r) => r.id === rowId) : list.rows;
    const usable = caps.status === "ready" ? resolveOptions(options, caps.caps) : options;
    if (usable === null) return;
    setSubmitting(true);
    setErrors([]);
    setStarted(false);
    setRowStatus(null);
    const result = await submitJob(videoId, buildSubmitRequest(rows, duration, usable));
    if (!alive.current) {
      if (result.ok) jobsStore.track(result.job);
      return;
    }
    setSubmitting(false);
    if (result.ok) {
      jobsStore.track(result.job);
      if (check.status === "ready" && check.result.exists) rememberFolder(check.result.path);
      if (rowId) setRowStatus({ rowId, text: "Export started (see Jobs)" });
      else {
        setStarted(true);
        onSubmitted(result.job.id);
      }
    } else if (rowId) {
      setRowStatus({ rowId, text: result.errors.join(" ") });
    } else {
      setErrors(result.errors);
    }
  };
  const reasons = blockers.filter((b) => b !== "Sending the job\u2026");
  const button = /* @__PURE__ */ jsx12(
    "button",
    {
      type: "button",
      className: "clipper-button clipper-submit-button",
      "data-variant": "primary",
      disabled: blockers.length > 0,
      "aria-describedby": reasons.length > 0 ? "clipper-submit-reasons" : void 0,
      onClick: () => void submit(),
      children: submitting ? "Sending\u2026" : `Create ${readyCount === 1 ? "clip" : "clips"}${readyCount > 0 ? ` (${readyCount})` : ""}`
    }
  );
  const hasNotes = !!fallback || reasons.length > 0 || errors.length > 0 || started && errors.length === 0;
  const notes = hasNotes ? /* @__PURE__ */ jsxs11("div", { className: "clipper-submit-notes", children: [
    fallback && /* @__PURE__ */ jsx12("p", { className: "clipper-small clipper-warning", children: fallback }),
    reasons.length > 0 && /* @__PURE__ */ jsx12("ul", { id: "clipper-submit-reasons", className: "clipper-small clipper-muted clipper-reasons", children: reasons.map((r) => /* @__PURE__ */ jsx12("li", { children: r }, r)) }),
    errors.length > 0 && /* @__PURE__ */ jsx12("ul", { className: "clipper-errors", role: "alert", children: errors.map((e) => /* @__PURE__ */ jsx12("li", { children: e }, e)) }),
    started && errors.length === 0 && /* @__PURE__ */ jsx12("p", { className: "clipper-small clipper-secondary", role: "status", children: "Job started. Your clip rows are still here if you want to change them and run another." })
  ] }) : null;
  return { button, notes, exportRow: (rowId) => void submit(rowId), rowBlockers, rowStatus };
}

// src/ClipperTab.tsx
import { Fragment as Fragment2, jsx as jsx13, jsxs as jsxs12 } from "@cove/runtime/react-jsx-runtime";
function ClipperTab({ entityId }) {
  const player = usePlayerSnapshot();
  const options = useOptions();
  const styles = useStyles();
  const presetGlobal = useSyncExternalStore9(subscribePresets, getPresetState, getPresetState).global;
  const [defaultsError, setDefaultsError] = useState12(null);
  const [view, setView] = useState12("new");
  const jobs = useJobs();
  const running = activeCount(jobs.jobs);
  const markFeedback = useMarkHotkeys(entityId, view === "new");
  const source = useVideoSource(entityId);
  const connected = player.videoId === entityId;
  const scanned = source.status === "ready" ? source.source.duration : 0;
  const duration = connected && player.duration > 0 ? player.duration : scanned;
  const submit = useSubmitBar({ videoId: entityId, duration, source, onSubmitted: () => setView("jobs") });
  useEffect12(() => {
    let alive = true;
    loadSettings().then(
      (d) => alive && (applyLoadedSettings(d), setDefaultsError(null)),
      (err) => alive && setDefaultsError(err instanceof Error ? err.message : String(err))
    );
    return () => {
      alive = false;
    };
  }, []);
  const resetToDefaults = () => {
    loadSettings().then(
      (d) => (applyLoadedSettings(d, true), setDefaultsError(null)),
      (err) => setDefaultsError(err instanceof Error ? err.message : String(err))
    );
  };
  return /* @__PURE__ */ jsxs12("div", { className: "clipper-tab", children: [
    /* @__PURE__ */ jsxs12("div", { className: "clipper-header", children: [
      /* @__PURE__ */ jsxs12("div", { className: "clipper-header-row", children: [
        /* @__PURE__ */ jsx13("h2", { className: "clipper-title", children: "Clipper" }),
        /* @__PURE__ */ jsx13("div", { className: "clipper-mono", "aria-live": "off", children: connected ? /* @__PURE__ */ jsxs12(Fragment2, { children: [
          /* @__PURE__ */ jsx13("span", { children: formatTime(player.currentTime, { ms: "always" }) }),
          /* @__PURE__ */ jsxs12("span", { className: "clipper-secondary", children: [
            " / ",
            duration > 0 ? formatTime(duration) : "--:--:--"
          ] })
        ] }) : /* @__PURE__ */ jsx13("span", { className: "clipper-secondary", children: "Player not ready" }) })
      ] }),
      source.status === "loading" && /* @__PURE__ */ jsx13("div", { className: "clipper-skeleton-group", role: "status", "aria-label": "Loading source file", children: /* @__PURE__ */ jsx13("div", { className: "clipper-skeleton", "data-short": "true" }) }),
      source.status === "error" && /* @__PURE__ */ jsx13("div", { className: "clipper-small clipper-danger", children: source.message }),
      source.status === "ready" && /* @__PURE__ */ jsxs12("div", { className: "clipper-small clipper-secondary", children: [
        /* @__PURE__ */ jsx13("span", { className: "clipper-break clipper-mono", title: source.source.path, children: source.source.fileName }),
        source.source.inArchive && /* @__PURE__ */ jsx13("div", { className: "clipper-warning", children: "This file is inside an archive and can't be clipped." }),
        !source.source.inArchive && !source.source.exists && /* @__PURE__ */ jsx13("div", { className: "clipper-warning", children: "The file is missing from disk (moved or unmounted?)." })
      ] })
    ] }),
    /* @__PURE__ */ jsxs12("div", { className: "clipper-tabs", role: "tablist", "aria-label": "Clipper", children: [
      /* @__PURE__ */ jsx13("button", { type: "button", role: "tab", id: "clipper-tab-new", "aria-selected": view === "new", "aria-controls": "clipper-panel-new", onClick: () => setView("new"), children: "New clips" }),
      /* @__PURE__ */ jsxs12("button", { type: "button", role: "tab", id: "clipper-tab-jobs", "aria-selected": view === "jobs", "aria-controls": "clipper-panel-jobs", onClick: () => setView("jobs"), children: [
        "Jobs",
        running > 0 ? ` (${running} active)` : ""
      ] })
    ] }),
    /* @__PURE__ */ jsxs12("div", { className: "clipper-tabpanel", role: "tabpanel", id: "clipper-panel-new", "aria-labelledby": "clipper-tab-new", hidden: view !== "new", children: [
      /* @__PURE__ */ jsx13(ClipListEditor, { videoId: entityId, duration, currentTime: connected ? player.currentTime : null, onSeek: connected ? player.seek : null, feedback: markFeedback, actionsEnd: submit.button, rowExport: submit, notes: submit.notes }),
      /* @__PURE__ */ jsxs12("div", { className: "clipper-small clipper-muted clipper-defaults-note", children: [
        "The default preset (Settings \u2192 Extensions \u2192 Clipper) is selected when this tab opens. Changes here apply to this job unless you save them to the preset.",
        " ",
        /* @__PURE__ */ jsx13("button", { type: "button", className: "clipper-link", onClick: resetToDefaults, children: "Back to the default preset" }),
        defaultsError && /* @__PURE__ */ jsxs12("span", { className: "clipper-warning", role: "status", children: [
          " ",
          defaultsError,
          " Using built-in defaults."
        ] })
      ] }),
      /* @__PURE__ */ jsx13(PresetPicker, {}),
      /* @__PURE__ */ jsx13(OutputOptions, { value: options, onChange: setOptions, defaultCrfFor: (c) => defaultCrfFor(c, presetGlobal) }),
      /* @__PURE__ */ jsx13(OutputLocation, { value: options, onChange: setOptions, sourcePath: source.status === "ready" ? source.source.path : null }),
      /* @__PURE__ */ jsx13(TemplateEditor, { value: options, onChange: setOptions, styles }),
      /* @__PURE__ */ jsx13(TemplatePreview, { videoId: entityId, source: source.status === "ready" ? source.source : null, duration })
    ] }),
    /* @__PURE__ */ jsx13("div", { className: "clipper-tabpanel", role: "tabpanel", id: "clipper-panel-jobs", "aria-labelledby": "clipper-tab-jobs", hidden: view !== "jobs", children: view === "jobs" && /* @__PURE__ */ jsx13(JobsPanel, {}) })
  ] });
}

// src/settings/ClipperSettings.tsx
import { useEffect as useEffect13, useState as useState14 } from "@cove/runtime/react";

// src/settings/StyleManager.tsx
import { useState as useState13 } from "@cove/runtime/react";
import { jsx as jsx14, jsxs as jsxs13 } from "@cove/runtime/react-jsx-runtime";
function StyleManager({ styles, onStylesChange, template, onUse }) {
  const [name, setName] = useState13("");
  const [error, setError] = useState13(null);
  const [renaming, setRenaming] = useState13(null);
  const [renameText, setRenameText] = useState13("");
  const [rowError, setRowError] = useState13(null);
  const apply = (result, fail, ok) => {
    if (result.ok) {
      onStylesChange(result.styles);
      ok();
    } else fail(result.error);
  };
  const save = () => apply(addStyle(styles, name, template), setError, () => {
    setName("");
    setError(null);
  });
  const nameProblem = name.trim() === "" ? null : validateStyleName(name, styles);
  const templateProblem = validateStyleTemplate(template);
  return /* @__PURE__ */ jsxs13("section", { className: "clipper-section", "aria-label": "My styles", children: [
    /* @__PURE__ */ jsxs13("div", { className: "clipper-section-head", children: [
      /* @__PURE__ */ jsx14("h3", { className: "clipper-subtitle", children: "My styles" }),
      /* @__PURE__ */ jsxs13("span", { className: "clipper-small clipper-muted", children: [
        styles.length,
        " of ",
        MAX_CUSTOM_STYLES
      ] })
    ] }),
    /* @__PURE__ */ jsx14("p", { className: "clipper-small clipper-muted", children: "Save the template above under a name and it shows up in the Style list on every video's Clipper tab. Changes here are saved with the Save button below." }),
    /* @__PURE__ */ jsxs13("div", { className: "clipper-folder-row", children: [
      /* @__PURE__ */ jsx14(
        "input",
        {
          type: "text",
          className: "clipper-input",
          "aria-label": "New style name",
          placeholder: "Name for the current template",
          maxLength: MAX_STYLE_NAME_LENGTH + 20,
          autoComplete: "off",
          value: name,
          "aria-invalid": nameProblem !== null || void 0,
          onChange: (e) => {
            setName(e.target.value);
            setError(null);
          },
          onKeyDown: (e) => e.key === "Enter" && save()
        }
      ),
      /* @__PURE__ */ jsx14("button", { type: "button", className: "clipper-button", disabled: name.trim() === "" || nameProblem !== null || templateProblem !== null, onClick: save, children: "Save as style" })
    ] }),
    (error ?? nameProblem ?? (name.trim() !== "" ? templateProblem : null)) && /* @__PURE__ */ jsx14("p", { className: "clipper-small", "data-kind": "error", role: "alert", children: error ?? nameProblem ?? templateProblem }),
    styles.length === 0 ? /* @__PURE__ */ jsx14("p", { className: "clipper-small clipper-secondary", children: "No saved styles yet." }) : /* @__PURE__ */ jsx14("ul", { className: "clipper-style-list", children: styles.map((s, i) => /* @__PURE__ */ jsxs13("li", { className: "clipper-style", "aria-label": `Style ${s.name}`, children: [
      renaming === i ? /* @__PURE__ */ jsxs13("div", { className: "clipper-folder-row", children: [
        /* @__PURE__ */ jsx14(
          "input",
          {
            type: "text",
            className: "clipper-input",
            "aria-label": `New name for ${s.name}`,
            autoComplete: "off",
            autoFocus: true,
            value: renameText,
            onChange: (e) => {
              setRenameText(e.target.value);
              setRowError(null);
            },
            onKeyDown: (e) => {
              if (e.key === "Escape") setRenaming(null);
              if (e.key === "Enter")
                apply(renameStyle(styles, i, renameText), (t) => setRowError({ index: i, text: t }), () => setRenaming(null));
            }
          }
        ),
        /* @__PURE__ */ jsx14(
          "button",
          {
            type: "button",
            className: "clipper-button",
            onClick: () => apply(renameStyle(styles, i, renameText), (t) => setRowError({ index: i, text: t }), () => setRenaming(null)),
            children: "Rename"
          }
        ),
        /* @__PURE__ */ jsx14("button", { type: "button", className: "clipper-button", onClick: () => setRenaming(null), children: "Cancel" })
      ] }) : /* @__PURE__ */ jsx14("strong", { className: "clipper-style-name clipper-break", children: s.name }),
      /* @__PURE__ */ jsx14("code", { className: "clipper-mono clipper-small clipper-secondary clipper-break", children: s.template }),
      renaming !== i && /* @__PURE__ */ jsxs13("div", { className: "clipper-style-actions", children: [
        /* @__PURE__ */ jsx14("button", { type: "button", className: "clipper-link", onClick: () => onUse(s.template), children: "Use" }),
        /* @__PURE__ */ jsx14(
          "button",
          {
            type: "button",
            className: "clipper-link",
            onClick: () => {
              setRenaming(i);
              setRenameText(s.name);
              setRowError(null);
            },
            children: "Rename"
          }
        ),
        /* @__PURE__ */ jsx14(
          "button",
          {
            type: "button",
            className: "clipper-link",
            title: "Replace this style's template with the one in the editor",
            disabled: templateProblem !== null || template === s.template,
            onClick: () => apply(updateStyleTemplate(styles, i, template), (t) => setRowError({ index: i, text: t }), () => setRowError(null)),
            children: "Update to current template"
          }
        ),
        /* @__PURE__ */ jsx14("button", { type: "button", className: "clipper-link", "data-variant": "danger", onClick: () => onStylesChange(deleteStyle(styles, i)), children: "Delete" })
      ] }),
      rowError?.index === i && /* @__PURE__ */ jsx14("p", { className: "clipper-small", "data-kind": "error", role: "alert", children: rowError.text })
    ] }, s.name)) })
  ] });
}

// src/version.ts
var VERSION = "0.7.3";

// src/settings/backup.ts
var BACKUP_FORMAT = "clipper-settings";
var BACKUP_VERSION = 1;
var MAX_BACKUP_BYTES = 1024 * 1024;
function buildBackup(s, exportedAt) {
  const { ffmpegPath: _omit, ...global } = s.global;
  return JSON.stringify(
    {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      exportedAt,
      settings: {
        defaultPresetId: s.defaultPresetId,
        presets: s.presets.map((p) => ({ ...p, outputFolder: p.outputFolder.trim() === "" ? null : p.outputFolder.trim() })),
        global,
        customStyles: s.styles
      }
    },
    null,
    2
  );
}
function backupFileName(iso) {
  return `clipper-settings-${iso.slice(0, 10)}.json`;
}
function parseBackup(text) {
  if (text.length > MAX_BACKUP_BYTES) return { ok: false, error: "This file is too large to be a Clipper backup." };
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, error: "This is not a valid JSON file." };
  }
  const root = typeof json === "object" && json !== null ? json : null;
  if (!root || root.format !== BACKUP_FORMAT) return { ok: false, error: "This is not a Clipper settings backup." };
  if (typeof root.version !== "number" || root.version > BACKUP_VERSION) {
    return { ok: false, error: "This backup was made by a newer version of Clipper and cannot be read." };
  }
  const settings = typeof root.settings === "object" && root.settings !== null ? root.settings : null;
  if (!settings || !Array.isArray(settings.presets)) return { ok: false, error: "The backup has no presets." };
  if (settings.presets.length > MAX_PRESETS) return { ok: false, error: `The backup has more than ${MAX_PRESETS} presets.` };
  const notes = [];
  const seenIds = /* @__PURE__ */ new Set();
  const presets = [];
  for (const raw of settings.presets) {
    const p = normalizePreset(raw);
    if (!p || seenIds.has(p.id)) {
      notes.push("A preset in the file was invalid or repeated and was skipped.");
      continue;
    }
    seenIds.add(p.id);
    const name = uniqueName(p.name, presets);
    if (name.toLowerCase() !== p.name.toLowerCase() || name !== p.name && presets.some((q) => q.name.toLowerCase() === p.name.toLowerCase())) {
      notes.push(`Preset "${p.name}" was renamed to "${name}" because the name was already used.`);
    }
    presets.push({ ...p, name });
  }
  if (presets.length === 0) return { ok: false, error: "The backup has no usable presets." };
  const { ffmpegPath: _ignored, ...global } = normalizeGlobal(typeof settings.global === "object" ? settings.global : {});
  const defaultPresetId = pickDefaultId(presets, settings.defaultPresetId);
  if (settings.defaultPresetId !== defaultPresetId) notes.push("The default preset in the file was missing, so the first preset is the default.");
  const styles = normalizeStyles(settings.customStyles);
  return { ok: true, settings: { global, styles, presets, defaultPresetId }, notes: [...new Set(notes)] };
}

// src/settings/ClipperSettings.tsx
import { jsx as jsx15, jsxs as jsxs14 } from "@cove/runtime/react-jsx-runtime";
var EMPTY = { global: { outputFolder: "", collisionPolicy: "addNumber", nameBase: "source", maxConcurrentJobs: 1, crfX264: null, crfX265: null, crfAv1: null, ffmpegPath: "", autoSegments: false, segmentTitleSource: "none", loadFromClipper: true, loadFromUser: false, loadFromOtherExtensions: false, loadFromOther: false, tagVideos: false, videoTagName: "cove-clipper_video" }, styles: [], presets: [], defaultPresetId: "" };
var sameDraft = (a, b) => a.presets.length === 0 || b.presets.length === 0 ? a.presets.length === b.presets.length : JSON.stringify(buildSettingsBody(a)) === JSON.stringify(buildSettingsBody(b));
var crfText = (v) => v === null ? "" : String(v);
var parseCrf = (text, previous) => {
  const t = text.trim();
  if (t === "") return null;
  const n = Number(t);
  return Number.isInteger(n) && n >= 0 && n <= 63 ? n : previous;
};
function ClipperSettings() {
  const [load, setLoad] = useState14({ status: "loading" });
  const [saved, setSaved] = useState14(EMPTY);
  const [draft, setDraft] = useState14(EMPTY);
  const [editId, setEditId] = useState14("");
  const [save, setSave] = useState14({ status: "idle" });
  const [confirmReset, setConfirmReset] = useState14(false);
  const [pendingImport, setPendingImport] = useState14(null);
  const [backupMessage, setBackupMessage] = useState14(null);
  const adopt = (s) => {
    const d = { global: s.global, styles: s.styles, presets: s.presets, defaultPresetId: s.defaultPresetId };
    setSaved(d);
    setDraft(d);
    setEditId((id) => s.presets.some((p) => p.id === id) ? id : s.defaultPresetId);
  };
  useEffect13(() => {
    let alive = true;
    loadSettings().then(
      (s) => {
        if (!alive) return;
        adopt(s);
        setLoad({ status: "ready" });
      },
      (err) => alive && setLoad({ status: "error", message: err instanceof Error ? err.message : String(err) })
    );
    return () => {
      alive = false;
    };
  }, []);
  const edit = (next) => {
    setDraft((d) => ({ ...d, ...next }));
    setSave({ status: "idle" });
  };
  const setGlobal = (patch) => edit({ global: { ...draft.global, ...patch } });
  const selected = draft.presets.find((p) => p.id === editId) ?? draft.presets[0];
  const nameProblem = selected ? presetNameProblem(selected.name, draft.presets, selected.id) : null;
  const anyNameProblem = draft.presets.some((p) => presetNameProblem(p.name, draft.presets, p.id) !== null);
  const dirty2 = !sameDraft(draft, saved);
  const [tagging, setTagging] = useState14(false);
  const [tagNote, setTagNote] = useState14("");
  const editorValue = selected ? { ...presetToOptions(selected, draft.global), outputFolder: selected.outputFolder } : null;
  const onEditor = (patch) => {
    if (!selected || !editorValue) return;
    const { preset, global } = splitPatch(patch);
    const next = updateOptions(editorValue, preset);
    edit({
      presets: replacePreset(draft.presets, {
        ...selected,
        mode: next.mode,
        codec: next.codec,
        resolution: next.resolution,
        crf: next.crf,
        outputFolder: next.outputFolder,
        template: next.template
      }),
      global: { ...draft.global, ...global.collisionPolicy ? { collisionPolicy: global.collisionPolicy } : {}, ...global.nameBase ? { nameBase: global.nameBase } : {} }
    });
  };
  const doReset = () => {
    const r = resetPresets();
    clearRecentFolders();
    edit({ presets: r.presets, defaultPresetId: r.defaultPresetId });
    setEditId(r.defaultPresetId);
    setConfirmReset(false);
  };
  const exportBackup = () => {
    const iso = (/* @__PURE__ */ new Date()).toISOString();
    const blob = new Blob([buildBackup(saved, iso)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = backupFileName(iso);
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1e3);
    setBackupMessage({ kind: "ok", text: `Saved ${a.download}${dirty2 ? " (the last saved settings; unsaved changes are not included)" : ""}.` });
  };
  const chooseImport = async (file) => {
    setPendingImport(null);
    setBackupMessage(null);
    if (!file) return;
    if (file.size > MAX_BACKUP_BYTES) {
      setBackupMessage({ kind: "error", text: "This file is too large to be a Clipper backup." });
      return;
    }
    try {
      const result = parseBackup(await file.text());
      if (!result.ok) setBackupMessage({ kind: "error", text: result.error });
      else setPendingImport(result);
    } catch {
      setBackupMessage({ kind: "error", text: "The file could not be read." });
    }
  };
  const applyImport = () => {
    if (!pendingImport) return;
    const { settings } = pendingImport;
    edit({
      presets: settings.presets,
      defaultPresetId: settings.defaultPresetId,
      styles: settings.styles,
      // The ffmpeg path stays as it is on this computer; it is never taken from a file.
      global: { ...settings.global, ffmpegPath: draft.global.ffmpegPath }
    });
    setEditId(settings.defaultPresetId);
    setBackupMessage({ kind: "ok", text: "Imported into the form. Press Save to keep it, or Discard changes to undo." });
    setPendingImport(null);
  };
  const onSave = async () => {
    setSave({ status: "saving" });
    try {
      const result = await saveSettings(draft);
      if (!result.ok) {
        setSave({ status: "error", errors: result.errors });
        return;
      }
      adopt(result);
      applyLoadedSettings(result, true);
      setSave({ status: "saved" });
    } catch (err) {
      setSave({ status: "error", errors: [err instanceof Error ? err.message : String(err)] });
    }
  };
  if (load.status === "loading") return /* @__PURE__ */ jsx15("div", { className: "clipper-settings clipper-small clipper-muted", children: "Loading Clipper settings\u2026" });
  if (load.status === "error") {
    return /* @__PURE__ */ jsx15("div", { className: "clipper-settings", children: /* @__PURE__ */ jsx15("p", { className: "clipper-small clipper-danger", role: "alert", children: load.message }) });
  }
  if (!selected || !editorValue) return null;
  return /* @__PURE__ */ jsxs14("div", { className: "clipper-settings", children: [
    /* @__PURE__ */ jsxs14("p", { className: "clipper-small clipper-secondary", children: [
      "Clipper v",
      VERSION,
      ". A preset is a saved set of output options. The default preset is selected on every video's Clipper tab; you can still pick another or change values there for one job."
    ] }),
    /* @__PURE__ */ jsxs14("section", { className: "clipper-section", "aria-label": "Default preset", children: [
      /* @__PURE__ */ jsx15("div", { className: "clipper-section-head", children: /* @__PURE__ */ jsx15("h3", { className: "clipper-subtitle", children: "Default preset" }) }),
      /* @__PURE__ */ jsxs14("div", { className: "clipper-option-row", children: [
        /* @__PURE__ */ jsx15("label", { className: "clipper-option-label", htmlFor: "clipper-default-preset", children: "Default" }),
        /* @__PURE__ */ jsx15("select", { id: "clipper-default-preset", className: "clipper-input clipper-select", value: draft.defaultPresetId, onChange: (e) => edit({ defaultPresetId: e.target.value }), children: draft.presets.map((p) => /* @__PURE__ */ jsx15("option", { value: p.id, children: p.name }, p.id)) })
      ] })
    ] }),
    /* @__PURE__ */ jsxs14("section", { className: "clipper-section", "aria-label": "Cove segments", children: [
      /* @__PURE__ */ jsx15("div", { className: "clipper-section-head", children: /* @__PURE__ */ jsx15("h3", { className: "clipper-subtitle", children: "Cove segments" }) }),
      /* @__PURE__ */ jsxs14("label", { className: "clipper-check-row", children: [
        /* @__PURE__ */ jsx15("input", { type: "checkbox", checked: draft.global.autoSegments, onChange: (e) => setGlobal({ autoSegments: e.target.checked }) }),
        "Create a segment for every exported clip"
      ] }),
      /* @__PURE__ */ jsx15("p", { className: "clipper-small clipper-muted", children: "Same In and Out as the clip, tagged cove-clipper_segment. Off by default." }),
      /* @__PURE__ */ jsxs14("div", { className: "clipper-option-row", children: [
        /* @__PURE__ */ jsx15("label", { className: "clipper-option-label", htmlFor: "clipper-segment-title", children: "Blank title" }),
        /* @__PURE__ */ jsx15(
          "select",
          {
            id: "clipper-segment-title",
            className: "clipper-input clipper-select",
            value: draft.global.segmentTitleSource,
            onChange: (e) => isSegmentTitleSource(e.target.value) && setGlobal({ segmentTitleSource: e.target.value }),
            children: SEGMENT_TITLE_CHOICES.map((c) => /* @__PURE__ */ jsx15("option", { value: c.value, children: c.label }, c.value))
          }
        )
      ] }),
      /* @__PURE__ */ jsxs14("p", { className: "clipper-small clipper-muted", children: [
        'A title typed in the "Segment title" box under a clip always wins; this is used when the box is blank. To put the title in file names, add',
        " {{segment-title}} ",
        'to the template (or pick the "With segment title" style). With "Clip filename", a blank box adds nothing to the file name.'
      ] }),
      /* @__PURE__ */ jsx15("h4", { className: "clipper-subtitle", children: "Load from segments uses" }),
      [
        ["loadFromClipper", "Clipper's own segments"],
        ["loadFromUser", "Segments I made in Cove (provider User)"],
        ["loadFromOtherExtensions", "Segments from other extensions"],
        ["loadFromOther", "Everything else (imports and so on)"]
      ].map(([key2, label]) => /* @__PURE__ */ jsxs14("label", { className: "clipper-check-row", children: [
        /* @__PURE__ */ jsx15(
          "input",
          {
            type: "checkbox",
            checked: draft.global[key2],
            disabled: draft.global[key2] && !["loadFromClipper", "loadFromUser", "loadFromOtherExtensions", "loadFromOther"].some((k) => k !== key2 && draft.global[k]),
            onChange: (e) => setGlobal({ [key2]: e.target.checked })
          }
        ),
        label
      ] }, key2)),
      /* @__PURE__ */ jsx15("h4", { className: "clipper-subtitle", children: "Video tag" }),
      /* @__PURE__ */ jsxs14("label", { className: "clipper-check-row", children: [
        /* @__PURE__ */ jsx15("input", { type: "checkbox", checked: draft.global.tagVideos, onChange: (e) => setGlobal({ tagVideos: e.target.checked }) }),
        "Also tag each video that gets a Clipper segment"
      ] }),
      /* @__PURE__ */ jsxs14("div", { className: "clipper-option-row", children: [
        /* @__PURE__ */ jsx15("label", { className: "clipper-option-label", htmlFor: "clipper-video-tag", children: "Tag name" }),
        /* @__PURE__ */ jsx15(
          "input",
          {
            id: "clipper-video-tag",
            type: "text",
            className: "clipper-input",
            maxLength: 100,
            value: draft.global.videoTagName,
            onChange: (e) => setGlobal({ videoTagName: e.target.value })
          }
        )
      ] }),
      /* @__PURE__ */ jsx15("div", { className: "clipper-job-actions", children: /* @__PURE__ */ jsx15(
        "button",
        {
          type: "button",
          className: "clipper-button",
          disabled: dirty2 || tagging || !saved.global.videoTagName.trim(),
          title: dirty2 ? "Save your changes first; this uses the saved tag name." : "Adds the tag to every video that already has a Clipper segment.",
          onClick: () => {
            setTagging(true);
            setTagNote("");
            tagExistingVideos().then(setTagNote, (e) => setTagNote(e instanceof Error ? e.message : String(e))).finally(() => setTagging(false));
          },
          children: "Tag existing clipped videos"
        }
      ) }),
      tagNote && /* @__PURE__ */ jsx15("p", { className: "clipper-small clipper-secondary", role: "status", children: tagNote }),
      /* @__PURE__ */ jsx15("p", { className: "clipper-small clipper-muted", children: "Lets you filter the Videos list by this tag. Changing the name later does not remove the old tag from videos; use the button to apply the new one." })
    ] }),
    /* @__PURE__ */ jsxs14("section", { className: "clipper-section", "aria-label": "Presets", children: [
      /* @__PURE__ */ jsxs14("div", { className: "clipper-section-head", children: [
        /* @__PURE__ */ jsx15("h3", { className: "clipper-subtitle", children: "Presets" }),
        /* @__PURE__ */ jsx15("span", { className: "clipper-small clipper-muted", children: "Pick a preset to edit it" })
      ] }),
      /* @__PURE__ */ jsxs14("div", { className: "clipper-option-row", children: [
        /* @__PURE__ */ jsx15("label", { className: "clipper-option-label", htmlFor: "clipper-edit-preset", children: "Edit" }),
        /* @__PURE__ */ jsx15("select", { id: "clipper-edit-preset", className: "clipper-input clipper-select", value: selected.id, onChange: (e) => setEditId(e.target.value), children: draft.presets.map((p) => /* @__PURE__ */ jsx15("option", { value: p.id, children: p.name }, p.id)) })
      ] }),
      /* @__PURE__ */ jsxs14("div", { className: "clipper-preset-actions", children: [
        /* @__PURE__ */ jsx15(
          "button",
          {
            type: "button",
            className: "clipper-button",
            disabled: draft.presets.length >= MAX_PRESETS,
            onClick: () => {
              const r = addPreset(draft.presets);
              edit({ presets: r.presets });
              setEditId(r.added.id);
            },
            children: "New preset"
          }
        ),
        /* @__PURE__ */ jsx15(
          "button",
          {
            type: "button",
            className: "clipper-button",
            disabled: draft.presets.length >= MAX_PRESETS,
            onClick: () => {
              const r = duplicatePreset(draft.presets, selected.id);
              if (r) {
                edit({ presets: r.presets });
                setEditId(r.added.id);
              }
            },
            children: "Duplicate"
          }
        ),
        /* @__PURE__ */ jsx15(
          "button",
          {
            type: "button",
            className: "clipper-button",
            disabled: draft.presets.length <= 1,
            title: draft.presets.length <= 1 ? "You need at least one preset" : void 0,
            onClick: () => {
              const r = removePreset(draft.presets, selected.id, draft.defaultPresetId);
              if (!r) return;
              edit({ presets: r.presets, defaultPresetId: r.defaultId });
              setEditId(r.presets[0].id);
            },
            children: "Delete"
          }
        )
      ] }),
      /* @__PURE__ */ jsxs14("div", { className: "clipper-option-row", children: [
        /* @__PURE__ */ jsx15("label", { className: "clipper-option-label", htmlFor: "clipper-preset-name", children: "Name" }),
        /* @__PURE__ */ jsx15(
          "input",
          {
            id: "clipper-preset-name",
            type: "text",
            className: "clipper-input",
            maxLength: 60,
            value: selected.name,
            "aria-invalid": nameProblem ? true : void 0,
            onChange: (e) => edit({ presets: replacePreset(draft.presets, { ...selected, name: e.target.value }) })
          }
        )
      ] }),
      nameProblem && /* @__PURE__ */ jsx15("p", { className: "clipper-small clipper-field-error", role: "alert", children: nameProblem }),
      /* @__PURE__ */ jsx15(OutputOptions, { value: editorValue, onChange: onEditor, defaultCrfFor: (c) => defaultCrfFor(c, draft.global) }),
      /* @__PURE__ */ jsx15(
        OutputLocation,
        {
          value: editorValue,
          onChange: onEditor,
          title: "Save to (this preset)",
          inputId: "clipper-preset-folder",
          fieldLabel: "Preset output folder",
          hint: "Leave empty to use the default folder below"
        }
      ),
      /* @__PURE__ */ jsx15(TemplateEditor, { value: editorValue, onChange: onEditor, styles: draft.styles }),
      /* @__PURE__ */ jsx15(StyleManager, { styles: draft.styles, onStylesChange: (styles) => edit({ styles }), template: editorValue.template, onUse: (template) => onEditor({ template }) }),
      /* @__PURE__ */ jsx15(PreviewPanel, { options: presetToOptions(selected, draft.global), clips: [], source: null, segmentTitleSource: draft.global.segmentTitleSource })
    ] }),
    /* @__PURE__ */ jsxs14("section", { className: "clipper-section", "aria-label": "General settings", children: [
      /* @__PURE__ */ jsx15("div", { className: "clipper-section-head", children: /* @__PURE__ */ jsx15("h3", { className: "clipper-subtitle", children: "All presets" }) }),
      /* @__PURE__ */ jsx15(
        OutputLocation,
        {
          value: { ...editorValue, outputFolder: draft.global.outputFolder },
          onChange: (p) => typeof p.outputFolder === "string" && setGlobal({ outputFolder: p.outputFolder }),
          title: "Default save folder",
          inputId: "clipper-default-folder",
          fieldLabel: "Default output folder",
          hint: "Used by presets that have no folder of their own"
        }
      ),
      /* @__PURE__ */ jsx15("p", { className: "clipper-small clipper-muted", children: '"If a file exists" and "Name from" (in the file names section above) also apply to every preset.' }),
      /* @__PURE__ */ jsxs14("div", { className: "clipper-global-grid", children: [
        /* @__PURE__ */ jsx15("label", { className: "clipper-option-label", htmlFor: "clipper-concurrent", children: "Jobs at once" }),
        /* @__PURE__ */ jsx15(
          "select",
          {
            id: "clipper-concurrent",
            className: "clipper-input clipper-select",
            value: draft.global.maxConcurrentJobs,
            onChange: (e) => setGlobal({ maxConcurrentJobs: Number(e.target.value) }),
            children: Array.from({ length: MAX_CONCURRENT_JOBS - MIN_CONCURRENT_JOBS + 1 }, (_, i) => MIN_CONCURRENT_JOBS + i).map((n) => /* @__PURE__ */ jsx15("option", { value: n, children: n === 1 ? "1 (one at a time)" : n }, n))
          }
        ),
        [["crfX264", "x264", "x264"], ["crfX265", "x265", "x265"], ["crfAv1", "av1", "AV1"]].map(([key2, codec, label]) => /* @__PURE__ */ jsxs14("div", { className: "clipper-contents", children: [
          /* @__PURE__ */ jsxs14("label", { className: "clipper-option-label", htmlFor: `clipper-${key2}`, children: [
            "Default CRF (",
            BUILT_IN_CRF[codec],
            "), ",
            label
          ] }),
          /* @__PURE__ */ jsx15(
            "input",
            {
              id: `clipper-${key2}`,
              type: "number",
              className: "clipper-input clipper-crf",
              min: 0,
              max: maxCrf(codec),
              placeholder: String(BUILT_IN_CRF[codec]),
              value: crfText(draft.global[key2]),
              onChange: (e) => setGlobal({ [key2]: parseCrf(e.target.value, draft.global[key2]) })
            }
          )
        ] }, key2)),
        /* @__PURE__ */ jsx15("label", { className: "clipper-option-label", htmlFor: "clipper-ffmpeg", children: "ffmpeg path" }),
        /* @__PURE__ */ jsx15(
          "input",
          {
            id: "clipper-ffmpeg",
            type: "text",
            className: "clipper-input clipper-mono",
            autoComplete: "off",
            spellCheck: false,
            placeholder: "Automatic (Cove's ffmpeg)",
            value: draft.global.ffmpegPath,
            onChange: (e) => setGlobal({ ffmpegPath: e.target.value })
          }
        )
      ] }),
      /* @__PURE__ */ jsx15("p", { className: "clipper-small clipper-muted", children: "More jobs at once is faster on a strong machine but slows everything else down. A CRF here applies to presets that set none (lower = better quality). The ffmpeg path must be the full path to a file named ffmpeg." })
    ] }),
    /* @__PURE__ */ jsxs14("section", { className: "clipper-section", "aria-label": "Backup", children: [
      /* @__PURE__ */ jsx15("div", { className: "clipper-section-head", children: /* @__PURE__ */ jsx15("h3", { className: "clipper-subtitle", children: "Backup" }) }),
      /* @__PURE__ */ jsxs14("div", { className: "clipper-preset-actions", children: [
        /* @__PURE__ */ jsx15("button", { type: "button", className: "clipper-button", onClick: exportBackup, children: "Export presets and settings" }),
        /* @__PURE__ */ jsxs14("label", { className: "clipper-button clipper-file-button", children: [
          "Import presets and settings",
          /* @__PURE__ */ jsx15(
            "input",
            {
              type: "file",
              accept: "application/json,.json",
              className: "clipper-visually-hidden",
              "aria-label": "Import presets and settings file",
              onChange: (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                void chooseImport(f);
              }
            }
          )
        ] })
      ] }),
      /* @__PURE__ */ jsx15("p", { className: "clipper-small clipper-muted", children: "Saves your presets, default preset, styles and the shared settings to a .json file you can keep as a backup or move to another Cove. The ffmpeg path is not included." }),
      backupMessage && /* @__PURE__ */ jsx15("p", { className: "clipper-small", "data-kind": backupMessage.kind, role: backupMessage.kind === "error" ? "alert" : "status", children: backupMessage.text }),
      pendingImport && /* @__PURE__ */ jsxs14("div", { className: "clipper-confirm", role: "alertdialog", "aria-modal": "true", "aria-labelledby": "clipper-import-title", "aria-describedby": "clipper-import-text", children: [
        /* @__PURE__ */ jsx15("h4", { id: "clipper-import-title", className: "clipper-subtitle", children: "Import this backup?" }),
        /* @__PURE__ */ jsxs14("p", { id: "clipper-import-text", className: "clipper-small", children: [
          "The file has ",
          pendingImport.settings.presets.length,
          " preset",
          pendingImport.settings.presets.length === 1 ? "" : "s",
          " and ",
          pendingImport.settings.styles.length,
          " saved style",
          pendingImport.settings.styles.length === 1 ? "" : "s",
          ". Importing replaces all your current presets, styles and shared settings in this form (your ffmpeg path stays). It takes effect when you press Save, and Discard changes undoes it."
        ] }),
        pendingImport.notes.length > 0 && /* @__PURE__ */ jsx15("ul", { className: "clipper-small clipper-warning", children: pendingImport.notes.map((n) => /* @__PURE__ */ jsx15("li", { children: n }, n)) }),
        /* @__PURE__ */ jsxs14("div", { className: "clipper-preset-actions", children: [
          /* @__PURE__ */ jsx15("button", { type: "button", className: "clipper-button", "data-variant": "primary", onClick: applyImport, children: "Replace my settings with this file" }),
          /* @__PURE__ */ jsx15("button", { type: "button", className: "clipper-button", autoFocus: true, onClick: () => setPendingImport(null), children: "Cancel" })
        ] })
      ] })
    ] }),
    /* @__PURE__ */ jsxs14("section", { className: "clipper-section", "aria-label": "Reset", children: [
      /* @__PURE__ */ jsx15("button", { type: "button", className: "clipper-button", onClick: () => setConfirmReset(true), children: "Reset to defaults" }),
      /* @__PURE__ */ jsx15("span", { className: "clipper-small clipper-muted", children: " Restores the original presets and clears the recent folders list." }),
      confirmReset && /* @__PURE__ */ jsxs14("div", { className: "clipper-confirm", role: "alertdialog", "aria-modal": "true", "aria-labelledby": "clipper-reset-title", "aria-describedby": "clipper-reset-text", children: [
        /* @__PURE__ */ jsx15("h4", { id: "clipper-reset-title", className: "clipper-subtitle", children: "Reset presets?" }),
        /* @__PURE__ */ jsx15("p", { id: "clipper-reset-text", className: "clipper-small", children: "All custom presets will be deleted and the original presets restored (your edits to the built-in presets are lost too). The recent folders list is cleared. This takes effect when you press Save; Discard changes undoes it, except for the recent folders list." }),
        /* @__PURE__ */ jsxs14("div", { className: "clipper-preset-actions", children: [
          /* @__PURE__ */ jsx15("button", { type: "button", className: "clipper-button", "data-variant": "primary", onClick: doReset, children: "Delete custom presets and restore originals" }),
          /* @__PURE__ */ jsx15("button", { type: "button", className: "clipper-button", autoFocus: true, onClick: () => setConfirmReset(false), children: "Cancel" })
        ] })
      ] })
    ] }),
    /* @__PURE__ */ jsxs14("div", { className: "clipper-savebar", role: "group", "aria-label": "Save settings", children: [
      /* @__PURE__ */ jsx15("button", { type: "button", className: "clipper-button", "data-variant": "primary", disabled: !dirty2 || anyNameProblem || !draft.global.videoTagName.trim() || save.status === "saving", onClick: onSave, children: save.status === "saving" ? "Saving\u2026" : "Save" }),
      /* @__PURE__ */ jsx15(
        "button",
        {
          type: "button",
          className: "clipper-button",
          disabled: !dirty2 || save.status === "saving",
          onClick: () => {
            setDraft(saved);
            setEditId((id) => saved.presets.some((p) => p.id === id) ? id : saved.defaultPresetId);
            setSave({ status: "idle" });
          },
          children: "Discard changes"
        }
      ),
      dirty2 && save.status !== "saving" && /* @__PURE__ */ jsx15("span", { className: "clipper-small clipper-warning", children: "Unsaved changes" }),
      save.status === "saved" && !dirty2 && /* @__PURE__ */ jsx15("span", { className: "clipper-small", "data-kind": "ok", role: "status", children: "Saved" })
    ] }),
    save.status === "error" && /* @__PURE__ */ jsx15("ul", { className: "clipper-errors", role: "alert", children: save.errors.map((m) => /* @__PURE__ */ jsx15("li", { children: m }, m)) })
  ] });
}

// src/player/PlayerBridgeSlot.tsx
import { useEffect as useEffect14 } from "@cove/runtime/react";
function ClipperPlayerBridge(props) {
  const { hostId, surface, currentTime, duration, playing, seek } = props;
  useEffect14(() => {
    publish({ hostId, surface, currentTime, duration, playing, seek });
  }, [hostId, surface, currentTime, duration, playing, seek]);
  useEffect14(() => () => release(hostId), [hostId]);
  return null;
}

// src/index.tsx
var index_default = {
  components: { ClipperTab, ClipperPlayerBridge, ClipperSettings },
  actionHandlers: { openClipperTab: () => openClipperTab() }
};
export {
  index_default as default
};
