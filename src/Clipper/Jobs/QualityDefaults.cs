using Clipper.Ffmpeg;
using Clipper.Settings;

namespace Clipper.Jobs;

/// <summary>Fills in the saved per-codec default quality (CRF) for re-encodes that name none. Cove-free, so it is unit tested.</summary>
public static class QualityDefaults
{
    public static SubmitJobRequest? Apply(SubmitJobRequest? request, ClipperSettings saved)
    {
        if (request?.Options is not { Crf: null, Mode: ClipMode.Reencode } options) return request;
        var codec = options.Codec switch
        {
            VideoCodec.X264 => "x264",
            VideoCodec.X265 => "x265",
            VideoCodec.X265Gpu => "x265gpu",
            VideoCodec.Av1 => "av1",
            _ => "",
        };
        return saved.CrfFor(codec) is { } crf ? request with { Options = options with { Crf = crf } } : request;
    }
}
