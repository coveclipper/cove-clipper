using Clipper.Ffmpeg;
using Clipper.Jobs;
using Clipper.Templates;
using Xunit;
using static Clipper.Tests.JobTestSupport;

namespace Clipper.Tests;

public sealed class JobRecordTests : IDisposable
{
    private readonly string _out = NewTempFolder();
    private readonly string _src = Path.Combine(Path.GetTempPath(), "media", "Holiday Trip.mkv");
    private static readonly DateTimeOffset T0 = new(2026, 12, 7, 8, 0, 0, TimeSpan.Zero);

    public void Dispose() => DeleteQuietly(_out);

    private JobPlan Plan(int clips = 3, ClipMode mode = ClipMode.Reencode, VideoCodec codec = VideoCodec.X265, Resolution res = Resolution.P720) =>
        PlanOrThrow(
            new JobPlanner(),
            Request(Options(_out, "{{nn}}", mode, codec, res), Enumerable.Range(0, clips).Select(i => Clip("c" + i, i * 10, i * 10 + 5)).ToArray()),
            Source(_src));

    [Fact]
    public void A_new_job_is_queued_with_all_clips_queued_and_the_planned_paths_visible()
    {
        var view = new JobRecord(Plan(), "user:1", T0).Snapshot();
        Assert.Equal(JobState.Queued, view.State);
        Assert.Equal(0, view.Progress);
        Assert.Null(view.StartedAt);
        Assert.Null(view.FinishedAt);
        Assert.Equal(T0, view.CreatedAt);
        Assert.Equal("reencode", view.Mode);
        Assert.Equal("x265", view.Codec);
        Assert.Equal("720p", view.Resolution);
        Assert.Equal("Holiday Trip.mkv", view.SourceName);
        Assert.All(view.Clips, c => Assert.Equal(ClipState.Queued, c.State));
        Assert.Equal(Path.Combine(_out, "01.mp4"), view.Clips[0].OutputPath);
        Assert.Equal("c1", view.Clips[1].Name);
        Assert.Equal(10, view.Clips[1].InSec);
    }

    [Fact]
    public void Lossless_jobs_report_lossless_values()
    {
        var view = new JobRecord(Plan(1, ClipMode.Lossless), null, T0).Snapshot();
        Assert.Equal(("lossless", "lossless", "source"), (view.Mode, view.Codec, view.Resolution));
    }

    [Fact]
    public void Overall_progress_averages_the_clips()
    {
        var job = new JobRecord(Plan(4), "u", T0);
        job.Start(T0);
        job.ClipStarted(1);
        job.ClipProgress(1, 0.5);
        Assert.Equal(0.125, job.OverallProgress, 6);
        job.ClipFinished(1, ClipState.Done, null);
        job.ClipFinished(2, ClipState.Skipped, "exists");
        job.ClipFinished(3, ClipState.Failed, "boom");
        Assert.Equal(0.75, job.OverallProgress, 6);
    }

    [Fact]
    public void Progress_is_clamped_and_only_applies_to_the_running_clip()
    {
        var job = new JobRecord(Plan(2), "u", T0);
        job.ClipProgress(1, 0.5); // not started: ignored
        Assert.Equal(0, job.OverallProgress);
        job.ClipStarted(1);
        job.ClipProgress(1, 7);
        Assert.Equal(0.99, job.Snapshot().Clips[0].Progress, 6);
        job.ClipProgress(1, double.NaN);
        Assert.Equal(0, job.Snapshot().Clips[0].Progress);
        job.ClipProgress(1, -3);
        Assert.Equal(0, job.Snapshot().Clips[0].Progress);
        job.ClipFinished(1, ClipState.Done, null);
        job.ClipProgress(1, 0.2); // finished: ignored
        Assert.Equal(1, job.Snapshot().Clips[0].Progress);
        job.ClipProgress(99, 0.5); // unknown clip: ignored
    }

    [Fact]
    public void Complete_is_completed_without_failures_and_failed_with_any()
    {
        var ok = new JobRecord(Plan(2), "u", T0);
        ok.Start(T0);
        ok.ClipFinished(1, ClipState.Done, null);
        ok.ClipFinished(2, ClipState.Skipped, null);
        ok.Complete(T0.AddMinutes(1));
        Assert.Equal(JobState.Completed, ok.State);
        Assert.True(ok.IsFinished);
        Assert.Equal(T0.AddMinutes(1), ok.Snapshot().FinishedAt);

        var bad = new JobRecord(Plan(3), "u", T0);
        bad.ClipFinished(1, ClipState.Done, null);
        bad.ClipFinished(2, ClipState.Failed, "disk full");
        bad.ClipFinished(3, ClipState.Failed, "other");
        bad.Complete(T0);
        Assert.Equal(JobState.Failed, bad.State);
        Assert.Equal("2 of 3 clips failed. disk full", bad.Snapshot().Error);
    }

    [Fact]
    public void Cancel_keeps_finished_clips_and_cancels_the_rest_once()
    {
        var job = new JobRecord(Plan(3), "u", T0);
        job.Start(T0);
        job.ClipFinished(1, ClipState.Done, null);
        job.ClipStarted(2);
        Assert.True(job.Cancel(T0));
        Assert.Equal(new[] { ClipState.Done, ClipState.Canceled, ClipState.Canceled }, job.Snapshot().Clips.Select(c => c.State));
        Assert.Equal(JobState.Canceled, job.State);
        Assert.False(job.Cancel(T0.AddHours(1)), "a finished job cannot be canceled again");
        job.Complete(T0.AddHours(1));
        job.Fail(T0.AddHours(1), "late");
        Assert.Equal(JobState.Canceled, job.State);
        Assert.Equal(T0, job.Snapshot().FinishedAt);
    }

    [Fact]
    public void Start_only_works_once_and_a_started_clip_cannot_restart()
    {
        var job = new JobRecord(Plan(1), "u", T0);
        job.Start(T0);
        job.Start(T0.AddHours(1));
        Assert.Equal(T0, job.Snapshot().StartedAt);
        job.ClipStarted(1);
        job.ClipProgress(1, 0.5);
        job.ClipStarted(1);
        Assert.Equal(0.5, job.Snapshot().Clips[0].Progress);
    }

    [Fact]
    public void Host_id_and_cancel_request_are_stored()
    {
        var job = new JobRecord(Plan(1), "user:5", T0);
        Assert.Null(job.HostJobId);
        Assert.False(job.CancelRequested);
        job.HostJobId = "host-1";
        job.CancelRequested = true;
        Assert.Equal("host-1", job.Snapshot().HostJobId);
        Assert.True(job.CancelRequested);
        Assert.Equal("user:5", job.OwnerKey);
    }

    [Fact]
    public async Task Snapshots_are_safe_while_another_thread_reports_progress()
    {
        var job = new JobRecord(Plan(2), "u", T0);
        job.Start(T0);
        job.ClipStarted(1);
        var writer = Task.Run(() => { for (var i = 0; i < 20000; i++) job.ClipProgress(1, i / 20000.0); });
        for (var i = 0; i < 2000; i++)
        {
            var p = job.Snapshot().Progress;
            Assert.InRange(p, 0, 1);
        }
        await writer;
    }

    [Fact]
    public void Job_views_serialize_with_camel_case_names_and_string_states()
    {
        var job = new JobRecord(Plan(1), "u", T0);
        job.Start(T0);
        var json = System.Text.Json.JsonSerializer.Serialize(job.Snapshot(), new System.Text.Json.JsonSerializerOptions(System.Text.Json.JsonSerializerDefaults.Web));
        Assert.Contains("\"state\":\"running\"", json);
        Assert.Contains("\"outputFolder\"", json);
        Assert.Contains("\"clips\":[{\"index\":1", json);
        Assert.Contains("\"state\":\"queued\"", json);
        Assert.Contains("\"inSec\":0", json);
    }
}

public sealed class JobRegistryTests : IDisposable
{
    private readonly string _out = NewTempFolder();
    private readonly string _src = Path.Combine(Path.GetTempPath(), "media", "Holiday Trip.mkv");
    private int _next;

    public void Dispose() => DeleteQuietly(_out);

    private JobRecord Create(JobRegistry registry, string? owner, DateTimeOffset created)
    {
        var id = "job" + (_next++).ToString("D5");
        var plan = PlanOrThrow(new JobPlanner(), Request(Options(_out, "{{nn}}"), Clip("", 1, 2)), Source(_src), id);
        return registry.Create(plan, owner, created);
    }

    private static DateTimeOffset At(int minute) => new(2026, 12, 7, 8, minute, 0, TimeSpan.Zero);

    [Fact]
    public async Task Lists_newest_first_and_filters_by_owner_unless_everything_is_visible()
    {
        var registry = new JobRegistry(new MemoryStorage());
        var a = Create(registry, "user:1", At(1));
        var b = Create(registry, "user:2", At(2));
        var c = Create(registry, "user:1", At(3));

        Assert.Equal(new[] { c.Id, b.Id, a.Id }, (await registry.ListAsync("user:9", includeAll: true)).Select(v => v.Id));
        Assert.Equal(new[] { c.Id, a.Id }, (await registry.ListAsync("user:1", includeAll: false)).Select(v => v.Id));
        Assert.Empty(await registry.ListAsync(null, includeAll: false));
        Assert.Empty(await registry.ListAsync("user:3", includeAll: false));
    }

    [Fact]
    public async Task Get_respects_visibility()
    {
        var registry = new JobRegistry(new MemoryStorage());
        var a = Create(registry, "user:1", At(1));
        Assert.NotNull(await registry.GetAsync(a.Id, "user:1", false));
        Assert.NotNull(await registry.GetAsync(a.Id, "user:2", true));
        Assert.Null(await registry.GetAsync(a.Id, "user:2", false));
        Assert.Null(await registry.GetAsync("nope", "user:1", true));
        Assert.True(registry.CanSee(a, "user:1", false));
        Assert.False(registry.CanSee(a, null, false));
        Assert.True(registry.CanSee(a, null, true));
        Assert.Same(a, registry.FindLive(a.Id));
        Assert.Null(registry.FindLive("nope"));
    }

    [Fact]
    public async Task Finished_jobs_survive_a_restart_but_unfinished_ones_do_not()
    {
        var storage = new MemoryStorage();
        var first = new JobRegistry(storage);
        var done = Create(first, "user:1", At(1));
        done.Start(At(1));
        done.ClipFinished(1, ClipState.Done, null);
        done.Complete(At(2));
        var running = Create(first, "user:1", At(3));
        running.Start(At(3));
        await first.PersistFinishedAsync();

        var second = new JobRegistry(storage); // new process
        var list = await second.ListAsync("user:1", false);
        Assert.Equal(new[] { done.Id }, list.Select(v => v.Id));
        Assert.Equal(JobState.Completed, list[0].State);
        Assert.Equal(Path.Combine(_out, "01.mp4"), list[0].Clips[0].OutputPath);
        Assert.Null(await second.GetAsync(done.Id, "user:2", false));
        Assert.NotNull(await second.GetAsync(done.Id, "user:2", true));
        Assert.Null(second.FindLive(done.Id)); // history only: cannot be canceled
    }

    [Fact]
    public async Task History_is_capped_and_the_oldest_finished_jobs_are_dropped()
    {
        var storage = new MemoryStorage();
        var registry = new JobRegistry(storage, maxFinished: 2);
        var ids = new List<string>();
        for (var i = 1; i <= 4; i++)
        {
            var j = Create(registry, "u", At(i));
            j.Complete(At(i));
            ids.Add(j.Id);
        }
        await registry.PersistFinishedAsync();
        var list = await registry.ListAsync(null, true);
        Assert.Equal(new[] { ids[3], ids[2] }, list.Select(v => v.Id));
        Assert.Null(registry.FindLive(ids[0]));
        Assert.NotNull(registry.FindLive(ids[3]));
        Assert.DoesNotContain(ids[0], storage.Data[JobRegistry.StoreKey]);
    }

    [Fact]
    public async Task Unfinished_jobs_are_never_evicted()
    {
        var registry = new JobRegistry(new MemoryStorage(), maxFinished: 1);
        var running = Create(registry, "u", At(1));
        running.Start(At(1));
        for (var i = 2; i <= 4; i++) Create(registry, "u", At(i)).Complete(At(i));
        await registry.PersistFinishedAsync();
        Assert.NotNull(registry.FindLive(running.Id));
        Assert.Equal(2, (await registry.ListAsync(null, true)).Count);
    }

    [Theory]
    [InlineData("not json")]
    [InlineData("null")]
    [InlineData("{}")]
    [InlineData("[null]")]
    public async Task Corrupt_history_is_ignored(string raw)
    {
        var storage = new MemoryStorage();
        storage.Data[JobRegistry.StoreKey] = raw;
        var registry = new JobRegistry(storage);
        Assert.Empty(await registry.ListAsync(null, true));
        var j = Create(registry, "u", At(1));
        j.Complete(At(1));
        await registry.PersistFinishedAsync();
        Assert.Single(await new JobRegistry(storage).ListAsync(null, true));
    }

    [Fact]
    public async Task Stored_jobs_that_were_not_finished_are_dropped_on_load()
    {
        var first = new JobRegistry(new MemoryStorage());
        var j = Create(first, "u", At(1)); // queued
        var storage = new MemoryStorage();
        storage.Data[JobRegistry.StoreKey] = System.Text.Json.JsonSerializer.Serialize(
            new[] { new StoredJob("u", j.Snapshot()) }, new System.Text.Json.JsonSerializerOptions(System.Text.Json.JsonSerializerDefaults.Web));
        Assert.Empty(await new JobRegistry(storage).ListAsync(null, true));
    }

    [Fact]
    public async Task A_failing_store_never_breaks_finishing_a_job()
    {
        var registry = new JobRegistry(new ThrowingStorage());
        var j = Create(registry, "u", At(1));
        j.Complete(At(1));
        await registry.PersistFinishedAsync(); // must not throw
        Assert.Single(await registry.ListAsync(null, true));
    }

    [Fact]
    public async Task Works_without_any_storage()
    {
        var registry = new JobRegistry();
        var j = Create(registry, "u", At(1));
        j.Complete(At(1));
        await registry.PersistFinishedAsync();
        Assert.Single(await registry.ListAsync(null, true));
    }

    [Fact]
    public async Task Clear_finished_removes_only_finished_jobs_the_caller_may_see()
    {
        var storage = new MemoryStorage();
        var registry = new JobRegistry(storage);
        var mine = Create(registry, "user:1", At(1));
        mine.Complete(At(1));
        var theirs = Create(registry, "user:2", At(2));
        theirs.Complete(At(2));
        var running = Create(registry, "user:1", At(3));
        running.Start(At(3));
        await registry.PersistFinishedAsync();

        Assert.Equal(1, await registry.ClearFinishedAsync("user:1", includeAll: false));
        var left = (await registry.ListAsync(null, true)).Select(v => v.Id).ToHashSet();
        Assert.Equal(new[] { theirs.Id, running.Id }.ToHashSet(), left);
        Assert.DoesNotContain(mine.Id, storage.Data[JobRegistry.StoreKey]);

        Assert.Equal(1, await registry.ClearFinishedAsync("user:9", includeAll: true));
        Assert.Equal(new[] { running.Id }, (await registry.ListAsync(null, true)).Select(v => v.Id));
        Assert.Equal(0, await registry.ClearFinishedAsync("user:1", includeAll: true));
    }

    [Fact]
    public async Task Cleared_history_stays_cleared_after_a_restart()
    {
        var storage = new MemoryStorage();
        var first = new JobRegistry(storage);
        Create(first, "u", At(1)).Complete(At(1));
        await first.PersistFinishedAsync();
        Assert.Equal(1, await first.ClearFinishedAsync("u", false));
        Assert.Empty(await new JobRegistry(storage).ListAsync(null, true));
    }

    private sealed class ThrowingStorage : Clipper.Settings.ISettingsStorage
    {
        public Task<string?> GetAsync(string key, CancellationToken ct = default) => Task.FromResult<string?>(null);
        public Task SetAsync(string key, string value, CancellationToken ct = default) => throw new InvalidOperationException("store is down");
    }
}

public sealed class FfmpegProgressParserTests
{
    [Fact]
    public void Reads_the_position_from_real_ffmpeg_output()
    {
        var parser = new FfmpegProgressParser();
        var changes = new List<double>();
        foreach (var line in File.ReadAllLines(Path.Combine(AppContext.BaseDirectory, "fixtures", "ffmpeg-progress.txt")))
            if (parser.Feed(line)) changes.Add(parser.OutTimeSeconds!.Value);
        // out_time_us and out_time_ms are both reported per block, so each block changes the value twice.
        Assert.Equal(new[] { 0.0, 0.0, 2.995374, 2.995374 }, changes);
        Assert.Equal(2.995374, parser.OutTimeSeconds!.Value, 6);
        Assert.True(parser.Ended);
    }

    [Fact]
    public void Ignores_unknown_malformed_and_not_available_values()
    {
        var parser = new FfmpegProgressParser();
        foreach (var line in new[] { "", "garbage", "=5", "frame=10", "out_time_us=N/A", "out_time_ms=abc", "bitrate= 175.2kbits/s", "out_time=00:00:02.9" })
            Assert.False(parser.Feed(line));
        Assert.Null(parser.OutTimeSeconds);
        Assert.False(parser.Feed(null));
        Assert.False(parser.Ended);
    }

    [Fact]
    public void Negative_positions_are_clamped_and_progress_continue_does_not_end()
    {
        var parser = new FfmpegProgressParser();
        Assert.True(parser.Feed("out_time_us=-9223372036854775808"));
        Assert.Equal(0, parser.OutTimeSeconds);
        parser.Feed("progress=continue");
        Assert.False(parser.Ended);
        Assert.True(parser.Feed("  out_time_us = 1500000 "));
        Assert.Equal(1.5, parser.OutTimeSeconds);
    }
}
