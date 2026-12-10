# Building Clipper

Requirements: .NET 10 SDK. Node 20+ only if you change the UI (the built bundle `ui/dist/clipper.js` is committed).

```bash
# 1. (only after UI changes) rebuild the frontend bundle
cd ui && npm install && npm run build && cd ..

# 2. publish the extension
dotnet publish src/Clipper/Clipper.csproj -c Release -o artifacts/extension

# 3. zip it with extension.json at the root of the archive
cd artifacts/extension && zip -r ../clipper.zip . && cd ../..
```

The archive should contain `Clipper.dll`, `extension.json`, `ui/clipper.js` and `ui/clipper.css` (no `Cove.*.dll`).

Install: Cove → Settings → Extensions → Discover → ⋯ → **Install from ZIP** → `artifacts/clipper.zip`. Reinstall the ZIP after each change.

SDK source: by default the `Cove.Sdk` NuGet package (`CoveSdkVersion`, default 1.7.0; it must be at least 1.5.0 and no newer than your Cove version) is used. If a Cove checkout sits next to this repo as `../cove`, the build uses its `src/Cove.Sdk` project instead. Override with `-p:UseLocalCoveSdk=false` or `-p:CoveSdkVersion=x.y.z`.

## Testing

C# unit tests (xUnit, .NET 10 SDK, no ffmpeg or Cove needed):

```bash
dotnet test tests/Clipper.Tests
```

Success ends with `Test summary: total: N, failed: 0, succeeded: N`. A failure lists each failing test with its assertion message; a compile error (`error CS...`) before any tests run also counts. Add `-v n` to see every test name. The first run restores NuGet packages and can take several minutes.

UI unit tests (Node 22+, no install needed):

```bash
cd ui && npm test
```

Success ends with `# fail 0`.

Optional: with ffmpeg installed, `python3 tests/verify_vectors.py` runs the shared argument vectors through the real ffmpeg (CPU encoders only).

After installing the ZIP, Clipper has its own page under Settings -> Extensions -> Clipper (saved defaults for output, folder, file names and preview). `GET /api/ext/com.coveclipper.clipper/capabilities` (while logged in to Cove) should list which codecs your ffmpeg supports.

