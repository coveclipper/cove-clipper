using Clipper.Ffmpeg;
using Xunit;

namespace Clipper.Tests;

public class EncoderParserTests
{
    private static string Fixture(string name) => File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "fixtures", name));

    [Fact]
    public void Parses_real_ffmpeg_encoder_list()
    {
        var set = EncoderParser.ParseEncoders(Fixture("encoders-ffmpeg6.txt"));
        Assert.Contains("libx264", set);
        Assert.Contains("libx265", set);
        Assert.Contains("libsvtav1", set);
        Assert.Contains("hevc_nvenc", set);
        Assert.Contains("aac", set);
        // Legend and header lines are not encoders.
        Assert.DoesNotContain("Encoders:", set);
        Assert.DoesNotContain("V", set);
    }

    [Fact]
    public void Handles_crlf_and_empty_output()
    {
        var crlf = " ------\r\n V....D libx264              H.264\r\n";
        Assert.Contains("libx264", EncoderParser.ParseEncoders(crlf));
        Assert.Empty(EncoderParser.ParseEncoders(""));
        Assert.Empty(EncoderParser.ParseEncoders("garbage without a separator"));
    }

    [Fact]
    public void Parses_version() =>
        Assert.Equal("6.1.1-3ubuntu5", EncoderParser.ParseVersion(Fixture("version-ffmpeg6.txt")));

    [Fact]
    public void Version_of_unexpected_output_is_null() => Assert.Null(EncoderParser.ParseVersion("hello"));

    [Fact]
    public void Av1_prefers_svt_then_aom_then_none()
    {
        Assert.Equal("libsvtav1", EncoderParser.ChooseAv1(new HashSet<string> { "libaom-av1", "libsvtav1" }));
        Assert.Equal("libaom-av1", EncoderParser.ChooseAv1(new HashSet<string> { "libaom-av1" }));
        Assert.Null(EncoderParser.ChooseAv1(new HashSet<string> { "libx264" }));
    }

    [Fact]
    public void Gpu_candidates_keep_probing_order()
    {
        var set = new HashSet<string> { "hevc_videotoolbox", "hevc_qsv", "hevc_nvenc", "libx265" };
        Assert.Equal(new[] { "hevc_nvenc", "hevc_qsv", "hevc_videotoolbox" }, EncoderParser.GpuCandidates(set));
    }
}
