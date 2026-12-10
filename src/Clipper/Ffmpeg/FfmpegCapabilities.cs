namespace Clipper.Ffmpeg;

/// <summary>One selectable codec: whether it can be used here, which encoder backs it, and why not if unavailable.</summary>
public sealed record CodecAvailability(bool Available, string? Encoder, string? Reason);

/// <summary>What this machine's ffmpeg can do. JSON is camelCase; codec keys match <see cref="VideoCodec"/> names.</summary>
public sealed record FfmpegCapabilities(
    bool FfmpegFound,
    string? FfmpegPath,
    string? Version,
    CodecAvailability X264,
    CodecAvailability X265,
    CodecAvailability X265Gpu,
    CodecAvailability Av1,
    string? Problem)
{
    public static FfmpegCapabilities Missing(string problem) => new(
        false, null, null,
        new(false, null, problem), new(false, null, problem), new(false, null, problem), new(false, null, problem),
        problem);

    /// <summary>Encoders to hand to <see cref="FfmpegArgs.Build"/>.</summary>
    public EncoderSelection ToSelection() => new(X265Gpu.Available ? X265Gpu.Encoder : null, Av1.Encoder ?? FfmpegArgs.SvtAv1);
}
