import { beforeEach, expect, test, vi } from 'vitest';

// a confirmed close against a stand-in herdr: which pids are stopped, and what closes after (PK-506)
type Pane = {
    pane: string;
    program?: { agent: boolean };
    tab: string;
    terminal: string | null;
    title?: string;
};
const at = vi.hoisted(() => ({
    did: [] as unknown[][],
    panes: [] as Pane[],
    pids: {} as Record<string, { foreground?: { pid: number }; pid: number }>,
    shared: new Map<string, unknown>(),
    // what a stop does before it answers, and its answer
    stop: async (_pid: string) => ({ code: 0, stderr: '', stdout: '' }),
    threads: [] as number[],
}));
vi.mock('herdr', () => ({
    exec: async (command: string, args: string[]) => {
        at.did.push([command, ...args]);
        return at.stop(args[1] ?? '');
    },
    hc: async ([, terminal = '']: string[]) => ({
        code: at.pids[terminal] ? 0 : 1,
        stdout: JSON.stringify(at.pids[terminal]),
    }),
    home: () => '/Users/me',
    notify: ({ body }: { body: string }) => at.did.push(['notify', body]),
    panes: () => at.panes,
    readTextFile: async (path: string) =>
        at.threads.some((pid) => path.endsWith(`/.claude/sessions/${pid}.json`))
            ? JSON.stringify({
                  sessionId: `s-${/(\d+)\.json$/.exec(path)?.[1]}`,
              })
            : null,
    run: (...args: unknown[]) => at.did.push(args),
    setShared: (key: string, value: unknown) => at.shared.set(key, value),
    shared: (key: string) => at.shared.get(key) ?? null,
}));
const { closeEndingThreads, isClosing, resumeCloses } = await import(
    './close-threads.js'
);

const tabClose = (id: string) => ['tab.close', { confirmed: true, id }];
beforeEach(() => {
    at.did = [];
    at.shared.clear();
    // clio alone in tbA; codie (typed into a shell) beside a plain shell in tbB
    at.panes = [
        { pane: 'pA', tab: 'tbA', terminal: 't1' },
        { pane: 'pB', tab: 'tbB', terminal: 't2' },
        { pane: 'pS', tab: 'tbB', terminal: 't3' },
    ];
    at.pids = {
        t1: { foreground: { pid: 11 }, pid: 11 },
        t2: { foreground: { pid: 22 }, pid: 20 },
        t3: { foreground: { pid: 30 }, pid: 30 },
    };
    at.threads = [11, 22];
    at.stop = async () => ({ code: 0, stderr: '', stdout: '' });
});

test('a tab with a thread leaves his view, its thread stops by pid, then the captured tab closes', async () => {
    let atStop: unknown[][] = [];
    at.stop = async () => {
        atStop = [...at.did];
        return { code: 0, stderr: '', stdout: '' };
    };
    await closeEndingThreads({ tab: 'tbB' });
    // the tab is not closed while its thread still leaves
    expect(atStop).toEqual([
        ['tab.settle', { id: 'tbB' }],
        ['bun', 'thread:stop', '22'],
    ]);
    expect(at.did.slice(2)).toEqual([tabClose('tbB')]);
});

test('a pane with a shell only closes with no stop', async () => {
    await closeEndingThreads({ pane: 'pS' });
    expect(at.did).toEqual([['pane.close', { pane: 'pS' }]]);
});

test('one pane of a split stops its own thread alone, and the tab stays in view', async () => {
    await closeEndingThreads({ pane: 'pB' });
    expect(at.did).toEqual([
        ['bun', 'thread:stop', '22'],
        ['pane.close', { pane: 'pB' }],
    ]);
});

test('a tool in front of its thread still stops the thread', async () => {
    at.pids.t1 = { foreground: { pid: 99 }, pid: 11 };
    await closeEndingThreads({ tab: 'tbA' });
    expect(at.did[1]).toEqual(['bun', 'thread:stop', '11']);
});

test('a tab its thread took along as it ended is not closed twice', async () => {
    at.stop = async () => {
        at.panes = at.panes.filter((p) => p.tab !== 'tbA');
        return { code: 0, stderr: '', stdout: '' };
    };
    await closeEndingThreads({ tab: 'tbA' });
    expect(at.did.map(([c]) => c)).toEqual(['tab.settle', 'bun']);
});

test('a stop that fails still closes the tab and says so', async () => {
    at.stop = async () => ({ code: 1, stderr: '', stdout: '🔴 still alive' });
    await closeEndingThreads({ tab: 'tbA' });
    expect(at.did.slice(2)).toEqual([
        ['notify', '🔴 still alive: archive it there by hand'],
        tabClose('tbA'),
    ]);
    at.did = [];
    at.stop = async () => {
        throw new Error('no bun');
    };
    await closeEndingThreads({ tab: 'tbA' });
    expect(at.did.at(-1)).toEqual(tabClose('tbA'));
});

test('a tab is «closing» while its thread leaves, and no longer after', async () => {
    let during = false;
    at.stop = async () => {
        during = isClosing({ tab: 'tbA' }) && !isClosing({ tab: 'tbB' });
        return { code: 0, stderr: '', stdout: '' };
    };
    await closeEndingThreads({ tab: 'tbA' });
    expect([during, isClosing({ tab: 'tbA' })]).toEqual([true, false]);
});

/** he closed tbB, and its bar went mid-stop: nothing after its stop ever runs; its thread leaves meanwhile */
async function halfDone() {
    at.stop = () => new Promise(() => {});
    void closeEndingThreads({ tab: 'tbB' });
    await vi.waitFor(() => expect(at.did).toHaveLength(2));
    at.did = [];
    at.threads = [];
    at.pids.t2 = { foreground: { pid: 20 }, pid: 20 };
    at.stop = async () => ({ code: 0, stderr: '', stdout: '' });
}
const LEAVING = ['bun', 'thread:stop', '--leaving', '22:s-22'];

test('a close its bar never finished is finished by the next bar, once', async () => {
    await halfDone();
    await resumeCloses();
    await resumeCloses();
    // waited for by its pid: Claude Code no longer lists a thread that leaves
    expect(at.did).toEqual([LEAVING, tabClose('tbB')]);
});

test.each([
    [
        'a new thread typed into its shell',
        { foreground: { pid: 44 }, pid: 20 },
        [44],
    ],
    [
        'a thread started as its own program',
        { foreground: { pid: 45 }, pid: 45 },
        [45],
    ],
    ['another program', { foreground: { pid: 46 }, pid: 20 }, []],
])(
    'a close left half done never ends what he started there since: %s',
    async (_what, now, threads) => {
        await halfDone();
        at.pids.t2 = now;
        at.threads = threads;
        await resumeCloses();
        expect(at.did).toEqual([LEAVING, ['sleep', '1']]);
        // it is a tab again, and a later bar has nothing left to finish
        expect(isClosing({ tab: 'tbB' })).toBe(false);
        at.did = [];
        await resumeCloses();
        expect(at.did).toEqual([]);
    },
);

test.each([
    [
        'a pane on another machine',
        () => at.panes.push({ pane: 'pR', tab: 'tbB', terminal: 'mini/t1' }),
    ],
    [
        'a new pane herdr does not tell of',
        () => at.panes.push({ pane: 'pN', tab: 'tbB', terminal: 't9' }),
    ],
    [
        'a pane herdr told of before and does not now',
        () => {
            delete at.pids.t3;
        },
    ],
])('nor what it cannot read: %s', async (_what, change) => {
    await halfDone();
    change();
    await resumeCloses();
    expect(at.did).toEqual([LEAVING, ['sleep', '1']]);
});

test('a thread still at work is seen in another tab, or behind a tool, too', async () => {
    await halfDone();
    at.threads = [22];
    at.panes = at.panes.filter((p) => p.pane !== 'pB');
    vi.useFakeTimers({ now: Date.now() + 60 * 60_000, toFake: ['Date'] });
    await resumeCloses();
    vi.useRealTimers();
    expect(at.did).toEqual([]);
});

test('a shell prompt’s own helper, gone a second later, does not hold the close back', async () => {
    await halfDone();
    at.pids.t2 = { foreground: { pid: 47 }, pid: 20 };
    at.stop = async (arg) => {
        if (arg === undefined || arg === '')
            at.pids.t2 = { foreground: { pid: 20 }, pid: 20 };
        return { code: 0, stderr: '', stdout: '' };
    };
    await resumeCloses();
    expect(at.did).toEqual([LEAVING, ['sleep', '1'], tabClose('tbB')]);
});

test('a thread still at work in it long after his close is left alone, never told to end', async () => {
    await halfDone();
    at.threads = [22];
    at.pids.t2 = { foreground: { pid: 22 }, pid: 20 };
    vi.useFakeTimers({ now: Date.now() + 60 * 60_000, toFake: ['Date'] });
    await resumeCloses();
    vi.useRealTimers();
    expect([at.did, isClosing({ tab: 'tbB' })]).toEqual([[], false]);
});

test('a tab closed while a pane of it still leaves waits for that thread too', async () => {
    at.stop = () => new Promise(() => {});
    void closeEndingThreads({ pane: 'pB' });
    await vi.waitFor(() => expect(at.did).toHaveLength(1));
    at.did = [];
    at.threads = [];
    at.stop = async () => ({ code: 0, stderr: '', stdout: '' });
    await closeEndingThreads({ tab: 'tbB' });
    expect(at.did).toEqual([
        ['tab.settle', { id: 'tbB' }],
        LEAVING,
        tabClose('tbB'),
    ]);
});

test('a second close of a pane still closing stops nothing again', async () => {
    at.stop = () => new Promise(() => {});
    void closeEndingThreads({ pane: 'pB' });
    await vi.waitFor(() => expect(at.did).toHaveLength(1));
    void closeEndingThreads({ pane: 'pB' });
    await new Promise((done) => setTimeout(done, 20));
    expect(at.did).toHaveLength(1);
});

test('a terminal on another machine stops nothing here, though its pid matches a thread', async () => {
    at.panes = [{ pane: 'pR', tab: 'tbR', terminal: 'mini/t1' }];
    at.pids['mini/t1'] = { pid: 11 };
    await closeEndingThreads({ tab: 'tbR' });
    expect(at.did).toEqual([tabClose('tbR')]);
});

test('an agent whose process herdr does not tell closes, and the notice says it was not archived', async () => {
    at.panes = [
        {
            pane: 'pA',
            program: { agent: true },
            tab: 'tbA',
            terminal: 't9',
            title: 'clio',
        },
    ];
    await closeEndingThreads({ tab: 'tbA' });
    expect(at.did).toEqual([
        [
            'notify',
            'clio: herdr did not tell its process: archive it there by hand',
        ],
        tabClose('tbA'),
    ]);
});
