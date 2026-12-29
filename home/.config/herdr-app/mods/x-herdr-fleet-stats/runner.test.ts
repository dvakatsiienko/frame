import { describe, expect, test, vi } from 'vitest';

import { createStatsRunner } from './runner.js';

// FRM-705 exits 3 and 4: when `x fleet stats` runs again, on a fake clock and a stubbed x, steady because both are the
// fixture's; the 24 h cut itself is x's, tested there
function rig({
  gapMs = undefined as (() => number) | undefined,
  isShown = () => true,
} = {}) {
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
    after:  (ms, run) => timers.push({ due: at + ms, run }),
    gapMs,
    isShown,
    log,
    now:    () => at,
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
    expect(r.drawn).toEqual([ 1, 2 ]);
  });

  test('a read slower than the gap: the poke it meets runs after it, so the newer answer lands last', async () => {
    let at = 0;
    const timers: { due: number; run: () => void }[] = [];
    const held: ((v: unknown) => void)[] = [];
    let inFlight = 0;
    let maxInFlight = 0;
    const drawn: unknown[] = [];
    const runner = createStatsRunner({
      after:   (ms, run) => timers.push({ due: at + ms, run }),
      isShown: () => true,
      log:     () => {},
      now:     () => at,
      onData:  (d) => drawn.push(d),
      read:    () => {
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);

        return new Promise((done) =>
          held.push((data) => {
            inFlight -= 1;
            done({ data, ok: true });
          }),
        );
      },
    });
    const pass = async (ms: number) => {
      at += ms;

      for (const t of timers.filter((t) => t.due <= at)) {
        timers.splice(timers.indexOf(t), 1);
        t.run();
      }
      await Promise.resolve();
    };
    runner.poke();
    await pass(0);
    runner.poke();
    await pass(30_000);
    expect(maxInFlight).toBe(1);
    held.shift()?.(1);
    await vi.waitFor(() => expect(drawn).toEqual([ 1 ]));
    await pass(30_000);
    held.shift()?.(2);
    await vi.waitFor(() => expect(drawn).toEqual([ 1, 2 ]));
    expect(maxInFlight).toBe(1);
  });

  test('after a run or a wait the app lost, a poke past 90 s reads again', async () => {
    let at = 0;
    const timers: (() => void)[] = [];
    const read = vi.fn(() => new Promise<never>(() => {}));
    const runner = createStatsRunner({
      after:   (_ms, run) => timers.push(run),
      isShown: () => true,
      log:     () => {},
      now:     () => at,
      onData:  () => {},
      read,
    });
    runner.poke();
    timers.shift()?.();
    at = 60_000;
    runner.poke();
    expect(timers).toHaveLength(0);
    at = 91_000;
    runner.poke();
    timers.shift()?.();
    expect(read).toHaveBeenCalledTimes(2);
    at = 200_000;
    runner.poke();
    timers.length = 0;
    at = 300_000;
    runner.poke();
    timers.shift()?.();
    expect(read).toHaveBeenCalledTimes(3);
  });

  test('the list file’s gap holds in place of the 30 s', async () => {
    const r = rig({ gapMs: () => 20_000 });
    r.answers.push(1, 2);
    r.runner.poke();
    await r.pass(0);
    r.runner.poke();
    await r.pass(19_999);
    expect(r.read).toHaveBeenCalledTimes(1);
    await r.pass(1);
    expect(r.read).toHaveBeenCalledTimes(2);
  });

  test('never while the block is hidden, and the missed run goes once it draws again', async () => {
    let isOn = false;
    const r = rig({ isShown: () => isOn });
    r.answers.push(5);
    r.runner.poke();
    await r.pass(60_000);
    expect(r.read).not.toHaveBeenCalled();
    r.runner.shown();
    await r.pass(0);
    expect(r.read).not.toHaveBeenCalled();
    isOn = true;
    r.runner.shown();
    await r.pass(0);
    expect(r.drawn).toEqual([ 5 ]);
    r.runner.shown();
    await r.pass(30_000);
    expect(r.read).toHaveBeenCalledTimes(1);
  });

  test('a failing x keeps the band as it was and logs once until x answers again', async () => {
    const r = rig();
    r.answers.push(1, undefined, undefined, 2);

    for (const _ of [ 1, 2, 3, 4, 5 ]) {
      r.runner.poke();
      await r.pass(30_000);
    }
    expect(r.drawn).toEqual([ 1, 2 ]);
    expect(r.log).toHaveBeenCalledTimes(2);
    expect(r.log).toHaveBeenCalledWith('x exited 1');
  });
});
