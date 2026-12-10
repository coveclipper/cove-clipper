namespace Clipper.Folders;

/// <summary>
/// Server-side checks for the output folder (master plan section 3.1): default location, exists / writable /
/// can be created, free space. Paths always refer to the machine running Cove.
/// </summary>
public static class OutputFolders
{
    /// <summary>Warn when less than this is free (1 GiB).</summary>
    public const long LowSpaceBytes = 1L << 30;

    /// <summary><c>&lt;user Videos folder&gt;/Clipper</c>; never the source video's folder. Empty when no home folder is known.</summary>
    public static string DefaultFolder()
    {
        var videos = Environment.GetFolderPath(Environment.SpecialFolder.MyVideos);
        if (string.IsNullOrWhiteSpace(videos))
        {
            var home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
            if (string.IsNullOrWhiteSpace(home)) return "";
            videos = Path.Combine(home, "Videos");
        }
        return Path.Combine(videos, "Clipper");
    }

    private static FolderStatus Invalid(string path, string problem) => new(path, false, false, false, null, false, problem);

    /// <summary>Checks <paramref name="path"/>; with <paramref name="create"/> it also creates a missing folder.</summary>
    public static FolderStatus Check(string? path, bool create = false)
    {
        var raw = path?.Trim() ?? "";
        if (raw.Length == 0) return Invalid("", "Output folder is not set.");
        if (raw.Contains('\0')) return Invalid(raw, "The folder path contains an invalid character.");
        if (!Path.IsPathRooted(raw))
            return Invalid(raw, "Use a full folder path, for example /home/me/Clips or D:\\Clips (on the computer running Cove).");

        string full;
        try
        {
            full = Path.GetFullPath(raw);
        }
        catch (Exception e) when (e is ArgumentException or NotSupportedException or PathTooLongException)
        {
            return Invalid(raw, "That is not a valid folder path.");
        }

        if (File.Exists(full)) return Invalid(full, "That path is a file, not a folder.");

        var exists = Directory.Exists(full);
        if (!exists && create)
        {
            try
            {
                Directory.CreateDirectory(full);
                exists = Directory.Exists(full);
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException or NotSupportedException or ArgumentException)
            {
                return Invalid(full, "Could not create the folder: " + e.Message);
            }
        }

        var anchor = exists ? full : NearestExistingFolder(full);
        var free = FreeSpace(anchor ?? full);
        var low = free is long f && f < LowSpaceBytes;

        if (exists)
        {
            var writable = IsWritable(full);
            return new FolderStatus(full, true, writable, false, free, low, writable ? null : "The folder is not writable.");
        }

        var canCreate = anchor is not null && IsWritable(anchor);
        return new FolderStatus(full, false, false, canCreate, free, low,
            canCreate ? null : "This folder does not exist and cannot be created here (no writable parent folder).");
    }

    private static string? NearestExistingFolder(string full)
    {
        var dir = Path.GetDirectoryName(full);
        while (!string.IsNullOrEmpty(dir))
        {
            if (File.Exists(dir)) return null; // a file is in the way: nothing below it can be created
            if (Directory.Exists(dir)) return dir;
            dir = Path.GetDirectoryName(dir);
        }
        return null;
    }

    private static bool IsWritable(string folder)
    {
        var probe = Path.Combine(folder, ".clipper-write-test-" + Guid.NewGuid().ToString("N"));
        try
        {
            using (new FileStream(probe, FileMode.CreateNew, FileAccess.Write, FileShare.None, 1, FileOptions.DeleteOnClose))
            {
            }
            return true;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or NotSupportedException or ArgumentException)
        {
            return false;
        }
    }

    private static long? FreeSpace(string path)
    {
        try
        {
            var root = Path.GetPathRoot(path);
            return string.IsNullOrEmpty(root) ? null : new DriveInfo(root).AvailableFreeSpace;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or ArgumentException or NotSupportedException)
        {
            return null;
        }
    }
}
