using Cove.Core.Entities;
using Cove.Core.Interfaces;
using Cove.Plugins;
using Microsoft.Extensions.DependencyInjection;

namespace Clipper.Segments;

public sealed record TagVideosResult(int Tagged, int AlreadyTagged, int Missing);

/// <summary>
/// Puts a normal video tag (name from settings) on videos that have Clipper segments, so the Videos list can be filtered by it.
/// Singleton: every call opens its own scope, because jobs outlive the request.
/// </summary>
internal sealed class CoveVideoTagger(IExtensionServiceScopeFactory scopes)
{
    /// <summary>Tags one video. Returns true when the tag was added, false when it was already there or the video is gone.</summary>
    public async Task<bool> EnsureAsync(int videoId, string tagName, CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var tag = await ResolveTagAsync(scope.ServiceProvider, tagName, ct);
        return await AddAsync(scope.ServiceProvider.GetRequiredService<IVideoRepository>(), videoId, tag.Id, ct) == Outcome.Tagged;
    }

    /// <summary>Tags every video that already has a segment from Clipper.</summary>
    public async Task<TagVideosResult> TagExistingAsync(string tagName, CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var tag = await ResolveTagAsync(scope.ServiceProvider, tagName, ct);
        var segments = scope.ServiceProvider.GetRequiredService<ISegmentRepository>();
        var videos = scope.ServiceProvider.GetRequiredService<IVideoRepository>();

        var videoIds = new HashSet<int>();
        foreach (var key in new[] { ClipSegments.SourceKey, ClipSegments.LegacySourceKey })
        {
            var found = await segments.FindAsync(new SegmentFilter { HostType = SegmentHostType.Video, SourceKey = key }, ct);
            foreach (var segment in found) videoIds.Add(segment.HostId);
        }
        int tagged = 0, already = 0, missing = 0;
        foreach (var videoId in videoIds)
        {
            switch (await AddAsync(videos, videoId, tag.Id, ct))
            {
                case Outcome.Tagged: tagged++; break;
                case Outcome.Already: already++; break;
                default: missing++; break;
            }
        }
        return new TagVideosResult(tagged, already, missing);
    }

    private enum Outcome { Tagged, Already, Missing }

    private static async Task<Tag> ResolveTagAsync(IServiceProvider services, string tagName, CancellationToken ct)
    {
        var tags = services.GetRequiredService<ITagRepository>();
        return (await tags.FindOrCreateByNamesAsync(new[] { tagName.Trim() }, ct)).Values.First();
    }

    private static async Task<Outcome> AddAsync(IVideoRepository videos, int videoId, int tagId, CancellationToken ct)
    {
        var video = await videos.GetByIdWithRelationsAsync(videoId, ct);
        if (video is null) return Outcome.Missing;
        if (video.VideoTags.Any(t => t.TagId == tagId)) return Outcome.Already;
        video.VideoTags.Add(new VideoTag { VideoId = video.Id, TagId = tagId });
        await videos.UpdateAsync(video, ct);
        return Outcome.Tagged;
    }
}
