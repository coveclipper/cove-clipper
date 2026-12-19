using System.Globalization;

namespace Clipper.Templates;

/// <summary>Local date/time of the moment the job was submitted. Month is 1-12, hour is 0-23.</summary>
public sealed record DateParts(int Year, int Month, int Day, int Hour, int Minute, int Second)
{
    public static DateParts From(DateTime d) => new(d.Year, d.Month, d.Day, d.Hour, d.Minute, d.Second);
}

/// <summary>Everything a template can refer to, for one clip of one job (same fields as the TypeScript context).</summary>
/// <param name="Source">Source file name without extension.</param>
/// <param name="SourceExt">Source extension without the dot.</param>
/// <param name="SourceFolder">Name of the source file's parent folder.</param>
/// <param name="Title">Cove's title for the video (may be empty; <c>{{title}}</c> then falls back to the file name).</param>
/// <param name="NameBase">What <c>{{name}}</c> means: <c>source</c> (file name) or <c>title</c> (Cove title).</param>
/// <param name="Clip">User-given clip name, empty if none.</param>
/// <param name="Index">1-based clip index.</param>
/// <param name="Total">Clips in the job.</param>
/// <param name="Mode"><c>reencode</c> or <c>lossless</c>.</param>
/// <param name="Codec"><c>x264</c>, <c>x265</c>, <c>x265gpu</c> or <c>av1</c> (reported as <c>lossless</c> in lossless mode).</param>
/// <param name="Resolution"><c>360p</c>...<c>1080p</c> or <c>source</c> (reported as <c>source</c> in lossless mode).</param>
/// <param name="Ext">Output extension without the dot.</param>
public sealed record TemplateContext(
    string Source, string SourceExt, string SourceFolder, string Title, string NameBase, string Clip, int Index, int Total,
    double InSec, double OutSec, string Mode, string Codec, string Resolution,
    string Ext, string Preset, string JobId, DateParts Date)
{
    /// <summary>The clip's segment title, empty if none (<c>{{segment-title}}</c>).</summary>
    public string SegmentTitle { get; init; } = "";
}

/// <summary>Template variables (master plan section 3.3). Port of ui/src/template/variables.ts.</summary>
public static class TemplateVariables
{
    public static readonly IReadOnlyList<string> Names = new[]
    {
        "source", "sourceExt", "sourceFolder", "title", "name",
        "clip", "n", "nn", "nnn", "total",
        "in", "out", "inSec", "outSec", "duration",
        "mode", "codec", "res", "segment-title",
        "y", "yy", "M", "MM", "MMM", "MMMM", "d", "dd", "H", "HH", "m", "mm", "s", "ss", "date", "time",
        "ext", "preset", "jobId",
    };

    private static readonly HashSet<string> Known = new(Names, StringComparer.Ordinal);

    private static readonly string[] Months =
    {
        "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December",
    };

    public static bool IsKnown(string name) => Known.Contains(name);

    private static string Pad(long n, int width) =>
        Math.Max(0, n).ToString(CultureInfo.InvariantCulture).PadLeft(width, '0');

    /// <summary>Rounds seconds to whole milliseconds (half away from zero).</summary>
    private static long ToMs(double seconds) => (long)Math.Round(seconds * 1000.0, MidpointRounding.AwayFromZero);

    /// <summary>Whole seconds, rounded down; invalid or non-positive input is 0.</summary>
    private static long WholeSeconds(double seconds) =>
        double.IsFinite(seconds) && seconds > 0 ? ToMs(seconds) / 1000 : 0;

    /// <summary><c>00h01m05s</c>.</summary>
    public static string FormatTimeForFilename(double seconds)
    {
        var total = WholeSeconds(seconds);
        return Pad(total / 3600, 2) + "h" + Pad(total / 60 % 60, 2) + "m" + Pad(total % 60, 2) + "s";
    }

    /// <summary><c>5s</c>, <c>1m05s</c>, <c>1h02m05s</c>.</summary>
    public static string FormatDurationForFilename(double seconds)
    {
        var total = WholeSeconds(seconds);
        var s = total % 60;
        var m = total / 60 % 60;
        var h = total / 3600;
        if (h > 0) return h.ToString(CultureInfo.InvariantCulture) + "h" + Pad(m, 2) + "m" + Pad(s, 2) + "s";
        if (m > 0) return m.ToString(CultureInfo.InvariantCulture) + "m" + Pad(s, 2) + "s";
        return s.ToString(CultureInfo.InvariantCulture) + "s";
    }

    /// <summary>The Cove title, or the source file name when the video has no usable title.</summary>
    private static string TitleOrSource(TemplateContext ctx) =>
        PathSanitizer.SanitizeValue(ctx.Title ?? "").Length == 0 ? ctx.Source : ctx.Title!;

    /// <summary>Raw (unsanitized) value of a variable, or null when the name is unknown.</summary>
    public static string? Value(string name, TemplateContext ctx)
    {
        var d = ctx.Date;
        var lossless = ctx.Mode == "lossless";
        var month = d.Month >= 1 && d.Month <= 12 ? Months[d.Month - 1] : "";
        switch (name)
        {
            case "source": return ctx.Source;
            case "sourceExt": return ctx.SourceExt;
            case "sourceFolder": return ctx.SourceFolder;
            case "title": return TitleOrSource(ctx);
            case "name": return ctx.NameBase == "title" ? TitleOrSource(ctx) : ctx.Source;
            case "clip": return ctx.Clip;
            case "segment-title": return ctx.SegmentTitle ?? "";
            case "n": return Pad(ctx.Index, 1);
            case "nn": return Pad(ctx.Index, 2);
            case "nnn": return Pad(ctx.Index, 3);
            case "total": return Pad(ctx.Total, 1);
            case "in": return FormatTimeForFilename(ctx.InSec);
            case "out": return FormatTimeForFilename(ctx.OutSec);
            case "inSec": return WholeSeconds(ctx.InSec).ToString(CultureInfo.InvariantCulture);
            case "outSec": return WholeSeconds(ctx.OutSec).ToString(CultureInfo.InvariantCulture);
            case "duration": return FormatDurationForFilename(ctx.OutSec - ctx.InSec);
            case "mode": return lossless ? "lossless" : "reencode";
            case "codec": return lossless ? "lossless" : ctx.Codec;
            case "res": return lossless ? "source" : ctx.Resolution;
            case "y": return d.Year.ToString(CultureInfo.InvariantCulture);
            case "yy": return Pad(d.Year % 100, 2);
            case "M": return Pad(d.Month, 1);
            case "MM": return Pad(d.Month, 2);
            case "MMM": return month.Length >= 3 ? month.Substring(0, 3) : month;
            case "MMMM": return month;
            case "d": return Pad(d.Day, 1);
            case "dd": return Pad(d.Day, 2);
            case "H": return Pad(d.Hour, 1);
            case "HH": return Pad(d.Hour, 2);
            case "m": return Pad(d.Minute, 1);
            case "mm": return Pad(d.Minute, 2);
            case "s": return Pad(d.Second, 1);
            case "ss": return Pad(d.Second, 2);
            case "date": return d.Year.ToString(CultureInfo.InvariantCulture) + "-" + Pad(d.Month, 2) + "-" + Pad(d.Day, 2);
            case "time": return Pad(d.Hour, 2) + "-" + Pad(d.Minute, 2) + "-" + Pad(d.Second, 2);
            case "ext": return ctx.Ext;
            case "preset": return ctx.Preset;
            case "jobId": return ctx.JobId;
            default: return null;
        }
    }
}
