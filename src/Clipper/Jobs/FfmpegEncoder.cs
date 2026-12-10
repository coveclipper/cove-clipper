using System.Diagnostics;

namespace Clipper.Jobs;

/// <param name="ExitCode">ffmpeg's exit code (-1 when it had to be stopped for taking too long).</param>
/// <param name="ErrorTail">The last lines ffmpeg wrote to stderr (warnings and errors only; the log level is "warning").</param>
public sealed record EncodeResult(int ExitCode, string ErrorTail, bool TimedOut);

/// <summary>Runs one ffmpeg command. An interface so the job runner can be tested without ffmpeg.</summary>
public interface IClipEncoder
{
    /// <param name="clipSeconds">Length of the clip, used to turn ffmpeg's position into a 0..1 progress.</param>
    /// <param name="onProgress">Called with 0..1 as ffmpeg reports its position (from another thread).</param>
    /// <exception cref="OperationCanceledException">After <paramref name="ct"/> was canceled and ffmpeg has stopped.</exception>
    Task<EncodeResult> EncodeAsync(
        string ffmpegPath, IReadOnlyList<string> args, double clipSeconds, Action<double> onProgress, CancellationToken ct);
}

/// <summary>
/// Runs ffmpeg as a child process with an argument list (never a shell string). Cancel asks ffmpeg to stop by writing
/// <c>q</c> to its stdin (a clean stop), and kills the process tree if it has not exited after <see cref="StopGrace"/>.
/// </summary>
public sealed class FfmpegEncoder : IClipEncoder
{
    public static readonly TimeSpan StopGrace = TimeSpan.FromSeconds(5);
    /// <summary>Hard cap per clip so a hung ffmpeg cannot block Cove's job queue forever.</summary>
    public static readonly TimeSpan MaxRuntime = TimeSpan.FromHours(12);
    public const int MaxTailLines = 20;

    public async Task<EncodeResult> EncodeAsync(
        string ffmpegPath, IReadOnlyList<string> args, double clipSeconds, Action<double> onProgress, CancellationToken ct)
    {
        var psi = new ProcessStartInfo(ffmpegPath)
        {
            RedirectStandardInput = true, // kept open (and unused) so that cancel can send "q"
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
            CreateNoWindow = true,
        };
        foreach (var a in args) psi.ArgumentList.Add(a);

        using var process = new Process { StartInfo = psi };
        var parser = new FfmpegProgressParser();
        var tail = new Queue<string>();
        process.OutputDataReceived += (_, e) =>
        {
            if (parser.Feed(e.Data) && clipSeconds > 0 && parser.OutTimeSeconds is { } position)
                onProgress(Math.Clamp(position / clipSeconds, 0, 1));
        };
        process.ErrorDataReceived += (_, e) =>
        {
            if (string.IsNullOrWhiteSpace(e.Data)) return;
            lock (tail)
            {
                tail.Enqueue(e.Data);
                while (tail.Count > MaxTailLines) tail.Dequeue();
            }
        };

        process.Start(); // Win32Exception when ffmpeg cannot be started; the runner reports it.
        process.BeginOutputReadLine();
        process.BeginErrorReadLine();
        var exited = process.WaitForExitAsync(); // also waits for the output streams to drain

        var timedOut = false;
        using var timeout = new CancellationTokenSource(MaxRuntime);
        using var onCancel = ct.Register(() => Stop(process, exited));
        using var onTimeout = timeout.Token.Register(() =>
        {
            timedOut = true;
            Stop(process, exited);
        });

        await exited;
        ct.ThrowIfCancellationRequested();

        string text;
        lock (tail) text = string.Join(Environment.NewLine, tail);
        return new EncodeResult(timedOut ? -1 : process.ExitCode, text, timedOut);
    }

    /// <summary>Asks ffmpeg to finish (stdin "q"), then kills it if it is still running after the grace period.</summary>
    private static void Stop(Process process, Task exited)
    {
        try
        {
            process.StandardInput.WriteLine("q");
            process.StandardInput.Flush();
        }
        catch (Exception e) when (e is IOException or InvalidOperationException or ObjectDisposedException)
        {
            // Already gone or stdin closed: the kill below still applies.
        }

        _ = Task.Run(async () =>
        {
            await Task.WhenAny(exited, Task.Delay(StopGrace));
            if (exited.IsCompleted) return;
            try { process.Kill(entireProcessTree: true); }
            catch (Exception e) when (e is InvalidOperationException or System.ComponentModel.Win32Exception or ObjectDisposedException)
            {
                // Exited between the check and the kill.
            }
        });
    }
}
