using Clipper.Folders;
using Xunit;

namespace Clipper.Tests;

/// <summary>Uses real temporary folders (no mocks): exists / missing / file / relative / create / writable / free space.</summary>
public sealed class OutputFoldersTests : IDisposable
{
    private readonly string _root = Path.Combine(Path.GetTempPath(), "clipper-tests-" + Guid.NewGuid().ToString("N"));

    public OutputFoldersTests() => Directory.CreateDirectory(_root);

    public void Dispose()
    {
        try { Directory.Delete(_root, true); } catch (IOException) { } catch (UnauthorizedAccessException) { }
    }

    [Fact]
    public void Existing_writable_folder_is_ok_and_leaves_no_probe_file()
    {
        var s = OutputFolders.Check(_root);
        Assert.True(s.Exists);
        Assert.True(s.Writable);
        Assert.False(s.CanCreate);
        Assert.Null(s.Problem);
        Assert.Empty(Directory.GetFileSystemEntries(_root));
        Assert.NotNull(s.FreeBytes);
    }

    [Fact]
    public void Missing_folder_with_writable_parent_can_be_created_but_is_not_created_by_a_plain_check()
    {
        var target = Path.Combine(_root, "a", "b");
        var s = OutputFolders.Check(target);
        Assert.False(s.Exists);
        Assert.True(s.CanCreate);
        Assert.Null(s.Problem);
        Assert.False(Directory.Exists(target));
    }

    [Fact]
    public void Create_makes_the_folder_including_parents()
    {
        var target = Path.Combine(_root, "x", "y", "z");
        var s = OutputFolders.Check(target, create: true);
        Assert.True(Directory.Exists(target));
        Assert.True(s.Exists);
        Assert.True(s.Writable);
        Assert.Null(s.Problem);
    }

    [Fact]
    public void Path_is_normalized()
    {
        var s = OutputFolders.Check(Path.Combine(_root, "q", "..") + Path.DirectorySeparatorChar);
        Assert.True(s.Exists);
        Assert.Equal(Path.GetFullPath(_root).TrimEnd(Path.DirectorySeparatorChar), s.Path.TrimEnd(Path.DirectorySeparatorChar));
    }

    [Fact]
    public void A_file_is_not_a_folder()
    {
        var file = Path.Combine(_root, "f.txt");
        File.WriteAllText(file, "x");
        var s = OutputFolders.Check(file);
        Assert.False(s.Exists);
        Assert.Equal("That path is a file, not a folder.", s.Problem);
    }

    [Theory]
    [InlineData(null, "Output folder is not set.")]
    [InlineData("", "Output folder is not set.")]
    [InlineData("   ", "Output folder is not set.")]
    public void Empty_path_is_reported(string? path, string problem) => Assert.Equal(problem, OutputFolders.Check(path).Problem);

    [Theory]
    [InlineData("relative/folder")]
    [InlineData("clips")]
    [InlineData("..")]
    public void Relative_paths_are_rejected(string path)
    {
        var s = OutputFolders.Check(path);
        Assert.NotNull(s.Problem);
        Assert.StartsWith("Use a full folder path", s.Problem);
        Assert.False(s.CanCreate);
    }

    [Fact]
    public void Nul_character_is_rejected() => Assert.NotNull(OutputFolders.Check(_root + "\0x").Problem);

    [Fact]
    public void Folder_below_a_file_cannot_be_created()
    {
        var file = Path.Combine(_root, "f.txt");
        File.WriteAllText(file, "x");
        var s = OutputFolders.Check(Path.Combine(file, "sub"));
        Assert.False(s.Exists);
        Assert.False(s.CanCreate);
        Assert.NotNull(s.Problem);
    }

    [Fact]
    public void Default_folder_ends_with_Clipper_and_is_absolute_when_known()
    {
        var d = OutputFolders.DefaultFolder();
        if (d.Length == 0) return; // no home folder in this environment
        Assert.True(Path.IsPathRooted(d));
        Assert.Equal("Clipper", Path.GetFileName(d));
    }
}
