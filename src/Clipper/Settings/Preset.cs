using System.Text.RegularExpressions;
using Clipper.Templates;

namespace Clipper.Settings;

/// <summary>
/// A named bundle of export options the user can pick on the video tab (Settings → Extensions → Clipper → Presets).
/// <see cref="OutputFolder"/> empty/null = use the global default folder; <see cref="Crf"/> null = the codec's default quality.
/// </summary>
public sealed record Preset(
    string Id,
    string Name,
    string Mode,
    string Codec,
    string Resolution,
    int? Crf,
    string? OutputFolder,
    string Template)
{
    public const int MaxNameLength = 60;
    public const int MaxIdLength = 64;

    public const string QuickId = "builtin-quick";
    public const string ArchiveId = "builtin-archive";
    public const string LosslessId = "builtin-lossless";

    private static readonly Regex IdPattern = new("^[A-Za-z0-9_-]+$", RegexOptions.Compiled);

    /// <summary>The presets every install starts with. Users may edit, rename, duplicate and delete them.</summary>
    public static IReadOnlyList<Preset> BuiltIns() => new[]
    {
        new Preset(QuickId, "Quick share: x264 480p", "reencode", "x264", "480p", null, null, ClipperSettings.DefaultTemplate),
        new Preset(ArchiveId, "Archive: x265 1080p", "reencode", "x265", "1080p", null, null, ClipperSettings.DefaultTemplate),
        new Preset(LosslessId, "Lossless cut", "lossless", "x264", "source", null, null, ClipperSettings.DefaultTemplate),
    };

    /// <summary>Highest CRF/CQ the codec's encoders accept (AV1 goes to 63, the rest to 51).</summary>
    public static int MaxCrf(string codec) => codec == "av1" ? 63 : 51;

    /// <summary>Problems with this preset (empty = fine). Every message names the preset.</summary>
    public IReadOnlyList<string> Validate()
    {
        var errors = new List<string>();
        var label = string.IsNullOrWhiteSpace(Name) ? "A preset" : $"Preset \"{Name.Trim()}\"";

        if (string.IsNullOrEmpty(Id) || Id.Length > MaxIdLength || !IdPattern.IsMatch(Id))
            errors.Add($"{label} has an invalid id.");
        if (string.IsNullOrWhiteSpace(Name)) errors.Add("A preset needs a name.");
        else if (Name.Trim().Length > MaxNameLength) errors.Add($"{label}: the name is too long (at most {MaxNameLength} characters).");
        else if (Name.Any(char.IsControl)) errors.Add($"{label}: the name contains control characters.");

        if (!ClipperSettings.ModeIds.Contains(Mode)) errors.Add($"{label}: mode must be \"reencode\" or \"lossless\".");
        if (!ClipperSettings.CodecIds.Contains(Codec)) errors.Add($"{label}: codec must be x264, x265, x265gpu or av1.");
        if (!ClipperSettings.ResolutionIds.Contains(Resolution)) errors.Add($"{label}: resolution must be 360p, 480p, 720p, 1080p or source.");

        if (Crf is { } crf && ClipperSettings.CodecIds.Contains(Codec) && (crf < 0 || crf > MaxCrf(Codec)))
            errors.Add($"{label}: quality (CRF) must be between 0 and {MaxCrf(Codec)} for {Codec}.");

        errors.AddRange(ClipperSettings.ValidateFolder(OutputFolder, label + ": output folder", allowNull: true));

        if (Template is null) errors.Add($"{label}: the template is missing.");
        else if (Template.Length > ClipperSettings.MaxTemplateLength) errors.Add($"{label}: the template is too long.");
        else errors.AddRange(TemplateEngine.Validate(Template).Select(e => $"{label}: {e}"));
        return errors;
    }

    /// <summary>This preset with trimmed text (what gets stored).</summary>
    public Preset Cleaned() => this with
    {
        Name = Name.Trim(),
        OutputFolder = string.IsNullOrWhiteSpace(OutputFolder) ? null : OutputFolder.Trim(),
    };
}
