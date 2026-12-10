using System.Text.Json;
using Clipper.Jobs;
using Clipper.Settings;
using Xunit;

namespace Clipper.Tests;

public sealed class PresetSettingsTests
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private static ClipperSettings With(Func<IReadOnlyList<Preset>, IReadOnlyList<Preset>> change, string? defaultId = null)
    {
        var d = ClipperSettings.Default;
        return d with { Presets = change(d.Presets), DefaultPresetId = defaultId ?? d.DefaultPresetId };
    }

    private static void AssertInvalid(ClipperSettings s, string fragment) =>
        Assert.Contains(s.Validate(), e => e.Contains(fragment, StringComparison.OrdinalIgnoreCase));

    [Fact]
    public void Defaults_include_the_three_built_in_presets_and_a_valid_default()
    {
        var d = ClipperSettings.Default;
        Assert.Empty(d.Validate());
        Assert.Equal(new[] { "Quick share: x264 480p", "Archive: x265 1080p", "Lossless cut" }, d.Presets.Select(p => p.Name));
        Assert.Equal(Preset.QuickId, d.DefaultPresetId);
        Assert.Equal(1, d.MaxConcurrentJobs);
        Assert.Equal("", d.FfmpegPath);
        var lossless = d.FindPreset(Preset.LosslessId)!;
        Assert.Equal("lossless", lossless.Mode);
        Assert.Equal("source", lossless.Resolution);
    }

    [Fact]
    public void Presets_round_trip_through_json()
    {
        var s = ClipperSettings.Default with { CrfX264 = 20, MaxConcurrentJobs = 2, FfmpegPath = "/usr/bin/ffmpeg" };
        var back = JsonSerializer.Deserialize<ClipperSettings>(JsonSerializer.Serialize(s, Json), Json)!;
        Assert.Equal(s, back);
        Assert.Equal(s.GetHashCode(), back.GetHashCode());
    }

    [Fact]
    public void Edited_presets_make_settings_unequal()
    {
        var a = ClipperSettings.Default;
        var b = a with { Presets = a.Presets.Select(p => p.Id == Preset.QuickId ? p with { Resolution = "720p" } : p).ToList() };
        Assert.NotEqual(a, b);
    }

    [Fact]
    public void Preset_fields_are_validated()
    {
        AssertInvalid(With(p => p.Append(new Preset("x", "Bad mode", "copy", "x264", "480p", null, null, "{{name}}")).ToList()), "mode");
        AssertInvalid(With(p => p.Append(new Preset("x", "Bad codec", "reencode", "vp9", "480p", null, null, "{{name}}")).ToList()), "codec");
        AssertInvalid(With(p => p.Append(new Preset("x", "Bad res", "reencode", "x264", "4k", null, null, "{{name}}")).ToList()), "resolution");
        AssertInvalid(With(p => p.Append(new Preset("x", "Bad tmpl", "reencode", "x264", "480p", null, null, "{{nope}}")).ToList()), "Bad tmpl");
        AssertInvalid(With(p => p.Append(new Preset("x", "Bad folder", "reencode", "x264", "480p", null, "relative/dir", "{{name}}")).ToList()), "output folder");
        AssertInvalid(With(p => p.Append(new Preset("bad id!", "Bad id", "reencode", "x264", "480p", null, null, "{{name}}")).ToList()), "invalid id");
        AssertInvalid(With(p => p.Append(new Preset("x", "  ", "reencode", "x264", "480p", null, null, "{{name}}")).ToList()), "needs a name");
    }

    [Theory]
    [InlineData("x264", 51, true)]
    [InlineData("x264", 52, false)]
    [InlineData("x265", -1, false)]
    [InlineData("av1", 63, true)]
    [InlineData("av1", 64, false)]
    public void Preset_crf_is_range_checked_per_codec(string codec, int crf, bool valid)
    {
        var s = With(p => p.Append(new Preset("x", "Q", "reencode", codec, "480p", crf, null, "{{name}}")).ToList());
        Assert.Equal(valid, s.Validate().Count == 0);
    }

    [Fact]
    public void Duplicate_ids_and_names_are_refused()
    {
        AssertInvalid(With(p => p.Append(p[0] with { Name = "Other" }).ToList()), "id");
        AssertInvalid(With(p => p.Append(p[0] with { Id = "copy", Name = "quick share: x264 480p" }).ToList()), "more than once");
    }

    [Fact]
    public void Default_preset_must_exist()
    {
        AssertInvalid(With(p => p, defaultId: "missing"), "default preset");
        AssertInvalid(ClipperSettings.Default with { Presets = Array.Empty<Preset>(), DefaultPresetId = "x" }, "default preset");
    }

    [Fact]
    public void At_most_fifty_presets()
    {
        var many = Enumerable.Range(0, ClipperSettings.MaxPresets + 1)
            .Select(i => new Preset("p" + i, "P" + i, "reencode", "x264", "480p", null, null, "{{name}}")).ToList();
        AssertInvalid(ClipperSettings.Default with { Presets = many, DefaultPresetId = "p0" }, "at most");
    }

    [Theory]
    [InlineData(0, false)]
    [InlineData(1, true)]
    [InlineData(4, true)]
    [InlineData(5, false)]
    public void Concurrent_jobs_are_limited(int n, bool valid) =>
        Assert.Equal(valid, (ClipperSettings.Default with { MaxConcurrentJobs = n }).Validate().Count == 0);

    [Fact]
    public void Default_crf_per_codec_is_range_checked()
    {
        AssertInvalid(ClipperSettings.Default with { CrfX264 = 52 }, "x264");
        AssertInvalid(ClipperSettings.Default with { CrfAv1 = 64 }, "av1");
        Assert.Empty((ClipperSettings.Default with { CrfX265 = 18, CrfAv1 = 60 }).Validate());
        Assert.Equal(18, (ClipperSettings.Default with { CrfX265 = 18 }).CrfFor("x265gpu"));
        Assert.Null(ClipperSettings.Default.CrfFor("x264"));
    }

    [Theory]
    [InlineData("", true)]
    [InlineData("/usr/bin/ffmpeg", true)]
    [InlineData("/opt/tools/FFmpeg.EXE", true)]
    [InlineData("ffmpeg", false)]
    [InlineData("/usr/bin/bash", false)]
    [InlineData("/usr/bin/ffmpeg-evil", false)]
    [InlineData("/usr/bin/", false)]
    public void Ffmpeg_path_must_be_a_full_path_to_an_ffmpeg_file(string path, bool valid) =>
        Assert.Equal(valid, (ClipperSettings.Default with { FfmpegPath = path }).Validate().Count == 0);

    [Fact]
    public void Cleaned_trims_preset_text_and_empty_folder_becomes_null()
    {
        var s = ClipperSettings.Default with { FfmpegPath = " /usr/bin/ffmpeg ", Presets = new[] { new Preset("a", " Mine ", "reencode", "x264", "480p", null, "  ", "{{name}}") } , DefaultPresetId = "a" };
        var c = s.Cleaned();
        Assert.Equal("Mine", c.Presets[0].Name);
        Assert.Null(c.Presets[0].OutputFolder);
        Assert.Equal("/usr/bin/ffmpeg", c.FfmpegPath);
    }

    [Fact]
    public async Task Invalid_settings_are_not_saved_and_the_stored_ones_survive()
    {
        var storage = new MemoryStorage();
        var service = new SettingsService(() => storage);
        var good = await service.SaveAsync(ClipperSettings.Default with { MaxConcurrentJobs = 3 });
        Assert.Empty(good.Errors);
        var bad = await service.SaveAsync(ClipperSettings.Default with { DefaultPresetId = "nope" });
        Assert.NotEmpty(bad.Errors);
        Assert.Equal(3, (await service.GetAsync()).MaxConcurrentJobs);
    }

    [Fact]
    public async Task Changing_the_default_preset_is_what_the_next_read_returns()
    {
        var storage = new MemoryStorage();
        var service = new SettingsService(() => storage);
        await service.SaveAsync(ClipperSettings.Default with { DefaultPresetId = Preset.ArchiveId });
        Assert.Equal(Preset.ArchiveId, (await service.GetAsync()).DefaultPresetId);
    }

    [Fact]
    public async Task Old_settings_without_presets_get_the_built_ins()
    {
        var storage = new MemoryStorage();
        storage.Data[SettingsService.StoreKey] = JsonSerializer.Serialize(ClipperSettings.Default with { Presets = Array.Empty<Preset>(), DefaultPresetId = "" }, Json);
        var loaded = await new SettingsService(() => storage).GetAsync();
        Assert.Equal(3, loaded.Presets.Count);
        Assert.Equal(Preset.QuickId, loaded.DefaultPresetId);
        Assert.Empty(loaded.Validate());
    }

    [Fact]
    public async Task Old_customized_settings_become_a_my_defaults_preset_and_stay_the_default()
    {
        var storage = new MemoryStorage();
        var old = ClipperSettings.Default with { Mode = "reencode", Codec = "av1", Resolution = "720p", Template = "{{name}}/{{nn}}", Presets = Array.Empty<Preset>(), DefaultPresetId = "" };
        storage.Data[SettingsService.StoreKey] = JsonSerializer.Serialize(old, Json);
        var loaded = await new SettingsService(() => storage).GetAsync();
        Assert.Equal(4, loaded.Presets.Count);
        var mine = loaded.FindPreset(loaded.DefaultPresetId)!;
        Assert.Equal("My defaults", mine.Name);
        Assert.Equal(("av1", "720p", "{{name}}/{{nn}}"), (mine.Codec, mine.Resolution, mine.Template));
        Assert.Empty(loaded.Validate());
    }

    [Fact]
    public async Task Unreadable_stored_settings_fall_back_to_defaults()
    {
        var storage = new MemoryStorage();
        storage.Data[SettingsService.StoreKey] = "{not json";
        Assert.Equal(ClipperSettings.Default, await new SettingsService(() => storage).GetAsync());
    }
}

public sealed class QualityDefaultsTests
{
    private static SubmitJobRequest Req(Clipper.Ffmpeg.ClipMode mode, Clipper.Ffmpeg.VideoCodec codec, int? crf = null) =>
        JobTestSupport.Request(JobTestSupport.Options("/o", mode: mode, codec: codec) with { Crf = crf }, JobTestSupport.Clip("", 1, 2));

    private static readonly ClipperSettings Saved = ClipperSettings.Default with { CrfX264 = 20, CrfX265 = 24, CrfAv1 = 40 };

    [Theory]
    [InlineData(Clipper.Ffmpeg.VideoCodec.X264, 20)]
    [InlineData(Clipper.Ffmpeg.VideoCodec.X265, 24)]
    [InlineData(Clipper.Ffmpeg.VideoCodec.X265Gpu, 24)]
    [InlineData(Clipper.Ffmpeg.VideoCodec.Av1, 40)]
    public void Reencodes_without_quality_get_the_saved_default(Clipper.Ffmpeg.VideoCodec codec, int expected) =>
        Assert.Equal(expected, Clipper.Jobs.QualityDefaults.Apply(Req(Clipper.Ffmpeg.ClipMode.Reencode, codec), Saved)!.Options!.Crf);

    [Fact]
    public void An_explicit_quality_wins()
    {
        var r = Req(Clipper.Ffmpeg.ClipMode.Reencode, Clipper.Ffmpeg.VideoCodec.X264, 30);
        Assert.Same(r, Clipper.Jobs.QualityDefaults.Apply(r, Saved));
    }

    [Fact]
    public void Lossless_and_unset_defaults_are_left_alone()
    {
        var lossless = Req(Clipper.Ffmpeg.ClipMode.Lossless, Clipper.Ffmpeg.VideoCodec.X264);
        Assert.Same(lossless, Clipper.Jobs.QualityDefaults.Apply(lossless, Saved));
        var plain = Req(Clipper.Ffmpeg.ClipMode.Reencode, Clipper.Ffmpeg.VideoCodec.X264);
        Assert.Same(plain, Clipper.Jobs.QualityDefaults.Apply(plain, ClipperSettings.Default));
        Assert.Null(Clipper.Jobs.QualityDefaults.Apply(null, Saved));
    }
}
