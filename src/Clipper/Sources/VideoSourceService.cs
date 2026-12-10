using Cove.Core.Entities;
using Microsoft.EntityFrameworkCore;

namespace Clipper.Sources;

/// <summary>Resolves a Cove video id to the file on disk that Clipper will cut from.</summary>
/// <remarks>Scoped: uses the host <see cref="DbContext"/> of the current extension scope.</remarks>
public sealed class VideoSourceService(DbContext db)
{
    /// <summary>Lookup result: <see cref="Source"/> is null when <see cref="Problem"/> is set.</summary>
    public sealed record Result(VideoSourceInfo? Source, string? Problem);

    public async Task<Result> GetAsync(int videoId, CancellationToken ct)
    {
        var video = await db.Set<Video>()
            .AsNoTracking()
            .Where(v => v.Id == videoId)
            .Select(v => new { v.PrimaryFileId, v.Title })
            .FirstOrDefaultAsync(ct);
        if (video is null)
            return new Result(null, "Video not found.");

        var files = await db.Set<VideoFile>()
            .AsNoTracking()
            .Where(f => f.VideoId == videoId)
            .OrderBy(f => f.Id)
            .Select(f => new { f.Id, f.Path, f.Basename, f.Format, f.Duration, f.FrameRate, f.Width, f.Height, f.ZipFileId })
            .ToListAsync(ct);
        if (files.Count == 0)
            return new Result(null, "This video has no files.");

        var file = files.FirstOrDefault(f => f.Id == video.PrimaryFileId) ?? files[0];
        var inArchive = file.ZipFileId is not null;
        var exists = !inArchive && File.Exists(file.Path);

        return new Result(new VideoSourceInfo(
            videoId, file.Id, file.Path, file.Basename, video.Title, file.Format,
            file.Duration, file.FrameRate, file.Width, file.Height, inArchive, exists), null);
    }
}
