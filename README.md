# Clipper

A Cove extension (`com.coveclipper.clipper`) for cutting clips out of a video. Mark In and Out points while the video plays, add as many clips as you like, and export them as one background job. Needs Cove 1.7.0 or newer and ffmpeg on the machine that runs Cove. This is a community extension, not an official Cove project.

## Install

1. Download `com.coveclipper.clipper-<version>.zip` from the Releases page of this repository, or build it yourself (see `BUILDING.md`).
2. In Cove: Settings -> Extensions -> Discover -> ⋯ -> **Install from ZIP**, pick `clipper.zip`. Reinstall the ZIP after every update.
3. Check that ffmpeg is found: while logged in to Cove, open `/api/ext/com.coveclipper.clipper/capabilities`. It lists the codecs your ffmpeg supports. If ffmpeg is not found, set its full path under Settings -> Extensions -> Clipper (the file must be named `ffmpeg` or `ffmpeg.exe`).

## Using it

1. Open a video and choose the **Clipper** tab.
2. Play the video and press **I** to mark an In point and **O** to mark an Out point. Each In starts a new clip row; an Out completes it. Or type times (`hh:mm:ss` or `hh:mm:ss.mmm`), or press the crosshair button on a row to take the player's current time. **Go** jumps the player to a row's In or Out. Rows can have an optional name.
3. Pick the output options (below), check the file names in the preview, and press **Create clips**.
4. The **Jobs** tab shows progress. Each finished clip lists its file; use **Copy path**, **Copy folder path** or **Reveal** (opens the folder on the computer running Cove). **Cancel** stops a running job and removes unfinished `.partial` files.

Your clip rows are kept per video in your browser's local storage, so they survive a reload or restarting Cove. They are per browser and are not shared between devices. Job history (the last 50 jobs) is kept by Cove; use "Clear job history" to empty it.

### Hotkeys

`I` marks In and `O` marks Out. Change the keys in Cove's Settings -> Keyboard shortcuts (look for the Clipper entries). Clips are numbered in video order (earliest In first), not the order you added them.

## Options

| Option | Choices |
| --- | --- |
| Mode | **Re-encode** (always `.mp4`) or **Lossless** (stream copy, same container as the source) |
| Codec | x264 (default), x265 (CPU), x265 (GPU), AV1 (CPU); unavailable ones are greyed out |
| Resolution | 360p, 480p (default), 720p, 1080p, No change |
| Quality (CRF) | Lower is better quality and a bigger file. Defaults: x264 23, x265 28, AV1 35 |
| Output folder | Where clips go; recent folders are remembered |
| File name template | See below |
| If the file exists | Add a number, skip the clip, or overwrite |

Presets bundle these choices. Manage them, the default preset, jobs at once (1-4), your own template styles and ffmpeg path under Settings -> Extensions -> Clipper. The same page can **export** all presets and settings to a backup file, **import** one, and **reset to defaults**. The ffmpeg path is never exported or imported.

### Lossless caveat

Lossless copies the video without re-encoding, so it is fast and loses nothing, but cuts can only start on a keyframe. The clip may begin slightly before your In point. Use Re-encode for exact cuts.

### GPU encoding

x265 (GPU) is offered only when a test encode on your GPU succeeds. If it fails mid-job, Clipper retries that clip with CPU x265, finishes the job on the CPU and adds a warning to the job.

## File name templates

The template gives the file name and, with `/`, sub-folders inside the output folder. The extension is added for you. Variables go in double braces, for example `{{name}}_{{nn}}_{{in}}-{{out}}`.

Conditionals: `{{#if clip}}{{clip}}{{else}}clip_{{nn}}{{/if}}` (a variable counts as set when it is not empty).

| Group | Variables |
| --- | --- |
| Source | `source` (file name without extension), `sourceExt`, `sourceFolder`, `title` (Cove title, or the file name if none), `name` (file name or Cove title, per the "Name from" setting) |
| Clip | `clip` (clip name), `n`, `nn`, `nnn` (clip number, 1 / 2 / 3 digits), `total` |
| Times | `in`, `out` (like `00h01m05s`), `inSec`, `outSec`, `duration` |
| Options | `mode`, `codec`, `res` |
| Date and time | `y`, `yy`, `M`, `MM`, `MMM`, `MMMM`, `d`, `dd`, `H`, `HH`, `m`, `mm`, `s`, `ss`, `date`, `time` |
| Misc | `ext`, `preset`, `jobId` |

Built-in styles: Flat, Folder per video, By date, Folder per video and date, Descriptive. You can save your own under Settings -> Extensions -> Clipper.

Safety rules: unknown variables, unbalanced `{{#if}}`, `..` and absolute paths are rejected, and characters not allowed in file names are replaced. Each file or folder name is limited to 200 characters (the extension counts); longer names are shortened and the preview says so. The whole path is limited to 259 characters.

## Limits

Up to 200 clips per job and 50 presets. A clip must be at least 0.1 s long. An Out past the end of the video is cut back to the end (with a warning); an In at or after the end is an error.

## Troubleshooting

- **"ffmpeg not found" or codecs greyed out:** install ffmpeg on the machine running Cove, or set its full path in the Clipper settings. Check `/api/ext/com.coveclipper.clipper/capabilities`.
- **GPU option missing:** your ffmpeg or GPU driver does not support HEVC hardware encoding; use x265 (CPU).
- **Create clips is disabled:** the line under the button says why (a clip is incomplete, the output folder is not writable, the video file is missing or inside an archive).
- **A clip failed:** open "Show error details" on the job card. Common causes are a full disk, no permission to write to the folder, or a path that is too long; Clipper names the cause when it recognises it.
- **Reveal does nothing:** it opens the folder on the computer running Cove. On a server without a desktop use **Copy folder path**.
- **Drafts missing:** they live in the browser for the exact address you use to reach Cove; a different address, browser, private window or cleared site data starts empty.
- **Extension changes not showing:** reinstall the ZIP and hard-reload the page.

## License

MIT, see `LICENSE`.
