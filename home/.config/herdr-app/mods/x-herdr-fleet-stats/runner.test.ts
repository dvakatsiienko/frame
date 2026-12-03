import { describe, expect, test, vi } from 'vitest';

import { createStatsRunner } from './runner.js';

// FRM-705 exits 3 and 4: when `x fleet stats` runs again, on a fake clock and a stubbed x, steady because both are the
// fixture's; the 24 h cut itself is x's, tested there
function rig({ isShown = () => true } = {}) {
    let at = 0;
    const timers: { due: number; run: () => void }[] = [];
    const answers: unknown[] = [];
    const read = vi.fn(async () => {
        const next = answers.shift();
        return next === undefined
            ? { ok: false as const, reason: 'x exited 1' }
            : { data: next, ok: true as const };
    });
    const drawn: unknown[] = [];
    const log = vi.fn();
    const runner = createStatsRunner({
        after: (ms, run) => timers.push({ due: at + ms, run }),
        isShown,
        log,
        now: () => at,
        onData: (data) => drawn.push(data),
        read,
    });
    /** the clock moves on, every timer due by then runs */
    const pass = async (ms: number) => {
        at += ms;
        for (const t of timers.filter((t) => t.due <= at)) {
            timers.splice(timers.indexOf(t), 1);
            t.run();
        }
        await vi.waitFor(() => Promise.resolve());
    };
    return { answers, drawn, log, pass, read, runner };
}

describe('x runs again', () => {
    test('at the minute’s poll with no file change, and numbers that fell redraw', async () => {
        const r = rig();
        r.answers.push({ pushed: 9 }, { pushed: 7 });
        r.runner.poke();
        await r.pass(0);
        await r.pass(60_000);
        r.runner.poke();
        await r.pass(0);
        expect(r.drawn).toEqual([{ pushed: 9 }, { pushed: 7 }]);
    });

    test('at most once in 30 s: pokes inside the gap run once, at its end', async () => {
        const r = rig();
        r.answers.push(1, 2, 3);
        r.runner.poke();
        await r.pass(0);
        await r.pass(5_000);
        r.runner.poke();
        r.runner.poke();
        await r.pass(24_999);
        expect(r.read).toHaveBeenCalledTimes(1);
        await r.pass(1);
        expect(r.read).toHaveBeenCalledTimes(2);
        expect(r.drawn).toEqual([1, 2]);
    });

    test('never while the block is hidden', async () => {
        const r = rig({ isShown: () => false });
        r.runner.poke();
        await r.pass(60_000);
        expect(r.read).not.toHaveBeenCalled();
    });

    test('a failing x keeps the band as it was and logs once until x answers again', async () => {
        const r = rig();
        r.answers.push(1);
        for (const _ of [1, 2, 3, 4]) {
            r.runner.poke();
            await r.pass(30_000);
        }
        expect(r.drawn).toEqual([1]);
        expect(r.log).toHaveBeenCalledTimes(1);
        expect(r.log).toHaveBeenCalledWith('x exited 1');
    });
});
