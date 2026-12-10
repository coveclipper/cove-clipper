using System.Text.Json.Serialization;

namespace Clipper.Ffmpeg;

/// <summary>Stream copy (lossless, keyframe-snapped) or full re-encode.</summary>
[JsonConverter(typeof(JsonStringEnumConverter<ClipMode>))]
public enum ClipMode
{
    [JsonStringEnumMemberName("reencode")] Reencode,
    [JsonStringEnumMemberName("lossless")] Lossless,
}

/// <summary>Video codec choice for re-encoding. Names match the <c>{{codec}}</c> template values.</summary>
[JsonConverter(typeof(JsonStringEnumConverter<VideoCodec>))]
public enum VideoCodec
{
    [JsonStringEnumMemberName("x264")] X264,
    [JsonStringEnumMemberName("x265")] X265,
    [JsonStringEnumMemberName("x265gpu")] X265Gpu,
    [JsonStringEnumMemberName("av1")] Av1,
}

/// <summary>Target height for re-encoding (never upscales). Names match the <c>{{res}}</c> template values.</summary>
[JsonConverter(typeof(JsonStringEnumConverter<Resolution>))]
public enum Resolution
{
    [JsonStringEnumMemberName("360p")] P360,
    [JsonStringEnumMemberName("480p")] P480,
    [JsonStringEnumMemberName("720p")] P720,
    [JsonStringEnumMemberName("1080p")] P1080,
    [JsonStringEnumMemberName("source")] Source,
}

/// <summary>Encoding options for one job (codec, resolution and CRF are ignored in lossless mode).</summary>
/// <param name="Crf">Optional quality override; null uses the codec default (see <see cref="FfmpegArgs"/>).</param>
public sealed record ExportOptions(
    ClipMode Mode = ClipMode.Reencode,
    VideoCodec Codec = VideoCodec.X264,
    Resolution Resolution = Resolution.P480,
    int? Crf = null);

/// <summary>In/out points in seconds on the source timeline.</summary>
public sealed record ClipRange(double In, double Out);

/// <summary>Concrete encoders chosen by capability detection.</summary>
/// <param name="HevcGpu">Working hardware HEVC encoder (e.g. <c>hevc_nvenc</c>), or null when none works.</param>
/// <param name="Av1">AV1 encoder: <c>libsvtav1</c> (preferred) or <c>libaom-av1</c>.</param>
public sealed record EncoderSelection(string? HevcGpu = null, string Av1 = FfmpegArgs.SvtAv1);
