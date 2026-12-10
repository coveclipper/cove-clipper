using Cove.Plugins;

namespace Clipper.Settings;

/// <summary>Stores settings in the extension's Cove key-value store. The store is looked up on every call because it only exists after the extension is initialized.</summary>
public sealed class CoveSettingsStorage(Func<IExtensionStore> store) : ISettingsStorage
{
    public Task<string?> GetAsync(string key, CancellationToken ct = default) => store().GetAsync(key, ct);
    public Task SetAsync(string key, string value, CancellationToken ct = default) => store().SetAsync(key, value, ct);
}
