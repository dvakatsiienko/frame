import { beforeEach, expect, test, vi } from 'vitest';

// a confirmed close against a stand-in herdr: which pids are stopped, and what closes after (PK-506)
type Pane = { pane: string; tab: string; terminal: string | null };
const at = vi.hoisted(() => ({
    did: [] as unknown[][],
    panes: [] as Pane[],
    pids: {} as Record<string, { foreground?: { pid: number }; pid: number }>,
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
        code: 0,
        stdout: JSON.stringify(at.pids[terminal]),
    }),
    home: () => '/Users/me',
    notify: ({ body }: { body: string }) => at.did.push(['notify', body]),
    panes: () => at.panes,
    readTextFile: async (path: string) =>
        at.threads.some((pid) => path.endsWith(`/.claude/sessions/${pid}.json`))
            ? '{}'
            : null,
    run: (...args: unknown[]) => at.did.push(args),
}));
const { closeEndingThreads } = await import('./close-threads.js');

const tabClose = (id: string) => ['tab.close', { confirmed: true, id }];
beforeEach(() => {
    at.did = [];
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
