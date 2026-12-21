using Clipper.Ffmpeg;
using Clipper.Folders;
using Clipper.Jobs;
using Clipper.Segments;
using Clipper.Settings;
using Clipper.Sources;
using Cove.Core.Auth;
using Cove.Plugins;
using Cove.Sdk;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;

namespace Clipper;

/// <summary>
/// Clipper: mark in/out points on a video and export clips as background jobs.
/// UI: a "Clipper" tab on the video page plus an invisible player-overlay bridge that
/// shares the player's live time with the tab.
/// </summary>
public sealed class ClipperExtension : FullExtensionBase
{
    public override void ConfigureServices(IServiceCollection services, ExtensionContext context)
    {
        services.AddScoped<VideoSourceService>();
        // Singletons: the capability cache must outlive requests.
        services.AddSingleton<FfmpegLocator>();
        services.AddSingleton<CapabilityDetector>();
        // Job backend (Step 10). The registry keeps finished jobs in the extension store, which exists once Cove has initialized us.
        services.AddSingleton<IClipEncoder, FfmpegEncoder>();
        services.AddSingleton(_ => new JobRegistry(new CoveSettingsStorage(() => Store)));
        services.AddSingleton(_ => new JobPlanner());
        services.AddSingleton(sp => new JobRunner(sp.GetRequiredService<IClipEncoder>(), sp.GetRequiredService<JobRegistry>()));
        // Step 13: one shared settings service (reads the store on demand) and the concurrent-jobs limiter.
        services.AddSingleton(_ => new SettingsService(() => new CoveSettingsStorage(() => Store)));
        services.AddSingleton<ConcurrencyGate>();
        // Tag segments for exported clips. Singleton: it opens its own scope per write (the job outlives the request).
        services.AddSingleton<CoveVideoTagger>(sp => new CoveVideoTagger(sp.GetRequiredService<IExtensionServiceScopeFactory>()));
        services.AddSingleton<IClipSegmentWriter>(sp => new CoveClipSegmentWriter(
            sp.GetRequiredService<IExtensionServiceScopeFactory>(), sp.GetRequiredService<SettingsService>(), sp.GetRequiredService<CoveVideoTagger>()));
        services.AddScoped<ClipperJobService>();
    }

    public override UIManifest GetUIManifest() =>
        ManifestBuilder()
            .AddTab(pageType: "video", key: ClipperIds.TabKey, label: "Clipper", componentName: ClipperIds.TabComponent, icon: "scissors")
            .AddSlot(slot: "media-player-overlay", componentName: ClipperIds.PlayerBridgeComponent)
            // Hotkeys. Registered by the mounted Clipper tab (tab-scoped actions cannot be registered globally), on the "local"
            // surface so they win over Cove's own `i` (file info) and `o` (favorite) on the video page while the tab is open.
            .AddKeyboardAction(
                id: ClipperIds.MarkInAction,
                order: 20,
                label: "Mark clip In",
                defaultBindings: new[] { "i" },
                scopes: new[] { new UIKeyboardActionScope("local", EntityType: "video", Tab: "ext:" + ClipperIds.TabKey) },
                description: "Sets the In point of the active clip to the player's current time (adds a clip when the active one is complete).",
                group: "Clipper")
            .AddKeyboardAction(
                id: ClipperIds.MarkOutAction,
                order: 30,
                label: "Mark clip Out",
                defaultBindings: new[] { "o" },
                scopes: new[] { new UIKeyboardActionScope("local", EntityType: "video", Tab: "ext:" + ClipperIds.TabKey) },
                description: "Sets the Out point of the active clip to the player's current time.",
                group: "Clipper")
            .AddKeyboardAction(
                id: "clipper.openTab", order: 10, label: "Open Clipper tab", defaultBindings: new[] { "q" },
                scopes: new[] { new UIKeyboardActionScope("page", EntityType: "video") },
                description: "Switches the video page to the Clipper tab.", group: "Clipper", handlerName: "openClipperTab")
            .AddNudge("in.back4", "Nudge In back 4 frames", "t", 60).AddNudge("in.fwd4", "Nudge In forward 4 frames", "y", 61)
            .AddNudge("out.back4", "Nudge Out back 4 frames", "5", 62).AddNudge("out.fwd4", "Nudge Out forward 4 frames", "6", 63)
            .AddNudge("in.back", "Nudge In back 1 frame", ",", 50).AddNudge("in.fwd", "Nudge In forward 1 frame", ".", 51)
            .AddNudge("out.back", "Nudge Out back 1 frame", ";", 52).AddNudge("out.fwd", "Nudge Out forward 1 frame", "'", 53)
            .AddNudge("in.back1s", "Nudge In back 1 second", "[", 70).AddNudge("in.fwd1s", "Nudge In forward 1 second", "]", 71)
            .AddNudge("out.back1s", "Nudge Out back 1 second", "-", 72).AddNudge("out.fwd1s", "Nudge Out forward 1 second", "=", 73)
            .AddKeyboardAction(
                id: "clipper.deleteLast", order: 40, label: "Delete last draft clip", defaultBindings: new[] { "/" },
                scopes: new[] { new UIKeyboardActionScope("local", EntityType: "video", Tab: "ext:" + ClipperIds.TabKey) },
                description: "Removes the last clip row in the Clipper tab (can be undone).", group: "Clipper")
            // Settings → Extensions → Clipper: defaults for output, save location and file names.
            .AddSettingsTab(
                key: ClipperIds.SettingsTabKey,
                label: "Clipper",
                icon: "scissors",
                description: "Default output, save location and file names for exported clips.",
                searchKeywords: new[] { "clip", "clipper", "export", "ffmpeg", "output", "codec", "folder", "template" })
            .AddSettingsSection(targetTab: ClipperIds.SettingsTabKey, label: "Defaults", componentName: ClipperIds.SettingsComponent)
            .Build();

    public override void MapEndpoints(IEndpointRouteBuilder endpoints)
    {
        // Source file for a video. Readers of the video may see its path (Cove's file info shows it too).
        endpoints.MapGet(
                ClipperIds.ApiBase + "/videos/{videoId:int}/source",
                async (int videoId, [FromServices] VideoSourceService sources, CancellationToken ct) =>
                {
                    var result = await sources.GetAsync(videoId, ct);
                    return result.Source is { } source
                        ? Results.Ok(source)
                        : Results.NotFound(new { error = result.Problem });
                })
            .RequireCoveEntityAccess("video", "videoId", Permissions.VideosRead);

        // What this machine's ffmpeg supports (cached; ?refresh=true re-detects).
        endpoints.MapGet(
                ClipperIds.ApiBase + "/capabilities",
                async ([FromServices] CapabilityDetector detector, [FromServices] FfmpegLocator locator,
                       [FromServices] SettingsService settings, bool? refresh, CancellationToken ct) =>
                {
                    FfmpegOverrideSync.Apply(locator, detector, await settings.GetAsync(ct));
                    return Results.Ok(await detector.GetAsync(refresh ?? false, ct));
                })
            .RequireCovePermission(Permissions.VideosRead);

        // Defaults for the output options, folder and file names. Anyone who can use the tab reads them;
        // changing them is an extension-configuration right.
        endpoints.MapGet(
                ClipperIds.ApiBase + "/settings",
                async ([FromServices] SettingsService settings, CancellationToken ct) => Results.Ok(await settings.GetAsync(ct)))
            .RequireCovePermission(Permissions.VideosRead);

        // Puts the video tag on every video that already has a Clipper segment (a button in settings).
        endpoints.MapPost(
                ClipperIds.ApiBase + "/tag-videos",
                async ([FromServices] SettingsService settings, [FromServices] CoveVideoTagger tagger, CancellationToken ct) =>
                    Results.Ok(await tagger.TagExistingAsync((await settings.GetAsync(ct)).VideoTagName, ct)))
            .RequireCovePermission(Permissions.SegmentsRead, Permissions.VideosWrite, Permissions.TagsWrite);

        endpoints.MapPut(
                ClipperIds.ApiBase + "/settings",
                async ([FromBody] ClipperSettings? body, [FromServices] SettingsService settings,
                       [FromServices] FfmpegLocator locator, [FromServices] CapabilityDetector detector, CancellationToken ct) =>
                {
                    var result = await settings.SaveAsync(body, ct);
                    if (result.Errors.Count > 0 || result.Settings is null)
                        return Results.BadRequest(new { errors = result.Errors });
                    FfmpegOverrideSync.Apply(locator, detector, result.Settings);
                    return Results.Ok(result.Settings);
                })
            .RequireCovePermission(Permissions.ExtensionsConfigure);

        // Jobs. Submitting needs the right to run jobs and to read the video (the id is route-bound so scoped read grants are checked
        // per video). The server plans and renders everything itself; the client only sends clip times and option values.
        endpoints.MapPost(
                ClipperIds.ApiBase + "/videos/{videoId:int}/jobs",
                async (int videoId, [FromBody] SubmitJobRequest? body, [FromServices] ClipperJobService jobs, CancellationToken ct) =>
                {
                    var result = await jobs.SubmitAsync(videoId, body, ct);
                    if (result.Job is { } job) return Results.Accepted($"{ClipperIds.ApiBase}/jobs/{job.Id}", job);
                    if (result.NotFound) return Results.NotFound(new { error = result.Errors.FirstOrDefault() });
                    return Results.BadRequest(new { errors = result.Errors });
                })
            .RequireCovePermission(Permissions.JobsRun, Permissions.VideosRead)
            .RequireCoveEntityAccess("video", "videoId", Permissions.VideosRead);

        // Segments without exporting. An explicit action, so it does not depend on the "create segments" setting.
        endpoints.MapPost(
                ClipperIds.ApiBase + "/videos/{videoId:int}/segments",
                async (int videoId, [FromBody] SegmentsOnlyRequest body, [FromServices] IClipSegmentWriter writer,
                    [FromServices] ClipperJobService jobs, CancellationToken ct) =>
                    await jobs.SaveSegmentsAsync(videoId, body, writer, ct) is { } result
                        ? Results.Ok(result)
                        : Results.BadRequest(new { error = "No valid clips." }))
            .RequireCovePermission(Permissions.SegmentsWrite, Permissions.VideosRead)
            .RequireCoveEntityAccess("video", "videoId", Permissions.VideosRead);

        endpoints.MapGet(
                ClipperIds.ApiBase + "/jobs",
                async ([FromServices] ClipperJobService jobs, CancellationToken ct) => Results.Ok(await jobs.ListAsync(ct)))
            .RequireCovePermission(Permissions.JobsRead);

        endpoints.MapGet(
                ClipperIds.ApiBase + "/jobs/{jobId}",
                async (string jobId, [FromServices] ClipperJobService jobs, CancellationToken ct) =>
                    await jobs.GetAsync(jobId, ct) is { } job ? Results.Ok(job) : Results.NotFound(new { error = "Job not found." }))
            .RequireCovePermission(Permissions.JobsRead);

        endpoints.MapPost(
                ClipperIds.ApiBase + "/jobs/{jobId}/cancel",
                async (string jobId, [FromServices] ClipperJobService jobs, CancellationToken ct) =>
                {
                    var result = await jobs.CancelAsync(jobId, ct);
                    return result.Outcome switch
                    {
                        ClipperJobService.CancelOutcome.Canceled => Results.Ok(result.Job),
                        ClipperJobService.CancelOutcome.AlreadyFinished => Results.Conflict(new { error = "The job has already finished.", job = result.Job }),
                        _ => Results.NotFound(new { error = "Job not found." }),
                    };
                })
            .RequireCovePermission(Permissions.JobsCancel);

        endpoints.MapDelete(
                ClipperIds.ApiBase + "/jobs/finished",
                async ([FromServices] ClipperJobService jobs, CancellationToken ct) =>
                    Results.Ok(new { cleared = await jobs.ClearFinishedAsync(ct) }))
            .RequireCovePermission(Permissions.JobsRead, Permissions.JobsCancel);

        endpoints.MapPost(
                ClipperIds.ApiBase + "/jobs/{jobId}/reveal",
                async (string jobId, [FromServices] ClipperJobService jobs, CancellationToken ct) =>
                {
                    var result = await jobs.RevealAsync(jobId, ct);
                    return result.Outcome switch
                    {
                        ClipperJobService.RevealOutcome.Opened => Results.Ok(new { opened = true, folder = result.Folder }),
                        ClipperJobService.RevealOutcome.NotFound => Results.NotFound(new { error = result.Error }),
                        _ => Results.Json(new { error = result.Error }, statusCode: StatusCodes.Status409Conflict),
                    };
                })
            .RequireCovePermission(Permissions.JobsRun, Permissions.JobsRead);

        // Output folder helpers. They touch the server's file system (check, and optionally create, a folder),
        // so they need the right to run jobs as well as to read videos. Decided with the user on 2026-12-06.
        endpoints.MapGet(
                ClipperIds.ApiBase + "/output-folder/default",
                () => Results.Ok(new { path = OutputFolders.DefaultFolder() }))
            .RequireCovePermission(Permissions.JobsRun, Permissions.VideosRead);

        endpoints.MapPost(
                ClipperIds.ApiBase + "/output-folder/check",
                ([FromBody] FolderCheckRequest request) => Results.Ok(OutputFolders.Check(request.Path, request.Create)))
            .RequireCovePermission(Permissions.JobsRun, Permissions.VideosRead);
    }
}

internal static class ClipperKeyboardActions
{
    public static UIManifestBuilder AddNudge(this UIManifestBuilder builder, string key, string label, string binding, int order) =>
        builder.AddKeyboardAction(
            id: "clipper.nudge." + key, order: order, label: label, defaultBindings: new[] { binding },
            scopes: new[] { new UIKeyboardActionScope("local", EntityType: "video", Tab: "ext:" + ClipperIds.TabKey) },
            description: label + " on the active clip.", group: "Clipper");
}
