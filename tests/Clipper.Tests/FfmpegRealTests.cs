using System.Diagnostics;
using Clipper.Ffmpeg;
using Clipper.Jobs;
using Clipper.Templates;
using Xunit;
using static Clipper.Tests.JobTestSupport;

namespace Clipper.Tests;

/// <summary>Skips the test (instead of failing) when no <c>ffmpeg</c> is on the PATH.</summary>
public sealed class FfmpegFactAttribute : FactAttribute
{
    private static readonly Lazy<bool> Available = new(Probe);

    public FfmpegFactAttribute()
    {
        if (!Available.Value) Skip = "ffmpeg is not installed (not on PATH), so this test was skipped.";
    }

    internal static bool Probe()
    {
        try
        {
            var psi = new ProcessStartInfo("ffmpeg") { RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false, CreateNoWindow = true };
            psi.ArgumentList.Add("-version");
            using var p = Process.Start(psi);
            if (p is null) return false;
            p.StandardOutput.ReadToEnd();
            p.StandardError.ReadToEnd();
            return p.WaitForExit(15000) && p.ExitCode == 0;
        }
        catch (Exception e) when (e is System.ComponentModel.Win32Exception or InvalidOperationException or IOException)
        {
            return false;
        }
    }
}

/// <summary>End-to-end job runs with the real ffmpeg: these prove the progress parsing, the partial-file rename and cancel cleanup.</summary>
public sealed class FfmpegRealTests : IDisposable
{
    private readonly string _root = NewTempFolder();
    private static readonly DateTimeOffset Now = new(2026, 12, 7, 8, 0, 0, TimeSpan.Zero);

    public void Dispose() => DeleteQuietly(_root);

    private string MakeSource(int seconds, string size)
    {
        var path = Path.Combine(_root, "Source Video.mp4");
        var psi = new ProcessStartInfo("ffmpeg") { RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false, CreateNoWindow = true };
        foreach (var a in new[]
        {
            "-y", "-v", "error", "-f", "lavfi", "-i", $"testsrc2=duration={seconds}:size={size}:rate=25",
            "-c:v", "libx264", "-preset", "ultrafast", "-g", "25", "-pix_fmt", "yuv420p", path,
        }) psi.ArgumentList.Add(a);
        using var p = Process.Start(psi)!;
        p.StandardOutput.ReadToEnd();
        var err = p.StandardError.ReadToEnd();
        p.WaitForExit();
        Assert.True(p.ExitCode == 0 && File.Exists(path), "could not create the test video: " + err);
        return path;
    }

    private static string[] Partials(string folder) =>
        Directory.GetFiles(folder, "*.partial*", SearchOption.AllDirectories);

    [FfmpegFact]
    public async Task Two_lossless_clips_with_a_subfolder_template_land_with_the_right_names_and_no_partials()
    {
        var source = MakeSource(8, "160x120");
        var output = Path.Combine(_root, "out");
        var plan = PlanOrThrow(
            new JobPlanner(),
            Request(Options(output, "Clips/{{nn}} {{clip}}", ClipMode.Lossless), Clip("Intro", 0, 3), Clip("Finale", 4, 7)),
            Source(source, duration: 8));
        var registry = new JobRegistry(new MemoryStorage());
        var job = registry.Create(plan, "user:1", Now);
        var sink = new RecordingSink();

        await new JobRunner(new FfmpegEncoder(), registry).RunAsync(job, plan, sink, CancellationToken.None);

        var view = job.Snapshot();
        Assert.True(view.State == JobState.Completed, "job ended as " + view.State + ": " + view.Error + " " + string.Join(" | ", view.Clips.Select(c => c.Error)));
        Assert.All(view.Clips, c => Assert.Equal(ClipState.Done, c.State));
        Assert.Equal(Path.Combine(output, "Clips", "01 Intro.mp4"), view.Clips[0].OutputPath);
        Assert.Equal(Path.Combine(output, "Clips", "02 Finale.mp4"), view.Clips[1].OutputPath);
        Assert.All(view.Clips, c => Assert.True(new FileInfo(c.OutputPath!).Length > 0));
        Assert.Empty(Partials(output));
        Assert.Equal(2, Directory.GetFiles(output, "*", SearchOption.AllDirectories).Length);
        Assert.Equal("start 1/2", sink.Events.First(e => e.StartsWith("start")));
        Assert.Contains("finish 2 Done", sink.Events);
    }

    [FfmpegFact]
    public async Task Progress_moves_while_a_clip_is_re_encoded()
    {
        var source = MakeSource(30, "640x360");
        var output = Path.Combine(_root, "out");
        var plan = PlanOrThrow(
            new JobPlanner(),
            Request(Options(output, "{{nn}}"), Clip("", 0, 20)),
            Source(source, duration: 30));
        var registry = new JobRegistry(new MemoryStorage());
        var job = registry.Create(plan, null, Now);
        var sink = new RecordingSink();

        await new JobRunner(new FfmpegEncoder(), registry).RunAsync(job, plan, sink, CancellationToken.None);

        Assert.Equal(JobState.Completed, job.State);
        var values = sink.Events.Where(e => e.StartsWith("progress ")).Select(e => double.Parse(e.Substring(9), System.Globalization.CultureInfo.InvariantCulture)).ToList();
        Assert.NotEmpty(values);
        Assert.Equal(values.OrderBy(v => v), values); // never goes backwards
        Assert.Equal(1.0, values[^1], 2);
        Assert.True(File.Exists(Path.Combine(output, "01.mp4")));
        Assert.Empty(Partials(output));
    }

    [FfmpegFact]
    public async Task Cancel_in_the_middle_of_a_job_leaves_no_partial_files_and_keeps_nothing_unfinished()
    {
        var source = MakeSource(120, "1280x720");
        var output = Path.Combine(_root, "out");
        var plan = PlanOrThrow(
            new JobPlanner(),
            Request(Options(output, "Sub/{{nn}}", ClipMode.Reencode, VideoCodec.X264, Resolution.P720), Clip("", 0, 110), Clip("", 0, 110)),
            Source(source, duration: 120));
        var registry = new JobRegistry(new MemoryStorage());
        var job = registry.Create(plan, null, Now);
        using var cts = new CancellationTokenSource();
        var sink = new CancelingSink(cts);

        await Assert.ThrowsAnyAsync<OperationCanceledException>(
            () => new JobRunner(new FfmpegEncoder(), registry).RunAsync(job, plan, sink, cts.Token));

        var view = job.Snapshot();
        Assert.Equal(JobState.Canceled, view.State);
        Assert.All(view.Clips, c => Assert.Equal(ClipState.Canceled, c.State));
        Assert.Empty(Partials(output));
        Assert.Empty(Directory.Exists(output) ? Directory.GetFiles(output, "*", SearchOption.AllDirectories) : Array.Empty<string>());
    }

    /// <summary>Cancels on the first progress report that comes from ffmpeg itself (the one after the clip started).</summary>
    private sealed class CancelingSink(CancellationTokenSource cts) : IJobSink
    {
        private int _reports;
        public void ClipStarted(PlannedClip clip, int total) { }
        public void Progress(double overall, string? message)
        {
            if (Interlocked.Increment(ref _reports) >= 2) cts.Cancel();
        }
        public void ClipFinished(PlannedClip clip, ClipState state, string? message) { }
    }
}
