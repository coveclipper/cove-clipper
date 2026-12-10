using System.Text.Json;
using System.Text.Json.Nodes;
using Clipper.Templates;
using Xunit;

namespace Clipper.Tests;

/// <summary>
/// Runs tests/vectors/template.json, the same vectors ui/src/template/template.test.ts runs, so the C# port
/// (used by the server to re-check paths) behaves exactly like the TypeScript engine (used for the live preview).
/// </summary>
public class TemplateTests
{
    private sealed record RenderCase(string Name, string Template, JsonObject? Context, string RelativePath, List<string> Errors);
    private sealed record ValidateCase(string Name, string Template, List<string> Errors);
    private sealed record ResolveCase(string Name, string Folder, string Relative, CollisionPolicy Policy, List<string> Existing,
        int? MaxPathLength, string? Path, bool Skipped, bool Overwrites, List<string> Errors);
    private sealed record Doc(JsonObject BaseContext, List<RenderCase> Render, List<ValidateCase> Validate, List<ResolveCase> Resolve);

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private static readonly Doc Vectors = JsonSerializer.Deserialize<Doc>(
        File.ReadAllText(System.IO.Path.Combine(AppContext.BaseDirectory, "vectors", "template.json")), Json)!;

    private static TemplateContext Context(JsonObject? overrides = null)
    {
        var o = (JsonObject)Vectors.BaseContext.DeepClone();
        if (overrides is not null)
            foreach (var kv in overrides) o[kv.Key] = kv.Value?.DeepClone();
        return o.Deserialize<TemplateContext>(Json)!;
    }

    public static IEnumerable<object[]> RenderCases() => Vectors.Render.Select((c, i) => new object[] { i, c.Name });
    public static IEnumerable<object[]> ValidateCases() => Vectors.Validate.Select((c, i) => new object[] { i, c.Name });
    public static IEnumerable<object[]> ResolveCases() => Vectors.Resolve.Select((c, i) => new object[] { i, c.Name });

    [Theory]
    [MemberData(nameof(RenderCases))]
    public void Render_matches_vector(int index, string name)
    {
        Assert.False(string.IsNullOrEmpty(name)); // the name only labels the case in test output
        var c = Vectors.Render[index];
        var result = TemplateEngine.Render(c.Template, Context(c.Context));
        Assert.Equal(c.Errors, result.Errors);
        Assert.Equal(c.RelativePath, result.RelativePath);
    }

    [Fact]
    public void Names_longer_than_the_limit_are_shortened_with_a_note()
    {
        Assert.Equal(200, PathSanitizer.MaxSegmentLength);
        var longName = new JsonObject { ["clip"] = new string('x', 300) };
        var file = TemplateEngine.Render("{{clip}}", Context(longName));
        Assert.Equal(PathSanitizer.MaxSegmentLength, file.RelativePath.Length);
        Assert.Equal(new[] { TemplateEngine.FileCut }, file.Notes);
        Assert.Equal(new[] { TemplateEngine.FolderCut }, TemplateEngine.Render("{{clip}}/y", Context(longName)).Notes);
        var exact = new JsonObject { ["clip"] = new string('x', PathSanitizer.MaxSegmentLength - 4) };
        Assert.Empty(TemplateEngine.Render("{{clip}}", Context(exact)).Notes);
    }

    [Theory]
    [MemberData(nameof(ValidateCases))]
    public void Validate_matches_vector(int index, string name)
    {
        Assert.False(string.IsNullOrEmpty(name)); // the name only labels the case in test output
        var c = Vectors.Validate[index];
        Assert.Equal(c.Errors, TemplateEngine.Validate(c.Template));
    }

    [Theory]
    [MemberData(nameof(ResolveCases))]
    public void Resolve_matches_vector(int index, string name)
    {
        Assert.False(string.IsNullOrEmpty(name)); // the name only labels the case in test output
        var c = Vectors.Resolve[index];
        var existing = new HashSet<string>(c.Existing, StringComparer.Ordinal);
        var got = c.MaxPathLength is int max
            ? OutputPaths.Resolve(c.Folder, c.Relative, c.Policy, existing.Contains, max)
            : OutputPaths.Resolve(c.Folder, c.Relative, c.Policy, existing.Contains);
        Assert.Equal(c.Errors, got.Errors);
        Assert.Equal(c.Path, got.Path);
        Assert.Equal(c.Skipped, got.Skipped);
        Assert.Equal(c.Overwrites, got.Overwrites);
    }

    [Fact]
    public void Vectors_use_every_template_variable()
    {
        var text = string.Join("\n", Vectors.Render.Select(c => c.Template));
        var missing = TemplateVariables.Names.Where(n => !text.Contains("{{" + n + "}}", StringComparison.Ordinal)).ToList();
        Assert.Empty(missing);
        Assert.Equal(37, TemplateVariables.Names.Count);
        Assert.Equal(37, TemplateVariables.Names.Distinct().Count());
    }

    [Fact]
    public void Vectors_cover_all_collision_policies()
    {
        foreach (var p in Enum.GetValues<CollisionPolicy>())
            Assert.Contains(Vectors.Resolve, c => c.Policy == p && c.Existing.Count > 0);
    }

    [Fact]
    public void Every_known_variable_resolves_and_unknown_does_not()
    {
        var ctx = Context();
        foreach (var n in TemplateVariables.Names) Assert.NotNull(TemplateVariables.Value(n, ctx));
        Assert.Null(TemplateVariables.Value("nope", ctx));
    }

    [Theory]
    [InlineData("../../etc/passwd")]
    [InlineData("..\\..\\Windows")]
    [InlineData("C:\\Windows\\x")]
    [InlineData("/etc/passwd")]
    [InlineData("\\\\server\\share")]
    [InlineData("CON")]
    [InlineData("a/../../b")]
    [InlineData(".")]
    [InlineData("..")]
    [InlineData(" .. ")]
    [InlineData("\u0000\u0001")]
    public void Hostile_values_never_produce_an_unsafe_path(string hostile)
    {
        foreach (var t in new[] { "{{clip}}", "{{clip}}/{{clip}}", "{{source}}/{{clip}}/{{sourceFolder}}", "{{clip}}.{{ext}}", "{{#if clip}}{{clip}}/{{/if}}{{source}}" })
        {
            var r = TemplateEngine.Render(t, Context() with { Clip = hostile, Source = hostile, SourceFolder = hostile });
            Assert.Empty(r.Errors);
            Assert.True(PathSanitizer.IsSafeRelativePath(r.RelativePath), t + " / " + hostile + " -> " + r.RelativePath);
        }
    }

    [Fact]
    public void Long_values_and_emoji_stay_safe()
    {
        foreach (var hostile in new[] { new string('x', 500), string.Concat(Enumerable.Repeat("😀", 100)) })
        {
            var r = TemplateEngine.Render("{{clip}}/{{clip}}.{{ext}}", Context() with { Clip = hostile });
            Assert.Empty(r.Errors);
            Assert.True(PathSanitizer.IsSafeRelativePath(r.RelativePath));
            foreach (var seg in r.RelativePath.Split('/')) Assert.True(seg.Length <= PathSanitizer.MaxSegmentLength);
            foreach (var seg in r.RelativePath.Split('/'))
                Assert.False(seg.Length > 0 && char.IsHighSurrogate(seg[^1]), "lone high surrogate");
        }
    }

    [Fact]
    public void Two_clips_of_one_job_stay_apart_when_planned_names_are_fed_back()
    {
        var planned = new HashSet<string>(StringComparer.Ordinal);
        var first = OutputPaths.Resolve("/o", "same.mp4", CollisionPolicy.AddNumber, planned.Contains);
        planned.Add(first.Path!);
        var second = OutputPaths.Resolve("/o", "same.mp4", CollisionPolicy.AddNumber, planned.Contains);
        Assert.Equal("/o/same.mp4", first.Path);
        Assert.Equal("/o/same (2).mp4", second.Path);
    }

    [Fact]
    public void Unsafe_input_never_touches_the_file_system()
    {
        var calls = 0;
        var r = OutputPaths.Resolve("/o", "../x.mp4", CollisionPolicy.AddNumber, _ => { calls++; return false; });
        Assert.Equal(0, calls);
        Assert.Null(r.Path);
    }
}
