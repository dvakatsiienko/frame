import { beforeEach, expect, test, vi } from 'vitest';

const watches = vi.hoisted(
    () =>
        [] as { done: (changed: string[]) => void; fail: (e: Error) => void }[],
);
vi.mock('herdr', () => ({
    watchFolder: () =>
        new Promise<string[]>((done, fail) => watches.push({ done, fail })),
}));

const { onFolderChange } = await import('./folder-change.js');

const settle = () => new Promise((done) => setTimeout(done, 0));
const pauses: (() => void)[] = [];
const cx = {
    spawn: (run: (cx: unknown) => Promise<void>) => void run(cx),
    timer: { after: (_ms: number, fire: () => void) => pauses.push(fire) },
};
beforeEach(() => {
    watches.length = 0;
    pauses.length = 0;
});

test.each([
    ['let go', () => watches.at(-1)?.done([])],
    ['refused', () => watches.at(-1)?.fail(new Error('no such folder'))],
])(
    'a watch that is %s waits out a pause before the next one',
    async (_how, end) => {
        const act = vi.fn();
        onFolderChange(cx as never, '/d', act);
        end();
        await settle();
        expect([watches.length, act.mock.calls.length]).toEqual([1, 1]);
        pauses.shift()?.();
        await settle();
        expect([watches.length, act.mock.calls.length]).toEqual([2, 2]);
    },
);

test('a change is told at once, its paths with it', async () => {
    const act = vi.fn();
    onFolderChange(cx as never, '/d', act);
    watches.at(-1)?.done(['/d/a']);
    await settle();
    expect(act.mock.calls.map(([, changed]) => changed)).toEqual([
        [],
        ['/d/a'],
    ]);
    expect(pauses).toHaveLength(0);
});

test('a slow read ends before the next one starts, and a change meanwhile still wakes it', async () => {
    let end = () => {};
    const act = vi.fn(
        () =>
            new Promise<void>((done) => {
                end = done;
            }),
    );
    onFolderChange(cx as never, '/d', act);
    watches.at(-1)?.done(['/d/a']);
    await settle();
    expect(act).toHaveBeenCalledTimes(1);
    end();
    await settle();
    expect(act).toHaveBeenCalledTimes(2);
});

test('a read that throws is logged, and the next change is still read', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const act = vi.fn().mockRejectedValueOnce(new Error('half a file'));
    onFolderChange(cx as never, '/d', act);
    watches.at(-1)?.done(['/d/a']);
    await settle();
    expect(act).toHaveBeenCalledTimes(2);
    expect(logged).toHaveBeenCalledOnce();
    logged.mockRestore();
});
