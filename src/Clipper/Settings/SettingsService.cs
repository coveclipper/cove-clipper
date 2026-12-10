using System.Text.Json;

namespace Clipper.Settings;

/// <summary>Result of saving: the stored settings, or the reasons they were refused.</summary>
public sealed record SaveResult(ClipperSettings? Settings, IReadOnlyList<string> Errors);

/// <summary>
/// The two storage operations settings need. Clipper-owned on purpose: it keeps Cove's assemblies out of this class,
/// so unit tests can run without a Cove host (see <see cref="CoveSettingsStorage"/> for the real implementation).
/// </summary>
public interface ISettingsStorage
{
    Task<string?> GetAsync(string key, CancellationToken ct = default);
    Task SetAsync(string key, string value, CancellationToken ct = default);
}

/// <summary>Loads and saves <see cref="ClipperSettings"/> in the extension's key-value store (one JSON value).</summary>
public sealed class SettingsService(Func<ISettingsStorage> store)
{
    public const string StoreKey = "settings";

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    /// <summary>The saved settings, or the defaults when nothing valid is stored.</summary>
    public async Task<ClipperSettings> GetAsync(CancellationToken ct = default)
    {
        var raw = await store().GetAsync(StoreKey, ct);
        if (string.IsNullOrWhiteSpace(raw)) return ClipperSettings.Default;
        try
        {
            var settings = JsonSerializer.Deserialize<ClipperSettings>(raw, Json);
            return settings is not null && settings.Validate().Count == 0 ? WithPresets(settings.Cleaned()) : ClipperSettings.Default;
        }
        catch (JsonException)
        {
            return ClipperSettings.Default;
        }
    }

    /// <summary>
    /// Settings saved before presets existed have none. Give them the built-ins, and when the old mode/codec/resolution/template
    /// differ from "Quick share" keep them as a "My defaults" preset that becomes the default, so nothing the user chose is lost.
    /// </summary>
    internal static ClipperSettings WithPresets(ClipperSettings s)
    {
        if (s.Presets.Count > 0) return s;
        var presets = Preset.BuiltIns().ToList();
        var quick = presets[0];
        var defaultId = quick.Id;
        if (s.Mode != quick.Mode || s.Codec != quick.Codec || s.Resolution != quick.Resolution || s.Template != quick.Template)
        {
            presets.Add(new Preset("my-defaults", "My defaults", s.Mode, s.Codec, s.Resolution, null, null, s.Template));
            defaultId = "my-defaults";
        }
        return s with { Presets = presets, DefaultPresetId = defaultId };
    }

    /// <summary>Validates and stores the settings; invalid settings are not stored.</summary>
    public async Task<SaveResult> SaveAsync(ClipperSettings? settings, CancellationToken ct = default)
    {
        if (settings is null) return new SaveResult(null, new[] { "No settings were sent." });
        var errors = settings.Validate();
        if (errors.Count > 0) return new SaveResult(null, errors);
        var clean = settings.Cleaned();
        await store().SetAsync(StoreKey, JsonSerializer.Serialize(clean, Json), ct);
        return new SaveResult(clean, Array.Empty<string>());
    }
}
