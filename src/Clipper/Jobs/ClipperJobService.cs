using Clipper.Ffmpeg;
using Clipper.Segments;
using Clipper.Settings;
using Clipper.Sources;
using Cove.Core.Auth;
using Cove.Core.Interfaces;

namespace Clipper.Jobs;

/// <summary>Thrown at the end of a run in which a clip failed, so Cove's job entry ends as failed with the message.</summary>
public sealed class ClipperJobFailedException(string message) : Exception(message);

/// <summary>
/// Submit, list, get and cancel Clipper jobs on top of Cove's job system. This is the only place where Clipper's own job
/// model meets Cove (<see cref="IJobService"/>, the current principal); everything it calls is unit tested separately.
/// Scoped: it uses the request's database context through <see cref="VideoSourceService"/>.
/// </summary>
public sealed class ClipperJobService(
    IJobService jobs,
    ICurrentPrincipalAccessor principals,
    VideoSourceService sources,
    CapabilityDetector detector,
    FfmpegLocator locator,
    JobPlanner planner,
    JobRunner runner,
    JobRegistry registry,
    SettingsService settings,
    ConcurrencyGate gate,
    IClipSegmentWriter segmentWriter)
{
    /// <summary>Job type shown in Cove's task list.</summary>
    public const string JobType = "clipper.export";

    public sealed record SubmitResult(JobView? Job, IReadOnlyList<string> Errors, bool NotFound);

    public enum CancelOutcome { Canceled, NotFound, AlreadyFinished }

    public enum RevealOutcome { Opened, NotFound, Failed }

    public sealed record RevealServiceResult(RevealOutcome Outcome, string? Folder, string? Error);

    public sealed record CancelResult(CancelOutcome Outcome, JobView? Job);

    private (JobOwner? Owner, bool IncludeAll) Caller()
    {
        var principal = principals.Current;
        // Same rule as Cove's own job list: whoever may view the job queue sees every user's jobs, others only their own.
        return (JobOwner.FromPrincipal(principal), principal?.Has(Permissions.JobsRead) == true);
    }

    public async Task<SubmitResult> SubmitAsync(int videoId, SubmitJobRequest? request, CancellationToken ct)
    {
        var lookup = await sources.GetAsync(videoId, ct);
        if (lookup.Source is not { } source)
            return new SubmitResult(null, new[] { lookup.Problem ?? "Video not found." }, NotFound: true);

        var saved = await settings.GetAsync(ct);
        FfmpegOverrideSync.Apply(locator, detector, saved);
        var caps = await detector.GetAsync(false, ct);
        var jobId = Guid.NewGuid().ToString("N").Substring(0, 8);
        request = QualityDefaults.Apply(request, saved);
        var planned = planner.Plan(jobId, source, request, caps, locator.FfmpegPath, DateTime.Now, saved.SegmentTitleSource);
        if (planned.Plan is not { } plan)
            return new SubmitResult(null, planned.Errors, NotFound: false);

        var (owner, includeAll) = Caller();
        var record = registry.Create(plan, owner?.Key, DateTimeOffset.Now);

        // Segments are off unless enabled in settings. They are written by a background job that has no user,
        // so the right to write them is checked here, once, for the submitter.
        var jobSegments = ClipSegments.SelectWriter(
            saved.AutoSegments, principals.Current?.Has(Permissions.SegmentsWrite) == true, segmentWriter, out var segmentWarning);
        if (segmentWarning is not null) record.AddWarning(segmentWarning);

        // The work callback outlives this request: capture only singletons and plain values, never this scoped service.
        var jobRunner = runner;
        var jobGate = gate;
        var limit = saved.MaxConcurrentJobs;
        var description = $"Clipper: export {plan.Clips.Count} clip{(plan.Clips.Count == 1 ? "" : "s")} from {plan.SourceName}";
        var hostId = jobs.EnqueueFor(
            owner,
            JobType,
            description,
            async (progress, token) =>
            {
                // limit 1 = Cove's exclusive queue (below); more = up to that many Clipper jobs at once.
                using var slot = limit > 1 ? await jobGate.EnterAsync(limit, token) : null;
                using var sink = new CoveJobSink(progress, plan);
                await jobRunner.RunAsync(record, plan, sink, token, jobSegments);
                if (record.State == JobState.Failed)
                    throw new ClipperJobFailedException(record.Snapshot().Error ?? "The job failed.");
            },
            resultUrl: null,
            exclusive: limit <= 1);

        record.HostJobId = hostId;
        if (record.CancelRequested) jobs.CancelFor(owner, hostId, includeAll);
        return new SubmitResult(record.Snapshot(), Array.Empty<string>(), NotFound: false);
    }

    public Task<IReadOnlyList<JobView>> ListAsync(CancellationToken ct)
    {
        var (owner, includeAll) = Caller();
        return registry.ListAsync(owner?.Key, includeAll, ct);
    }

    public Task<JobView?> GetAsync(string jobId, CancellationToken ct)
    {
        var (owner, includeAll) = Caller();
        return registry.GetAsync(jobId, owner?.Key, includeAll, ct);
    }

    /// <summary>Opens the job's output folder on the computer running Cove. The folder comes from the stored job, never from the client.</summary>
    /// <summary>Segments without a job; titles follow the saved default.</summary>
    public async Task<SegmentsOnlyResult?> SaveSegmentsAsync(int videoId, SegmentsOnlyRequest request, IClipSegmentWriter writer, CancellationToken ct) =>
        await SegmentsOnly.WriteAsync(videoId, request.Clips, (await settings.GetAsync(ct)).SegmentTitleSource, writer, ct);

    public async Task<RevealServiceResult> RevealAsync(string jobId, CancellationToken ct)
    {
        var (owner, includeAll) = Caller();
        var view = await registry.GetAsync(jobId, owner?.Key, includeAll, ct);
        if (view is null) return new RevealServiceResult(RevealOutcome.NotFound, null, "Job not found.");
        var result = FolderReveal.Open(view.OutputFolder, FolderReveal.CurrentPlatform());
        return result.Opened
            ? new RevealServiceResult(RevealOutcome.Opened, view.OutputFolder, null)
            : new RevealServiceResult(RevealOutcome.Failed, view.OutputFolder, result.Error);
    }

    /// <summary>Clears the finished jobs the caller may see from the list and the saved history (files are not touched).</summary>
    public Task<int> ClearFinishedAsync(CancellationToken ct)
    {
        var (owner, includeAll) = Caller();
        return registry.ClearFinishedAsync(owner?.Key, includeAll, ct);
    }

    public async Task<CancelResult> CancelAsync(string jobId, CancellationToken ct)
    {
        var (owner, includeAll) = Caller();
        var record = registry.FindLive(jobId);
        if (record is null || !registry.CanSee(record, owner?.Key, includeAll))
            return new CancelResult(CancelOutcome.NotFound, null);
        if (record.IsFinished)
            return new CancelResult(CancelOutcome.AlreadyFinished, record.Snapshot());

        record.CancelRequested = true;
        if (record.HostJobId is { } hostId) jobs.CancelFor(owner, hostId, includeAll);

        // A job that never started has no running work to stop, so it is marked canceled here.
        if (record.State == JobState.Queued && record.Cancel(DateTimeOffset.Now))
            await registry.PersistFinishedAsync(ct);
        return new CancelResult(CancelOutcome.Canceled, record.Snapshot());
    }
}
