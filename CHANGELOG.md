# Changelog

All notable changes to Clipper. The version is set in `src/Clipper/extension.json` and shown on Clipper's settings page. Newest first.

## 0.7.3
### Changed
- New segments have the source key `ext:cove-clipper`, which Cove shows as "Cove Clipper" (0.7.2 showed "Com Coveclipper Clipper"). The extension id is unchanged.
- Older segments keep their key. "Load from segments" and "Tag existing clipped videos" still treat them as Clipper's own.
### Upgrading
- If you have a Display Profile rule for Clipper segments, add one for Source Key `ext:cove-clipper`.

## 0.7.2
### Fixed
- **Installing from Cove's registry failed** ("was downloaded but failed to initialize", and the Clipper tab showed "This extension's UI could not start"). The extension id was `community.clipper` but the registry id is `com.coveclipper.clipper`, and Cove's registry install needs both to be the same. The extension id is now `com.coveclipper.clipper`.
### Changed
- New fuller description, a project link (`url`) and author `coveclipper` in `extension.json` (the registry entry already shows these).
- Segments made by 0.7.1 and older keep the old source key `ext:community.clipper`. Clipper still treats them as its own for "Load from segments" and "Tag existing clipped videos". New segments use `ext:com.coveclipper.clipper`.
### Upgrading from 0.7.1 or older (read this)
- Cove treats the new id as a different extension. **Before installing, export a backup** (Settings -> Extensions -> Clipper -> export). After installing, import it. Remove the old Clipper (`community.clipper`) from Settings -> Extensions so two copies do not run side by side.
- Keyboard shortcuts you changed for Clipper are stored under the old id, so rebind them (Settings -> Keyboard shortcuts).
- If you added a Display Profile rule for Clipper segments (Source Key `ext:community.clipper`), add a second rule for `ext:com.coveclipper.clipper`.

### The ID rule (for every future version and every agent)
**The `id` in `src/Clipper/extension.json` must always equal the registry id `com.coveclipper.clipper`.** Never change either one. Cove's registry install extracts the ZIP to `extensions/<registry id>` and starts the extension under that name; Cove only knows it by the manifest id, so any difference breaks registry installs. A self-built ZIP installed with "Install from ZIP" still works with mismatched ids, which is how 0.1.0 to 0.7.1 went unnoticed. Three tests in `ui/src/extensionId.test.ts` fail if `extension.json`, `src/Clipper/ClipperIds.cs` or the `/api/ext/...` routes disagree. Do not edit the test to make it pass; fix the id.

## 0.7.1
### Fixed
- 0.7.0 did not build (a missing `using` line in the segment writer). No other change.

## 0.7.0
### Added
- **Video tag.** Optional (off by default): every video that gets a Clipper segment also gets a normal tag, so the Videos list can be filtered by it, including together with other criteria such as "has segments from another source". The default name is `cove-clipper_video`, and you can change it to anything in Clipper settings (Cove segments -> Video tag).
- **Tag existing clipped videos** button in settings: puts the tag on every video that already has a Clipper segment.

## 0.6.0
### Added
- **Choose where "Load from segments" gets its segments.** In Clipper's settings (Cove segments), tick any of: Clipper's own segments (the default), segments you made in Cove (User), segments from other extensions, and everything else. Before, it loaded every segment on the video. When some are skipped, the message under the button says how many.

## 0.5.3
### Fixed
- The In and Out boxes cut off the milliseconds (for example `00:22:39.604`) in a narrow panel. Each box now keeps room for a full `00:00:00.000`, and Out moves under In when space is tight, so frame nudges give instant, readable feedback.

## 0.5.2
### Changed
- Keyboard shortcuts now list in the same order everywhere: Open Clipper tab, Mark In, Mark Out, Delete last draft clip, then the nudges (1 frame, 4 frames, 1 second; In back and forward, then Out back and forward). Before, every shortcut had the same order number, so Cove could shuffle them differently on different installs.

## 0.5.1
### Fixed
- The "Open Clipper tab" key (`q`) did nothing on the video page. It now finds the Clipper tab in all three of Cove's tab layouts (side rail, top row, mobile).

## 0.5.0
### Added
- **Export clip** button on each draft row: exports only that clip with the current options and keeps every draft, so one clip can be exported again with other presets.
- **Open Clipper tab** shortcut for video pages (default `q`).
- Nudge In or Out by **4 frames**: In `t` `y`, Out `5` `6`.

## 0.4.1
### Fixed
- **Load from segments** and **Reuse clips** filled the list but left the In and Out boxes empty.
- New segments now appear in Cove's Default display view straight away. Cove caches that view for minutes, and Clipper now tells it to refresh.

## 0.4.0
### Added
- **Load from segments**: adds a video's existing segments as clip rows, with their titles, for exporting again with another preset.
- **Save as segments only**: creates segments for the ready clips without exporting any video (works even when automatic segments are off).
- **Loop preview** on each ready row: replays that clip's range in the player.
- **Nudge shortcuts** for the active clip: In `,` `.` and Out `;` `'` by 1 frame; In `[` `]` and Out `-` `=` by 1 second.
- **Reuse clips** on a finished job: adds its clips back to that video's drafts.
- **Delete last draft clip** shortcut (default `/`), with an Undo link.
### Changed
- Documentation: handoff notes rewritten, and a test now fails if the version, changelog and handoff disagree.

## 0.3.1
### Fixed
- Two outdated test expectations in the C# tests. No behavior change.

## 0.3.0
### Added
- **Optional Cove segments**, **off by default**. Settings -> Extensions -> Clipper -> Cove segments has a toggle to create a segment for every exported clip.
- **Segment titles**: a "Segment title" box under each clip. A blank box follows the "Blank title" setting: No title (default), Clip filename or Clip name.
- **`{{segment-title}}`** file name variable and the built-in style "With segment title" (`{{name}}_{{in}}-{{out}}_{{segment-title}}`). A blank title also drops the `_`, `-` or space just before it.
- **Clear draft clips** button (top right of the Clips section), with an Undo link.
- The Clipper version number is shown on its settings page.
### Changed
- Segments use the tag `cove-clipper_segment`, the same In and Out as the clip, no performer, and the provider `ext:community.clipper`. A segment with the same times is not repeated unless it has a different title.

## 0.2.0 (internal, never released)
- Every exported clip created a Cove segment, always on, with no title. Replaced by the optional version in 0.3.0.

## 0.1.0
First version.
- Mark In and Out points while the video plays (`i` and `o`), type times, or take the player's current time; add as many clips as you like per video. Drafts are kept per video in the browser.
- Export all clips as one background job with progress, cancel, and a Jobs tab (last 50 jobs). Copy path, copy folder path and reveal for finished clips.
- Re-encode (always `.mp4`) or lossless stream copy; codecs x264, x265, x265 on GPU (falls back to CPU) and AV1; resolutions 360p to 1080p or no change; quality (CRF).
- Output folder with remembered recent folders and a check that it is writable; behavior when a file exists (add a number, skip, overwrite).
- File name templates with variables, conditionals and sub-folders, a live preview, and built-in styles (Flat, Folder per video, By date, Folder per video and date, Descriptive) plus your own saved styles.
- Presets, a default preset, 1 to 4 jobs at once, a settings page under Settings -> Extensions -> Clipper, backup export and import, and ffmpeg detection with a configurable path.
