namespace Clipper.Ffmpeg;

/// <summary>Pure parsing of ffmpeg text output.</summary>
public static class EncoderParser
{
    /// <summary>
    /// Encoder names from <c>ffmpeg -encoders</c>. Data lines look like
    /// <c> V....D libx264   description</c>: a 6-character flag field, then the name.
    /// </summary>
    public static HashSet<string> ParseEncoders(string output)
    {
        var names = new HashSet<string>(StringComparer.Ordinal);
        var inList = false;
        foreach (var raw in output.Split('\n'))
        {
            var line = raw.TrimEnd('\r');
            if (!inList)
            {
                // The list starts after the "------" separator line.
                if (line.TrimStart().StartsWith("------", StringComparison.Ordinal)) inList = true;
                continue;
            }
            var t = line.TrimStart();
            if (t.Length < 8 || t[6] != ' ') continue;
            var flags = t[..6];
            if (flags[0] is not ('V' or 'A' or 'S') || flags.Any(c => !(char.IsLetter(c) || c == '.'))) continue;
            var rest = t[7..].TrimStart();
            var end = rest.IndexOf(' ');
            var name = end < 0 ? rest : rest[..end];
            if (name.Length > 0) names.Add(name);
        }
        return names;
    }

    /// <summary>First line of <c>ffmpeg -version</c>, e.g. <c>ffmpeg version 6.1.1</c>; the version token or null.</summary>
    public static string? ParseVersion(string output)
    {
        var first = output.Split('\n').FirstOrDefault()?.Trim();
        if (first is null || !first.StartsWith("ffmpeg version ", StringComparison.OrdinalIgnoreCase)) return null;
        var token = first["ffmpeg version ".Length..].Split(' ', StringSplitOptions.RemoveEmptyEntries).FirstOrDefault();
        return token;
    }

    /// <summary>Preferred AV1 encoder present in the list (SVT-AV1, else libaom), or null.</summary>
    public static string? ChooseAv1(ISet<string> encoders) =>
        encoders.Contains(FfmpegArgs.SvtAv1) ? FfmpegArgs.SvtAv1 :
        encoders.Contains(FfmpegArgs.AomAv1) ? FfmpegArgs.AomAv1 : null;

    /// <summary>GPU HEVC encoders present in the list, in probing order (NVIDIA, Intel, AMD, Apple).</summary>
    public static IReadOnlyList<string> GpuCandidates(ISet<string> encoders) =>
        FfmpegArgs.HevcGpuEncoders.Where(encoders.Contains).ToList();
}
