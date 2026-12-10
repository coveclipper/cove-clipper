using System.Globalization;

namespace Clipper.Jobs;

/// <summary>
/// Reads ffmpeg's <c>-progress pipe:1</c> output, one <c>key=value</c> line at a time. Only the position matters:
/// <c>out_time_us</c> (ffmpeg's <c>out_time_ms</c> carries microseconds as well). Values such as <c>N/A</c> are ignored.
/// </summary>
public sealed class FfmpegProgressParser
{
    /// <summary>How far into the output ffmpeg has written, in seconds (null until the first report).</summary>
    public double? OutTimeSeconds { get; private set; }

    /// <summary>True after ffmpeg wrote <c>progress=end</c>.</summary>
    public bool Ended { get; private set; }

    /// <summary>Feeds one line; returns true when <see cref="OutTimeSeconds"/> changed.</summary>
    public bool Feed(string? line)
    {
        if (string.IsNullOrEmpty(line)) return false;
        var eq = line.IndexOf('=');
        if (eq <= 0) return false;
        var key = line.Substring(0, eq).Trim();
        var value = line.Substring(eq + 1).Trim();
        switch (key)
        {
            case "out_time_us":
            case "out_time_ms":
                if (long.TryParse(value, NumberStyles.Integer, CultureInfo.InvariantCulture, out var micro))
                {
                    OutTimeSeconds = Math.Max(0, micro) / 1_000_000.0;
                    return true;
                }
                return false;
            case "progress":
                Ended = value == "end";
                return false;
            default:
                return false;
        }
    }
}
