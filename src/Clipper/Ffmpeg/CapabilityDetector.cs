using Microsoft.Extensions.Logging;
using System.ComponentModel;

namespace Clipper.Ffmpeg;

/// <summary>
/// Detects which codecs work on this machine: lists encoders once, then proves a hardware encoder
/// by encoding one second of a test pattern. The result is cached until <see cref="Invalidate"/>.
/// </summary>
public sealed class CapabilityDetector(FfmpegLocator locator, ILogger<CapabilityDetector> logger)
{
    private static readonly TimeSpan ListTimeout = TimeSpan.FromSeconds(20);
    private static readonly TimeSpan ProbeTimeout = TimeSpan.FromSeconds(15);

    private readonly SemaphoreSlim _gate = new(1, 1);
    private FfmpegCapabilities? _cached;
    private string? _cachedFor;

    /// <summary>Forget the cache (after the ffmpeg path setting changes or on request).</summary>
    public void Invalidate() => _cached = null;

    public async Task<FfmpegCapabilities> GetAsync(bool refresh, CancellationToken ct)
    {
        var path = locator.FfmpegPath;
        if (!refresh && _cached is { } hit && _cachedFor == path) return hit;

        await _gate.WaitAsync(ct);
        try
        {
            if (!refresh && _cached is { } again && _cachedFor == path) return again;
            var result = await DetectAsync(path, ct);
            _cached = result;
            _cachedFor = path;
            return result;
        }
        finally
        {
            _gate.Release();
        }
    }

    private async Task<FfmpegCapabilities> DetectAsync(string ffmpeg, CancellationToken ct)
    {
        ProcessResult versionRun, encodersRun;
        try
        {
            versionRun = await ProcessRunner.RunAsync(ffmpeg, ["-hide_banner", "-version"], ListTimeout, ct);
            encodersRun = await ProcessRunner.RunAsync(ffmpeg, ["-hide_banner", "-encoders"], ListTimeout, ct);
        }
        catch (Win32Exception ex)
        {
            logger.LogWarning("ffmpeg not runnable at '{Path}': {Message}", ffmpeg, ex.Message);
            return FfmpegCapabilities.Missing($"ffmpeg was not found or cannot be run ('{ffmpeg}'). Install ffmpeg or set its path in Clipper settings.");
        }
        if (versionRun.TimedOut || encodersRun.TimedOut || encodersRun.ExitCode != 0)
            return FfmpegCapabilities.Missing("ffmpeg did not respond correctly to '-encoders'.");

        var encoders = EncoderParser.ParseEncoders(encodersRun.Stdout);
        var version = EncoderParser.ParseVersion(versionRun.Stdout);

        var x264 = encoders.Contains(FfmpegArgs.X264)
            ? new CodecAvailability(true, FfmpegArgs.X264, null)
            : new CodecAvailability(false, null, "This ffmpeg build has no libx264 encoder.");
        var x265 = encoders.Contains(FfmpegArgs.X265)
            ? new CodecAvailability(true, FfmpegArgs.X265, null)
            : new CodecAvailability(false, null, "This ffmpeg build has no libx265 encoder.");
        var av1Encoder = EncoderParser.ChooseAv1(encoders);
        var av1 = av1Encoder is not null
            ? new CodecAvailability(true, av1Encoder, null)
            : new CodecAvailability(false, null, "This ffmpeg build has no AV1 encoder (libsvtav1 or libaom-av1).");

        var gpu = await DetectGpuAsync(ffmpeg, encoders, ct);
        return new FfmpegCapabilities(true, ffmpeg, version, x264, x265, gpu, av1, null);
    }

    private async Task<CodecAvailability> DetectGpuAsync(string ffmpeg, HashSet<string> encoders, CancellationToken ct)
    {
        var candidates = EncoderParser.GpuCandidates(encoders);
        if (candidates.Count == 0)
            return new(false, null, "This ffmpeg build has no hardware HEVC encoder (NVENC, QSV, AMF or VideoToolbox).");

        var failures = new List<string>();
        foreach (var encoder in candidates)
        {
            // A listed encoder only means it was compiled in; the hardware must actually work.
            var args = new List<string>
            {
                "-hide_banner", "-nostdin", "-loglevel", "error",
                "-f", "lavfi", "-i", "testsrc2=duration=1:size=640x360:rate=30",
                "-frames:v", "30",
            };
            args.AddRange(FfmpegArgs.EncoderArgs(encoder));
            args.AddRange(["-f", "null", "-"]);
            try
            {
                var run = await ProcessRunner.RunAsync(ffmpeg, args, ProbeTimeout, ct);
                if (!run.TimedOut && run.ExitCode == 0) return new(true, encoder, null);
                failures.Add(encoder);
                logger.LogInformation("GPU encoder {Encoder} listed but failed its test encode: {Err}", encoder, LastLine(run.Stderr));
            }
            catch (Win32Exception ex)
            {
                failures.Add(encoder);
                logger.LogInformation("GPU probe could not start: {Message}", ex.Message);
            }
        }
        return new(false, null, $"No working GPU found: {string.Join(", ", failures)} failed a test encode (missing driver or hardware).");
    }

    private static string LastLine(string text) =>
        text.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).LastOrDefault() ?? "";
}
