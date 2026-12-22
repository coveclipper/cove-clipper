using Clipper.Ffmpeg;
using Clipper.Jobs;
using Clipper.Segments;
using Clipper.Templates;
using Xunit;
using static Clipper.Tests.JobTestSupport;

namespace Clipper.Tests;

/// <summary>Every exported clip gets a "cove-clipper_segment" tag segment with the same In/Out. Uses a fake writer, never Cove.</summary>
public sealed class ClipSegmentTests : IDisposable
{
    private readonly string _out = NewTempFolder();
    private readonly string _src = Path.Combine(Path.GetTempPath(), "media", "Films", "Holiday Trip.mkv");

    public void Dispose() => DeleteQuietly(_out);

    private sealed class FakeWriter(Func<SegmentSpan, bool>? fail = null) : IClipSegmentWriter
    {
        public List<(int VideoId, SegmentSpan Span)> Written { get; } = new();

        public Task<bool> WriteAsync(int videoId, SegmentSpan span, CancellationToken ct)
        {
            if (fail?.Invoke(span) == true) throw new InvalidOperationException("db is locked");
            Written.Add((videoId, span));
            return Task.FromResult(true);
        }
    }

    private JobPlan Plan(CollisionPolicy policy, params SubmitClip[] clips) =>
        PlanOrThrow(new JobPlanner(), Request(Options(_out, "{{nn}}", policy: policy), clips), Source(_src));

    private static (JobRunner Runner, JobRecord Job) Setup(JobPlan plan, IClipEncoder encoder)
    {
        var registry = new JobRegistry(new MemoryStorage());
        var runner = new JobRunner(encoder, registry);
        return (runner, registry.Create(plan, "user:1", DateTimeOffset.Now));
    }

    [Fact]
    public void Constants_match_what_was_asked_for()
    {
        Assert.Equal("cove-clipper_segment", ClipSegments.TagName);
        Assert.Equal("tag", ClipSegments.Kind);
        Assert.Equal("ext:cove-clipper", ClipSegments.SourceKey);
        Assert.Equal(new[] { "ext:com.coveclipper.clipper", "ext:community.clipper" }, ClipSegments.LegacySourceKeys);
        Assert.Equal("com.coveclipper.clipper", ClipperIds.ExtensionId);
    }

    [Fact]
    public async Task Each_exported_clip_gets_a_segment_with_identical_times()
    {
        var plan = Plan(CollisionPolicy.AddNumber, Clip("a", 1.5, 4.25), Clip("b", 10, 12));
        var (runner, job) = Setup(plan, new FakeEncoder());
        var writer = new FakeWriter();

        await runner.RunAsync(job, plan, null, CancellationToken.None, writer);

        Assert.Equal(new[] { (7, new SegmentSpan(1.5, 4.25)), (7, new SegmentSpan(10, 12)) }, writer.Written);
        Assert.Equal(JobState.Completed, job.Snapshot().State);
    }

    [Fact]
    public async Task Failed_clips_get_no_segment()
    {
        var plan = Plan(CollisionPolicy.AddNumber, Clip("a", 1, 2), Clip("b", 3, 4));
        var (runner, job) = Setup(plan, new FakeEncoder((n, dest, ct, p) =>
            n == 1 ? Task.FromResult(new EncodeResult(1, "Error opening output: disk full", false)) : WriteAndReturn(dest, ct)));
        var writer = new FakeWriter();

        await runner.RunAsync(job, plan, null, CancellationToken.None, writer);

        Assert.Equal(new[] { (7, new SegmentSpan(3, 4)) }, writer.Written);
    }

    private static async Task<EncodeResult> WriteAndReturn(string dest, CancellationToken ct) => await FakeEncoder.WriteFile(dest, ct);

    [Fact]
    public async Task Skipped_clips_get_no_segment()
    {
        File.WriteAllBytes(Path.Combine(_out, "01.mp4"), new byte[] { 9 });
        var plan = Plan(CollisionPolicy.Skip, Clip("", 1, 2), Clip("", 3, 4));
        Assert.True(plan.Clips[0].Skipped);
        var (runner, job) = Setup(plan, new FakeEncoder());
        var writer = new FakeWriter();

        await runner.RunAsync(job, plan, null, CancellationToken.None, writer);

        Assert.Equal(new[] { (7, new SegmentSpan(3, 4)) }, writer.Written);
    }

    [Fact]
    public async Task A_failing_writer_only_adds_a_warning()
    {
        var plan = Plan(CollisionPolicy.AddNumber, Clip("a", 1, 2), Clip("b", 3, 4));
        var (runner, job) = Setup(plan, new FakeEncoder());
        var writer = new FakeWriter(span => span.StartSec == 1);

        await runner.RunAsync(job, plan, null, CancellationToken.None, writer);

        var view = job.Snapshot();
        Assert.Equal(JobState.Completed, view.State);
        Assert.All(view.Clips, c => Assert.Equal(ClipState.Done, c.State));
        Assert.Contains(view.Warnings, w => w.Contains("Clip 1") && w.Contains("segment") && w.Contains("db is locked"));
        Assert.Equal(new[] { (7, new SegmentSpan(3, 4)) }, writer.Written);
    }

    [Fact]
    public async Task Without_a_writer_nothing_changes()
    {
        var plan = Plan(CollisionPolicy.AddNumber, Clip("a", 1, 2));
        var (runner, job) = Setup(plan, new FakeEncoder());

        await runner.RunAsync(job, plan, null, CancellationToken.None);

        Assert.Equal(JobState.Completed, job.Snapshot().State);
    }

    [Fact]
    public async Task Canceling_keeps_the_segments_of_clips_that_already_finished()
    {
        var plan = Plan(CollisionPolicy.AddNumber, Clip("a", 1, 2), Clip("b", 3, 4));
        using var cts = new CancellationTokenSource();
        var (runner, job) = Setup(plan, new FakeEncoder(async (n, dest, ct, p) =>
        {
            if (n == 2) { cts.Cancel(); ct.ThrowIfCancellationRequested(); }
            return await FakeEncoder.WriteFile(dest, ct);
        }));
        var writer = new FakeWriter();

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => runner.RunAsync(job, plan, null, cts.Token, writer));

        Assert.Equal(new[] { (7, new SegmentSpan(1, 2)) }, writer.Written);
    }

    [Fact]
    public void Same_span_ignores_float_noise_but_not_real_differences()
    {
        Assert.True(ClipSegments.SameSpan(1.5, 4.25, 1.5, 4.25));
        Assert.True(ClipSegments.SameSpan(1.5, 4.25000001, 1.5, 4.25));
        Assert.False(ClipSegments.SameSpan(1.5, 4.3, 1.5, 4.25));
        Assert.False(ClipSegments.SameSpan(1.6, 4.25, 1.5, 4.25));
        Assert.False(ClipSegments.SameSpan(1.5, null, 1.5, 4.25)); // an open-ended segment is not a clip
    }

    private JobPlan TitlePlan(string titleSource, string template, params SubmitClip[] clips)
    {
        var result = new JobPlanner().Plan(
            "abcd1234", Source(_src), Request(Options(_out, template), clips), Caps(), "ffmpeg", new DateTime(2026, 12, 12, 9, 0, 0), titleSource);
        Assert.True(result.Plan is not null, string.Join(" | ", result.Errors));
        return result.Plan!;
    }

    [Theory]
    [InlineData("none", null)]
    [InlineData("clipName", "intro")]
    [InlineData("filename", "intro")]
    public void Blank_title_box_uses_the_chosen_default(string source, string? expected)
    {
        var plan = TitlePlan(source, "{{clip}}", new SubmitClip("intro", 1, 2));
        Assert.Equal(expected, plan.Clips[0].SegmentTitle);
    }

    [Theory]
    [InlineData("none")]
    [InlineData("clipName")]
    [InlineData("filename")]
    public void A_typed_title_always_wins_and_keeps_the_clip_name(string source)
    {
        var plan = TitlePlan(source, "{{clip}}", new SubmitClip("intro", 1, 2, "  My title "));
        Assert.Equal("My title", plan.Clips[0].SegmentTitle);
        Assert.Equal("intro.mp4", plan.Clips[0].RelativePath);
    }

    [Fact]
    public void Segment_title_can_be_part_of_the_file_name()
    {
        var plan = TitlePlan("none", "{{source}}_{{in}}-{{out}}_{{segment-title}}",
            new SubmitClip(null, 1, 2, "Goal"), new SubmitClip(null, 3, 4));
        Assert.Equal("Holiday Trip_00h00m01s-00h00m02s_Goal.mp4", plan.Clips[0].RelativePath);
        Assert.Equal("Holiday Trip_00h00m03s-00h00m04s.mp4", plan.Clips[1].RelativePath);
    }

    [Fact]
    public void Filename_title_is_the_final_name_including_the_collision_number()
    {
        File.WriteAllBytes(Path.Combine(_out, "01.mp4"), new byte[] { 9 });
        var plan = TitlePlan("filename", "{{nn}}", new SubmitClip(null, 1, 2));
        Assert.Equal("01 (2)", plan.Clips[0].SegmentTitle);
    }

    [Fact]
    public async Task The_title_reaches_the_segment_writer()
    {
        var plan = TitlePlan("none", "{{nn}}", new SubmitClip(null, 1, 2, "Goal"));
        var (runner, job) = Setup(plan, new FakeEncoder());
        var writer = new FakeWriter();

        await runner.RunAsync(job, plan, null, CancellationToken.None, writer);

        Assert.Equal(new[] { (7, new SegmentSpan(1, 2, "Goal")) }, writer.Written);
    }

    [Theory]
    [InlineData(false, true, false, false)]
    [InlineData(false, false, false, false)]
    [InlineData(true, true, true, false)]
    [InlineData(true, false, false, true)]
    public void Segments_are_written_only_when_enabled_and_allowed(bool enabled, bool allowed, bool writes, bool warns)
    {
        var writer = new FakeWriter();
        var chosen = ClipSegments.SelectWriter(enabled, allowed, writer, out var warning);
        Assert.Equal(writes, chosen is not null);
        Assert.Equal(warns, warning is not null);
    }

    [Fact]
    public void Duplicates_are_same_times_and_no_new_title()
    {
        Assert.True(ClipSegments.IsDuplicate(1, 2, "old", new SegmentSpan(1, 2)));
        Assert.True(ClipSegments.IsDuplicate(1, 2, "a", new SegmentSpan(1, 2, "a")));
        Assert.False(ClipSegments.IsDuplicate(1, 2, "a", new SegmentSpan(1, 2, "b")));
        Assert.False(ClipSegments.IsDuplicate(1, 3, "a", new SegmentSpan(1, 2, "a")));
    }
}
