using System.Text.Json;
using Clipper.Ffmpeg;
using Xunit;

namespace Clipper.Tests;

public class FfmpegArgsTests
{
    private sealed record Vector(string Source, string Destination, double In, double Out, List<Case> Cases);
    private sealed record Case(string Name, CaseOptions Options, CaseEncoders Encoders, List<string> Expected);
    private sealed record CaseOptions(ClipMode Mode, VideoCodec Codec, Resolution Resolution, int? Crf);
    private sealed record CaseEncoders(string? HevcGpu, string Av1);

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private static Vector Load() =>
        JsonSerializer.Deserialize<Vector>(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "vectors", "ffmpeg-args.json")), Json)!;

    public static IEnumerable<object[]> CaseNames() => Load().Cases.Select(c => new object[] { c.Name });

    /// <summary>Every codec x resolution x mode combination matches the pinned vector (verified against real ffmpeg by tests/verify_vectors.py).</summary>
    [Theory]
    [MemberData(nameof(CaseNames))]
    public void Build_matches_vector(string name)
    {
        var v = Load();
        var c = v.Cases.Single(x => x.Name == name);
        var args = FfmpegArgs.Build(v.Source, v.Destination, new ClipRange(v.In, v.Out),
            new ExportOptions(c.Options.Mode, c.Options.Codec, c.Options.Resolution, c.Options.Crf),
            new EncoderSelection(c.Encoders.HevcGpu, c.Encoders.Av1));
        Assert.Equal(c.Expected, args);
    }

    [Fact]
    public void Vectors_cover_every_codec_resolution_and_lossless()
    {
        var cases = Load().Cases;
        Assert.Contains(cases, c => c.Options.Mode == ClipMode.Lossless);
        foreach (var r in Enum.GetValues<Resolution>())
            Assert.Contains(cases, c => c.Options.Resolution == r && c.Options.Codec == VideoCodec.X264 && c.Options.Mode == ClipMode.Reencode);
        foreach (var codec in Enum.GetValues<VideoCodec>())
            Assert.Contains(cases, c => c.Options.Codec == codec && c.Options.Mode == ClipMode.Reencode);
    }

    private static IReadOnlyList<string> B(double a, double b, ExportOptions? o = null, EncoderSelection? e = null) =>
        FfmpegArgs.Build("/s.mkv", "/d.mp4", new ClipRange(a, b), o ?? new ExportOptions(), e ?? new EncoderSelection());

    [Fact]
    public void Destination_is_last_and_source_follows_dash_i()
    {
        var args = B(1, 2);
        Assert.Equal("/d.mp4", args[^1]);
        Assert.Equal("/s.mkv", args[args.ToList().IndexOf("-i") + 1]);
    }

    [Fact]
    public void Paths_with_spaces_and_quotes_stay_single_arguments()
    {
        var args = FfmpegArgs.Build("/my \"clips\"/a b.mkv", "/out/it's here.partial.mp4", new ClipRange(0, 1), new ExportOptions(), new EncoderSelection());
        Assert.Contains("/my \"clips\"/a b.mkv", args);
        Assert.Equal("/out/it's here.partial.mp4", args[^1]);
    }

    [Theory]
    [InlineData(0, 1, "0", "1")]
    [InlineData(0.1 + 0.2, 1.0, "0.3", "0.7")]
    [InlineData(65.0006, 66, "65.001", "0.999")]
    [InlineData(3600, 3601.25, "3600", "1.25")]
    public void Times_use_invariant_culture_and_millisecond_precision(double a, double b, string ss, string t)
    {
        var args = B(a, b);
        Assert.Equal(ss, args[args.ToList().IndexOf("-ss") + 1]);
        Assert.Equal(t, args[args.ToList().IndexOf("-t") + 1]);
    }

    [Theory]
    [InlineData(-1, 5)]
    [InlineData(5, 5)]
    [InlineData(6, 5)]
    [InlineData(double.NaN, 5)]
    [InlineData(0, double.PositiveInfinity)]
    public void Invalid_ranges_are_rejected(double a, double b) => Assert.Throws<ArgumentException>(() => B(a, b));

    [Fact]
    public void Sub_millisecond_clip_is_rejected() => Assert.Throws<ArgumentException>(() => B(1.0, 1.0004));

    [Fact]
    public void Gpu_codec_without_encoder_throws() =>
        Assert.Throws<InvalidOperationException>(() => B(0, 1, new ExportOptions(Codec: VideoCodec.X265Gpu)));

    [Theory]
    [InlineData(VideoCodec.X264, 52)]
    [InlineData(VideoCodec.X264, -1)]
    [InlineData(VideoCodec.Av1, 64)]
    public void Crf_outside_the_encoder_range_is_rejected(VideoCodec codec, int crf) =>
        Assert.Throws<ArgumentOutOfRangeException>(() => B(0, 1, new ExportOptions(Codec: codec, Crf: crf)));

    [Fact]
    public void Lossless_ignores_codec_resolution_and_crf()
    {
        var a = B(0, 1, new ExportOptions(ClipMode.Lossless, VideoCodec.X264, Resolution.P360, 18));
        var b = B(0, 1, new ExportOptions(ClipMode.Lossless, VideoCodec.Av1, Resolution.P1080));
        Assert.Equal(a, b);
        Assert.DoesNotContain("-vf", a);
        Assert.DoesNotContain("-c:v", a);
    }

    [Fact]
    public void Scale_filter_never_upscales_and_source_has_none()
    {
        Assert.Equal("scale=-2:'min(480,ih)'", FfmpegArgs.ScaleFilter(Resolution.P480));
        Assert.Null(FfmpegArgs.ScaleFilter(Resolution.Source));
    }

    [Theory]
    [InlineData(ClipMode.Reencode, "/a/b.MKV", "mp4")]
    [InlineData(ClipMode.Lossless, "/a/b.MKV", "mkv")]
    [InlineData(ClipMode.Lossless, "/a/b.mp4", "mp4")]
    [InlineData(ClipMode.Lossless, "/a/noext", "mkv")]
    public void Output_extension(ClipMode mode, string source, string expected) =>
        Assert.Equal(expected, FfmpegArgs.OutputExtension(mode, source));
}
