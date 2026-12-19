using Clipper.Ffmpeg;

namespace Clipper.Jobs;

/// <summary>
/// The live state of one job: per-clip state and progress, overall progress, timestamps and errors. Thread-safe (the encoder
/// reports progress from another thread while the API reads snapshots). Clipper keeps this next to Cove's own job entry,
/// which only knows a percentage; the per-clip detail lives here.
/// </summary>
public sealed class JobRecord
{
    private sealed class Entry(PlannedClip clip)
    {
        public PlannedClip Clip { get; } = clip;
        public ClipState State { get; set; } = ClipState.Queued;
        public double Progress { get; set; }
        public string? Error { get; set; }
    }

    private readonly object _gate = new();
    private readonly JobPlan _plan;
    private readonly Entry[] _entries;
    private readonly DateTimeOffset _createdAt;
    private JobState _state = JobState.Queued;
    private string? _error;
    private DateTimeOffset? _startedAt;
    private DateTimeOffset? _finishedAt;
    private string? _hostJobId;
    private bool _cancelRequested;
    private readonly List<string> _extraWarnings = new();

    public JobRecord(JobPlan plan, string? ownerKey, DateTimeOffset now)
    {
        _plan = plan;
        OwnerKey = ownerKey;
        _createdAt = now;
        _entries = plan.Clips.Select(c => new Entry(c)).ToArray();
    }

    public string Id => _plan.JobId;

    /// <summary>The submitting principal's key (Cove's <c>JobOwner.Key</c>), or null when the caller had none.</summary>
    public string? OwnerKey { get; }

    /// <summary>Id of the matching job in Cove's own queue (set right after it is enqueued).</summary>
    public string? HostJobId { get { lock (_gate) return _hostJobId; } set { lock (_gate) _hostJobId = value; } }

    /// <summary>True once someone asked to cancel (also covers a cancel that arrives before the host job id is known).</summary>
    public bool CancelRequested { get { lock (_gate) return _cancelRequested; } set { lock (_gate) _cancelRequested = value; } }

    public JobState State { get { lock (_gate) return _state; } }

    public bool IsFinished { get { lock (_gate) return IsFinishedState(_state); } }

    public static bool IsFinishedState(JobState s) => s is JobState.Completed or JobState.Failed or JobState.Canceled;

    /// <summary>0..1 across all clips (finished clips count fully, the running one by its progress).</summary>
    public double OverallProgress { get { lock (_gate) return Overall(); } }

    private double Overall()
    {
        if (_entries.Length == 0) return 0;
        var sum = 0.0;
        foreach (var e in _entries)
            sum += e.State is ClipState.Done or ClipState.Skipped or ClipState.Failed ? 1.0 : e.State == ClipState.Running ? e.Progress : 0.0;
        return Math.Clamp(sum / _entries.Length, 0, 1);
    }

    public void Start(DateTimeOffset now)
    {
        lock (_gate)
        {
            if (_state != JobState.Queued) return;
            _state = JobState.Running;
            _startedAt = now;
        }
    }

    public void ClipStarted(int index)
    {
        lock (_gate)
        {
            var e = Find(index);
            if (e is null || e.State != ClipState.Queued) return;
            e.State = ClipState.Running;
            e.Progress = 0;
        }
    }

    /// <summary>Progress of the running clip, 0..1. Never reported as 1 until the clip is really finished.</summary>
    public void ClipProgress(int index, double fraction)
    {
        lock (_gate)
        {
            var e = Find(index);
            if (e is null || e.State != ClipState.Running) return;
            e.Progress = Math.Clamp(double.IsFinite(fraction) ? fraction : 0, 0, 0.99);
        }
    }

    public void ClipFinished(int index, ClipState state, string? error)
    {
        lock (_gate)
        {
            var e = Find(index);
            if (e is null) return;
            e.State = state;
            e.Error = error;
            if (state is ClipState.Done or ClipState.Skipped) e.Progress = 1;
        }
    }

    /// <summary>Final state from the clips: any failure fails the job, otherwise it completed. No-op when already finished.</summary>
    public void Complete(DateTimeOffset now)
    {
        lock (_gate)
        {
            if (IsFinishedState(_state)) return;
            var failed = _entries.Where(e => e.State == ClipState.Failed).ToList();
            if (failed.Count > 0)
            {
                _state = JobState.Failed;
                _error = $"{failed.Count} of {_entries.Length} clips failed. {failed[0].Error}".Trim();
            }
            else
            {
                _state = JobState.Completed;
            }
            _finishedAt = now;
        }
    }

    /// <summary>Marks the job and every unfinished clip canceled. Clips that already finished are kept. Returns false when the job was already finished.</summary>
    public bool Cancel(DateTimeOffset now)
    {
        lock (_gate)
        {
            if (IsFinishedState(_state)) return false;
            foreach (var e in _entries)
                if (e.State is ClipState.Queued or ClipState.Running) e.State = ClipState.Canceled;
            _state = JobState.Canceled;
            _finishedAt = now;
            return true;
        }
    }

    /// <summary>Marks the job failed for a reason that is not a clip failure (a bug or an unexpected error).</summary>
    public void Fail(DateTimeOffset now, string error)
    {
        lock (_gate)
        {
            if (IsFinishedState(_state)) return;
            foreach (var e in _entries)
                if (e.State is ClipState.Queued or ClipState.Running) e.State = ClipState.Canceled;
            _state = JobState.Failed;
            _error = error;
            _finishedAt = now;
        }
    }

    /// <summary>A note added while the job runs (for example "the GPU failed, CPU was used"). Shown with the plan's own warnings.</summary>
    public void AddWarning(string warning)
    {
        lock (_gate)
            if (!_extraWarnings.Contains(warning)) _extraWarnings.Add(warning);
    }

    public JobView Snapshot()
    {
        lock (_gate)
        {
            var clips = _entries.Select(e => new ClipView(
                e.Clip.Index, e.Clip.Name, e.Clip.InSec, e.Clip.OutSec, e.State, e.State == ClipState.Done ? 1 : e.Progress,
                e.Clip.RelativePath, e.Clip.Destination, e.Error, e.Clip.SegmentTitle)).ToList();
            var options = _plan.Options;
            var lossless = options.Mode == ClipMode.Lossless;
            return new JobView(
                _plan.JobId, _hostJobId, _plan.VideoId, _plan.SourceName, _state, Overall(), _error, _plan.OutputFolder,
                lossless ? "lossless" : "reencode",
                lossless ? "lossless" : CodecName(options.Codec),
                lossless ? "source" : ResolutionName(options.Resolution),
                _createdAt, _startedAt, _finishedAt, _plan.Warnings.Concat(_extraWarnings).ToList(), clips);
        }
    }

    private Entry? Find(int index) => _entries.FirstOrDefault(e => e.Clip.Index == index);

    private static string CodecName(VideoCodec c) => c switch
    {
        VideoCodec.X264 => "x264", VideoCodec.X265 => "x265", VideoCodec.X265Gpu => "x265gpu", _ => "av1",
    };

    private static string ResolutionName(Resolution r) => r switch
    {
        Resolution.P360 => "360p", Resolution.P480 => "480p", Resolution.P720 => "720p", Resolution.P1080 => "1080p", _ => "source",
    };
}
