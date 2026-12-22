namespace Clipper;

/// <summary>Stable identifiers shared by the backend, the UI manifest and the frontend bundle.</summary>
public static class ClipperIds
{
    /// <summary>Must equal <c>id</c> in extension.json.</summary>
    public const string ExtensionId = "com.coveclipper.clipper";

    /// <summary>Root of every Clipper API route.</summary>
    public const string ApiBase = "/api/ext/" + ExtensionId;

    /// <summary>Video detail tab key; the host route key becomes <c>ext:clipper</c>.</summary>
    public const string TabKey = "clipper";

    /// <summary>Settings tab key; the page lives at <c>/settings/clipper</c> in the Extensions group.</summary>
    public const string SettingsTabKey = "clipper";

    /// <summary>Keyboard action ids (users rebind them in Cove's Keyboard Shortcuts settings). Must match ui/src/clips/useMarkHotkeys.ts.</summary>
    public const string MarkInAction = "clipper.markIn";
    public const string MarkOutAction = "clipper.markOut";

    /// <summary>Frontend component names; must match keys in the bundle's <c>components</c> export.</summary>
    public const string TabComponent = "ClipperTab";
    public const string PlayerBridgeComponent = "ClipperPlayerBridge";
    public const string SettingsComponent = "ClipperSettings";
}
