using Clipper.Settings;

namespace Clipper.Ffmpeg;

/// <summary>Applies the saved "ffmpeg path" setting to the locator and drops cached capabilities when it changed.</summary>
public static class FfmpegOverrideSync
{
    public static void Apply(FfmpegLocator locator, CapabilityDetector detector, ClipperSettings settings)
    {
        var wanted = string.IsNullOrWhiteSpace(settings.FfmpegPath) ? null : settings.FfmpegPath.Trim();
        if (string.Equals(locator.OverridePath, wanted, StringComparison.Ordinal)) return;
        locator.OverridePath = wanted;
        detector.Invalidate();
    }
}
