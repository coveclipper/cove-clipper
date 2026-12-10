using Clipper.Jobs;
using Xunit;

namespace Clipper.Tests;

public sealed class ConcurrencyGateTests
{
    [Fact]
    public async Task Admits_up_to_the_limit_and_then_waits()
    {
        var gate = new ConcurrencyGate();
        var a = await gate.EnterAsync(2, CancellationToken.None);
        var b = await gate.EnterAsync(2, CancellationToken.None);
        Assert.Equal(2, gate.Running);
        var third = gate.EnterAsync(2, CancellationToken.None);
        await Task.Delay(50);
        Assert.False(third.IsCompleted);
        a.Dispose();
        using var c = await third.WaitAsync(TimeSpan.FromSeconds(5));
        Assert.Equal(2, gate.Running);
        b.Dispose();
    }

    [Fact]
    public async Task Disposing_twice_frees_only_one_slot()
    {
        var gate = new ConcurrencyGate();
        var a = await gate.EnterAsync(1, CancellationToken.None);
        a.Dispose(); a.Dispose();
        Assert.Equal(0, gate.Running);
    }

    [Fact]
    public async Task A_canceled_waiter_leaves_the_gate_usable()
    {
        var gate = new ConcurrencyGate();
        using var held = await gate.EnterAsync(1, CancellationToken.None);
        using var cts = new CancellationTokenSource();
        var waiting = gate.EnterAsync(1, cts.Token);
        cts.Cancel();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => waiting);
        Assert.Equal(1, gate.Running);
    }

    [Fact]
    public async Task Raising_the_limit_lets_a_waiter_in_on_the_next_release()
    {
        var gate = new ConcurrencyGate();
        var a = await gate.EnterAsync(1, CancellationToken.None);
        var waiting = gate.EnterAsync(1, CancellationToken.None);
        await Task.Delay(30);
        // A later job arrives with a higher limit and gets in straight away.
        using var b = await gate.EnterAsync(2, CancellationToken.None);
        Assert.False(waiting.IsCompleted);
        a.Dispose();
        await Task.Delay(30);
        Assert.False(waiting.IsCompleted); // b still holds the second slot of a limit-1 waiter
        b.Dispose();
        using var w = await waiting.WaitAsync(TimeSpan.FromSeconds(5));
    }
}
