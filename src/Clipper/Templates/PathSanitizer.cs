using System.Text;

namespace Clipper.Templates;

/// <summary>
/// Filesystem sanitizing (pure). Port of ui/src/template/sanitize.ts; both run tests/vectors/template.json.
/// Ordinal and ASCII-only where case matters, so results match the TypeScript version exactly.
/// </summary>
public static class PathSanitizer
{
    /// <summary>Longest allowed path segment (folder or file name), in UTF-16 code units.</summary>
    public const int MaxSegmentLength = 200;

    private static readonly HashSet<string> Reserved = new(StringComparer.Ordinal)
    {
        "CON", "PRN", "AUX", "NUL",
        "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8", "COM9",
        "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
    };

    private const string Illegal = "<>:\"|?*\\/";

    private static bool IsControl(char c) => c <= '\u001f' || c == '\u007f';

    private static bool IsSpace(char c) =>
        c == ' ' || c == ' ' || (c >= ' ' && c <= ' ') || c == '　';

    public static string AsciiUpper(string s)
    {
        var sb = new StringBuilder(s.Length);
        foreach (var ch in s) sb.Append(ch >= 'a' && ch <= 'z' ? (char)(ch - 32) : ch);
        return sb.ToString();
    }

    public static string AsciiLower(string s)
    {
        var sb = new StringBuilder(s.Length);
        foreach (var ch in s) sb.Append(ch >= 'A' && ch <= 'Z' ? (char)(ch + 32) : ch);
        return sb.ToString();
    }

    /// <summary>
    /// Makes a variable value safe to embed in a name: controls become spaces, <c>&lt; &gt; : " | ? * \ /</c>
    /// become <c>_</c> (so a value can never create a folder), whitespace is collapsed and trimmed.
    /// </summary>
    public static string SanitizeValue(string value)
    {
        var sb = new StringBuilder(value.Length);
        var lastSpace = true; // drops leading spaces
        foreach (var ch in value)
        {
            if (IsControl(ch) || IsSpace(ch))
            {
                if (!lastSpace) sb.Append(' ');
                lastSpace = true;
                continue;
            }
            sb.Append(Illegal.IndexOf(ch) >= 0 ? '_' : ch);
            lastSpace = false;
        }
        if (sb.Length > 0 && sb[sb.Length - 1] == ' ') sb.Length--;
        return sb.ToString();
    }

    private static string TrimTrailingDotsAndSpaces(string s)
    {
        var end = s.Length;
        while (end > 0 && (s[end - 1] == '.' || s[end - 1] == ' ')) end--;
        return s.Substring(0, end);
    }

    /// <summary>
    /// Sanitizes one path segment: illegal characters replaced, whitespace collapsed, trailing dots/spaces removed,
    /// Windows reserved names prefixed with <c>_</c>, length capped. May return an empty string.
    /// </summary>
    public static string SanitizeSegment(string segment, int maxLength = MaxSegmentLength)
    {
        var s = TrimTrailingDotsAndSpaces(SanitizeValue(segment));
        var dot = s.IndexOf('.');
        var baseName = TrimTrailingDotsAndSpaces(dot >= 0 ? s.Substring(0, dot) : s);
        if (Reserved.Contains(AsciiUpper(baseName))) s = "_" + s;
        if (s.Length > maxLength)
        {
            s = s.Substring(0, Math.Max(0, maxLength));
            if (s.Length > 0 && char.IsHighSurrogate(s[s.Length - 1])) s = s.Substring(0, s.Length - 1);
            s = TrimTrailingDotsAndSpaces(s);
        }
        return s;
    }

    /// <summary>True for <c>/x</c>, <c>\x</c>, <c>\\server\x</c> and <c>C:...</c>.</summary>
    public static bool LooksAbsolute(string path)
    {
        if (path.StartsWith('/') || path.StartsWith('\\')) return true;
        if (path.Length < 2 || path[1] != ':') return false;
        var c = path[0];
        return (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z');
    }

    /// <summary>True when a segment is <c>..</c> (ignoring spaces around it).</summary>
    public static bool IsParentSegment(string segment) => segment.Replace(" ", "", StringComparison.Ordinal) == "..";

    /// <summary>
    /// True when <paramref name="relativePath"/> (forward slashes) is already sanitized and cannot leave its folder:
    /// non-empty, not absolute, no empty/<c>.</c>/<c>..</c> segments, every segment unchanged by <see cref="SanitizeSegment"/>.
    /// </summary>
    public static bool IsSafeRelativePath(string relativePath)
    {
        if (relativePath.Length == 0 || LooksAbsolute(relativePath)) return false;
        foreach (var seg in relativePath.Split('/'))
        {
            if (seg.Length == 0 || seg == "." || seg == "..") return false;
            if (!string.Equals(SanitizeSegment(seg), seg, StringComparison.Ordinal)) return false;
        }
        return true;
    }
}
