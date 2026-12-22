namespace Clipper.Segments;

/// <summary>One timeline segment to create: same In/Out as an exported clip. Seconds on the source timeline.</summary>
public sealed record SegmentSpan(double StartSec, double EndSec, string? Title = null);

/// <summary>
/// Writes a tag segment on a video's timeline for each exported clip. Implemented against Cove in
/// <see cref="CoveClipSegmentWriter"/>; tests use a fake, so this file stays free of Cove types.
/// </summary>
public interface IClipSegmentWriter
{
    /// <summary>Creates the segment unless a matching one already exists (see <see cref="ClipSegments.IsDuplicate"/>). Returns true when one was created.</summary>
    Task<bool> WriteAsync(int videoId, SegmentSpan span, CancellationToken ct);
}

public static class ClipSegments
{
    /// <summary>The tag every Clipper segment carries. Created on first use if it does not exist yet.</summary>
    public const string TagName = "cove-clipper_segment";

    /// <summary>
    /// Source key of the segments, shown by Cove exactly as written. It is deliberately not tied to the extension id, so it stays the
    /// same if the id ever changes. The <c>ext:</c> prefix puts the segments in Cove's "Extensions" source category, and Cove
    /// shows the key as "Cove Clipper". No <c>_</c> or <c>%</c>: display rules treat them as wildcards.
    /// </summary>
    public const string SourceKey = "ext:cove-clipper";

    /// <summary>Source keys written by 0.7.2 and older. Read-only: never write them.</summary>
    public static readonly string[] LegacySourceKeys = ["ext:com.coveclipper.clipper", "ext:community.clipper"];

    /// <summary>The segment's <c>Kind</c>. A "tag" segment is the timeline occurrence of a tag (Cove requires a tag id for it).</summary>
    public const string Kind = "tag";

    /// <summary>The segment that matches a planned clip exactly (same In and Out; optional title; no performer).</summary>
    public static SegmentSpan For(PlannedClipTimes clip, string? title = null) =>
        new(clip.InSec, clip.OutSec, string.IsNullOrWhiteSpace(title) ? null : title);

    /// <summary>
    /// True when an existing segment (same video and tag) already covers this clip: same times, and either the new segment
    /// has no title or the titles are equal. A new, different title therefore creates its own segment.
    /// </summary>
    public static bool IsDuplicate(double startSec, double? endSec, string? title, SegmentSpan span) =>
        SameSpan(startSec, endSec, span.StartSec, span.EndSec) && (span.Title is null || title == span.Title);

    /// <summary>
    /// The writer a job should use: none when the feature is off (the default) or the submitter may not write segments.
    /// <paramref name="warning"/> is set only in the second case.
    /// </summary>
    public static IClipSegmentWriter? SelectWriter(bool enabled, bool allowed, IClipSegmentWriter writer, out string? warning)
    {
        warning = enabled && !allowed ? "Cove segments were not created for these clips because your account may not write segments." : null;
        return enabled && allowed ? writer : null;
    }

    /// <summary>Identical-timestamp test used to skip duplicates. Cove stores seconds as doubles, so a tiny tolerance avoids float noise.</summary>
    public static bool SameSpan(double startA, double? endA, double startB, double endB) =>
        Math.Abs(startA - startB) < 0.0005 && endA is { } e && Math.Abs(e - endB) < 0.0005;
}

/// <summary>The two numbers <see cref="ClipSegments.For"/> needs, so it does not depend on the job model.</summary>
public readonly record struct PlannedClipTimes(double InSec, double OutSec);

public sealed record SegmentsOnlyRequest(List<Clipper.Jobs.SubmitClip>? Clips);

public sealed record SegmentsOnlyResult(int Created, int Skipped);

public static class SegmentsOnly
{
    /// <summary>Writes one segment per clip. Null when the list is empty, too long or has a bad time or title.</summary>
    public static async Task<SegmentsOnlyResult?> WriteAsync(
        int videoId, IReadOnlyList<Clipper.Jobs.SubmitClip>? clips, string titleSource, IClipSegmentWriter writer, CancellationToken ct)
    {
        if (clips is not { Count: > 0 and <= 200 } ||
            clips.Any(c => c is null || !(c.In >= 0 && c.Out > c.In && double.IsFinite(c.Out)) || (c.SegmentTitle ?? "").Length > 200))
            return null;
        var created = 0;
        foreach (var c in clips)
        {
            // There is no file here, so only the typed title and the "clipName" default apply.
            var title = (c.SegmentTitle ?? "").Trim();
            if (title.Length == 0 && titleSource == "clipName") title = (c.Name ?? "").Trim();
            if (await writer.WriteAsync(videoId, ClipSegments.For(new PlannedClipTimes(c.In, c.Out), title), ct)) created++;
        }
        return new SegmentsOnlyResult(created, clips.Count - created);
    }
}
