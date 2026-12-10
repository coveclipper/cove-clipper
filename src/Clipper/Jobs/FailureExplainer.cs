namespace Clipper.Jobs;

/// <summary>What went wrong with one ffmpeg run, as far as its error output tells.</summary>
public enum FailureKind { Other, DiskFull, PermissionDenied, PathTooLong, EncoderMissing, GpuEncoder }

/// <summary>
/// Turns ffmpeg's error output into a message a person can act on. The raw output is still appended by the caller so nothing is hidden.
/// Cove-free and pure, so it is unit tested.
/// </summary>
public static class FailureExplainer
{
    private static readonly string[] DiskFull =
        { "no space left on device", "disk full", "not enough space on the disk", "there is not enough space", "disk quota exceeded" };
    private static readonly string[] Permission =
        { "permission denied", "access is denied", "read-only file system", "operation not permitted" };
    private static readonly string[] PathTooLong = { "file name too long", "filename too long", "path too long", "the filename or extension is too long" };
    private static readonly string[] EncoderMissing = { "unknown encoder", "encoder not found", "no such encoder", "unknown decoder" };

    /// <param name="stderrTail">The last lines ffmpeg printed.</param>
    /// <param name="usedGpuEncoder">True when the failed run used a hardware encoder: any failure that is not clearly about the disk, a path or a missing encoder is then blamed on the GPU.</param>
    public static FailureKind Classify(string? stderrTail, bool usedGpuEncoder)
    {
        var text = (stderrTail ?? "").ToLowerInvariant();
        if (Has(text, DiskFull)) return FailureKind.DiskFull;
        if (Has(text, Permission)) return FailureKind.PermissionDenied;
        if (Has(text, PathTooLong)) return FailureKind.PathTooLong;
        if (Has(text, EncoderMissing)) return FailureKind.EncoderMissing;
        return usedGpuEncoder ? FailureKind.GpuEncoder : FailureKind.Other;
    }

    /// <summary>One or two plain sentences for a kind; null for <see cref="FailureKind.Other"/> (the caller shows ffmpeg's own words).</summary>
    public static string? Explain(FailureKind kind) => kind switch
    {
        FailureKind.DiskFull => "The output drive is full. Free some space or choose another folder, then try again.",
        FailureKind.PermissionDenied => "Cove is not allowed to write to the output folder. Choose a folder it can write to.",
        FailureKind.PathTooLong => "The output path is too long for this system. Use a shorter folder, a shorter template or a shorter clip name.",
        FailureKind.EncoderMissing => "This ffmpeg cannot encode with the chosen codec. Pick another codec, or set a different ffmpeg in Clipper's settings.",
        FailureKind.GpuEncoder => "The GPU encoder failed. Try the CPU codec instead.",
        _ => null,
    };

    private static bool Has(string text, string[] needles)
    {
        foreach (var n in needles) if (text.Contains(n, StringComparison.Ordinal)) return true;
        return false;
    }
}
