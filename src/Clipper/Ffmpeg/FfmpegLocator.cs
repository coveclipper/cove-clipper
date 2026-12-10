using Cove.Core.Interfaces;

namespace Clipper.Ffmpeg;

/// <summary>
/// Finds the ffmpeg/ffprobe executables. Order: Clipper's own override (settings, Step 13),
/// then Cove's configured/resolved path (<see cref="CoveConfiguration.FfmpegPath"/>, which Cove fills
/// from its config, PATH or its managed download), then plain <c>ffmpeg</c> on PATH.
/// </summary>
public sealed class FfmpegLocator(CoveConfiguration coveConfig)
{
    /// <summary>User override from Clipper settings; set in Step 13.</summary>
    public string? OverridePath { get; set; }

    public string FfmpegPath => Pick(OverridePath, coveConfig.FfmpegPath, "ffmpeg");

    public string FfprobePath
    {
        get
        {
            // Derive the probe path from an explicit ffmpeg path when it sits next to one.
            var ffmpeg = OverridePath;
            if (!string.IsNullOrWhiteSpace(ffmpeg) && Path.GetDirectoryName(ffmpeg) is { Length: > 0 } dir)
            {
                var sibling = Path.Combine(dir, OperatingSystem.IsWindows() ? "ffprobe.exe" : "ffprobe");
                if (File.Exists(sibling)) return sibling;
            }
            return Pick(null, coveConfig.FfprobePath, "ffprobe");
        }
    }

    private static string Pick(string? first, string? second, string fallback) =>
        !string.IsNullOrWhiteSpace(first) ? first! :
        !string.IsNullOrWhiteSpace(second) ? second! : fallback;
}
