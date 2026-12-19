using Clipper.Ffmpeg;
using Clipper.Folders;
using Clipper.Settings;
using Clipper.Sources;
using Clipper.Templates;

namespace Clipper.Jobs;

/// <summary>
/// Turns a submit request into a validated <see cref="JobPlan"/>: checks the source, options, clip times and output folder,
/// renders every output path with the template engine and resolves collisions. The server does all of this itself;
/// nothing the client rendered is trusted. File-system access is injectable so tests can use temp folders or fakes.
/// </summary>
public sealed class JobPlanner(Func<string, bool>? exists = null, Func<string, FolderStatus>? checkFolder = null)
{
    public const int MaxClips = 200;
    public const int MaxClipNameLength = 200;
    public const int MaxSegmentTitleLength = 200;
    /// <summary>The player's duration can differ slightly from Cove's scanned one.</summary>
    public const double DurationToleranceSeconds = 0.5;
    /// <summary>Shorter clips are refused: ffmpeg would write an empty or broken file.</summary>
    public const double MinClipSeconds = 0.1;
    public const string PresetName = "Default";

    private readonly Func<string, bool> _exists = exists ?? (p => File.Exists(p) || Directory.Exists(p));
    private readonly Func<string, FolderStatus> _checkFolder = checkFolder ?? (p => OutputFolders.Check(p, create: true));

    /// <param name="jobId">Short id, also available to templates as <c>{{jobId}}</c>.</param>
    /// <param name="ffmpegPath">The ffmpeg executable to use (resolved by the caller).</param>
    /// <param name="now">Local submit time, used for the date/time template variables.</param>
    /// <param name="segmentTitleSource">The saved default for blank segment titles (see <c>ClipperSettings.SegmentTitleSource</c>).</param>
    public PlanResult Plan(
        string jobId, VideoSourceInfo source, SubmitJobRequest? request, FfmpegCapabilities caps, string ffmpegPath, DateTime now,
        string segmentTitleSource = "none")
    {
        var errors = new List<string>();
        var warnings = new List<string>();
        PlanSource(source, caps, errors);
        if (request?.Options is not { } options) { errors.Add("The output options are missing."); return Done(errors); }
        var rawClips = request.Clips ?? Array.Empty<SubmitClip>();
        var clips = rawClips;
        if (clips.Count == 0) errors.Add("Add at least one clip.");
        else if (clips.Count > MaxClips) errors.Add($"A job can have at most {MaxClips} clips.");

        var export = ValidateOptions(options, caps, errors);
        clips = ValidateClips(clips, source.Duration, errors, warnings);
        var nameBase = options.NameBase ?? "source";
        if (nameBase != "source" && nameBase != "title") errors.Add("Name from must be \"source\" or \"title\".");

        var template = options.Template ?? ClipperSettings.DefaultTemplate;
        if (template.Length > ClipperSettings.MaxTemplateLength) errors.Add("The template is too long.");
        else errors.AddRange(TemplateEngine.Validate(template));

        // The folder check can create the folder, so it only runs once everything else is valid.
        if (errors.Count > 0 || export is null) return Done(errors);
        var folder = ResolveFolder(options.OutputFolder, errors, warnings);
        if (errors.Count > 0 || folder is null) return Done(errors);

        var planned = RenderClips(jobId, source, clips, options, export, template, nameBase, segmentTitleSource, folder, now, errors, warnings);
        if (errors.Count > 0 || planned is null) return Done(errors);

        var ext = FfmpegArgs.OutputExtension(export.Mode, source.Path);
        var plan = new JobPlan(
            jobId, source.VideoId, source.Path, source.FileName, ffmpegPath, folder, export,
            caps.ToSelection(), ext, planned, warnings);
        return new PlanResult(plan, Array.Empty<string>());

        static PlanResult Done(List<string> e) => new(null, e);
    }

    private static void PlanSource(VideoSourceInfo source, FfmpegCapabilities caps, List<string> errors)
    {
        if (source.InArchive) errors.Add("This file is inside an archive and can't be clipped.");
        else if (!source.Exists) errors.Add("The source file is missing from disk (moved or unmounted?).");
        if (!caps.FfmpegFound) errors.Add(caps.Problem ?? "ffmpeg was not found. Install ffmpeg or set its path in Cove.");
    }

    private static ExportOptions? ValidateOptions(SubmitOptions o, FfmpegCapabilities caps, List<string> errors)
    {
        var ok = true;
        if (!Enum.IsDefined(o.Mode)) { errors.Add("Unknown mode."); ok = false; }
        if (!Enum.IsDefined(o.Codec)) { errors.Add("Unknown codec."); ok = false; }
        if (!Enum.IsDefined(o.Resolution)) { errors.Add("Unknown resolution."); ok = false; }
        if (!Enum.IsDefined(o.CollisionPolicy)) { errors.Add("Unknown collision policy."); ok = false; }
        if (!ok) return null;

        if (o.Mode == ClipMode.Reencode && caps.FfmpegFound)
        {
            var availability = o.Codec switch
            {
                VideoCodec.X264 => caps.X264,
                VideoCodec.X265 => caps.X265,
                VideoCodec.X265Gpu => caps.X265Gpu,
                _ => caps.Av1,
            };
            if (!availability.Available)
            {
                errors.Add($"The {CodecName(o.Codec)} codec is not available on this machine" +
                           (string.IsNullOrWhiteSpace(availability.Reason) ? "." : $": {availability.Reason}"));
                return null;
            }
        }
        // Quality only matters when re-encoding; lossless ignores it, so it is dropped rather than validated.
        int? crf = null;
        if (o.Mode == ClipMode.Reencode && o.Crf is { } value)
        {
            var max = o.Codec == VideoCodec.Av1 ? 63 : 51;
            if (value < 0 || value > max)
            {
                errors.Add($"Quality (CRF) must be between 0 and {max} for {CodecName(o.Codec)}.");
                return null;
            }
            crf = value;
        }
        return new ExportOptions(o.Mode, o.Codec, o.Resolution, crf);
    }

    /// <summary>
    /// Checks every clip and returns the clips to render. An out point past the end of the video is cut back to the end (with a warning);
    /// an in point at or after the end, or a clip shorter than <see cref="MinClipSeconds"/>, is an error.
    /// </summary>
    private static IReadOnlyList<SubmitClip> ValidateClips(
        IReadOnlyList<SubmitClip> clips, double duration, List<string> errors, List<string> warnings)
    {
        var result = new List<SubmitClip>(clips.Count);
        for (var i = 0; i < clips.Count; i++)
        {
            var c = clips[i];
            result.Add(c);
            if (i >= MaxClips) continue;
            var label = $"Clip {i + 1}";
            if (c is null) { errors.Add($"{label} is missing."); continue; }
            if (!double.IsFinite(c.In) || !double.IsFinite(c.Out)) { errors.Add($"{label}: the times must be numbers."); continue; }
            if (c.In < 0) { errors.Add($"{label}: the in point can't be negative."); continue; }
            if (c.Out <= c.In) { errors.Add($"{label}: the out point must be after the in point."); continue; }
            if ((c.Name ?? "").Length > MaxClipNameLength)
                errors.Add($"{label}: the name is too long (at most {MaxClipNameLength} characters).");
            if ((c.SegmentTitle ?? "").Length > MaxSegmentTitleLength)
                errors.Add($"{label}: the segment title is too long (at most {MaxSegmentTitleLength} characters).");

            var end = c.Out;
            if (duration > 0)
            {
                if (c.In >= duration) { errors.Add($"{label}: the in point is at or after the end of the video ({Time(duration)})."); continue; }
                if (c.Out > duration + DurationToleranceSeconds)
                {
                    end = duration;
                    result[i] = c with { Out = duration };
                    warnings.Add($"{label}: the out point is after the end of the video, so the clip ends at {Time(duration)}.");
                }
            }
            if (end - c.In < MinClipSeconds)
                errors.Add($"{label}: the clip is shorter than {MinClipSeconds:0.0} seconds.");
        }
        return result;
    }

    private static string Time(double seconds) => TimeSpan.FromSeconds(seconds).ToString(@"hh\:mm\:ss\.fff", System.Globalization.CultureInfo.InvariantCulture);

    private string? ResolveFolder(string? requested, List<string> errors, List<string> warnings)
    {
        var folder = string.IsNullOrWhiteSpace(requested) ? OutputFolders.DefaultFolder() : requested.Trim();
        if (folder.Length == 0) { errors.Add("Output folder is not set."); return null; }
        var status = _checkFolder(folder);
        if (status.Problem is not null) { errors.Add(status.Problem); return null; }
        if (status.LowSpace) warnings.Add("The output drive is low on free space.");
        return status.Path;
    }

    private IReadOnlyList<PlannedClip>? RenderClips(
        string jobId, VideoSourceInfo source, IReadOnlyList<SubmitClip> clips, SubmitOptions options, ExportOptions export,
        string template, string nameBase, string segmentTitleSource, string folder, DateTime now, List<string> errors, List<string> warnings)
    {
        var (stem, sourceExt) = SplitName(source.FileName);
        var lossless = export.Mode == ClipMode.Lossless;
        var ext = FfmpegArgs.OutputExtension(export.Mode, source.Path);
        var parent = Path.GetDirectoryName(source.Path);
        var sourceFolder = string.IsNullOrEmpty(parent) ? "" : Path.GetFileName(parent.TrimEnd('/', '\\'));
        var date = DateParts.From(now);
        var codec = lossless ? "lossless" : CodecName(export.Codec);
        var res = lossless ? "source" : ResolutionName(export.Resolution);
        var mode = lossless ? "lossless" : "reencode";

        var planned = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        bool OnDisk(string p) => _exists(p);
        bool OnDiskOrPlanned(string p) => planned.Contains(p) || _exists(p);

        // Clips are numbered and processed in video order (earliest In first), whatever order the rows were added in.
        // Ties keep the order the rows were sent in. Errors about a row name it by its position in the panel (i + 1);
        // everything that belongs to the finished plan (warnings, the {{nn}} number, the job card) uses the video-order number (n).
        var order = Enumerable.Range(0, clips.Count).OrderBy(r => clips[r].In).ThenBy(r => clips[r].Out).ThenBy(r => r).ToArray();
        var result = new List<PlannedClip>();
        for (var k = 0; k < order.Length; k++)
        {
            var i = order[k];
            var n = k + 1;
            var clip = clips[i];
            var name = (clip.Name ?? "").Trim();
            // What {{segment-title}} means for this clip: the typed title, else the clip name when that is the chosen default.
            // The "filename" default is applied after the path is known, because the file name cannot contain itself.
            var title = (clip.SegmentTitle ?? "").Trim();
            if (title.Length == 0 && segmentTitleSource == "clipName") title = name;
            var ctx = new TemplateContext(
                stem, sourceExt, sourceFolder, source.Title ?? "", nameBase, name, n, clips.Count,
                clip.In, clip.Out, mode, codec, res, ext, PresetName, jobId, date) { SegmentTitle = title };
            var rendered = TemplateEngine.Render(template, ctx);
            if (rendered.Errors.Count > 0)
            {
                errors.AddRange(rendered.Errors.Select(e => $"Clip {i + 1}: {e}"));
                continue;
            }

            warnings.AddRange(rendered.Notes.Select(note => $"Clip {n}: {note}"));

            // The collision policy is about files already on disk. Clips of the same job never share a file: a repeat is numbered.
            var resolved = OutputPaths.Resolve(folder, rendered.RelativePath, options.CollisionPolicy, OnDisk);
            if (resolved.Path is not null && !resolved.Skipped && planned.Contains(resolved.Path))
                resolved = OutputPaths.Resolve(folder, rendered.RelativePath, CollisionPolicy.AddNumber, OnDiskOrPlanned);
            if (resolved.Errors.Count > 0)
            {
                errors.AddRange(resolved.Errors.Select(e => $"Clip {i + 1}: {e}"));
                continue;
            }

            if (resolved.Skipped)
            {
                warnings.Add($"Clip {n} is skipped because a file with its name already exists.");
                result.Add(new PlannedClip(n, name, clip.In, clip.Out, rendered.RelativePath, null, Skipped: true, Overwrites: false));
                continue;
            }
            if (resolved.Overwrites) warnings.Add($"Clip {n} will replace an existing file.");
            planned.Add(resolved.Path!);
            if (title.Length == 0 && segmentTitleSource == "filename") title = FileStem(resolved.Path!);
            result.Add(new PlannedClip(n, name, clip.In, clip.Out, rendered.RelativePath, resolved.Path, Skipped: false, resolved.Overwrites,
                title.Length == 0 ? null : title));
        }
        return result;
    }

    /// <summary>File name without folders (either slash style) and without the extension.</summary>
    private static string FileStem(string path) => SplitName(path.Substring(path.LastIndexOfAny(new[] { '/', '\\' }) + 1)).Stem;

    /// <summary>Same split as the panel's preview: the extension starts at the last dot unless that dot is the first character.</summary>
    public static (string Stem, string Ext) SplitName(string fileName)
    {
        var dot = fileName.LastIndexOf('.');
        return dot > 0 ? (fileName.Substring(0, dot), fileName.Substring(dot + 1)) : (fileName, "");
    }

    private static string CodecName(VideoCodec c) => c switch
    {
        VideoCodec.X264 => "x264",
        VideoCodec.X265 => "x265",
        VideoCodec.X265Gpu => "x265gpu",
        _ => "av1",
    };

    private static string ResolutionName(Resolution r) => r switch
    {
        Resolution.P360 => "360p",
        Resolution.P480 => "480p",
        Resolution.P720 => "720p",
        Resolution.P1080 => "1080p",
        _ => "source",
    };

    /// <summary>The temporary name a clip is written to: <c>name.partial.ext</c> (ffmpeg picks the container from the real extension).</summary>
    public static string PartialPath(string destination)
    {
        var ext = Path.GetExtension(destination);
        return ext.Length == 0
            ? destination + ".partial"
            : destination.Substring(0, destination.Length - ext.Length) + ".partial" + ext;
    }
}
