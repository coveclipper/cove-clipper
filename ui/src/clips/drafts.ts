/**
 * Draft persistence (pure, no React, no Cove). Clip rows are saved per video so a reload keeps them.
 *
 * Storage is the browser's localStorage, which Cove's page shares with the extension, so the
 * key is prefixed. Everything read back is untrusted (another tab, an old version, hand edits):
 * `restoreDrafts` validates and caps every field. All storage access is wrapped, because it can
 * throw or be missing (private windows, blocked site data).
 */
import { formatTime } from "../time/time.ts";
import type { ClipListState, ClipRow } from "./clipList.ts";

export const DRAFT_KEY = "clipper:drafts:v1";
/** Most videos whose drafts are kept; the least recently changed are dropped first. */
export const MAX_DRAFT_VIDEOS = 30;
/** Matches the server's clips-per-job limit. */
export const MAX_DRAFT_ROWS = 200;
const MAX_TEXT = 40;
const MAX_NAME = 200;
const MAX_SECONDS = 10 * 365 * 24 * 3600;
/** Refuse to parse anything larger than this (it is not ours). */
const MAX_STORED_CHARS = 1_000_000;

/** The slice of the Storage interface used here. */
export interface DraftStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

interface StoredRow { n: string; s?: string; i: number | null; o: number | null; it: string; ot: string }
interface StoredVideo { t: number; rows: StoredRow[] }
type StoredDrafts = Record<string, StoredVideo>;

const rowIsEmpty = (r: ClipRow) => r.name === "" && r.segmentTitle === "" && r.in === null && r.out === null && r.inText.trim() === "" && r.outText.trim() === "";

/** True when the list holds nothing worth saving (only blank rows). */
export function isEmptyDraft(state: ClipListState): boolean {
  return state.rows.every(rowIsEmpty);
}

const goodSeconds = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= MAX_SECONDS ? Math.round(v * 1000) / 1000 : null;

const goodText = (v: unknown, max: number): string => (typeof v === "string" ? v.slice(0, max) : "");

function toStoredRow(r: ClipRow): StoredRow {
  return { n: r.name, ...(r.segmentTitle ? { s: r.segmentTitle } : {}), i: r.in, o: r.out, it: r.in === null ? r.inText : "", ot: r.out === null ? r.outText : "" };
}

/** Rebuilds a list from one stored video; null when nothing usable is in it. */
export function rowsFromStored(value: unknown): ClipListState | null {
  if (!value || typeof value !== "object") return null;
  const rows = (value as { rows?: unknown }).rows;
  if (!Array.isArray(rows)) return null;
  const out: ClipRow[] = [];
  for (const raw of rows.slice(0, MAX_DRAFT_ROWS)) {
    if (!raw || typeof raw !== "object") continue;
    const s = raw as Record<string, unknown>;
    const inSec = goodSeconds(s.i);
    const outSec = goodSeconds(s.o);
    const row: ClipRow = {
      id: `r${out.length + 1}`,
      in: inSec,
      out: outSec,
      inText: inSec !== null ? formatTime(inSec) : goodText(s.it, MAX_TEXT),
      outText: outSec !== null ? formatTime(outSec) : goodText(s.ot, MAX_TEXT),
      inInvalid: false,
      outInvalid: false,
      name: goodText(s.n, MAX_NAME),
      segmentTitle: goodText(s.s, MAX_NAME),
    };
    out.push(row);
  }
  if (out.length === 0) return null;
  const state: ClipListState = { rows: out, activeRowId: null, nextId: out.length + 1 };
  return isEmptyDraft(state) ? null : state;
}

function readAll(storage: DraftStorage | null): StoredDrafts {
  if (!storage) return {};
  try {
    const text = storage.getItem(DRAFT_KEY);
    if (!text || text.length > MAX_STORED_CHARS) return {};
    const data: unknown = JSON.parse(text);
    if (!data || typeof data !== "object" || Array.isArray(data)) return {};
    const result: StoredDrafts = {};
    for (const [k, v] of Object.entries(data as Record<string, unknown>)) {
      if (/^\d{1,12}$/.test(k) && v && typeof v === "object" && Array.isArray((v as StoredVideo).rows)) {
        const t = (v as StoredVideo).t;
        result[k] = { t: typeof t === "number" && Number.isFinite(t) ? t : 0, rows: (v as StoredVideo).rows };
      }
    }
    return result;
  } catch {
    return {};
  }
}

/** The saved list for a video, or null when there is none (or storage is unavailable). */
export function loadDraft(storage: DraftStorage | null, videoId: number): ClipListState | null {
  return rowsFromStored(readAll(storage)[String(videoId)]);
}

/** Saves (or, when empty, removes) one video's draft. Never throws. */
export function saveDraft(storage: DraftStorage | null, videoId: number, state: ClipListState, now: number = Date.now()): void {
  if (!storage) return;
  try {
    const all = readAll(storage);
    const key = String(videoId);
    if (isEmptyDraft(state)) delete all[key];
    else all[key] = { t: now, rows: state.rows.slice(0, MAX_DRAFT_ROWS).map(toStoredRow) };
    const keys = Object.keys(all).sort((a, b) => all[b].t - all[a].t).slice(0, MAX_DRAFT_VIDEOS);
    const kept: StoredDrafts = {};
    for (const k of keys) kept[k] = all[k];
    if (keys.length === 0) storage.removeItem(DRAFT_KEY);
    else storage.setItem(DRAFT_KEY, JSON.stringify(kept));
  } catch {
    // Storage full or blocked: drafts just last until the page closes.
  }
}

/** The browser's localStorage, or null when it is missing or throws. */
export function browserStorage(): DraftStorage | null {
  try {
    const s = (globalThis as { localStorage?: DraftStorage }).localStorage;
    return s ?? null;
  } catch {
    return null;
  }
}

