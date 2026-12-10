using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;

namespace Clipper.Jobs;

public enum RevealPlatform { Windows, MacOs, Linux }

public sealed record RevealResult(bool Opened, string? Error)
{
    public static RevealResult Ok() => new(true, null);
    public static RevealResult Fail(string error) => new(false, error);
}

/// <summary>
/// Opens a folder in the file manager of the computer that runs Cove (a web page cannot do that itself).
/// The folder is never taken from the client: the caller passes the output folder stored with a job.
/// No Cove types here, so it is unit tested.
/// </summary>
public static class FolderReveal
{
    /// <summary>How long to wait for xdg-open / open to report a failure (they exit quickly when nothing can open the folder).</summary>
    public static readonly TimeSpan CheckWindow = TimeSpan.FromSeconds(2);

    public static RevealPlatform CurrentPlatform() =>
        RuntimeInformation.IsOSPlatform(OSPlatform.Windows) ? RevealPlatform.Windows
        : RuntimeInformation.IsOSPlatform(OSPlatform.OSX) ? RevealPlatform.MacOs
        : RevealPlatform.Linux;

    /// <summary>The command that shows the folder. The path is one argument (never joined into a shell string).</summary>
    public static ProcessStartInfo BuildStartInfo(string folder, RevealPlatform platform)
    {
        var psi = new ProcessStartInfo
        {
            FileName = platform switch { RevealPlatform.Windows => "explorer.exe", RevealPlatform.MacOs => "open", _ => "xdg-open" },
            UseShellExecute = false,
            CreateNoWindow = true,
        };
        psi.ArgumentList.Add(folder);
        return psi;
    }

    /// <summary>
    /// Opens <paramref name="folder"/>. <paramref name="start"/> runs the process and returns an error text, or null on success
    /// (injected for tests; the default is <see cref="StartProcess"/>).
    /// </summary>
    public static RevealResult Open(string? folder, RevealPlatform platform, Func<ProcessStartInfo, RevealPlatform, string?>? start = null, Func<string, bool>? exists = null)
    {
        if (string.IsNullOrWhiteSpace(folder) || !Path.IsPathRooted(folder))
            return RevealResult.Fail("This job has no valid output folder to open.");
        if (!(exists ?? Directory.Exists)(folder))
            return RevealResult.Fail("The folder does not exist (yet). It is created when the first clip is written.");
        var error = (start ?? StartProcess)(BuildStartInfo(folder, platform), platform);
        return error is null ? RevealResult.Ok() : RevealResult.Fail(error);
    }

    private static string? StartProcess(ProcessStartInfo psi, RevealPlatform platform)
    {
        const string noManager = "Cove could not open a file manager on the computer it runs on (is it a server without a desktop?). Use Copy folder path instead.";
        try
        {
            using var process = Process.Start(psi);
            if (process is null) return noManager;
            // explorer.exe returns 1 even when it works, so only the other platforms are checked.
            if (platform != RevealPlatform.Windows && process.WaitForExit(CheckWindow) && process.ExitCode != 0) return noManager;
            return null;
        }
        catch (Exception e) when (e is Win32Exception or InvalidOperationException or PlatformNotSupportedException)
        {
            return noManager;
        }
    }
}
