using System.ComponentModel;
using Clipper.Ffmpeg;
using Clipper.Segments;

namespace Clipper.Jobs;

/// <summary>Receives what happens during a run so it can be mirrored elsewhere (Cove's job entry). All members may be called from any thread.</summary>
public interface IJobSink
{
    void ClipStarted(PlannedClip clip, int total);
    void Progress(double overall, string? message);
    void ClipFinished(PlannedClip clip, ClipState state, string? message);
}

public sealed class NullJobSink : IJobSink
{
    public static readonly NullJobSink Instance = new();
    public void ClipStarted(PlannedClip clip, int total) { }
    public void Progress(double overall, string? message) { }
    public void ClipFinished(PlannedClip clip, ClipState state, string? message) { }
}

/// <summary>
/// Runs a validated <see cref="JobPlan"/>: clips one after another, each written to <c>name.partial.ext</c> and renamed to its final
/// name only when ffmpeg succeeded. A failing clip does not stop the others. Cancel (the token) stops ffmpeg, removes the partial
/// file, marks the remaining clips canceled and keeps the clips that already finished.
/// </summary>
public sealed class JobRunner(IClipEncoder encoder, JobRegistry registry, Func<DateTimeOffset>? clock = null, Func<string, bool>? fileExists = null)
{
    private readonly Func<string, bool> _fileExists = fileExists ?? File.Exists;

    private readonly Func<DateTimeOffset> _now = clock ?? (() => DateTimeOffset.Now);

    /// <summary>
    /// Runs the plan. The job's final state is on <paramref name="job"/>. When <paramref name="segments"/> is given, each clip that
    /// was exported successfully also gets a tag segment with the same In/Out on the video's timeline; a failure there is only a
    /// job warning and never fails the clip.
    /// </summary>
    /// <exception cref="OperationCanceledException">The job was canceled (state is already <see cref="JobState.Canceled"/>).</exception>
    public async Task RunAsync(JobRecord job, JobPlan plan, IJobSink? sink, CancellationToken ct, IClipSegmentWriter? segments = null)
    {
        sink ??= NullJobSink.Instance;
        job.Start(_now());
        if (job.State != JobState.Running) return; // canceled while it was still queued
        var run = new RunState();
        try
        {
            foreach (var clip in plan.Clips)
            {
                ct.ThrowIfCancellationRequested();

                if (clip.Skipped)
                {
                    const string why = "A file with this name already exists.";
                    job.ClipFinished(clip.Index, ClipState.Skipped, why);
                    sink.ClipFinished(clip, ClipState.Skipped, why);
                    sink.Progress(job.OverallProgress, null);
                    continue;
                }

                job.ClipStarted(clip.Index);
                sink.ClipStarted(clip, plan.Clips.Count);
                sink.Progress(job.OverallProgress, Label(clip, plan.Clips.Count));

                var (state, error) = await RunClipAsync(job, plan, clip, sink, run, ct);
                if (state == ClipState.Done && segments is not null)
                    await WriteSegmentAsync(job, plan, clip, segments, ct);
                job.ClipFinished(clip.Index, state, error);
                sink.ClipFinished(clip, state, error);
                sink.Progress(job.OverallProgress, Label(clip, plan.Clips.Count));
            }
            job.Complete(_now());
        }
        catch (OperationCanceledException)
        {
            job.Cancel(_now());
            await registry.PersistFinishedAsync(CancellationToken.None);
            throw;
        }
        catch (Exception e)
        {
            job.Fail(_now(), "Unexpected error: " + e.Message);
            await registry.PersistFinishedAsync(CancellationToken.None);
            throw;
        }
        await registry.PersistFinishedAsync(CancellationToken.None);
    }

    private async Task<(ClipState State, string? Error)> RunClipAsync(
        JobRecord job, JobPlan plan, PlannedClip clip, IJobSink sink, RunState run, CancellationToken ct)
    {
        var destination = clip.Destination!;
        var partial = JobPlanner.PartialPath(destination);
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(destination)!);
            TryDelete(partial);

            var gpu = plan.Options.Mode == ClipMode.Reencode && plan.Options.Codec == VideoCodec.X265Gpu && !run.GpuFailed;
            var options = plan.Options.Mode == ClipMode.Reencode && plan.Options.Codec == VideoCodec.X265Gpu && run.GpuFailed
                ? plan.Options with { Codec = VideoCodec.X265 }
                : plan.Options;
            var result = await EncodeOnceAsync(job, plan, clip, sink, partial, options, ct);

            if (result.ExitCode != 0 && !result.TimedOut && gpu && _fileExists(plan.SourcePath)
                && FailureExplainer.Classify(result.ErrorTail, usedGpuEncoder: true) == FailureKind.GpuEncoder)
            {
                // The hardware encoder failed (driver, busy device, unsupported input). Try this clip once with the CPU encoder
                // and keep using it for the rest of the job, so the user still gets every clip.
                TryDelete(partial);
                run.GpuFailed = true;
                var firstError = LastLine(result.ErrorTail);
                result = await EncodeOnceAsync(job, plan, clip, sink, partial, plan.Options with { Codec = VideoCodec.X265 }, ct);
                if (result.ExitCode == 0)
                    job.AddWarning($"The GPU encoder failed ({firstError}), so CPU x265 was used for clip {clip.Index} onwards.");
            }

            if (result.TimedOut)
            {
                TryDelete(partial);
                return (ClipState.Failed, "ffmpeg took too long and was stopped.");
            }
            if (result.ExitCode != 0)
            {
                TryDelete(partial);
                if (!_fileExists(plan.SourcePath))
                    return (ClipState.Failed, $"The source file is missing or was moved: {plan.SourcePath}");
                return (ClipState.Failed, Describe(result, usedGpuEncoder: gpu && !run.GpuFailed));
            }
            var written = new FileInfo(partial);
            if (!written.Exists || written.Length == 0)
            {
                TryDelete(partial);
                return (ClipState.Failed, "ffmpeg finished but did not write a file.");
            }

            File.Move(partial, destination, overwrite: clip.Overwrites);
            return (ClipState.Done, null);
        }
        catch (OperationCanceledException)
        {
            TryDelete(partial);
            throw;
        }
        catch (Win32Exception e)
        {
            TryDelete(partial);
            return (ClipState.Failed, "ffmpeg could not be started: " + e.Message);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or ArgumentException or InvalidOperationException or NotSupportedException)
        {
            TryDelete(partial);
            return (ClipState.Failed, "Could not write the clip: " + e.Message);
        }
    }

    private sealed class RunState { public bool GpuFailed; }

    private static async Task WriteSegmentAsync(JobRecord job, JobPlan plan, PlannedClip clip, IClipSegmentWriter segments, CancellationToken ct)
    {
        try
        {
            await segments.WriteAsync(plan.VideoId, ClipSegments.For(new PlannedClipTimes(clip.InSec, clip.OutSec), clip.SegmentTitle), ct);
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
            throw;
        }
        catch (Exception e)
        {
            job.AddWarning($"Clip {clip.Index} was exported, but its Cove segment could not be created: {e.Message}");
        }
    }

    private async Task<EncodeResult> EncodeOnceAsync(
        JobRecord job, JobPlan plan, PlannedClip clip, IJobSink sink, string partial, ExportOptions options, CancellationToken ct)
    {
        var args = FfmpegArgs.Build(plan.SourcePath, partial, new ClipRange(clip.InSec, clip.OutSec), options, plan.Encoders);
        return await encoder.EncodeAsync(
            plan.FfmpegPath, args, clip.OutSec - clip.InSec,
            fraction =>
            {
                job.ClipProgress(clip.Index, fraction);
                sink.Progress(job.OverallProgress, Label(clip, plan.Clips.Count));
            },
            ct);
    }

    private static string LastLine(string tail)
    {
        var line = tail.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).LastOrDefault() ?? "no details";
        return line.Length > 120 ? line.Substring(0, 120) : line;
    }

    private static string Label(PlannedClip clip, int total) =>
        $"Clip {clip.Index} of {total}" + (clip.Name.Length > 0 ? $": {clip.Name}" : "");

    private static string Describe(EncodeResult result, bool usedGpuEncoder)
    {
        var tail = result.ErrorTail.Trim();
        if (tail.Length > 600) tail = tail.Substring(tail.Length - 600);
        var friendly = FailureExplainer.Explain(FailureExplainer.Classify(tail, usedGpuEncoder));
        var head = friendly is null ? $"ffmpeg failed (exit code {result.ExitCode})." : $"{friendly} (ffmpeg exit code {result.ExitCode}.)";
        return head + (tail.Length > 0 ? " " + tail : "");
    }

    private static void TryDelete(string path)
    {
        try { File.Delete(path); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            // A leftover partial file is harmless: the next run deletes it first.
        }
    }
}
