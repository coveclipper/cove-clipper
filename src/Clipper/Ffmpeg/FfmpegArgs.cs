using System.Globalization;

namespace Clipper.Ffmpeg;

/// <summary>
/// Builds ffmpeg argument arrays (pure; no I/O). Arguments are always passed as a list to the
/// process API, never joined into a shell string. The expected output for every
/// codec/resolution/mode combination is pinned in <c>tests/vectors/ffmpeg-args.json</c>.
/// </summary>
public static class FfmpegArgs
{
    public const string X264 = "libx264";
    public const string X265 = "libx265";
    public const string SvtAv1 = "libsvtav1";
    public const string AomAv1 = "libaom-av1";
    public const string Nvenc = "hevc_nvenc";
    public const string Qsv = "hevc_qsv";
    public const string Amf = "hevc_amf";
    public const string VideoToolbox = "hevc_videotoolbox";
    public const string Aac = "aac";

    /// <summary>Hardware HEVC encoders Clipper knows how to drive.</summary>
    public static readonly IReadOnlyList<string> HevcGpuEncoders = [Nvenc, Qsv, Amf, VideoToolbox];

    /// <summary>Default quality per encoder (CRF, CQ or QP; ignored by VideoToolbox, which uses -q:v).</summary>
    public static int DefaultQuality(string encoder) => encoder switch
    {
        X264 => 23,
        X265 or Nvenc or Qsv or Amf => 28,
        SvtAv1 or AomAv1 => 35,
        _ => 0,
    };

    /// <summary>Allowed CRF/CQ range per encoder.</summary>
    public static (int Min, int Max) QualityRange(string encoder) => encoder switch
    {
        SvtAv1 or AomAv1 => (0, 63),
        _ => (0, 51),
    };

    /// <summary>
    /// Full argument list for one clip. <paramref name="destination"/> is the (partial) output path
    /// and is always the last argument. Progress goes to stdout (<c>-progress pipe:1</c>).
    /// </summary>
    /// <exception cref="ArgumentException">Invalid paths, times or quality.</exception>
    /// <exception cref="InvalidOperationException">GPU codec requested but no GPU encoder selected.</exception>
    public static IReadOnlyList<string> Build(
        string source, string destination, ClipRange clip, ExportOptions options, EncoderSelection encoders)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(source);
        ArgumentException.ThrowIfNullOrWhiteSpace(destination);
        ArgumentNullException.ThrowIfNull(clip);
        ArgumentNullException.ThrowIfNull(options);
        ArgumentNullException.ThrowIfNull(encoders);
        if (!double.IsFinite(clip.In) || !double.IsFinite(clip.Out) || clip.In < 0)
            throw new ArgumentException("Clip times must be finite and non-negative.", nameof(clip));
        var startMs = ToMs(clip.In);
        var durationMs = ToMs(clip.Out) - startMs;
        if (durationMs <= 0)
            throw new ArgumentException("Clip out point must be after the in point.", nameof(clip));

        // Input seeking (-ss/-t before -i): fast, and frame-accurate when re-encoding.
        // -t (duration) rather than input -to keeps older ffmpeg builds working.
        var args = new List<string>
        {
            "-hide_banner", "-y", "-loglevel", "warning",
            "-ss", FormatSeconds(startMs), "-t", FormatSeconds(durationMs),
            "-i", source,
        };

        if (options.Mode == ClipMode.Lossless)
        {
            args.AddRange(["-ignore_unknown", "-map", "0", "-c", "copy", "-avoid_negative_ts", "make_zero"]);
        }
        else
        {
            // First video stream plus first audio stream if there is one; other streams (e.g. subtitles)
            // may not fit an mp4 re-encode.
            args.AddRange(["-map", "0:v:0", "-map", "0:a:0?"]);
            if (ScaleFilter(options.Resolution) is { } filter)
                args.AddRange(["-vf", filter]);
            args.AddRange(VideoArgs(options.Codec, encoders, options.Crf));
            args.AddRange(["-c:a", Aac, "-b:a", "160k", "-movflags", "+faststart"]);
        }

        args.AddRange(["-progress", "pipe:1", "-nostats", destination]);
        return args;
    }

    /// <summary>Encoder name used for a codec choice.</summary>
    public static string EncoderFor(VideoCodec codec, EncoderSelection encoders) => codec switch
    {
        VideoCodec.X264 => X264,
        VideoCodec.X265 => X265,
        VideoCodec.Av1 => encoders.Av1,
        VideoCodec.X265Gpu => encoders.HevcGpu
            ?? throw new InvalidOperationException("No working GPU HEVC encoder is available on this machine."),
        _ => throw new ArgumentOutOfRangeException(nameof(codec), codec, "Unknown codec."),
    };

    /// <summary>Video encoder arguments for a codec choice (used by exports and by the GPU probe).</summary>
    public static IReadOnlyList<string> VideoArgs(VideoCodec codec, EncoderSelection encoders, int? crf = null)
        => EncoderArgs(EncoderFor(codec, encoders), crf);

    /// <summary>Video encoder arguments for a concrete encoder name.</summary>
    public static IReadOnlyList<string> EncoderArgs(string encoder, int? crf = null)
    {
        if (crf is { } q)
        {
            var (min, max) = QualityRange(encoder);
            if (q < min || q > max)
                throw new ArgumentOutOfRangeException(nameof(crf), q, $"Quality for {encoder} must be between {min} and {max}.");
        }
        var quality = (crf ?? DefaultQuality(encoder)).ToString(CultureInfo.InvariantCulture);

        return encoder switch
        {
            X264 => ["-c:v", X264, "-preset", "medium", "-crf", quality, "-pix_fmt", "yuv420p"],
            X265 => ["-c:v", X265, "-preset", "medium", "-crf", quality, "-x265-params", "log-level=error", "-tag:v", "hvc1", "-pix_fmt", "yuv420p"],
            Nvenc => ["-c:v", Nvenc, "-preset", "p5", "-rc", "vbr", "-cq", quality, "-b:v", "0", "-tag:v", "hvc1", "-pix_fmt", "yuv420p"],
            Qsv => ["-c:v", Qsv, "-preset", "medium", "-global_quality", quality, "-tag:v", "hvc1", "-pix_fmt", "nv12"],
            Amf => ["-c:v", Amf, "-quality", "balanced", "-rc", "cqp", "-qp_i", quality, "-qp_p", quality, "-tag:v", "hvc1", "-pix_fmt", "yuv420p"],
            // VideoToolbox has no CRF; -q:v is 1-100 (higher is better), so a CRF override doesn't apply.
            VideoToolbox => ["-c:v", VideoToolbox, "-q:v", "60", "-tag:v", "hvc1", "-pix_fmt", "yuv420p"],
            SvtAv1 => ["-c:v", SvtAv1, "-preset", "8", "-crf", quality, "-pix_fmt", "yuv420p"],
            AomAv1 => ["-c:v", AomAv1, "-cpu-used", "6", "-row-mt", "1", "-crf", quality, "-b:v", "0", "-pix_fmt", "yuv420p"],
            _ => throw new ArgumentException($"Unsupported encoder '{encoder}'.", nameof(encoder)),
        };
    }

    /// <summary>Scale filter that never upscales, or null for "source".</summary>
    public static string? ScaleFilter(Resolution resolution) => resolution switch
    {
        Resolution.Source => null,
        // The single quotes are part of ffmpeg's filtergraph syntax (they protect the comma),
        // not shell quoting.
        _ => $"scale=-2:'min({Height(resolution)},ih)'",
    };

    public static int Height(Resolution resolution) => resolution switch
    {
        Resolution.P360 => 360,
        Resolution.P480 => 480,
        Resolution.P720 => 720,
        Resolution.P1080 => 1080,
        _ => 0,
    };

    /// <summary>Output container for a job: mp4 when re-encoding, the source container otherwise.</summary>
    public static string OutputExtension(ClipMode mode, string sourcePath)
    {
        if (mode == ClipMode.Reencode) return "mp4";
        var ext = Path.GetExtension(sourcePath).TrimStart('.');
        return ext.Length > 0 ? ext.ToLowerInvariant() : "mkv";
    }

    /// <summary>Seconds to whole milliseconds (avoids float drift).</summary>
    public static long ToMs(double seconds) => (long)Math.Round(seconds * 1000, MidpointRounding.AwayFromZero);

    /// <summary>Milliseconds as ffmpeg seconds: invariant culture, up to 3 decimals, no trailing zeros.</summary>
    public static string FormatSeconds(long ms) =>
        (ms / 1000m).ToString("0.###", CultureInfo.InvariantCulture);
}
