using Clipper.Templates;

namespace Clipper.Settings;

/// <summary>A named, saved file name template the user can pick on the video tab ("My styles").</summary>
public sealed record CustomStyle(string Name, string Template);

/// <summary>
/// Clipper's saved defaults (Settings → Extensions → Clipper). The video tab starts from these and may override
/// them per job. Same shape and JSON names as the panel's <c>ExportOptions</c> (camelCase).
/// </summary>
/// <param name="Mode"><c>reencode</c> or <c>lossless</c>.</param>
/// <param name="Codec"><c>x264</c>, <c>x265</c>, <c>x265gpu</c> or <c>av1</c>.</param>
/// <param name="Resolution"><c>360p</c>, <c>480p</c>, <c>720p</c>, <c>1080p</c> or <c>source</c> (no change).</param>
/// <param name="OutputFolder">Full folder path on the Cove server; empty means <c>&lt;Videos&gt;/Clipper</c>.</param>
/// <param name="Template">File name / sub-folder template (see <see cref="TemplateEngine"/>).</param>
/// <param name="CollisionPolicy">What to do when a file name already exists.</param>
/// <param name="NameBase">What <c>{{name}}</c> stands for: <c>source</c> (file name) or <c>title</c> (Cove title).</param>
/// <remarks>
/// <see cref="CustomStyles"/> is not a constructor parameter so that settings saved before it existed still load (the list is then empty).
/// Equality compares the list by content (records compare lists by reference otherwise).
/// </remarks>
public sealed record ClipperSettings(
    string Mode,
    string Codec,
    string Resolution,
    string OutputFolder,
    string Template,
    CollisionPolicy CollisionPolicy,
    string NameBase)
{
    /// <summary>The "Flat" style: <c>name_01_00h00m10s-00h01m05s</c>.</summary>
    public const string DefaultTemplate = "{{name}}_{{nn}}_{{in}}-{{out}}";

    public const int MaxTemplateLength = 500;
    public const int MaxFolderLength = 1024;
    public const int MaxCustomStyles = 50;
    public const int MaxStyleNameLength = 60;
    public const int MaxPresets = 50;
    public const int MinConcurrentJobs = 1;
    public const int MaxConcurrentJobsLimit = 4;

    /// <summary>Names of the built-in styles (must match <c>TEMPLATE_PRESETS</c> in ui/src/template/presets.ts) plus the dropdown's "Custom" entry; custom styles cannot use them.</summary>
    public static readonly string[] ReservedStyleNames =
        { "Flat", "Folder per video", "By date", "Folder per video and date", "Descriptive", "With segment title", "Custom" };

    /// <summary>The user's saved styles, in the order they were created. Never null after <see cref="Validate"/> passes.</summary>
    public IReadOnlyList<CustomStyle> CustomStyles { get; init; } = Array.Empty<CustomStyle>();

    /// <summary>
    /// The user's presets (see <see cref="Preset"/>). Empty only for settings saved before presets existed;
    /// <see cref="SettingsService"/> seeds the built-ins (and a "My defaults" preset from the old values) when it loads those.
    /// </summary>
    public IReadOnlyList<Preset> Presets { get; init; } = Array.Empty<Preset>();

    /// <summary>Id of the preset the video tab starts with. Empty only while <see cref="Presets"/> is empty.</summary>
    public string DefaultPresetId { get; init; } = "";

    /// <summary>How many jobs may encode at once (1 to 4). 1 keeps the exclusive queue.</summary>
    public int MaxConcurrentJobs { get; init; } = 1;

    /// <summary>Default quality (CRF) per codec when a preset sets none. Null = the encoder's own default.</summary>
    public int? CrfX264 { get; init; }
    public int? CrfX265 { get; init; }
    public int? CrfAv1 { get; init; }

    /// <summary>Create a Cove tag segment for every exported clip. Off unless the user turns it on.</summary>
    public bool AutoSegments { get; init; }

    /// <summary>
    /// The segment title of a clip whose "Segment title" box is blank: <c>none</c>, <c>filename</c> (the exported file's name
    /// without extension) or <c>clipName</c>.
    /// </summary>
    public string SegmentTitleSource { get; init; } = "none";

    /// <summary>Also put a video tag (<see cref="VideoTagName"/>) on every video that gets a Clipper segment. Off by default.</summary>
    public bool TagVideos { get; init; }

    public const string DefaultVideoTagName = "cove-clipper_video";
    public const int MaxVideoTagNameLength = 100;

    /// <summary>Name of that video tag. The user can change it to anything.</summary>
    public string VideoTagName { get; init; } = DefaultVideoTagName;

    /// <summary>Which segments "Load from segments" brings in, by who made them. Clipper's own are on by default.</summary>
    public bool LoadFromClipper { get; init; } = true;
    /// <summary>Segments made by hand in Cove (provider "User").</summary>
    public bool LoadFromUser { get; init; }
    /// <summary>Segments made by other extensions.</summary>
    public bool LoadFromOtherExtensions { get; init; }
    /// <summary>Segments from anywhere else (imports and so on).</summary>
    public bool LoadFromOther { get; init; }

    public static readonly string[] SegmentTitleSources = { "none", "filename", "clipName" };

    /// <summary>Full path to an ffmpeg executable to use instead of the one Cove provides. Empty = automatic.</summary>
    public string FfmpegPath { get; init; } = "";

    public static readonly string[] ModeIds = { "reencode", "lossless" };
    public static readonly string[] CodecIds = { "x264", "x265", "x265gpu", "av1" };
    public static readonly string[] ResolutionIds = { "360p", "480p", "720p", "1080p", "source" };
    private static readonly string[] NameBases = { "source", "title" };
    private static readonly string[] FfmpegFileNames = { "ffmpeg", "ffmpeg.exe" };

    /// <summary>The CRF default for a codec id, or null.</summary>
    public int? CrfFor(string codec) => codec switch
    {
        "x264" => CrfX264,
        "x265" or "x265gpu" => CrfX265,
        "av1" => CrfAv1,
        _ => null,
    };

    /// <summary>The preset with this id, or null.</summary>
    public Preset? FindPreset(string? id) => id is null ? null : (Presets ?? Array.Empty<Preset>()).FirstOrDefault(p => p.Id == id);

    public static ClipperSettings Default { get; } =
        new("reencode", "x264", "480p", "", DefaultTemplate, CollisionPolicy.AddNumber, "source")
        {
            Presets = Preset.BuiltIns(),
            DefaultPresetId = Preset.QuickId,
        };

    /// <summary>Problems that make these settings unusable (empty = valid). Values may be null when read from JSON.</summary>
    public IReadOnlyList<string> Validate()
    {
        var errors = new List<string>();
        if (!ModeIds.Contains(Mode)) errors.Add("Mode must be \"reencode\" or \"lossless\".");
        if (!CodecIds.Contains(Codec)) errors.Add("Codec must be x264, x265, x265gpu or av1.");
        if (!ResolutionIds.Contains(Resolution)) errors.Add("Resolution must be 360p, 480p, 720p, 1080p or source.");
        if (!NameBases.Contains(NameBase)) errors.Add("Name from must be \"source\" or \"title\".");
        if (!Enum.IsDefined(CollisionPolicy)) errors.Add("Unknown collision policy.");

        errors.AddRange(ValidateFolder(OutputFolder, "Output folder", allowNull: false));

        if (Template is null) errors.Add("Template is missing.");
        else if (Template.Length > MaxTemplateLength) errors.Add("Template is too long.");
        else errors.AddRange(TemplateEngine.Validate(Template));

        ValidateStyles(errors);
        ValidatePresets(errors);

        if (MaxConcurrentJobs < MinConcurrentJobs || MaxConcurrentJobs > MaxConcurrentJobsLimit)
            errors.Add($"Concurrent jobs must be between {MinConcurrentJobs} and {MaxConcurrentJobsLimit}.");
        foreach (var (codec, crf) in new[] { ("x264", CrfX264), ("x265", CrfX265), ("av1", CrfAv1) })
            if (crf is { } v && (v < 0 || v > Preset.MaxCrf(codec)))
                errors.Add($"Default quality (CRF) for {codec} must be between 0 and {Preset.MaxCrf(codec)}.");
        errors.AddRange(ValidateFfmpegPath(FfmpegPath));
        var tagName = VideoTagName?.Trim() ?? "";
        if (tagName.Length == 0) errors.Add("The video tag name cannot be empty.");
        else if (tagName.Length > MaxVideoTagNameLength) errors.Add($"The video tag name is too long (at most {MaxVideoTagNameLength} characters).");
        else if (tagName.Any(char.IsControl)) errors.Add("The video tag name contains control characters.");
        if (!(LoadFromClipper || LoadFromUser || LoadFromOtherExtensions || LoadFromOther)) errors.Add("Choose at least one source for Load from segments.");
        if (!SegmentTitleSources.Contains(SegmentTitleSource)) errors.Add("Default segment title must be none, filename or clipName.");
        return errors;
    }

    /// <summary>Shared folder rules: empty is allowed (default folder); otherwise a rooted path of sane length.</summary>
    internal static IEnumerable<string> ValidateFolder(string? folder, string label, bool allowNull)
    {
        if (folder is null)
        {
            if (!allowNull) yield return $"{label} is missing.";
            yield break;
        }
        if (folder.Trim().Length == 0) yield break;
        if (folder.Length > MaxFolderLength) yield return $"{label} is too long.";
        else if (folder.Contains('\0') || !Path.IsPathRooted(folder.Trim()))
            yield return $"{label} must be a full path on the computer running Cove (or empty to use the default).";
    }

    /// <summary>
    /// The ffmpeg override must be empty or a full path whose file name is exactly <c>ffmpeg</c>/<c>ffmpeg.exe</c>,
    /// so this setting cannot be used to make Cove's server start some other program.
    /// </summary>
    internal static IEnumerable<string> ValidateFfmpegPath(string? path)
    {
        if (path is null) { yield return "ffmpeg path is missing."; yield break; }
        var p = path.Trim();
        if (p.Length == 0) yield break;
        if (p.Length > MaxFolderLength || p.Contains('\0') || !Path.IsPathRooted(p))
        {
            yield return "ffmpeg path must be a full path to the ffmpeg program (or empty for automatic).";
            yield break;
        }
        var file = p.Replace('\\', '/').Split('/').Last();
        if (!FfmpegFileNames.Contains(file, StringComparer.OrdinalIgnoreCase))
            yield return "ffmpeg path must point to a file named ffmpeg (or ffmpeg.exe).";
    }

    private void ValidatePresets(List<string> errors)
    {
        var presets = Presets ?? Array.Empty<Preset>();
        if (presets.Count == 0)
        {
            if (!string.IsNullOrEmpty(DefaultPresetId)) errors.Add("The default preset does not exist.");
            return;
        }
        if (presets.Count > MaxPresets) { errors.Add($"You can save at most {MaxPresets} presets."); return; }
        var ids = new HashSet<string>();
        var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var preset in presets)
        {
            if (preset is null) { errors.Add("A preset is empty."); continue; }
            errors.AddRange(preset.Validate());
            if (preset.Id is not null && !ids.Add(preset.Id)) errors.Add($"Preset id \"{preset.Id}\" is used more than once.");
            var name = preset.Name?.Trim();
            if (!string.IsNullOrEmpty(name) && !names.Add(name)) errors.Add($"Preset name \"{name}\" is used more than once.");
        }
        if (!presets.Any(p => p is not null && p.Id == DefaultPresetId)) errors.Add("Choose a default preset that exists.");
    }

    private void ValidateStyles(List<string> errors)
    {
        var styles = CustomStyles ?? Array.Empty<CustomStyle>();
        if (styles.Count > MaxCustomStyles) errors.Add($"You can save at most {MaxCustomStyles} styles.");
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var style in styles.Take(MaxCustomStyles))
        {
            var name = style?.Name?.Trim();
            if (string.IsNullOrEmpty(name)) { errors.Add("A style needs a name."); continue; }
            if (name.Length > MaxStyleNameLength) { errors.Add($"Style name \"{name}\" is too long (at most {MaxStyleNameLength} characters)."); continue; }
            if (name.Any(char.IsControl)) { errors.Add($"Style name \"{name}\" contains control characters."); continue; }
            if (ReservedStyleNames.Contains(name, StringComparer.OrdinalIgnoreCase)) errors.Add($"Style name \"{name}\" is already used by a built-in style.");
            else if (!seen.Add(name)) errors.Add($"Style name \"{name}\" is used more than once.");

            var template = style!.Template;
            if (template is null) errors.Add($"Style \"{name}\" has no template.");
            else if (template.Length > MaxTemplateLength) errors.Add($"Style \"{name}\": the template is too long.");
            else errors.AddRange(TemplateEngine.Validate(template).Select(e => $"Style \"{name}\": {e}"));
        }
    }

    /// <summary>These settings with names trimmed and a non-null style list (what gets stored).</summary>
    public ClipperSettings Cleaned() => this with
    {
        OutputFolder = OutputFolder.Trim(),
        FfmpegPath = FfmpegPath.Trim(),
        VideoTagName = (VideoTagName ?? "").Trim(),
        Presets = (Presets ?? Array.Empty<Preset>()).Select(p => p.Cleaned()).ToList(),
        CustomStyles = (CustomStyles ?? Array.Empty<CustomStyle>()).Select(s => s with { Name = s.Name.Trim() }).ToList(),
    };

    public bool Equals(ClipperSettings? other) =>
        other is not null &&
        Mode == other.Mode && Codec == other.Codec && Resolution == other.Resolution && OutputFolder == other.OutputFolder &&
        Template == other.Template && CollisionPolicy == other.CollisionPolicy && NameBase == other.NameBase &&
        (CustomStyles ?? Array.Empty<CustomStyle>()).SequenceEqual(other.CustomStyles ?? Array.Empty<CustomStyle>()) &&
        (Presets ?? Array.Empty<Preset>()).SequenceEqual(other.Presets ?? Array.Empty<Preset>()) &&
        DefaultPresetId == other.DefaultPresetId && MaxConcurrentJobs == other.MaxConcurrentJobs &&
        CrfX264 == other.CrfX264 && CrfX265 == other.CrfX265 && CrfAv1 == other.CrfAv1 && FfmpegPath == other.FfmpegPath &&
        AutoSegments == other.AutoSegments && SegmentTitleSource == other.SegmentTitleSource &&
        LoadFromClipper == other.LoadFromClipper && LoadFromUser == other.LoadFromUser &&
        LoadFromOtherExtensions == other.LoadFromOtherExtensions && LoadFromOther == other.LoadFromOther &&
        TagVideos == other.TagVideos && VideoTagName == other.VideoTagName;

    public override int GetHashCode()
    {
        var h = new HashCode();
        h.Add(Mode); h.Add(Codec); h.Add(Resolution); h.Add(OutputFolder); h.Add(Template); h.Add(CollisionPolicy); h.Add(NameBase);
        foreach (var s in CustomStyles ?? Array.Empty<CustomStyle>()) h.Add(s);
        foreach (var p in Presets ?? Array.Empty<Preset>()) h.Add(p);
        h.Add(DefaultPresetId); h.Add(MaxConcurrentJobs); h.Add(CrfX264); h.Add(CrfX265); h.Add(CrfAv1); h.Add(FfmpegPath);
        h.Add(AutoSegments); h.Add(SegmentTitleSource);
        h.Add(LoadFromClipper); h.Add(LoadFromUser); h.Add(LoadFromOtherExtensions); h.Add(LoadFromOther);
        h.Add(TagVideos); h.Add(VideoTagName);
        return h.ToHashCode();
    }
}
