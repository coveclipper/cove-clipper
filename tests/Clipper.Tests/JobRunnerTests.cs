using System.ComponentModel;
using Clipper.Ffmpeg;
using Clipper.Jobs;
using Clipper.Templates;
using Xunit;
using static Clipper.Tests.JobTestSupport;

namespace Clipper.Tests;

/// <summary>Runs real plans against real temp folders with a fake encoder, so file handling (partial files, renames, cleanup) is exercised for real.</summary>
public sealed class JobRunnerTests : IDisposable
{
    private readonly string _out = NewTempFolder();
    private readonly string _src = Path.Combine(Path.GetTempPath(), "media", "Films", "Holiday Trip.mkv");
    private readonly MemoryStorage _storage = new();

    public void Dispose() => DeleteQuietly(_out);

    private JobPlan Plan(string template, CollisionPolicy policy = CollisionPolicy.AddNumber, params SubmitClip[] clips) =>
        PlanOrThrow(new JobPlanner(), Request(Options(_out, template, policy: policy), clips), Source(_src));

    private JobPlan Plan(string template, params SubmitClip[] clips) => Plan(template, CollisionPolicy.AddNumber, clips);

    private (JobRunner Runner, JobRegistry Registry, JobRecord Job) Setup(JobPlan plan, IClipEncoder encoder, bool sourceExists = true)
    {
        var registry = new JobRegistry(_storage);
        var runner = new JobRunner(encoder, registry, () => new DateTimeOffset(2026, 12, 7, 9, 0, 0, TimeSpan.Zero), _ => sourceExists);
        return (runner, registry, registry.Create(plan, "user:1", new DateTimeOffset(2026, 12, 7, 8, 0, 0, TimeSpan.Zero)));
    }

    private static string[] Files(string folder) =>
        Directory.GetFiles(folder, "*", SearchOption.AllDirectories).Select(f => Path.GetRelativePath(folder, f).Replace('\\', '/')).OrderBy(f => f, StringComparer.Ordinal).ToArray();

    [Fact]
    public async Task Runs_every_clip_in_order_and_renames_the_partial_files()
    {
        var plan = Plan("{{name}}/{{clip}}_{{nn}}", Clip("Intro", 1, 2), Clip("Outro", 3, 5));
        var fake = new FakeEncoder();
        var (runner, _, job) = Setup(plan, fake);
        var sink = new RecordingSink();

        await runner.RunAsync(job, plan, sink, CancellationToken.None);

        Assert.Equal(new[] { "Holiday Trip/Intro_01.mp4", "Holiday Trip/Outro_02.mp4" }, Files(_out));
        var view = job.Snapshot();
        Assert.Equal(JobState.Completed, view.State);
        Assert.Equal(1.0, view.Progress);
        Assert.Null(view.Error);
        Assert.All(view.Clips, c => Assert.Equal(ClipState.Done, c.State));
        Assert.NotNull(view.StartedAt);
        Assert.NotNull(view.FinishedAt);
        Assert.Equal(2, fake.Calls.Count);
        // ffmpeg is asked to write the .partial name, never the final one.
        Assert.EndsWith("Intro_01.partial.mp4", fake.Calls[0][fake.Calls[0].Count - 1]);
        var events = sink.Events;
        Assert.Equal(new[] { "start 1/2", "finish 1 Done", "start 2/2", "finish 2 Done" }, events.Where(e => !e.StartsWith("progress", StringComparison.Ordinal)));
        Assert.Equal("progress 1.00", events[events.Count - 1]);
        Assert.Contains("progress 0.25", events); // 0.5 of the first of two clips
    }

    [Fact]
    public async Task A_failing_clip_does_not_stop_the_others_and_leaves_no_file_behind()
    {
        var plan = Plan("{{nn}}", Clip("", 1, 2), Clip("", 3, 4), Clip("", 5, 6));
        var fake = new FakeEncoder(async (n, dest, ct, progress) =>
        {
            if (n == 2)
            {
                await File.WriteAllBytesAsync(dest, new byte[] { 9 }, ct); // ffmpeg wrote something before failing
                return new EncodeResult(1, "Error opening output: disk full", false);
            }
            return await FakeEncoder.WriteFile(dest, ct);
        });
        var (runner, _, job) = Setup(plan, fake);

        await runner.RunAsync(job, plan, null, CancellationToken.None);

        Assert.Equal(new[] { "01.mp4", "03.mp4" }, Files(_out));
        var view = job.Snapshot();
        Assert.Equal(JobState.Failed, view.State);
        Assert.Equal(new[] { ClipState.Done, ClipState.Failed, ClipState.Done }, view.Clips.Select(c => c.State));
        Assert.Contains("1 of 3 clips failed", view.Error);
        Assert.Contains("disk full", view.Error);
        Assert.Contains("exit code 1", view.Clips[1].Error);
    }

    [Fact]
    public async Task Exit_zero_without_a_file_is_a_failure()
    {
        var plan = Plan("{{nn}}", Clip("", 1, 2));
        var (runner, _, job) = Setup(plan, new FakeEncoder((n, dest, ct, p) => Task.FromResult(new EncodeResult(0, "", false))));
        await runner.RunAsync(job, plan, null, CancellationToken.None);
        Assert.Equal(JobState.Failed, job.State);
        Assert.Contains("did not write a file", job.Snapshot().Clips[0].Error);
    }

    [Fact]
    public async Task An_empty_output_file_is_a_failure_and_is_removed()
    {
        var plan = Plan("{{nn}}", Clip("", 1, 2));
        var (runner, _, job) = Setup(plan, new FakeEncoder(async (n, dest, ct, p) =>
        {
            await File.WriteAllBytesAsync(dest, Array.Empty<byte>(), ct);
            return new EncodeResult(0, "", false);
        }));
        await runner.RunAsync(job, plan, null, CancellationToken.None);
        Assert.Equal(JobState.Failed, job.State);
        Assert.Empty(Files(_out));
    }

    [Fact]
    public async Task A_timed_out_clip_fails()
    {
        var plan = Plan("{{nn}}", Clip("", 1, 2));
        var (runner, _, job) = Setup(plan, new FakeEncoder((n, dest, ct, p) => Task.FromResult(new EncodeResult(-1, "", true))));
        await runner.RunAsync(job, plan, null, CancellationToken.None);
        Assert.Contains("took too long", job.Snapshot().Clips[0].Error);
    }

    [Fact]
    public async Task Cancel_during_a_clip_removes_its_partial_keeps_finished_clips_and_cancels_the_rest()
    {
        var plan = Plan("{{nn}}", Clip("", 1, 2), Clip("", 3, 4), Clip("", 5, 6));
        using var cts = new CancellationTokenSource();
        var fake = new FakeEncoder(async (n, dest, ct, progress) =>
        {
            if (n < 2) return await FakeEncoder.WriteFile(dest, ct);
            await File.WriteAllBytesAsync(dest, new byte[] { 1 }, ct); // the partial exists while ffmpeg runs
            progress(0.4);
            cts.Cancel();
            await Task.Delay(Timeout.Infinite, ct); // like FfmpegEncoder: throws once canceled
            return new EncodeResult(0, "", false);
        });
        var (runner, _, job) = Setup(plan, fake);

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => runner.RunAsync(job, plan, null, cts.Token));

        Assert.Equal(new[] { "01.mp4" }, Files(_out)); // no .partial left, finished clip kept
        var view = job.Snapshot();
        Assert.Equal(JobState.Canceled, view.State);
        Assert.Equal(new[] { ClipState.Done, ClipState.Canceled, ClipState.Canceled }, view.Clips.Select(c => c.State));
        Assert.Equal(2, fake.Calls.Count); // the third clip was never started
        Assert.NotNull(view.FinishedAt);
    }

    [Fact]
    public async Task Cancel_before_the_first_clip_writes_nothing()
    {
        var plan = Plan("{{nn}}", Clip("", 1, 2), Clip("", 3, 4));
        var fake = new FakeEncoder();
        var (runner, _, job) = Setup(plan, fake);
        using var cts = new CancellationTokenSource();
        cts.Cancel();

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => runner.RunAsync(job, plan, null, cts.Token));

        Assert.Empty(fake.Calls);
        Assert.Empty(Files(_out));
        Assert.Equal(JobState.Canceled, job.State);
        Assert.All(job.Snapshot().Clips, c => Assert.Equal(ClipState.Canceled, c.State));
    }

    [Fact]
    public async Task A_job_canceled_while_queued_never_runs()
    {
        var plan = Plan("{{nn}}", Clip("", 1, 2));
        var fake = new FakeEncoder();
        var (runner, _, job) = Setup(plan, fake);
        Assert.True(job.Cancel(DateTimeOffset.Now));

        await runner.RunAsync(job, plan, null, CancellationToken.None);

        Assert.Empty(fake.Calls);
        Assert.Equal(JobState.Canceled, job.State);
    }

    [Fact]
    public async Task Skipped_clips_are_not_encoded()
    {
        File.WriteAllText(Path.Combine(_out, "01.mp4"), "existing");
        var plan = Plan("{{nn}}", CollisionPolicy.Skip, Clip("", 1, 2), Clip("", 3, 4));
        Assert.True(plan.Clips[0].Skipped);
        var fake = new FakeEncoder();
        var (runner, _, job) = Setup(plan, fake);

        await runner.RunAsync(job, plan, null, CancellationToken.None);

        Assert.Single(fake.Calls);
        Assert.Equal(new[] { ClipState.Skipped, ClipState.Done }, job.Snapshot().Clips.Select(c => c.State));
        Assert.Equal(JobState.Completed, job.State);
        Assert.Equal("existing", File.ReadAllText(Path.Combine(_out, "01.mp4")));
    }

    [Fact]
    public async Task Overwrite_replaces_an_existing_file()
    {
        File.WriteAllText(Path.Combine(_out, "01.mp4"), "old");
        var plan = Plan("{{nn}}", CollisionPolicy.Overwrite, Clip("", 1, 2));
        var (runner, _, job) = Setup(plan, new FakeEncoder());
        await runner.RunAsync(job, plan, null, CancellationToken.None);
        Assert.Equal(new byte[] { 1, 2, 3 }, File.ReadAllBytes(Path.Combine(_out, "01.mp4")));
        Assert.Equal(new[] { "01.mp4" }, Files(_out));
    }

    [Fact]
    public async Task A_file_that_appears_during_the_run_is_never_overwritten_without_the_overwrite_policy()
    {
        var plan = Plan("{{nn}}", Clip("", 1, 2));
        var (runner, _, job) = Setup(plan, new FakeEncoder(async (n, dest, ct, p) =>
        {
            File.WriteAllText(Path.Combine(_out, "01.mp4"), "someone else's file");
            return await FakeEncoder.WriteFile(dest, ct);
        }));
        await runner.RunAsync(job, plan, null, CancellationToken.None);
        Assert.Equal(JobState.Failed, job.State);
        Assert.Equal(new[] { "01.mp4" }, Files(_out));
        Assert.Equal("someone else's file", File.ReadAllText(Path.Combine(_out, "01.mp4")));
    }

    [Fact]
    public async Task Ffmpeg_that_cannot_be_started_is_reported_on_the_clip()
    {
        var plan = Plan("{{nn}}", Clip("", 1, 2));
        var (runner, _, job) = Setup(plan, new FakeEncoder((n, d, ct, p) => throw new Win32Exception("No such file")));
        await runner.RunAsync(job, plan, null, CancellationToken.None);
        Assert.Contains("could not be started", job.Snapshot().Clips[0].Error);
    }

    [Fact]
    public async Task An_unexpected_error_fails_the_job_instead_of_leaving_it_running()
    {
        var plan = Plan("{{nn}}", Clip("", 1, 2));
        var (runner, _, job) = Setup(plan, new FakeEncoder((n, d, ct, p) => throw new FormatException("bug")));
        await Assert.ThrowsAsync<FormatException>(() => runner.RunAsync(job, plan, null, CancellationToken.None));
        Assert.Equal(JobState.Failed, job.State);
        Assert.Contains("Unexpected error: bug", job.Snapshot().Error);
    }

    [Fact]
    public async Task A_stale_partial_file_from_an_earlier_run_is_replaced()
    {
        var plan = Plan("{{nn}}", Clip("", 1, 2));
        File.WriteAllText(JobPlanner.PartialPath(plan.Clips[0].Destination!), "stale");
        var (runner, _, job) = Setup(plan, new FakeEncoder());
        await runner.RunAsync(job, plan, null, CancellationToken.None);
        Assert.Equal(new[] { "01.mp4" }, Files(_out));
        Assert.Equal(new byte[] { 1, 2, 3 }, File.ReadAllBytes(plan.Clips[0].Destination!));
    }

    [Fact]
    public async Task Progress_reaches_the_record_and_the_sink_but_never_shows_complete_before_the_clip_is_done()
    {
        var plan = Plan("{{nn}}", Clip("", 1, 2), Clip("", 3, 4));
        var seen = new List<double>();
        JobRecord? job = null;
        var (runner, _, j) = Setup(plan, new FakeEncoder(async (n, dest, ct, progress) =>
        {
            progress(0.5);
            seen.Add(job!.OverallProgress);
            progress(2.0); // out-of-range values are clamped
            seen.Add(job.OverallProgress);
            return await FakeEncoder.WriteFile(dest, ct);
        }));
        job = j;
        await runner.RunAsync(job, plan, null, CancellationToken.None);
        Assert.Equal(new[] { 0.25, 0.495, 0.75, 0.995 }, seen.Select(x => Math.Round(x, 3)).ToArray());
        Assert.Equal(1.0, job.OverallProgress);
    }

    [Fact]
    public async Task Finished_jobs_are_written_to_the_history_store()
    {
        var plan = Plan("{{nn}}", Clip("", 1, 2));
        var (runner, _, job) = Setup(plan, new FakeEncoder());
        await runner.RunAsync(job, plan, null, CancellationToken.None);
        Assert.Contains(job.Id, _storage.Data[JobRegistry.StoreKey]);
        Assert.Contains("\"state\":\"completed\"", _storage.Data[JobRegistry.StoreKey]);
    }

    [Fact]
    public async Task Lossless_and_reencode_pass_the_expected_ffmpeg_arguments()
    {
        var plan = PlanOrThrow(new JobPlanner(), Request(Options(_out, "{{nn}}", ClipMode.Lossless), Clip("", 1, 3)), Source(_src));
        var fake = new FakeEncoder();
        var (runner, _, job) = Setup(plan, fake);
        await runner.RunAsync(job, plan, null, CancellationToken.None);
        var args = fake.Calls[0];
        Assert.Contains("copy", args);
        Assert.Equal(_src, args[args.ToList().IndexOf("-i") + 1]);
        Assert.Equal("1", args[args.ToList().IndexOf("-ss") + 1]);
        Assert.Equal("2", args[args.ToList().IndexOf("-t") + 1]);
        Assert.EndsWith("01.partial.mkv", args[args.Count - 1]);
    }

    private JobPlan GpuPlan(params SubmitClip[] clips)
    {
        var r = new JobPlanner().Plan("abcd1234", Source(_src), Request(Options(_out, "{{nn}}", codec: VideoCodec.X265Gpu), clips), Caps(new CodecAvailability(true, "hevc_nvenc", null)), "ffmpeg",
            new DateTime(2026, 12, 7, 9, 5, 3));
        Assert.True(r.Plan is not null, string.Join(" | ", r.Errors));
        return r.Plan!;
    }

    [Fact]
    public async Task A_failing_gpu_encoder_falls_back_to_cpu_x265_for_that_clip_and_the_rest()
    {
        var plan = GpuPlan(Clip("", 1, 2), Clip("", 3, 4));
        var fake = new FakeEncoder((n, dest, ct, progress) =>
            n == 1 ? Task.FromResult(new EncodeResult(1, "OpenEncodeSessionEx failed: no capable devices found", false)) : FakeEncoder.WriteFile(dest, ct));
        var (runner, _, job) = Setup(plan, fake);
        await runner.RunAsync(job, plan, null, CancellationToken.None);

        var view = job.Snapshot();
        Assert.Equal(JobState.Completed, view.State);
        Assert.All(view.Clips, c => Assert.Equal(ClipState.Done, c.State));
        Assert.Equal(3, fake.Calls.Count); // clip 1: GPU then CPU; clip 2: CPU straight away
        Assert.Contains("hevc_nvenc", fake.Calls[0]);
        Assert.Contains("libx265", fake.Calls[1]);
        Assert.Contains("libx265", fake.Calls[2]);
        Assert.Contains(view.Warnings, w => w.Contains("GPU encoder failed", StringComparison.Ordinal) && w.Contains("CPU x265", StringComparison.Ordinal));
        Assert.Equal(new[] { "01.mp4", "02.mp4" }, Files(_out));
    }

    [Fact]
    public async Task A_gpu_failure_that_the_cpu_also_hits_reports_the_cpu_error()
    {
        var plan = GpuPlan(Clip("", 1, 2));
        var fake = new FakeEncoder((n, dest, ct, progress) => Task.FromResult(new EncodeResult(1, n == 1 ? "nvenc busy" : "Invalid data found when processing input", false)));
        var (runner, _, job) = Setup(plan, fake);
        await runner.RunAsync(job, plan, null, CancellationToken.None);
        var view = job.Snapshot();
        Assert.Equal(JobState.Failed, view.State);
        Assert.Contains("Invalid data found", view.Clips[0].Error);
        Assert.Empty(view.Warnings);
        Assert.Empty(Files(_out));
    }

    [Fact]
    public async Task A_disk_full_failure_is_not_retried_and_says_what_to_do()
    {
        var plan = GpuPlan(Clip("", 1, 2));
        var fake = new FakeEncoder((n, dest, ct, progress) => Task.FromResult(new EncodeResult(1, "av_write_frame(): No space left on device", false)));
        var (runner, _, job) = Setup(plan, fake);
        await runner.RunAsync(job, plan, null, CancellationToken.None);
        Assert.Single(fake.Calls);
        var error = job.Snapshot().Clips[0].Error!;
        Assert.Contains("drive is full", error);
        Assert.Contains("No space left on device", error);
    }

    [Fact]
    public async Task A_source_that_vanished_after_submitting_gets_a_clear_message()
    {
        var plan = Plan("{{nn}}", Clip("", 1, 2));
        var fake = new FakeEncoder((n, dest, ct, progress) => Task.FromResult(new EncodeResult(1, "x.mkv: No such file or directory", false)));
        var (runner, _, job) = Setup(plan, fake, sourceExists: false);
        await runner.RunAsync(job, plan, null, CancellationToken.None);
        Assert.Contains("source file is missing or was moved", job.Snapshot().Clips[0].Error);
    }

    [Fact]
    public async Task A_cpu_codec_failure_is_never_retried()
    {
        var plan = Plan("{{nn}}", Clip("", 1, 2));
        var fake = new FakeEncoder((n, dest, ct, progress) => Task.FromResult(new EncodeResult(1, "weird", false)));
        var (runner, _, job) = Setup(plan, fake);
        await runner.RunAsync(job, plan, null, CancellationToken.None);
        Assert.Single(fake.Calls);
        Assert.StartsWith("ffmpeg failed (exit code 1).", job.Snapshot().Clips[0].Error);
    }
}

public sealed class FailureExplainerTests
{
    [Theory]
    [InlineData("No space left on device", false, FailureKind.DiskFull)]
    [InlineData("Error writing: Disk full", false, FailureKind.DiskFull)]
    [InlineData("out.mp4: Permission denied", false, FailureKind.PermissionDenied)]
    [InlineData("out.mp4: Read-only file system", false, FailureKind.PermissionDenied)]
    [InlineData("File name too long", false, FailureKind.PathTooLong)]
    [InlineData("Unknown encoder 'libx265'", false, FailureKind.EncoderMissing)]
    [InlineData("Unknown encoder 'hevc_nvenc'", true, FailureKind.EncoderMissing)]
    [InlineData("Cannot load nvcuda.dll", true, FailureKind.GpuEncoder)]
    [InlineData("Cannot load nvcuda.dll", false, FailureKind.Other)]
    [InlineData("", false, FailureKind.Other)]
    [InlineData(null, true, FailureKind.GpuEncoder)]
    public void Classifies_ffmpeg_output(string? tail, bool gpu, FailureKind expected) =>
        Assert.Equal(expected, FailureExplainer.Classify(tail, gpu));

    [Fact]
    public void Disk_and_path_problems_win_over_the_gpu_guess() =>
        Assert.Equal(FailureKind.DiskFull, FailureExplainer.Classify("nvenc: No space left on device", true));

    [Fact]
    public void Every_kind_but_other_has_an_explanation()
    {
        Assert.Null(FailureExplainer.Explain(FailureKind.Other));
        foreach (var k in Enum.GetValues<FailureKind>().Where(k => k != FailureKind.Other))
            Assert.False(string.IsNullOrWhiteSpace(FailureExplainer.Explain(k)), k.ToString());
    }
}
