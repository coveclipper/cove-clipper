namespace Clipper.Jobs;

/// <summary>
/// Lets up to N jobs encode at once. N is passed on every call, so changing the setting takes effect for the next job
/// without a restart. Cove-free so it is unit tested. Waiters are woken on every release and re-check the limit.
/// </summary>
public sealed class ConcurrencyGate
{
    private readonly object _lock = new();
    private int _running;
    private TaskCompletionSource? _signal;

    /// <summary>Jobs currently holding a slot.</summary>
    public int Running { get { lock (_lock) return _running; } }

    /// <summary>Waits for a free slot (fewer than <paramref name="limit"/> running). Dispose the result to free it.</summary>
    public async Task<IDisposable> EnterAsync(int limit, CancellationToken ct)
    {
        limit = Math.Max(1, limit);
        while (true)
        {
            Task wait;
            lock (_lock)
            {
                if (_running < limit) { _running++; return new Lease(this); }
                _signal ??= new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
                wait = _signal.Task;
            }
            await wait.WaitAsync(ct);
        }
    }

    private void Release()
    {
        TaskCompletionSource? signal;
        lock (_lock) { _running--; signal = _signal; _signal = null; }
        signal?.TrySetResult();
    }

    private sealed class Lease(ConcurrencyGate gate) : IDisposable
    {
        private int _done;
        public void Dispose() { if (Interlocked.Exchange(ref _done, 1) == 0) gate.Release(); }
    }
}
