using Clipper.Ffmpeg;
using Clipper.Folders;
using Clipper.Jobs;
using Clipper.Settings;
using Clipper.Sources;
using Clipper.Templates;
using Xunit;
using static Clipper.Tests.JobTestSupport;

namespace Clipper.Tests;

/// <summary>Planning is pure apart from two injected file-system functions, so these tests use fakes and run anywhere.</summary>
public sealed class JobPlannerTests
{
    private readonly string _folder = Path.Combine(Path.GetTempPath(), "clipper-plan-out");
    private readonly string _sourcePath = Path.Combine(Path.GetTempPath(), "media", "Films", "Holiday Trip.mkv");
    private readonly HashSet<string> _existing = new();
    private int _folderChecks;
    private FolderStatus? _folderStatus;

    private JobPlanner Planner() => new(
        p => _existing.Contains(p),
        p =>
        {
            _folderChecks++;
            return _folderStatus ?? new FolderStatus(_folder, true, true, false, 1L << 40, false, null);
        });

    private PlanResult Plan(SubmitJobRequest? request, VideoSourceInfo? source = null, FfmpegCapabilities? caps = null, DateTime? now = null) =>
        Planner().Plan("abcd1234", source ?? Source(_sourcePath), request, caps ?? Caps(), "ffmpeg", now ?? new DateTime(2026, 12, 7, 9, 5, 3));

    private SubmitOptions Opts(string template = ClipperSettingsDefault, ClipMode mode = ClipMode.Reencode, VideoCodec codec = VideoCodec.X264,
        CollisionPolicy policy = CollisionPolicy.AddNumber, string nameBase = "source") =>
        Options(_folder, template, mode, codec, Resolution.P480, policy, nameBase);

    private const string ClipperSettingsDefault = "{{name}}_{{nn}}_{{in}}-{{out}}";

    private static void AssertError(PlanResult r, string fragment)
    {
        Assert.Null(r.Plan);
        Assert.Contains(r.Errors, e => e.Contains(fragment, StringComparison.Ordinal));
    }

    [Fact]
    public void Plans_every_clip_with_the_default_template()
    {
        var r = Plan(Request(Opts(), Clip("", 10, 65), Clip("Two", 120, 185.5)), Source(_sourcePath, duration: 300));
        Assert.Empty(r.Errors);
        var plan = r.Plan!;
        Assert.Equal(new[] { "Holiday Trip_01_00h00m10s-00h01m05s.mp4", "Holiday Trip_02_00h02m00s-00h03m05s.mp4" }, plan.Clips.Select(c => c.RelativePath));
        Assert.Equal(Path.Combine(_folder, "Holiday Trip_01_00h00m10s-00h01m05s.mp4"), plan.Clips[0].Destination);
        Assert.All(plan.Clips, c => { Assert.False(c.Skipped); Assert.False(c.Overwrites); });
        Assert.Equal(new[] { 1, 2 }, plan.Clips.Select(c => c.Index));
        Assert.Equal("mp4", plan.Extension);
        Assert.Equal(_folder, plan.OutputFolder);
        Assert.Equal("abcd1234", plan.JobId);
        Assert.Equal(_sourcePath, plan.SourcePath);
        Assert.Equal("ffmpeg", plan.FfmpegPath);
    }

    [Fact]
    public void Quality_is_passed_through_for_reencodes()
    {
        var r = Plan(Request(Opts() with { Crf = 19 }, Clip("", 1, 2)));
        Assert.Equal(19, r.Plan!.Options.Crf);
    }

    [Theory]
    [InlineData(VideoCodec.X264, 52)]
    [InlineData(VideoCodec.X264, -1)]
    [InlineData(VideoCodec.Av1, 64)]
    public void Out_of_range_quality_is_refused(VideoCodec codec, int crf) =>
        AssertError(Plan(Request(Opts(codec: codec) with { Crf = crf }, Clip("", 1, 2))), "Quality (CRF)");

    [Fact]
    public void Av1_accepts_quality_up_to_63() =>
        Assert.Equal(63, Plan(Request(Opts(codec: VideoCodec.Av1) with { Crf = 63 }, Clip("", 1, 2))).Plan!.Options.Crf);

    [Fact]
    public void Lossless_ignores_quality_even_when_it_is_out_of_range()
    {
        var r = Plan(Request(Opts(mode: ClipMode.Lossless) with { Crf = 999 }, Clip("", 1, 2)));
        Assert.Null(r.Plan!.Options.Crf);
    }

    [Fact]
    public void Subfolders_in_the_template_become_folders_below_the_output_folder()
    {
        var r = Plan(Request(Opts("{{name}}/{{clip}}_{{nn}}"), Clip("Intro", 1, 2), Clip("Outro", 3, 4)));
        var plan = r.Plan!;
        Assert.Equal(Path.Combine(_folder, "Holiday Trip", "Intro_01.mp4"), plan.Clips[0].Destination);
        Assert.Equal(Path.Combine(_folder, "Holiday Trip", "Outro_02.mp4"), plan.Clips[1].Destination);
    }

    [Fact]
    public void Name_from_title_uses_the_cove_title_and_falls_back_to_the_file_name()
    {
        var clips = new[] { Clip("", 1, 2) };
        Assert.Equal("The Big Trip_01.mp4", Plan(Request(Opts("{{name}}_{{nn}}", nameBase: "title"), clips)).Plan!.Clips[0].RelativePath);
        Assert.Equal("Holiday Trip_01.mp4", Plan(Request(Opts("{{name}}_{{nn}}", nameBase: "title"), clips), Source(_sourcePath, title: null)).Plan!.Clips[0].RelativePath);
        Assert.Equal("Holiday Trip_01.mp4", Plan(Request(Opts("{{name}}_{{nn}}", nameBase: "source"), clips)).Plan!.Clips[0].RelativePath);
    }

    [Fact]
    public void Lossless_keeps_the_source_container_and_reports_lossless_values_to_the_template()
    {
        var r = Plan(Request(Opts("{{mode}}_{{codec}}_{{res}}", ClipMode.Lossless, VideoCodec.Av1), Clip("", 1, 2)));
        Assert.Equal("lossless_lossless_source.mkv", r.Plan!.Clips[0].RelativePath);
        Assert.Equal("mkv", r.Plan.Extension);
        var reencode = Plan(Request(Opts("{{mode}}_{{codec}}_{{res}}", ClipMode.Reencode, VideoCodec.X265), Clip("", 1, 2)));
        Assert.Equal("reencode_x265_480p.mp4", reencode.Plan!.Clips[0].RelativePath);
    }

    [Fact]
    public void Date_time_and_job_id_variables_use_the_submit_time()
    {
        var r = Plan(Request(Opts("{{y}}-{{MM}}-{{dd}}_{{HH}}{{mm}}{{ss}}_{{jobId}}"), Clip("", 1, 2)), now: new DateTime(2026, 12, 7, 9, 5, 3));
        Assert.Equal("2026-12-07_090503_abcd1234.mp4", r.Plan!.Clips[0].RelativePath);
    }

    [Fact]
    public void Illegal_characters_in_clip_names_cannot_create_folders_or_escape()
    {
        var r = Plan(Request(Opts("{{clip}}"), Clip("Big/Intro: part 1", 1, 2), Clip("../../evil", 3, 4)));
        Assert.Empty(r.Errors);
        foreach (var c in r.Plan!.Clips)
        {
            Assert.StartsWith(_folder + Path.DirectorySeparatorChar, c.Destination, StringComparison.Ordinal);
            Assert.Equal(_folder, Path.GetDirectoryName(c.Destination));
        }
        Assert.Equal("Big_Intro_ part 1.mp4", r.Plan.Clips[0].RelativePath);
    }

    [Theory]
    [InlineData(CollisionPolicy.AddNumber)]
    [InlineData(CollisionPolicy.Skip)]
    [InlineData(CollisionPolicy.Overwrite)]
    public void Clips_of_one_job_never_share_a_file_whatever_the_policy(CollisionPolicy policy)
    {
        var r = Plan(Request(Opts("{{name}}", policy: policy), Clip("", 1, 2), Clip("", 3, 4), Clip("", 5, 6)));
        var plan = r.Plan!;
        Assert.Equal(new[] { "Holiday Trip.mp4", "Holiday Trip (2).mp4", "Holiday Trip (3).mp4" }, plan.Clips.Select(c => Path.GetFileName(c.Destination)));
        Assert.All(plan.Clips, c => { Assert.False(c.Skipped); Assert.False(c.Overwrites); });
    }

    [Fact]
    public void An_existing_file_follows_the_collision_policy()
    {
        _existing.Add(Path.Combine(_folder, "Holiday Trip.mp4"));
        var clips = new[] { Clip("", 1, 2) };

        var number = Plan(Request(Opts("{{name}}", policy: CollisionPolicy.AddNumber), clips)).Plan!;
        Assert.Equal("Holiday Trip (2).mp4", Path.GetFileName(number.Clips[0].Destination));

        var skip = Plan(Request(Opts("{{name}}", policy: CollisionPolicy.Skip), clips)).Plan!;
        Assert.True(skip.Clips[0].Skipped);
        Assert.Null(skip.Clips[0].Destination);
        Assert.Contains(skip.Warnings, w => w.Contains("skipped", StringComparison.Ordinal));

        var over = Plan(Request(Opts("{{name}}", policy: CollisionPolicy.Overwrite), clips)).Plan!;
        Assert.True(over.Clips[0].Overwrites);
        Assert.Equal(Path.Combine(_folder, "Holiday Trip.mp4"), over.Clips[0].Destination);
        Assert.Contains(over.Warnings, w => w.Contains("replace", StringComparison.Ordinal));
    }

    [Fact]
    public void Numbering_skips_names_that_exist_or_are_planned_earlier()
    {
        _existing.Add(Path.Combine(_folder, "Holiday Trip.mp4"));
        _existing.Add(Path.Combine(_folder, "Holiday Trip (2).mp4"));
        var r = Plan(Request(Opts("{{name}}"), Clip("", 1, 2), Clip("", 3, 4)));
        Assert.Equal(new[] { "Holiday Trip (3).mp4", "Holiday Trip (4).mp4" }, r.Plan!.Clips.Select(c => Path.GetFileName(c.Destination)));
    }

    [Fact]
    public void Missing_request_options_or_clips_are_reported()
    {
        AssertError(Plan(null), "options are missing");
        AssertError(Plan(new SubmitJobRequest(new[] { Clip("", 1, 2) }, null)), "options are missing");
        AssertError(Plan(new SubmitJobRequest(null, Opts())), "at least one clip");
        AssertError(Plan(Request(Opts())), "at least one clip");
    }

    [Fact]
    public void Too_many_clips_are_refused()
    {
        var clips = Enumerable.Range(0, JobPlanner.MaxClips + 1).Select(i => Clip("", i, i + 0.5)).ToArray();
        var longSource = Source(_sourcePath, duration: 1000);
        AssertError(Plan(Request(Opts(), clips), longSource), "at most 200 clips");
        Assert.NotNull(Plan(Request(Opts(), clips.Take(JobPlanner.MaxClips).ToArray()), longSource).Plan);
    }

    [Theory]
    [InlineData(-1.0, 5.0, "in point can't be negative")]
    [InlineData(5.0, 5.0, "out point must be after")]
    [InlineData(6.0, 5.0, "out point must be after")]
    [InlineData(100.0, 120.0, "in point is at or after the end")]
    [InlineData(1.0, 1.05, "shorter than 0.1 seconds")]
    [InlineData(double.NaN, 5.0, "must be numbers")]
    [InlineData(1.0, double.PositiveInfinity, "must be numbers")]
    public void Bad_clip_times_are_reported_with_the_clip_number(double from, double to, string fragment)
    {
        var r = Plan(Request(Opts(), Clip("", 1, 2), Clip("", from, to)));
        Assert.Null(r.Plan);
        Assert.Contains(r.Errors, e => e.StartsWith("Clip 2:", StringComparison.Ordinal) && e.Contains(fragment, StringComparison.Ordinal));
        Assert.DoesNotContain(r.Errors, e => e.StartsWith("Clip 1:", StringComparison.Ordinal));
    }

    [Fact]
    public void A_file_name_cut_to_the_length_limit_is_reported_as_a_warning_for_that_clip()
    {
        var r = Plan(Request(Opts("{{clip}}_{{name}}"), Clip("", 1, 2), Clip(new string('n', 190), 3, 4)));
        Assert.Contains(r.Plan!.Warnings, w => w.StartsWith("Clip 2:", StringComparison.Ordinal) && w.Contains("200 characters", StringComparison.Ordinal));
        Assert.DoesNotContain(r.Plan.Warnings, w => w.StartsWith("Clip 1:", StringComparison.Ordinal));
        Assert.True(Path.GetFileName(r.Plan.Clips[1].RelativePath).Length <= 200);
    }

    [Fact]
    public void Clips_are_numbered_and_processed_in_video_order_whatever_order_the_rows_were_added()
    {
        var r = Plan(Request(Opts("{{nn}}_{{clip}}_{{in}}-{{out}}"), Clip("late", 50, 60), Clip("first", 10, 20), Clip("mid", 30, 40)));
        var plan = r.Plan!;
        Assert.Equal(new[] { "first", "mid", "late" }, plan.Clips.Select(c => c.Name));
        Assert.Equal(new[] { 1, 2, 3 }, plan.Clips.Select(c => c.Index));
        Assert.StartsWith("01_first_", Path.GetFileName(plan.Clips[0].RelativePath), StringComparison.Ordinal);
        Assert.StartsWith("03_late_", Path.GetFileName(plan.Clips[2].RelativePath), StringComparison.Ordinal);
    }

    [Fact]
    public void Clips_that_start_together_keep_the_order_they_were_sent_in_after_the_end_time()
    {
        var r = Plan(Request(Opts("{{nn}}_{{clip}}"), Clip("longer", 10, 40), Clip("shorter", 10, 20), Clip("twin-a", 10, 20), Clip("twin-b", 10, 20)));
        Assert.Equal(new[] { "shorter", "twin-a", "twin-b", "longer" }, r.Plan!.Clips.Select(c => c.Name));
    }

    [Fact]
    public void Row_errors_name_the_row_by_its_position_in_the_panel_not_its_video_order()
    {
        // Row 1 is the later clip and is the broken one: the message must say Clip 1.
        AssertError(Plan(Request(Opts(), Clip("", 50, 40), Clip("", 10, 20))), "Clip 1:");
    }

    [Fact]
    public void An_out_point_past_the_end_is_cut_back_with_a_warning()
    {
        var r = Plan(Request(Opts(), Clip("", 10, 20), Clip("", 90, 130)));
        var plan = r.Plan!;
        Assert.Equal(100.0, plan.Clips[1].OutSec);
        Assert.Equal(20.0, plan.Clips[0].OutSec);
        Assert.Contains(plan.Warnings, w => w.StartsWith("Clip 2:", StringComparison.Ordinal) && w.Contains("00:01:40.000", StringComparison.Ordinal));
        Assert.DoesNotContain(plan.Warnings, w => w.StartsWith("Clip 1:", StringComparison.Ordinal));
    }

    [Fact]
    public void A_clip_that_is_too_short_after_cutting_back_is_refused()
    {
        var r = Plan(Request(Opts(), Clip("", 99.95, 130)));
        AssertError(r, "shorter than 0.1 seconds");
    }

    [Fact]
    public void A_clip_of_exactly_the_minimum_length_is_accepted() =>
        Assert.NotNull(Plan(Request(Opts(), Clip("", 1, 1.1))).Plan);

    [Fact]
    public void A_clip_may_end_a_little_after_the_scanned_duration_but_unknown_duration_is_not_checked()
    {
        Assert.NotNull(Plan(Request(Opts(), Clip("", 90, 100.4))).Plan);
        Assert.NotNull(Plan(Request(Opts(), Clip("", 90, 5000)), Source(_sourcePath, duration: 0)).Plan);
    }

    [Fact]
    public void Very_long_clip_names_are_refused()
    {
        AssertError(Plan(Request(Opts(), Clip(new string('x', JobPlanner.MaxClipNameLength + 1), 1, 2))), "name is too long");
        Assert.NotNull(Plan(Request(Opts(), Clip(new string('x', JobPlanner.MaxClipNameLength), 1, 2))).Plan);
    }

    [Fact]
    public void Template_errors_are_reported_before_anything_is_created()
    {
        AssertError(Plan(Request(Opts("{{nope}}"), Clip("", 1, 2))), "nope");
        AssertError(Plan(Request(Opts("../{{nn}}"), Clip("", 1, 2))), "..");
        AssertError(Plan(Request(Opts("{{#if clip}}x"), Clip("", 1, 2))), "if");
        AssertError(Plan(Request(Opts(new string('a', 501)), Clip("", 1, 2))), "too long");
        Assert.Equal(0, _folderChecks);
    }

    [Fact]
    public void A_missing_template_uses_the_default_and_an_empty_one_falls_back_to_a_generated_name()
    {
        var noTemplate = Request(Opts() with { Template = null }, Clip("", 1, 2));
        Assert.Equal("Holiday Trip_01_00h00m01s-00h00m02s.mp4", Plan(noTemplate).Plan!.Clips[0].RelativePath);
        Assert.Equal("Holiday Trip_01.mp4", Plan(Request(Opts(""), Clip("", 1, 2))).Plan!.Clips[0].RelativePath);
    }

    [Fact]
    public void Name_from_must_be_source_or_title()
    {
        AssertError(Plan(Request(Opts(nameBase: "other"), Clip("", 1, 2))), "Name from");
        Assert.NotNull(Plan(Request(Opts() with { NameBase = null }, Clip("", 1, 2))).Plan);
    }

    [Fact]
    public void Sources_that_cannot_be_clipped_are_refused()
    {
        var req = Request(Opts(), Clip("", 1, 2));
        AssertError(Plan(req, Source(_sourcePath, inArchive: true)), "inside an archive");
        AssertError(Plan(req, Source(_sourcePath, exists: false)), "missing from disk");
    }

    [Fact]
    public void Missing_ffmpeg_blocks_every_mode()
    {
        var caps = FfmpegCapabilities.Missing("ffmpeg was not found at X.");
        AssertError(Plan(Request(Opts(), Clip("", 1, 2)), caps: caps), "ffmpeg was not found at X.");
        AssertError(Plan(Request(Opts(mode: ClipMode.Lossless), Clip("", 1, 2)), caps: caps), "ffmpeg was not found at X.");
    }

    [Fact]
    public void An_unavailable_codec_is_refused_with_its_reason_but_lossless_ignores_the_codec()
    {
        var clips = new[] { Clip("", 1, 2) };
        var gpu = Request(Opts(codec: VideoCodec.X265Gpu), clips);
        var r = Plan(gpu);
        AssertError(r, "x265gpu codec is not available");
        Assert.Contains(r.Errors, e => e.Contains("No working GPU encoder.", StringComparison.Ordinal));
        Assert.NotNull(Plan(Request(Opts(mode: ClipMode.Lossless, codec: VideoCodec.X265Gpu), clips)).Plan);
        Assert.NotNull(Plan(gpu, caps: Caps(new CodecAvailability(true, "hevc_nvenc", null))).Plan);
    }

    [Fact]
    public void Unknown_enum_values_are_refused()
    {
        AssertError(Plan(Request(Opts(mode: (ClipMode)99), Clip("", 1, 2))), "Unknown mode");
        AssertError(Plan(Request(Opts(codec: (VideoCodec)99), Clip("", 1, 2))), "Unknown codec");
        AssertError(Plan(Request(Opts(policy: (CollisionPolicy)99), Clip("", 1, 2))), "Unknown collision policy");
    }

    [Fact]
    public void Folder_problems_are_reported_and_low_space_is_only_a_warning()
    {
        _folderStatus = new FolderStatus("/nope", false, false, false, null, false, "That folder can't be created.");
        AssertError(Plan(Request(Opts(), Clip("", 1, 2))), "can't be created");

        _folderStatus = new FolderStatus(_folder, true, true, false, 1000, true, null);
        var ok = Plan(Request(Opts(), Clip("", 1, 2)));
        Assert.NotNull(ok.Plan);
        Assert.Contains(ok.Plan!.Warnings, w => w.Contains("low on free space", StringComparison.Ordinal));
    }

    [Fact]
    public void The_folder_is_only_checked_and_created_once_everything_else_is_valid()
    {
        Plan(Request(Opts(), Clip("", 5, 5)));
        Assert.Equal(0, _folderChecks);
        Plan(Request(Opts(), Clip("", 1, 2)));
        Assert.Equal(1, _folderChecks);
    }

    [Fact]
    public void A_blank_folder_means_the_server_default_and_an_unknown_default_is_an_error()
    {
        var def = OutputFolders.DefaultFolder();
        var r = Planner().Plan("abcd1234", Source(_sourcePath), Request(Options("  "), Clip("", 1, 2)), Caps(), "ffmpeg", DateTime.Now);
        if (def.Length == 0) Assert.Null(r.Plan);
        else Assert.NotNull(r.Plan);
    }

    [Fact]
    public void Path_too_long_for_the_partial_file_is_reported_per_clip()
    {
        var longFolder = Path.Combine(_folder, new string('a', 300));
        _folderStatus = new FolderStatus(longFolder, true, true, false, 1L << 40, false, null);
        var r = Plan(Request(Options(longFolder), Clip("", 1, 2)));
        AssertError(r, "Clip 1:");
        Assert.Contains(r.Errors, e => e.Contains("too long", StringComparison.Ordinal));
    }

    [Theory]
    [InlineData("/a/b/clip.mp4", "/a/b/clip.partial.mp4")]
    [InlineData("/a/b.c/clip", "/a/b.c/clip.partial")]
    [InlineData("/a/clip.one.mkv", "/a/clip.one.partial.mkv")]
    public void Partial_names_keep_the_real_extension_last(string destination, string expected) =>
        Assert.Equal(expected.Replace('/', Path.DirectorySeparatorChar), JobPlanner.PartialPath(destination.Replace('/', Path.DirectorySeparatorChar)));

    [Theory]
    [InlineData("Holiday Trip.mkv", "Holiday Trip", "mkv")]
    [InlineData("a.b.c.mp4", "a.b.c", "mp4")]
    [InlineData(".hidden", ".hidden", "")]
    [InlineData("noext", "noext", "")]
    public void Source_names_split_like_the_panel_preview(string name, string stem, string ext) =>
        Assert.Equal((stem, ext), JobPlanner.SplitName(name));
}
