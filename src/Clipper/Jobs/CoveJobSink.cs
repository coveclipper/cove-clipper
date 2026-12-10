using Cove.Core.Interfaces;

namespace Clipper.Jobs;

/// <summary>
/// Mirrors a run into Cove's own job entry (progress bar, sub-task text, per-clip units with succeeded/failed/skipped counts),
/// so Clipper jobs look like any other job in Cove's task list. Lives outside the unit-tested core because it uses Cove types.
/// </summary>
internal sealed class CoveJobSink : IJobSink, IDisposable
{
    private readonly IJobProgress _progress;
    private readonly Dictionary<int, IJobUnit> _units = new();

    public CoveJobSink(IJobProgress progress, JobPlan plan)
    {
        _progress = progress;
        _progress.DeclareUnits(plan.Clips.Select(c => (UnitId(c), (string?)Name(c))));
    }

    private static string UnitId(PlannedClip c) => "clip-" + c.Index;

    private static string Name(PlannedClip c) => c.Name.Length > 0 ? c.Name : "Clip " + c.Index;

    public void ClipStarted(PlannedClip clip, int total) => _units[clip.Index] = _progress.StartUnit(UnitId(clip), Name(clip));

    public void Progress(double overall, string? message) => _progress.Report(Math.Clamp(overall, 0, 1), message);

    public void ClipFinished(PlannedClip clip, ClipState state, string? message)
    {
        var outcome = state switch
        {
            ClipState.Done => JobUnitOutcome.Succeeded,
            ClipState.Skipped => JobUnitOutcome.Skipped,
            _ => JobUnitOutcome.Failed,
        };
        if (!_units.Remove(clip.Index, out var unit)) unit = _progress.StartUnit(UnitId(clip), Name(clip)); // skipped clips never start
        unit.Complete(outcome, message);
        unit.Dispose();
    }

    public void Dispose()
    {
        foreach (var unit in _units.Values) unit.Dispose();
        _units.Clear();
    }
}
