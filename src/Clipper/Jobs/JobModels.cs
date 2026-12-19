using System.Text.Json.Serialization;
using Clipper.Ffmpeg;
using Clipper.Templates;

namespace Clipper.Jobs;

[JsonConverter(typeof(JsonStringEnumConverter<JobState>))]
public enum JobState
{
    [JsonStringEnumMemberName("queued")] Queued,
    [JsonStringEnumMemberName("running")] Running,
    [JsonStringEnumMemberName("completed")] Completed,
    [JsonStringEnumMemberName("failed")] Failed,
    [JsonStringEnumMemberName("canceled")] Canceled,
}

[JsonConverter(typeof(JsonStringEnumConverter<ClipState>))]
public enum ClipState
{
    [JsonStringEnumMemberName("queued")] Queued,
    [JsonStringEnumMemberName("running")] Running,
    [JsonStringEnumMemberName("done")] Done,
    [JsonStringEnumMemberName("failed")] Failed,
    [JsonStringEnumMemberName("skipped")] Skipped,
    [JsonStringEnumMemberName("canceled")] Canceled,
}

/// <summary>One clip as the client sends it. Times are seconds on the source timeline.</summary>
public sealed record SubmitClip(string? Name, double In, double Out, string? SegmentTitle = null);

/// <summary>
/// Everything the client may choose per job. Same JSON names as the panel's options object.
/// <see cref="OutputFolder"/> empty = the server default; <see cref="NameBase"/> is <c>source</c> or <c>title</c>.
/// </summary>
public sealed record SubmitOptions(
    ClipMode Mode,
    VideoCodec Codec,
    Resolution Resolution,
    string? OutputFolder,
    string? Template,
    CollisionPolicy CollisionPolicy,
    string? NameBase,
    int? Crf = null);

/// <summary>Body of <c>POST /videos/{videoId}/jobs</c>. The server never trusts a client-rendered path: only these raw inputs.</summary>
public sealed record SubmitJobRequest(IReadOnlyList<SubmitClip>? Clips, SubmitOptions? Options);

/// <summary>One clip of a validated plan. <see cref="Destination"/> is null only for skipped clips.</summary>
public sealed record PlannedClip(
    int Index, string Name, double InSec, double OutSec, string RelativePath, string? Destination, bool Skipped, bool Overwrites,
    string? SegmentTitle = null);

/// <summary>A fully validated job: every path rendered and checked, ready to run. Contains no secrets and no Cove types.</summary>
public sealed record JobPlan(
    string JobId,
    int VideoId,
    string SourcePath,
    string SourceName,
    string FfmpegPath,
    string OutputFolder,
    ExportOptions Options,
    EncoderSelection Encoders,
    string Extension,
    IReadOnlyList<PlannedClip> Clips,
    IReadOnlyList<string> Warnings);

public sealed record PlanResult(JobPlan? Plan, IReadOnlyList<string> Errors);

/// <summary>What the API returns for one clip of a job.</summary>
public sealed record ClipView(
    int Index, string Name, double InSec, double OutSec, ClipState State, double Progress,
    string RelativePath, string? OutputPath, string? Error, string? SegmentTitle = null);

/// <summary>What the API returns for a job (JSON camelCase). <see cref="Progress"/> is 0..1.</summary>
public sealed record JobView(
    string Id,
    string? HostJobId,
    int VideoId,
    string SourceName,
    JobState State,
    double Progress,
    string? Error,
    string OutputFolder,
    string Mode,
    string Codec,
    string Resolution,
    DateTimeOffset CreatedAt,
    DateTimeOffset? StartedAt,
    DateTimeOffset? FinishedAt,
    IReadOnlyList<string> Warnings,
    IReadOnlyList<ClipView> Clips);
