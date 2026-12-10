using System.Text.Json.Serialization;

namespace Clipper.Templates;

/// <summary>What to do when the rendered file already exists.</summary>
[JsonConverter(typeof(JsonStringEnumConverter<CollisionPolicy>))]
public enum CollisionPolicy
{
    /// <summary>Use <c>name (2).ext</c>, <c>name (3).ext</c>... (default).</summary>
    [JsonStringEnumMemberName("addNumber")] AddNumber,
    /// <summary>Do not export that clip.</summary>
    [JsonStringEnumMemberName("skip")] Skip,
    /// <summary>Replace the existing file.</summary>
    [JsonStringEnumMemberName("overwrite")] Overwrite,
}

/// <param name="Path">Absolute destination path, or null when skipped or invalid.</param>
/// <param name="Skipped">Policy is skip and the file already exists: do not export this clip.</param>
/// <param name="Overwrites">Policy is overwrite and the file already exists.</param>
public sealed record ResolvedPath(string? Path, bool Skipped, bool Overwrites, IReadOnlyList<string> Errors);

/// <summary>
/// Joins the output folder and a rendered relative path, re-verifies that the result stays inside the folder and applies
/// the collision policy. File-system access is injected. Port of ui/src/template/resolve.ts.
/// </summary>
public static class OutputPaths
{
    /// <summary>Longest full path accepted by default (Windows MAX_PATH is 260 including the terminator).</summary>
    public const int DefaultMaxPathLength = 259;

    /// <summary>Room kept for the <c>.partial</c> marker the job runner adds to the file name.</summary>
    public const int PartialSuffixLength = 8;

    private static ResolvedPath Fail(string error) => new(null, false, false, new[] { error });

    private static bool IsWindowsStyle(string folder)
    {
        var drive = folder.Length >= 2 && folder[1] == ':' && ((folder[0] >= 'A' && folder[0] <= 'Z') || (folder[0] >= 'a' && folder[0] <= 'z'));
        return drive || folder.StartsWith("\\\\", StringComparison.Ordinal) || (folder.Contains('\\') && !folder.Contains('/'));
    }

    /// <param name="exists">True when a file or folder already exists at the absolute path. Include names already planned
    /// for earlier clips of the same job so two clips never get the same file.</param>
    public static ResolvedPath Resolve(
        string outputFolder,
        string relativePath,
        CollisionPolicy policy,
        Func<string, bool> exists,
        int maxPathLength = DefaultMaxPathLength)
    {
        var folder = outputFolder.Trim();
        if (folder.Length == 0) return Fail("Output folder is not set.");
        if (!PathSanitizer.IsSafeRelativePath(relativePath)) return Fail("The file name \"" + relativePath + "\" is not a safe relative path.");

        var windows = IsWindowsStyle(folder);
        var sep = windows ? '\\' : '/';
        var baseDir = windows ? folder.Replace('/', '\\') : folder;
        var end = baseDir.Length;
        while (end > 0 && baseDir[end - 1] == sep) end--;
        baseDir = baseDir.Substring(0, end);

        var segments = relativePath.Split('/');
        var fileName = segments[segments.Length - 1];
        var dir = segments.Length > 1 ? baseDir + sep + string.Join(sep, segments, 0, segments.Length - 1) : baseDir;
        string Make(string name) => dir + sep + name;

        // Defense in depth: the lexical result must still be inside the output folder.
        var full = Make(fileName);
        var comparison = windows ? StringComparison.OrdinalIgnoreCase : StringComparison.Ordinal;
        if (!full.StartsWith(baseDir + sep, comparison)) return Fail("The output path would leave the output folder.");

        ResolvedPath Accept(string path, bool overwrites = false)
        {
            var length = path.Length + PartialSuffixLength;
            return length > maxPathLength
                ? Fail("The path is too long (" + length + " of " + maxPathLength + " characters).")
                : new ResolvedPath(path, false, overwrites, Array.Empty<string>());
        }

        if (!exists(full)) return Accept(full);
        if (policy == CollisionPolicy.Skip) return new ResolvedPath(null, true, false, Array.Empty<string>());
        if (policy == CollisionPolicy.Overwrite) return Accept(full, overwrites: true);

        var dot = fileName.LastIndexOf('.');
        var stem = dot > 0 ? fileName.Substring(0, dot) : fileName;
        var ext = dot > 0 ? fileName.Substring(dot) : "";
        for (var n = 2; n <= 9999; n++)
        {
            var candidate = Make(stem + " (" + n + ")" + ext);
            if (!exists(candidate)) return Accept(candidate);
        }
        return Fail("Could not find a free file name for \"" + fileName + "\".");
    }
}
