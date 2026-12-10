namespace Clipper.Sources;

/// <summary>The file Clipper cuts from for one video, as returned to the panel.</summary>
/// <param name="VideoId">Cove video id.</param>
/// <param name="FileId">Cove file id of the chosen file (the primary file, else the lowest id).</param>
/// <param name="Path">Absolute path on the Cove server.</param>
/// <param name="FileName">File name with extension.</param>
/// <param name="Title">Cove's title for the video, or null when it has none.</param>
/// <param name="Container">Container format reported by Cove's scan (e.g. <c>mp4</c>, <c>matroska</c>).</param>
/// <param name="Duration">Duration in seconds from Cove's scan (0 when unknown).</param>
/// <param name="FrameRate">Frames per second from Cove's scan (0 when unknown).</param>
/// <param name="Width">Pixel width.</param>
/// <param name="Height">Pixel height.</param>
/// <param name="InArchive">True when the file lives inside a zip; Clipper cannot cut those.</param>
/// <param name="Exists">True when the file is present on disk right now.</param>
public sealed record VideoSourceInfo(
    int VideoId,
    int FileId,
    string Path,
    string FileName,
    string? Title,
    string Container,
    double Duration,
    double FrameRate,
    int Width,
    int Height,
    bool InArchive,
    bool Exists);
