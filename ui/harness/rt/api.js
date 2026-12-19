// Mock of @cove/runtime/api for the harness.
// Fake server file system for the folder endpoints: window.__dirs = folders that exist, window.__ro = read-only folders.
window.__dirs = window.__dirs || new Set(["/", "/home", "/home/me", "/home/me/Videos", "/home/me/Videos/Clipper", "/media", "/media/movies", "/media/movies/Old", "/ro"]);
window.__ro = window.__ro || new Set(["/ro"]);
// Saved Clipper defaults on the fake server (Settings -> Extensions -> Clipper). Tests may preset window.__settings.
window.__settings = window.__settings || { mode: "reencode", codec: "x264", resolution: "480p", outputFolder: "", template: "{{name}}_{{nn}}_{{in}}-{{out}}", collisionPolicy: "addNumber", nameBase: "source" };
const T = "{{name}}_{{nn}}_{{in}}-{{out}}";
const BUILTINS = [
  { id: "builtin-quick", name: "Quick share: x264 480p", mode: "reencode", codec: "x264", resolution: "480p", crf: null, outputFolder: null, template: T },
  { id: "builtin-archive", name: "Archive: x265 1080p", mode: "reencode", codec: "x265", resolution: "1080p", crf: null, outputFolder: null, template: T },
  { id: "builtin-lossless", name: "Lossless cut", mode: "lossless", codec: "x264", resolution: "source", crf: null, outputFolder: null, template: T },
];
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
export async function extensionFetch(url, init = {}) {
  window.__fetches = (window.__fetches || []).concat(url);
  if (/\/settings$/.test(url)) {
    if (init.method === "PUT") {
      const body = JSON.parse(init.body); (window.__puts = window.__puts || []).push(body);
      if (window.__putStatus) return new Response("", { status: window.__putStatus });
      const presetNames = (body.presets || []).map(p => p.name.trim().toLowerCase());
      if (new Set(presetNames).size !== presetNames.length) return json({ errors: ["Preset name is used more than once."] }, 400);
      if ((body.presets || []).some(p => p.template.includes("{{nope}}"))) return json({ errors: ['Preset template: Unknown variable "nope".'] }, 400);
      if (body.presets && !body.presets.some(p => p.id === body.defaultPresetId)) return json({ errors: ["Choose a default preset that exists."] }, 400);
      if (body.ffmpegPath && !/ffmpeg(\.exe)?$/i.test(body.ffmpegPath)) return json({ errors: ["ffmpeg path must point to a file named ffmpeg (or ffmpeg.exe)."] }, 400);
      if (body.template.includes("{{nope}}")) return json({ errors: ['Template: Unknown variable "nope".'] }, 400);
      const names = (body.customStyles || []).map(s => s.name.trim().toLowerCase());
      if (new Set(names).size !== names.length) return json({ errors: ["Style name is used more than once."] }, 400);
      window.__settings = body; return json(body);
    }
    if (window.__getStatus) return new Response("", { status: window.__getStatus });
    const cur = window.__settings;
    // Like the real server: settings saved before presets existed get the built-ins, plus "My defaults" when they differ from Quick share.
    if (!cur.presets) {
      const presets = BUILTINS.map(x => ({ ...x })); let defaultPresetId = "builtin-quick";
      if (cur.codec !== "x264" || cur.resolution !== "480p" || cur.mode !== "reencode" || cur.template !== T) {
        presets.push({ id: "my-defaults", name: "My defaults", mode: cur.mode, codec: cur.codec, resolution: cur.resolution, crf: null, outputFolder: null, template: cur.template }); defaultPresetId = "my-defaults";
      }
      return json({ maxConcurrentJobs: 1, crfX264: null, crfX265: null, crfAv1: null, ffmpegPath: "", ...cur, presets, defaultPresetId });
    }
    return json({ maxConcurrentJobs: 1, crfX264: null, crfX265: null, crfAv1: null, ffmpegPath: "", ...cur });
  }
  if (/\/output-folder\/default$/.test(url)) return json({ path: "/home/me/Videos/Clipper" });
  if (/\/output-folder\/check$/.test(url)) {
    const body = JSON.parse(init.body); (window.__posts = window.__posts || []).push(body);
    const path = body.path.replace(/\/+$/, "") || "/";
    if (!path.startsWith("/")) return json({ path, exists: false, writable: false, canCreate: false, freeBytes: null, lowSpace: false, problem: "Use a full folder path, for example /home/me/Clips or D:\\Clips (on the computer running Cove)." });
    if (body.create && !window.__dirs.has(path)) window.__dirs.add(path);
    const exists = window.__dirs.has(path), ro = window.__ro.has(path);
    const free = window.__lowSpace ? 100 * 1024 * 1024 : 250 * 1024 ** 3;
    return json({ path, exists, writable: exists && !ro, canCreate: !exists, freeBytes: free, lowSpace: !!window.__lowSpace, problem: exists && ro ? "The folder is not writable." : null });
  }
  if (/\/api\/files\/browse/.test(url)) {
    if (window.__browseForbidden) return new Response("", { status: 403 });
    const q = new URL(url, "http://x").searchParams.get("path") ?? "/home/me";
    const path = q.replace(/\/+$/, "") || "/";
    if (!window.__dirs.has(path)) return new Response("Directory does not exist", { status: 404 });
    const prefix = path === "/" ? "/" : path + "/";
    const kids = [...window.__dirs].filter(d => d !== path && d.startsWith(prefix) && !d.slice(prefix.length).includes("/")).sort();
    return json(kids.map(d => ({ path: d, isDirectory: true })).concat([{ path: prefix + "notes.txt", isDirectory: false }]));
  }
  if (/\/capabilities/.test(url)) {
    const ok = { available: true, encoder: "x", reason: null };
    const caps = window.__caps || { ffmpegFound: true, ffmpegPath: "/usr/bin/ffmpeg", version: "6.1", problem: null, x264: ok, x265: ok,
      x265Gpu: { available: false, encoder: null, reason: "No working GPU encoder was found." }, av1: ok };
    return new Response(JSON.stringify(caps), { status: 200 });
  }
  // ---- Jobs (Step 11): a fake job server whose progress follows the clock. window.__clipMs = time per clip. ----
  if (/\/jobs/.test(url)) return jobsFetch(url, init);
  const m = url.match(/videos\/(\d+)\/source$/);
  if (m && m[1] === "8") return new Response(JSON.stringify({ videoId: 8, fileId: 4, path: "/media/movies/Second Clip.mkv", fileName: "Second Clip.mkv", title: "Second Trip", container: "matroska", duration: 300, frameRate: 24, width: 1920, height: 1080, inArchive: false, exists: true }), { status: 200 });
  if (m && m[1] === "7") return new Response(JSON.stringify({ videoId: 7, fileId: 3, path: "/media/movies/Example Clip.mkv", fileName: "Example Clip.mkv", title: "Example Trip", container: "matroska", duration: 95.5, frameRate: 24, width: 1920, height: 1080, inArchive: false, exists: false }), { status: 200 });
  return new Response(JSON.stringify({ error: "Video not found." }), { status: 404 });
}

window.__jobRecs = window.__jobRecs || [];
let jobSeq = 0;
const pad2 = (n) => String(n).padStart(2, "0");
function renderName(tpl, i, clip, lossless) {
  const ext = lossless ? "mkv" : "mp4";
  return tpl.replace(/\{\{(\w+)\}\}/g, (_, k) => k === "nn" ? pad2(i + 1) : k === "clip" ? (clip.name || "clip") : k === "name" ? "Second Clip" : k === "in" ? "in" : k === "out" ? "out" : "x") + "." + ext;
}
function viewOf(rec) {
  const per = window.__clipMs || 1200, now = Date.now();
  const elapsed = rec.canceledAt ? rec.canceledAt - rec.start : now - rec.start;
  const clips = rec.req.clips.map((c, i) => {
    const t = elapsed - i * per, rel = rec.paths[i], out = rec.folder + "/" + rel;
    if (rec.failIndex === i && t >= per) return { index: i + 1, name: c.name, inSec: c.in, outSec: c.out, state: "failed", progress: 0, relativePath: rel, outputPath: null, error: "ffmpeg exited with code 1.\nError opening input file /media/movies/Second Clip.mkv.\nInvalid data found when processing input" };
    if (rec.failIndex !== undefined && rec.failIndex < i && elapsed - rec.failIndex * per >= per) return { index: i + 1, name: c.name, inSec: c.in, outSec: c.out, state: "queued", progress: 0, relativePath: rel, outputPath: null, error: null };
    if (t >= per) return { index: i + 1, name: c.name, inSec: c.in, outSec: c.out, state: "done", progress: 1, relativePath: rel, outputPath: out, error: null };
    if (t >= 0 && !rec.canceledAt) return { index: i + 1, name: c.name, inSec: c.in, outSec: c.out, state: "running", progress: t / per, relativePath: rel, outputPath: out, error: null };
    return { index: i + 1, name: c.name, inSec: c.in, outSec: c.out, state: rec.canceledAt ? "canceled" : "queued", progress: 0, relativePath: rel, outputPath: null, error: null };
  });
  if (rec.canceledAt) for (const c of clips) if (c.state === "running") c.state = "canceled";
  const finished = clips.every((c) => ["done", "failed", "canceled", "skipped"].includes(c.state)) || (rec.failIndex !== undefined && elapsed >= (rec.failIndex + 1) * per);
  const anyFailed = clips.some((c) => c.state === "failed");
  const state = rec.canceledAt ? "canceled" : finished ? (anyFailed ? "failed" : "completed") : "running";
  const progress = clips.reduce((n, c) => n + (c.state === "done" || c.state === "failed" ? 1 : c.progress), 0) / clips.length;
  return { id: rec.id, hostJobId: "host-" + rec.id, videoId: rec.videoId, sourceName: "Second Clip.mkv", state, progress, error: anyFailed ? "1 of " + clips.length + " clips failed. ffmpeg exited with code 1." : null,
    outputFolder: rec.folder, mode: rec.req.options.mode, codec: rec.req.options.mode === "lossless" ? "lossless" : rec.req.options.codec, resolution: rec.req.options.mode === "lossless" ? "source" : rec.req.options.resolution,
    createdAt: new Date(rec.start).toISOString(), startedAt: new Date(rec.start).toISOString(), finishedAt: state === "running" ? null : new Date(rec.start + elapsed).toISOString(), warnings: rec.warnings, clips };
}
async function jobsFetch(url, init) {
  window.__jobCalls = (window.__jobCalls || []).concat((init.method || "GET") + " " + url.replace(/.*community\.clipper/, ""));
  const cancel = url.match(/\/jobs\/([^/]+)\/cancel$/);
  const submit = url.match(/\/videos\/(\d+)\/jobs$/);
  if (submit) {
    const body = JSON.parse(init.body); (window.__submits = window.__submits || []).push(body);
    if (window.__submitStatus) return new Response("", { status: window.__submitStatus });
    if (body.clips.length === 0) return json({ errors: ["Add at least one clip."] }, 400);
    const folder = (body.options.outputFolder || "/home/me/Videos/Clipper").replace(/\/+$/, "");
    const rec = { id: "job" + (++jobSeq), videoId: +submit[1], req: body, folder, start: Date.now(), paths: body.clips.map((c, i) => renderName(body.options.template, i, c, body.options.mode === "lossless")),
      warnings: window.__lowSpace ? ["Low disk space: 100 MB free."] : [], failIndex: window.__failIndex };
    window.__failIndex = undefined; window.__jobRecs.push(rec);
    return json(viewOf(rec), 202);
  }
  if (cancel) {
    if (window.__cancelStatus) return new Response("", { status: window.__cancelStatus });
    const rec = window.__jobRecs.find((r) => r.id === cancel[1]);
    if (!rec) return json({ error: "Job not found." }, 404);
    const v = viewOf(rec);
    if (v.state !== "running") return json({ error: "The job has already finished.", job: v }, 409);
    rec.canceledAt = Date.now();
    return json(viewOf(rec));
  }
  if (/\/jobs\/finished$/.test(url) && init.method === "DELETE") {
    (window.__clears = window.__clears || []).push(1);
    if (window.__clearStatus) return new Response("", { status: window.__clearStatus });
    const before = window.__jobRecs.length;
    window.__jobRecs = window.__jobRecs.filter((r) => viewOf(r).state === "running");
    return json({ cleared: before - window.__jobRecs.length });
  }
  const reveal = url.match(/\/jobs\/([^/]+)\/reveal$/);
  if (reveal) {
    (window.__reveals = window.__reveals || []).push(reveal[1]);
    if (window.__revealStatus === 409) return json({ error: "The folder does not exist (yet). It is created when the first clip is written." }, 409);
    if (window.__revealStatus) return new Response("", { status: window.__revealStatus });
    return json({ opened: true, folder: "/home/me/Videos/Clipper" });
  }
  if (window.__jobsListStatus) return new Response("", { status: window.__jobsListStatus });
  return json(window.__jobRecs.map(viewOf).reverse());
}
