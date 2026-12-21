using Clipper.Settings;
using Cove.Core.Entities;
using Cove.Core.Interfaces;
using Cove.Plugins;
using Microsoft.Extensions.DependencyInjection;

namespace Clipper.Segments;

/// <summary>
/// Creates Clipper's tag segments through Cove's own repositories. Lives outside the unit-tested core because it uses Cove types.
/// Singleton: every write opens its own scope from <see cref="IExtensionServiceScopeFactory"/>, because the job outlives the request.
/// </summary>
internal sealed class CoveClipSegmentWriter(IExtensionServiceScopeFactory scopes, SettingsService settings, CoveVideoTagger tagger) : IClipSegmentWriter
{
    // The tag id never changes once found, so look it up once per process. A deleted tag is re-created on the next miss.
    private int? _tagId;
    private readonly SemaphoreSlim _gate = new(1, 1);

    public async Task<bool> WriteAsync(int videoId, SegmentSpan span, CancellationToken ct)
    {
        var created = await WriteSegmentAsync(videoId, span, ct);
        // Also for a segment that already existed, so saving again tags a video that was missed.
        var saved = await settings.GetAsync(ct);
        if (saved.TagVideos) await tagger.EnsureAsync(videoId, saved.VideoTagName, ct);
        return created;
    }

    private async Task<bool> WriteSegmentAsync(int videoId, SegmentSpan span, CancellationToken ct)
    {
        await _gate.WaitAsync(ct);
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            var tags = scope.ServiceProvider.GetRequiredService<ITagRepository>();
            var segments = scope.ServiceProvider.GetRequiredService<ISegmentRepository>();

            var tagId = await ResolveTagAsync(tags, ct);

            var existing = await segments.FindAsync(new SegmentFilter
            {
                HostType = SegmentHostType.Video,
                HostId = videoId,
                TagIds = new List<int> { tagId },
            }, ct);
            if (existing.Any(s => ClipSegments.IsDuplicate(s.StartSec, s.EndSec, s.Title, span)))
                return false;

            segments.Add(new Segment
            {
                HostType = SegmentHostType.Video,
                HostId = videoId,
                StartSec = span.StartSec,
                EndSec = span.EndSec,
                TagId = tagId,
                Kind = ClipSegments.Kind,
                SourceKey = ClipSegments.SourceKey,
                Title = span.Title,
                // No performer (RefId) and no payload.
            });
            await segments.SaveChangesAsync(ct);
            // Cove caches each video's segment views for minutes; tell it this video changed so they show the new segment.
            scope.ServiceProvider.GetService<ISegmentSpanCacheInvalidator>()?.InvalidateVideo(videoId);
            return true;
        }
        finally
        {
            _gate.Release();
        }
    }

    private async Task<int> ResolveTagAsync(ITagRepository tags, CancellationToken ct)
    {
        if (_tagId is { } known && await tags.GetByIdAsync(known, ct) is not null) return known;
        var found = await tags.FindOrCreateByNamesAsync(new[] { ClipSegments.TagName }, ct);
        var tag = found.Values.First();
        _tagId = tag.Id;
        return tag.Id;
    }
}
