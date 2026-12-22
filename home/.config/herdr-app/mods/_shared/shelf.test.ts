import { beforeEach, describe, expect, test, vi } from 'vitest';

const herdr = vi.hoisted(() => {
    /** each pending watch, answered by a test with the changed list herdr would name */
    const watches: ((changed: string[]) => void)[] = [];
    return {
        watchFolder: vi.fn(
            () => new Promise<string[]>((done) => watches.push(done)),
        ),
        watches,
    };
});
vi.mock('herdr', () => ({
    exec: vi.fn(),
    home: () => '/Users/me',
    readTextFile: vi.fn(),
    watchFolder: herdr.watchFolder,
}));

const { LANES, onShelfWrite } = await import('./shelf.js');

// `~/.claude/shelf` is a link into frame, and herdr names a change by the real path behind it (FRM-620:W58)
const REAL = '/Users/me/frame/home/.claude/shelf';
const LINKED = '/Users/me/.claude/shelf';

const settle = () => new Promise((done) => setTimeout(done, 0));

/** how often the watch's act ran after each changed list, in turn; it runs once at the start */
async function actsAfter(...lists: string[][]) {
    let acts = 0;
    onShelfWrite(fakeCx() as never, LANES, () => acts++);
    const seen = [acts];
    for (const changed of lists) {
        herdr.watches.shift()?.(changed);
        await settle();
        seen.push(acts);
    }
    return seen;
}

/** a view's context whose timers fire at once, their waits kept, never a 0 */
function fakeCx(waits: number[] = []) {
    return {
        spawn: (run: (cx: unknown) => Promise<void>) => void run(fakeCx(waits)),
        timer: {
            after: (ms: number, fire: () => void) => {
                if (ms > 0) waits.push(ms);
                fire();
            },
        },
    };
}

beforeEach(() => {
    herdr.watches.length = 0;
});

describe('a shelf file’s watcher runs when the file is written', () => {
    const name = 'lanes.json';
    test.each([
        ['the real path behind the link', `${REAL}/${name}`],
        ['the linked path', `${LINKED}/${name}`],
        ['the real folder: refresh everything', REAL],
        ['the linked folder', LINKED],
    ])('a changed list naming %s', async (_path, changed) => {
        expect(await actsAfter([changed])).toEqual([1, 2]);
    });

    test('a rename names its temp file beside it', async () => {
        expect(
            await actsAfter([`${REAL}/${name}.tmp-1`, `${REAL}/${name}`]),
        ).toEqual([1, 2]);
    });

    test('a second write, after the watch was armed again', async () => {
        expect(
            await actsAfter([`${REAL}/${name}`], [`${REAL}/${name}`]),
        ).toEqual([1, 2, 3]);
    });

    test('a watch herdr let go, its list empty', async () => {
        expect(await actsAfter([])).toEqual([1, 2]);
    });

    test('another shelf file redraws nothing, one nested under the same name either', async () => {
        expect(
            await actsAfter([
                `${REAL}/threads.json`,
                `${REAL}/herdr-state/${name}`,
                `${REAL}/not-${name}`,
            ]),
        ).toEqual([1, 1]);
    });
});

test.each([
    ['refused', () => Promise.reject(new Error('too many watches'))],
    ['let go', () => Promise.resolve([])],
])('a watch that is %s reads again after one pause', async (_how, answer) => {
    const waits: number[] = [];
    let acts = 0;
    herdr.watchFolder.mockImplementationOnce(answer);
    onShelfWrite(fakeCx(waits) as never, LANES, () => acts++);
    await settle();
    expect({ acts, waits }).toEqual({ acts: 2, waits: [5000] });
});

test('the next watch is armed before the write is read, so one in between still wakes it', async () => {
    const pending: number[] = [];
    onShelfWrite(fakeCx() as never, LANES, () =>
        pending.push(herdr.watches.length),
    );
    herdr.watches.shift()?.([`${REAL}/lanes.json`]);
    await settle();
    expect(pending).toEqual([1, 1]);
});
