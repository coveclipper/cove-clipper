using System.Text.Json;
using Clipper.Settings;

namespace Clipper.Jobs;

/// <summary>A finished job as kept in the extension store.</summary>
public sealed record StoredJob(string? OwnerKey, JobView View);

/// <summary>
/// All Clipper jobs: live records in memory, and the last finished ones persisted in the extension's key-value store so the
/// history survives a restart. Jobs that were still queued or running when Cove stopped are not restored (Cove drops them too).
/// </summary>
public sealed class JobRegistry(ISettingsStorage? storage = null, int maxFinished = 50)
{
    public const string StoreKey = "jobs-history";

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private readonly object _gate = new();
    private readonly Dictionary<string, JobRecord> _live = new();
    private readonly SemaphoreSlim _io = new(1, 1);
    private List<StoredJob>? _archived; // loaded lazily; guarded by _io

    public JobRecord Create(JobPlan plan, string? ownerKey, DateTimeOffset now)
    {
        var record = new JobRecord(plan, ownerKey, now);
        lock (_gate) _live[record.Id] = record;
        return record;
    }

    public JobRecord? FindLive(string id)
    {
        lock (_gate) return _live.TryGetValue(id, out var r) ? r : null;
    }

    private static bool Visible(string? recordOwner, string? callerOwner, bool includeAll) =>
        includeAll || (callerOwner is not null && recordOwner == callerOwner);

    /// <summary>Newest first. <paramref name="includeAll"/> shows every user's jobs, otherwise only <paramref name="ownerKey"/>'s.</summary>
    public async Task<IReadOnlyList<JobView>> ListAsync(string? ownerKey, bool includeAll, CancellationToken ct = default)
    {
        var archived = await LoadArchivedAsync(ct);
        List<JobRecord> live;
        lock (_gate) live = _live.Values.ToList();
        var liveIds = live.Select(r => r.Id).ToHashSet();

        var views = live.Where(r => Visible(r.OwnerKey, ownerKey, includeAll)).Select(r => r.Snapshot())
            .Concat(archived.Where(a => !liveIds.Contains(a.View.Id) && Visible(a.OwnerKey, ownerKey, includeAll)).Select(a => a.View));
        return views.OrderByDescending(v => v.CreatedAt).ToList();
    }

    public async Task<JobView?> GetAsync(string id, string? ownerKey, bool includeAll, CancellationToken ct = default)
    {
        var record = FindLive(id);
        if (record is not null) return Visible(record.OwnerKey, ownerKey, includeAll) ? record.Snapshot() : null;
        var archived = await LoadArchivedAsync(ct);
        var hit = archived.FirstOrDefault(a => a.View.Id == id);
        return hit is not null && Visible(hit.OwnerKey, ownerKey, includeAll) ? hit.View : null;
    }

    /// <summary>Visibility check for a live record (used by cancel).</summary>
    public bool CanSee(JobRecord record, string? ownerKey, bool includeAll) => Visible(record.OwnerKey, ownerKey, includeAll);

    /// <summary>Writes the newest finished jobs to the store and forgets older finished live records. Never throws: history is best effort.</summary>
    public async Task PersistFinishedAsync(CancellationToken ct = default)
    {
        try
        {
            var archived = await LoadArchivedAsync(ct);
            List<JobRecord> finished;
            lock (_gate) finished = _live.Values.Where(r => r.IsFinished).ToList();
            var liveFinished = finished.Select(r => new StoredJob(r.OwnerKey, r.Snapshot())).ToList();
            var keep = liveFinished
                .Concat(archived.Where(a => liveFinished.All(l => l.View.Id != a.View.Id)))
                .OrderByDescending(s => s.View.CreatedAt)
                .Take(maxFinished)
                .ToList();

            await _io.WaitAsync(ct);
            try
            {
                _archived = keep;
                lock (_gate)
                {
                    var keepIds = keep.Select(k => k.View.Id).ToHashSet();
                    foreach (var r in finished.Where(r => !keepIds.Contains(r.Id))) _live.Remove(r.Id);
                }
                if (storage is not null) await storage.SetAsync(StoreKey, JsonSerializer.Serialize(keep, Json), ct);
            }
            finally
            {
                _io.Release();
            }
        }
        catch (Exception e) when (e is IOException or InvalidOperationException or JsonException or OperationCanceledException or ObjectDisposedException)
        {
            // Best effort: a store failure must never break a finished job.
        }
    }

    /// <summary>
    /// Forgets the finished jobs the caller may see (live and saved history). Running and queued jobs stay. Returns how many jobs
    /// were removed. Only the history entries go: the clip files on disk are never touched.
    /// </summary>
    public async Task<int> ClearFinishedAsync(string? ownerKey, bool includeAll, CancellationToken ct = default)
    {
        var archived = await LoadArchivedAsync(ct);
        var removed = new HashSet<string>();
        lock (_gate)
        {
            foreach (var r in _live.Values.Where(r => r.IsFinished && Visible(r.OwnerKey, ownerKey, includeAll)).ToList())
            {
                _live.Remove(r.Id);
                removed.Add(r.Id);
            }
        }

        await _io.WaitAsync(ct);
        try
        {
            var keep = archived.Where(a => !Visible(a.OwnerKey, ownerKey, includeAll)).ToList();
            foreach (var a in archived.Where(a => Visible(a.OwnerKey, ownerKey, includeAll))) removed.Add(a.View.Id);
            _archived = keep;
            if (storage is not null)
            {
                try { await storage.SetAsync(StoreKey, JsonSerializer.Serialize(keep, Json), ct); }
                catch (Exception e) when (e is IOException or InvalidOperationException or JsonException or OperationCanceledException or ObjectDisposedException) { /* best effort */ }
            }
        }
        finally
        {
            _io.Release();
        }
        return removed.Count;
    }

    private async Task<IReadOnlyList<StoredJob>> LoadArchivedAsync(CancellationToken ct)
    {
        await _io.WaitAsync(ct);
        try
        {
            if (_archived is not null) return _archived;
            var loaded = new List<StoredJob>();
            if (storage is not null)
            {
                string? raw = null;
                try { raw = await storage.GetAsync(StoreKey, ct); }
                catch (InvalidOperationException) { /* the store is not ready yet: treat as empty, try again later */ return loaded; }
                if (!string.IsNullOrWhiteSpace(raw))
                {
                    try
                    {
                        var items = JsonSerializer.Deserialize<List<StoredJob>>(raw, Json);
                        if (items is not null) loaded.AddRange(items.Where(i => i?.View is not null && JobRecord.IsFinishedState(i.View.State)));
                    }
                    catch (JsonException) { /* corrupt history: start empty */ }
                }
            }
            _archived = loaded;
            return loaded;
        }
        finally
        {
            _io.Release();
        }
    }
}
