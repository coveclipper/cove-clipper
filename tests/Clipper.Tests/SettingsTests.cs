using Clipper.Settings;
using Clipper.Templates;
using Xunit;

namespace Clipper.Tests;

public class SettingsTests
{
    private sealed class FakeStore : ISettingsStorage
    {
        public Dictionary<string, string> Data { get; } = new();
        public Task<string?> GetAsync(string key, CancellationToken ct = default) => Task.FromResult(Data.TryGetValue(key, out var v) ? v : null);
        public Task SetAsync(string key, string value, CancellationToken ct = default) { Data[key] = value; return Task.CompletedTask; }
    }

    private static readonly ClipperSettings Good = ClipperSettings.Default with
    {
        Mode = "lossless", Codec = "av1", Resolution = "720p", OutputFolder = "/srv/clips", Template = "{{name}}/{{nn}}",
        CollisionPolicy = CollisionPolicy.Skip, NameBase = "title",
    };

    [Fact]
    public void Defaults_are_valid_and_match_the_panel_defaults()
    {
        Assert.Empty(ClipperSettings.Default.Validate());
        Assert.Equal("reencode", ClipperSettings.Default.Mode);
        Assert.Equal("x264", ClipperSettings.Default.Codec);
        Assert.Equal("480p", ClipperSettings.Default.Resolution);
        Assert.Equal("", ClipperSettings.Default.OutputFolder);
        Assert.Equal("{{name}}_{{nn}}_{{in}}-{{out}}", ClipperSettings.Default.Template);
        Assert.Equal(CollisionPolicy.AddNumber, ClipperSettings.Default.CollisionPolicy);
        Assert.Equal("source", ClipperSettings.Default.NameBase);
    }

    [Fact]
    public void A_fully_customized_settings_object_is_valid() => Assert.Empty(Good.Validate());

    [Theory]
    [InlineData("reencode")]
    [InlineData("lossless")]
    public void Valid_modes(string mode) => Assert.Empty((Good with { Mode = mode }).Validate());

    [Theory]
    [MemberData(nameof(InvalidCases))]
    public void Invalid_settings_are_reported(string name, ClipperSettings settings, string expectedFragment)
    {
        var errors = settings.Validate();
        Assert.Contains(errors, e => e.Contains(expectedFragment, StringComparison.Ordinal));
        Assert.NotEmpty(name);
    }

    public static IEnumerable<object[]> InvalidCases()
    {
        var g = ClipperSettings.Default;
        yield return new object[] { "mode", g with { Mode = "fast" }, "Mode" };
        yield return new object[] { "codec", g with { Codec = "h264" }, "Codec" };
        yield return new object[] { "resolution", g with { Resolution = "4k" }, "Resolution" };
        yield return new object[] { "name base", g with { NameBase = "filename" }, "Name from" };
        yield return new object[] { "policy", g with { CollisionPolicy = (CollisionPolicy)99 }, "collision" };
        yield return new object[] { "relative folder", g with { OutputFolder = "clips/here" }, "full path" };
        yield return new object[] { "nul folder", g with { OutputFolder = "/a\0b" }, "full path" };
        yield return new object[] { "long folder", g with { OutputFolder = "/" + new string('a', 1100) }, "too long" };
        yield return new object[] { "bad template", g with { Template = "{{nope}}" }, "Unknown variable" };
        yield return new object[] { "traversal template", g with { Template = "../{{nn}}" }, "\"..\"" };
        yield return new object[] { "long template", g with { Template = new string('a', 600) }, "too long" };
        yield return new object[] { "null template", g with { Template = null! }, "Template is missing" };
        yield return new object[] { "null folder", g with { OutputFolder = null! }, "Output folder is missing" };
        yield return new object[] { "null mode", g with { Mode = null! }, "Mode" };
    }

    private static ClipperSettings WithStyles(params (string Name, string Template)[] styles) =>
        Good with { CustomStyles = styles.Select(s => new CustomStyle(s.Name, s.Template)).ToList() };

    [Fact]
    public void Built_in_style_names_match_the_panel_presets() =>
        Assert.Equal(new[] { "Flat", "Folder per video", "By date", "Folder per video and date", "Descriptive", "With segment title", "Custom" }, ClipperSettings.ReservedStyleNames);

    [Fact]
    public void Valid_custom_styles_pass_and_default_to_none()
    {
        Assert.Empty(ClipperSettings.Default.CustomStyles);
        Assert.Empty(WithStyles(("Holiday", "{{y}}/{{name}}_{{nn}}"), ("Plain", "{{clip}}")).Validate());
        Assert.Empty(WithStyles(("  Padded  ", "{{name}}")).Validate());
    }

    [Theory]
    [InlineData("", "{{name}}", "needs a name")]
    [InlineData("   ", "{{name}}", "needs a name")]
    [InlineData("flat", "{{name}}", "built-in")]
    [InlineData("CUSTOM", "{{name}}", "built-in")]
    [InlineData("Tab\there", "{{name}}", "control characters")]
    [InlineData("Ok", "{{nope}}", "Unknown variable")]
    [InlineData("Ok", "../{{nn}}", "\"..\"")]
    public void Invalid_custom_styles_are_reported(string name, string template, string fragment) =>
        Assert.Contains(WithStyles((name, template)).Validate(), e => e.Contains(fragment, StringComparison.Ordinal));

    [Fact]
    public void Style_limits_and_duplicates_are_reported()
    {
        Assert.Contains(WithStyles(("A", "{{name}}"), ("a", "{{clip}}")).Validate(), e => e.Contains("more than once"));
        Assert.Contains(WithStyles((new string('x', 61), "{{name}}")).Validate(), e => e.Contains("too long"));
        Assert.Contains(WithStyles(("T", new string('a', 600))).Validate(), e => e.Contains("too long"));
        var many = Enumerable.Range(0, 51).Select(i => ($"Style {i}", "{{name}}")).ToArray();
        Assert.Contains(WithStyles(many).Validate(), e => e.Contains("at most 50"));
        Assert.Empty(WithStyles(many.Take(50).ToArray()).Validate());
        Assert.Contains((Good with { CustomStyles = new[] { new CustomStyle(null!, "{{name}}") } }).Validate(), e => e.Contains("needs a name"));
        Assert.Contains((Good with { CustomStyles = new[] { new CustomStyle("X", null!) } }).Validate(), e => e.Contains("no template"));
    }

    [Fact]
    public void Equality_compares_style_lists_by_content()
    {
        Assert.Equal(WithStyles(("A", "{{name}}")), WithStyles(("A", "{{name}}")));
        Assert.NotEqual(WithStyles(("A", "{{name}}")), WithStyles(("A", "{{clip}}")));
        Assert.NotEqual(WithStyles(("A", "{{name}}")), Good);
        Assert.Equal(WithStyles(("A", "{{name}}")).GetHashCode(), WithStyles(("A", "{{name}}")).GetHashCode());
    }

    [Fact]
    public async Task Custom_styles_round_trip_in_order_with_trimmed_names()
    {
        var store = new FakeStore();
        var service = new SettingsService(() => store);
        var saved = await service.SaveAsync(WithStyles(("  Zebra ", "{{name}}"), ("Apple", "{{y}}/{{clip}}")));
        Assert.Empty(saved.Errors);
        Assert.Equal(new[] { "Zebra", "Apple" }, saved.Settings!.CustomStyles.Select(s => s.Name));
        Assert.Contains("\"customStyles\":[{\"name\":\"Zebra\"", store.Data[SettingsService.StoreKey]);
        var loaded = await new SettingsService(() => store).GetAsync();
        Assert.Equal(saved.Settings, loaded);
    }

    [Fact]
    public async Task Invalid_styles_block_saving_everything()
    {
        var store = new FakeStore();
        var result = await new SettingsService(() => store).SaveAsync(WithStyles(("Flat", "{{name}}")));
        Assert.Null(result.Settings);
        Assert.Empty(store.Data);
    }

    [Fact]
    public async Task Settings_saved_before_styles_existed_load_with_no_styles()
    {
        var store = new FakeStore();
        store.Data[SettingsService.StoreKey] =
            "{\"mode\":\"reencode\",\"codec\":\"x264\",\"resolution\":\"480p\",\"outputFolder\":\"\",\"template\":\"{{name}}\",\"collisionPolicy\":\"addNumber\",\"nameBase\":\"source\"}";
        var s = await new SettingsService(() => store).GetAsync();
        Assert.Equal("{{name}}", s.Template);
        Assert.Empty(s.CustomStyles);
    }

    [Fact]
    public async Task A_stored_null_style_list_or_a_bad_stored_style_falls_back_to_the_defaults()
    {
        var store = new FakeStore();
        const string head = "{\"mode\":\"reencode\",\"codec\":\"x264\",\"resolution\":\"480p\",\"outputFolder\":\"\",\"template\":\"{{name}}\",\"collisionPolicy\":\"addNumber\",\"nameBase\":\"source\"";
        store.Data[SettingsService.StoreKey] = head + ",\"customStyles\":null}";
        Assert.Empty((await new SettingsService(() => store).GetAsync()).CustomStyles);
        store.Data[SettingsService.StoreKey] = head + ",\"customStyles\":[{\"name\":\"Flat\",\"template\":\"{{name}}\"}]}";
        Assert.Equal(ClipperSettings.Default, await new SettingsService(() => store).GetAsync());
    }

    [Fact]
    public async Task Missing_settings_give_the_defaults()
    {
        var service = new SettingsService(() => new FakeStore());
        Assert.Equal(ClipperSettings.Default, await service.GetAsync());
    }

    [Fact]
    public async Task Saved_settings_round_trip_and_the_folder_is_trimmed()
    {
        var store = new FakeStore();
        var service = new SettingsService(() => store);
        var saved = await service.SaveAsync(Good with { OutputFolder = "  /srv/clips  " });
        Assert.Empty(saved.Errors);
        Assert.Equal(Good, saved.Settings);
        Assert.Equal(Good, await new SettingsService(() => store).GetAsync());
        Assert.Contains("\"collisionPolicy\":\"skip\"", store.Data[SettingsService.StoreKey]);
        Assert.Contains("\"nameBase\":\"title\"", store.Data[SettingsService.StoreKey]);
    }

    [Fact]
    public async Task Invalid_settings_are_refused_and_not_stored()
    {
        var store = new FakeStore();
        var service = new SettingsService(() => store);
        var result = await service.SaveAsync(Good with { Template = "{{nope}}" });
        Assert.Null(result.Settings);
        Assert.NotEmpty(result.Errors);
        Assert.Empty(store.Data);
        var none = await service.SaveAsync(null);
        Assert.NotEmpty(none.Errors);
        Assert.Empty(store.Data);
    }

    [Theory]
    [InlineData("not json")]
    [InlineData("{}")]
    [InlineData("null")]
    [InlineData("{\"mode\":\"bogus\"}")]
    public async Task Corrupt_or_invalid_stored_values_fall_back_to_the_defaults(string raw)
    {
        var store = new FakeStore();
        store.Data[SettingsService.StoreKey] = raw;
        Assert.Equal(ClipperSettings.Default, await new SettingsService(() => store).GetAsync());
    }

    [Fact]
    public async Task Stored_json_with_unknown_extra_fields_still_loads()
    {
        var store = new FakeStore();
        store.Data[SettingsService.StoreKey] =
            "{\"mode\":\"lossless\",\"codec\":\"x265\",\"resolution\":\"source\",\"outputFolder\":\"\",\"template\":\"{{name}}\",\"collisionPolicy\":\"overwrite\",\"nameBase\":\"title\",\"future\":1}";
        var s = await new SettingsService(() => store).GetAsync();
        Assert.Equal("lossless", s.Mode);
        Assert.Equal(CollisionPolicy.Overwrite, s.CollisionPolicy);
        Assert.Equal("title", s.NameBase);
    }

    [Fact]
    public void Segments_are_off_by_default_and_the_title_source_is_checked()
    {
        Assert.False(ClipperSettings.Default.AutoSegments);
        Assert.Equal("none", ClipperSettings.Default.SegmentTitleSource);
        Assert.NotEmpty((ClipperSettings.Default with { SegmentTitleSource = "title" }).Validate());
        Assert.NotEqual(ClipperSettings.Default, ClipperSettings.Default with { AutoSegments = true });
    }

    [Fact]
    public void Load_from_segments_defaults_to_Clipper_only_and_needs_one_source()
    {
        var d = ClipperSettings.Default;
        Assert.True(d.LoadFromClipper);
        Assert.False(d.LoadFromUser || d.LoadFromOtherExtensions || d.LoadFromOther);
        Assert.Empty(d.Validate());
        Assert.NotEmpty((d with { LoadFromClipper = false }).Validate());
        Assert.Empty((d with { LoadFromClipper = false, LoadFromUser = true }).Validate());
        Assert.NotEqual(d, d with { LoadFromOther = true });
    }

    [Fact]
    public void Video_tagging_is_off_by_default_and_the_tag_name_is_checked()
    {
        var d = ClipperSettings.Default;
        Assert.False(d.TagVideos);
        Assert.Equal("cove-clipper_video", d.VideoTagName);
        Assert.Empty((d with { TagVideos = true, VideoTagName = "Clipped by me" }).Validate());
        Assert.NotEmpty((d with { VideoTagName = "  " }).Validate());
        Assert.NotEmpty((d with { VideoTagName = new string('x', 101) }).Validate());
        Assert.Equal("my tag", (d with { VideoTagName = "  my tag " }).Cleaned().VideoTagName);
    }
}
