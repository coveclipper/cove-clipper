namespace Clipper.Folders;

/// <summary>Result of checking an output folder on the Cove server (returned to the panel as camelCase JSON).</summary>
/// <param name="Path">Normalized absolute path that was checked (the input when it could not be normalized).</param>
/// <param name="Exists">The folder exists.</param>
/// <param name="Writable">A test file could be created inside it (false when it does not exist yet).</param>
/// <param name="CanCreate">The folder does not exist yet but its nearest existing parent is writable, so it can be created.</param>
/// <param name="FreeBytes">Free space on the drive, or null when unknown.</param>
/// <param name="LowSpace">Free space is below <see cref="OutputFolders.LowSpaceBytes"/>: warn, don't block.</param>
/// <param name="Problem">Why the folder cannot be used, or null when it can (or can be created).</param>
public sealed record FolderStatus(
    string Path,
    bool Exists,
    bool Writable,
    bool CanCreate,
    long? FreeBytes,
    bool LowSpace,
    string? Problem);

/// <summary>Body of <c>POST /output-folder/check</c>.</summary>
/// <param name="Path">Folder to check.</param>
/// <param name="Create">Create it when it is missing and can be created.</param>
public sealed record FolderCheckRequest(string? Path, bool Create = false);
