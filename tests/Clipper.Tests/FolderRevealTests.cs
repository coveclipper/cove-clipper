using System.Diagnostics;
using Clipper.Jobs;
using Xunit;

namespace Clipper.Tests;

public sealed class FolderRevealTests
{
    private static readonly string Folder = Path.Combine(Path.GetTempPath(), "clips out");

    [Theory]
    [InlineData(RevealPlatform.Windows, "explorer.exe")]
    [InlineData(RevealPlatform.MacOs, "open")]
    [InlineData(RevealPlatform.Linux, "xdg-open")]
    public void The_command_matches_the_platform_and_passes_the_path_as_one_argument(RevealPlatform platform, string program)
    {
        var psi = FolderReveal.BuildStartInfo(Folder, platform);
        Assert.Equal(program, psi.FileName);
        Assert.Equal(new[] { Folder }, psi.ArgumentList);
        Assert.False(psi.UseShellExecute);
    }

    [Fact]
    public void A_path_with_shell_characters_stays_a_single_argument()
    {
        var odd = Path.Combine(Path.GetTempPath(), "a & b; $(x) \"q\"");
        Assert.Equal(new[] { odd }, FolderReveal.BuildStartInfo(odd, RevealPlatform.Linux).ArgumentList);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("relative/folder")]
    public void Missing_or_relative_folders_are_refused_without_starting_anything(string? folder)
    {
        var started = false;
        var r = FolderReveal.Open(folder, RevealPlatform.Linux, (_, _) => { started = true; return null; }, _ => true);
        Assert.False(r.Opened);
        Assert.False(started);
        Assert.NotNull(r.Error);
    }

    [Fact]
    public void A_folder_that_does_not_exist_is_reported_and_not_opened()
    {
        var started = false;
        var r = FolderReveal.Open(Folder, RevealPlatform.Windows, (_, _) => { started = true; return null; }, _ => false);
        Assert.False(r.Opened);
        Assert.False(started);
        Assert.Contains("does not exist", r.Error);
    }

    [Fact]
    public void An_existing_folder_is_opened_once_with_the_right_command()
    {
        ProcessStartInfo? seen = null;
        var calls = 0;
        var r = FolderReveal.Open(Folder, RevealPlatform.MacOs, (psi, _) => { seen = psi; calls++; return null; }, _ => true);
        Assert.True(r.Opened);
        Assert.Null(r.Error);
        Assert.Equal(1, calls);
        Assert.Equal("open", seen!.FileName);
        Assert.Equal(new[] { Folder }, seen.ArgumentList);
    }

    [Fact]
    public void A_start_failure_becomes_the_error()
    {
        var r = FolderReveal.Open(Folder, RevealPlatform.Linux, (_, _) => "no desktop", _ => true);
        Assert.False(r.Opened);
        Assert.Equal("no desktop", r.Error);
    }
}
