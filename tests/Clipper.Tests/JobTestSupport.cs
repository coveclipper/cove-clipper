using System.Globalization;
using Clipper.Ffmpeg;
using Clipper.Jobs;
using Clipper.Settings;
using Clipper.Sources;
using Clipper.Templates;
using Xunit;

namespace Clipper.Tests;

/// <summary>Builders and fakes shared by the job tests. No Cove types here: the test project cannot load Cove's assemblies.</summary>
internal static class JobTestSupport
{
    public static readonly CodecAvailability Yes = new(true, "enc", null);

    public static FfmpegCapabilities Caps(CodecAvailability? gpu = null) =>
        new(true, "ffmpeg", "6.1", Yes, Yes, gpu ?? new CodecAvailability(false, null, "No working GPU encoder."), Yes, null);

    public static VideoSourceInfo Source(string path, string? title = "The Big Trip", double duration = 100, bool exists = true, bool inArchive = false) =>
        new(7, 3, path, Path.GetFileName(path), title, "matroska", duration, 25, 1920, 1080, inArchive, exists);

    public static SubmitOptions Options(
        string folder, string template = ClipperSettings.DefaultTemplate, ClipMode mode = ClipMode.Reencode,
        VideoCodec codec = VideoCodec.X264, Resolution res = Resolution.P480, CollisionPolicy policy = CollisionPolicy.AddNumber,
        string nameBase = "source") =>
        new(mode, codec, res, folder, template, policy, nameBase);

    public static SubmitClip Clip(string name, double from, double to) => new(name, from, to);

    public static SubmitJobRequest Request(SubmitOptions options, params SubmitClip[] clips) => new(clips, options);

    /// <summary>A fresh empty folder under the system temp folder.</summary>
    public static string NewTempFolder()
    {
        var path = Path.Combine(Path.GetTempPath(), "clipper-job-tests-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(path);
        return path;
    }

    public static void DeleteQuietly(string path)
    {
        try { Directory.Delete(path, true); } catch (IOException) { } catch (UnauthorizedAccessException) { }
    }

    public static JobPlan PlanOrThrow(JobPlanner planner, SubmitJobRequest request, VideoSourceInfo source, string jobId = "abcd1234", DateTime? now = null)
    {
        var result = planner.Plan(jobId, source, request, Caps(), "ffmpeg", now ?? new DateTime(2026, 12, 7, 9, 5, 3));
        Assert.True(result.Plan is not null, "planning failed: " + string.Join(" | ", result.Errors));
        return result.Plan!;
    }
}

/// <summary>In-memory key-value storage (stands in for Cove's extension store).</summary>
internal sealed class MemoryStorage : ISettingsStorage
{
    public Dictionary<string, string> Data { get; } = new();
    public Task<string?> GetAsync(string key, CancellationToken ct = default) => Task.FromResult(Data.TryGetValue(key, out var v) ? v : null);
    public Task SetAsync(string key, string value, CancellationToken ct = default) { Data[key] = value; return Task.CompletedTask; }
}

/// <summary>An encoder whose behavior a test provides. Receives (call number from 1, destination path, token, progress callback).</summary>
internal sealed class FakeEncoder(Func<int, string, CancellationToken, Action<double>, Task<EncodeResult>>? handler = null) : IClipEncoder
{
    private readonly object _gate = new();
    private readonly List<IReadOnlyList<string>> _calls = new();

    public IReadOnlyList<IReadOnlyList<string>> Calls { get { lock (_gate) return _calls.ToList(); } }

    public static async Task<EncodeResult> WriteFile(string destination, CancellationToken ct)
    {
        await File.WriteAllBytesAsync(destination, new byte[] { 1, 2, 3 }, ct);
        return new EncodeResult(0, "", false);
    }

    public Task<EncodeResult> EncodeAsync(
        string ffmpegPath, IReadOnlyList<string> args, double clipSeconds, Action<double> onProgress, CancellationToken ct)
    {
        int n;
        lock (_gate) { _calls.Add(args); n = _calls.Count; }
        var destination = args[args.Count - 1]; // FfmpegArgs.Build always puts the output last
        if (handler is not null) return handler(n, destination, ct, onProgress);
        onProgress(0.5);
        return WriteFile(destination, ct);
    }
}

internal sealed class RecordingSink : IJobSink
{
    private readonly object _gate = new();
    private readonly List<string> _events = new();

    public IReadOnlyList<string> Events { get { lock (_gate) return _events.ToList(); } }

    private void Add(string e) { lock (_gate) _events.Add(e); }

    public void ClipStarted(PlannedClip clip, int total) => Add($"start {clip.Index}/{total}");
    public void Progress(double overall, string? message) => Add("progress " + overall.ToString("0.00", CultureInfo.InvariantCulture));
    public void ClipFinished(PlannedClip clip, ClipState state, string? message) => Add($"finish {clip.Index} {state}");
}
