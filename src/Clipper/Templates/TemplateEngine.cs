using System.Text;

namespace Clipper.Templates;

/// <summary>Result of rendering one template: a relative path (forward slashes, extension included) or errors.</summary>
public sealed record RenderResult(string RelativePath, IReadOnlyList<string> Errors)
{
    /// <summary>Things that were changed to make the name fit (for example a name cut to the length limit). Not errors.</summary>
    public IReadOnlyList<string> Notes { get; init; } = Array.Empty<string>();
}

/// <summary>
/// Template engine (pure): parse, validate and render filename/folder templates (master plan section 3).
/// Port of ui/src/template/template.ts; both run tests/vectors/template.json, so keep the error texts identical.
/// </summary>
public static class TemplateEngine
{
    private abstract class Node { }

    private sealed class TextNode(string text) : Node
    {
        public string Text { get; } = text;
    }

    private sealed class VarNode(string name) : Node
    {
        public string Name { get; } = name;
    }

    private sealed class IfNode(string name) : Node
    {
        public string Name { get; } = name;
        public List<Node> Then { get; } = new();
        public List<Node> Otherwise { get; } = new();
    }

    private sealed class Frame(IfNode node)
    {
        public IfNode Node { get; } = node;
        public bool InElse { get; set; }
    }

    private enum Branch { Real, Then, Else }

    private const string Whitespace = " \t\r\n";
    private const string Placeholder = "\u0001";
    private const string AbsoluteError = "Template must be relative (no leading \"/\" or \"\\\" and no drive letter).";
    private const string ParentError = "Template must not contain \"..\" path segments.";

    private static string TrimAscii(string s)
    {
        var a = 0;
        var b = s.Length;
        while (a < b && Whitespace.IndexOf(s[a]) >= 0) a++;
        while (b > a && Whitespace.IndexOf(s[b - 1]) >= 0) b--;
        return s.Substring(a, b - a);
    }

    private static List<string> Unique(IEnumerable<string> items)
    {
        var seen = new HashSet<string>(StringComparer.Ordinal);
        var result = new List<string>();
        foreach (var item in items) if (seen.Add(item)) result.Add(item);
        return result;
    }

    private static (List<Node> Nodes, List<string> Errors) Parse(string template)
    {
        var errors = new List<string>();
        var root = new List<Node>();
        var stack = new List<Frame>();
        var text = new StringBuilder();

        List<Node> Target()
        {
            if (stack.Count == 0) return root;
            var top = stack[stack.Count - 1];
            return top.InElse ? top.Node.Otherwise : top.Node.Then;
        }

        void Flush()
        {
            if (text.Length == 0) return;
            Target().Add(new TextNode(text.ToString()));
            text.Clear();
        }

        var i = 0;
        while (i < template.Length)
        {
            var open = template.IndexOf("{{", i, StringComparison.Ordinal);
            if (open < 0)
            {
                text.Append(template, i, template.Length - i);
                break;
            }
            text.Append(template, i, open - i);
            var close = template.IndexOf("}}", open + 2, StringComparison.Ordinal);
            if (close < 0)
            {
                errors.Add("Unclosed \"{{\" in template.");
                text.Append(template, open, template.Length - open);
                break;
            }
            var inner = TrimAscii(template.Substring(open + 2, close - open - 2));
            i = close + 2;
            Flush();

            if (inner.Length == 0)
            {
                errors.Add("Empty \"{{}}\" tag.");
            }
            else if (inner == "else")
            {
                if (stack.Count == 0) errors.Add("\"{{else}}\" without a matching \"{{#if}}\".");
                else if (stack[stack.Count - 1].InElse) errors.Add("\"{{else}}\" used twice in one \"{{#if}}\".");
                else stack[stack.Count - 1].InElse = true;
            }
            else if (inner == "/if")
            {
                if (stack.Count == 0) errors.Add("\"{{/if}}\" without a matching \"{{#if}}\".");
                else stack.RemoveAt(stack.Count - 1);
            }
            else if (inner.StartsWith("#if", StringComparison.Ordinal) && (inner.Length == 3 || Whitespace.IndexOf(inner[3]) >= 0))
            {
                var name = TrimAscii(inner.Substring(3));
                var bad = name.Length == 0 || name.IndexOfAny(new[] { ' ', '\t', '\r', '\n' }) >= 0;
                if (bad) errors.Add("\"{{#if}}\" needs exactly one variable name.");
                // A malformed #if still opens a block (with an empty name) so its {{/if}} is not reported as stray.
                var node = new IfNode(bad ? "" : name);
                Target().Add(node);
                stack.Add(new Frame(node));
            }
            else if ("#/^!>&@".IndexOf(inner[0]) >= 0)
            {
                errors.Add("Unsupported tag \"{{" + inner + "}}\".");
            }
            else
            {
                Target().Add(new VarNode(inner));
            }
        }
        Flush();
        foreach (var frame in stack) errors.Add("Missing \"{{/if}}\" for \"{{#if " + frame.Node.Name + "}}\".");
        return (root, Unique(errors));
    }

    private static void UnknownVariables(List<Node> nodes, List<string> errors)
    {
        foreach (var n in nodes)
        {
            if (n is VarNode v)
            {
                if (!TemplateVariables.IsKnown(v.Name)) errors.Add("Unknown variable \"" + v.Name + "\".");
            }
            else if (n is IfNode f)
            {
                if (f.Name.Length > 0 && !TemplateVariables.IsKnown(f.Name)) errors.Add("Unknown variable \"" + f.Name + "\".");
                UnknownVariables(f.Then, errors);
                UnknownVariables(f.Otherwise, errors);
            }
        }
    }

    private static string Emit(List<Node> nodes, Func<string, string> value, Func<string, bool> isSet, Branch branch)
    {
        var sb = new StringBuilder();
        for (var i = 0; i < nodes.Count; i++)
        {
            var n = nodes[i];
            if (n is TextNode t)
            {
                // A blank {{segment-title}} takes the separator typed just before it with it: "a_{{segment-title}}" gives "a", not "a_".
                var blankTitleNext = i + 1 < nodes.Count && nodes[i + 1] is VarNode { Name: "segment-title" } next && value(next.Name).Length == 0;
                sb.Append(blankTitleNext ? t.Text.TrimEnd('_', '-', ' ') : t.Text);
            }
            else if (n is VarNode v) sb.Append(value(v.Name));
            else if (n is IfNode f)
            {
                var take = branch == Branch.Then || (branch == Branch.Real && isSet(f.Name));
                sb.Append(Emit(take ? f.Then : f.Otherwise, value, isSet, branch));
            }
        }
        return sb.ToString();
    }

    /// <summary><c>..</c> or absolute-path problems in the literal text of a joined skeleton.</summary>
    private static List<string> StructureErrors(string skeleton)
    {
        var errors = new List<string>();
        var path = skeleton.Replace('\\', '/');
        if (PathSanitizer.LooksAbsolute(path)) errors.Add(AbsoluteError);
        foreach (var seg in path.Split('/'))
        {
            if (PathSanitizer.IsParentSegment(seg))
            {
                errors.Add(ParentError);
                break;
            }
        }
        return errors;
    }

    /// <summary>Syntax, unknown variables, <c>..</c> segments and absolute paths. Empty = valid.</summary>
    public static IReadOnlyList<string> Validate(string template)
    {
        var (nodes, errors) = Parse(template);
        UnknownVariables(nodes, errors);
        if (errors.Count > 0) return Unique(errors);
        Func<string, bool> never = _ => false;
        Func<string, string> placeholder = _ => Placeholder;
        var all = new List<string>();
        all.AddRange(StructureErrors(Emit(nodes, placeholder, never, Branch.Then)));
        all.AddRange(StructureErrors(Emit(nodes, placeholder, never, Branch.Else)));
        return Unique(all);
    }

    /// <summary>
    /// Renders the template for one clip: every segment sanitized, the extension appended once, and an empty file name
    /// replaced by <c>{{name}}_{{nn}}</c> (<c>clip_{{nn}}</c> without a name).
    /// </summary>
    public static readonly string FileCut = $"The file name (with its extension) is limited to {PathSanitizer.MaxSegmentLength} characters, so it was shortened.";
    public static readonly string FolderCut = $"A folder name is limited to {PathSanitizer.MaxSegmentLength} characters, so it was shortened.";

    public static RenderResult Render(string template, TemplateContext ctx)
    {
        var (nodes, errors) = Parse(template);
        UnknownVariables(nodes, errors);
        if (errors.Count > 0) return new RenderResult("", Unique(errors));

        string Raw(string name) => TemplateVariables.Value(name, ctx) ?? "";
        bool IsSet(string name) => PathSanitizer.SanitizeValue(Raw(name)).Length > 0;

        // Check the literal text of the branches actually taken (variables stand in as a placeholder).
        var structure = StructureErrors(Emit(nodes, _ => Placeholder, IsSet, Branch.Real));
        if (structure.Count > 0) return new RenderResult("", structure);

        var rendered = Emit(nodes, name => PathSanitizer.SanitizeValue(Raw(name)), IsSet, Branch.Real).Replace('\\', '/');
        var parts = rendered.Split('/');
        var fileRaw = parts[parts.Length - 1];
        var folders = new List<string>();
        var notes = new List<string>();
        for (var i = 0; i < parts.Length - 1; i++)
        {
            var seg = PathSanitizer.SanitizeSegment(parts[i]);
            if (seg.Length > 0) folders.Add(seg);
            if (PathSanitizer.SanitizeSegment(parts[i], int.MaxValue).Length > PathSanitizer.MaxSegmentLength && !notes.Contains(FolderCut))
                notes.Add(FolderCut);
        }

        var ext = PathSanitizer.SanitizeValue(ctx.Ext).TrimStart('.');
        var suffix = ext.Length == 0 ? "" : "." + ext;
        var room = PathSanitizer.MaxSegmentLength - suffix.Length;

        var stemRaw = fileRaw;
        if (suffix.Length > 0 && PathSanitizer.AsciiLower(stemRaw).EndsWith(PathSanitizer.AsciiLower(suffix), StringComparison.Ordinal))
            stemRaw = stemRaw.Substring(0, stemRaw.Length - suffix.Length);
        var stem = PathSanitizer.SanitizeSegment(stemRaw, room);
        if (PathSanitizer.SanitizeSegment(stemRaw, int.MaxValue).Length > room) notes.Add(FileCut);
        if (stem.Length == 0)
        {
            var name = PathSanitizer.SanitizeValue(TemplateVariables.Value("name", ctx) ?? "");
            var nn = TemplateVariables.Value("nn", ctx) ?? "";
            stem = PathSanitizer.SanitizeSegment((name.Length == 0 ? "clip" : name) + "_" + nn, room);
        }

        folders.Add(stem + suffix);
        return new RenderResult(string.Join("/", folders), Array.Empty<string>()) { Notes = notes };
    }
}
