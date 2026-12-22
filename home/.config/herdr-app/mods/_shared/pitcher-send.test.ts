import { beforeEach, expect, test, vi } from 'vitest';

const at = vi.hoisted(() => ({
    /** the Mac's list of what runs, null when it does not read */
    ps: '' as string | null,
    sends: 0,
}));
vi.mock('herdr', () => ({
    exec: async (command: string) => ({
        code: command === 'ps' && at.ps === null ? 1 : 0,
        stdout: command === 'stat' ? '100\n' : command === 'ps' ? at.ps : '',
    }),
    hc: async ([verb]: string[]) => {
        if (verb !== 'send')
            return { code: 0, stderr: '', stdout: '───\n❯ \n───' };
        at.sends += 1;
        return at.sends === 1
            ? { code: 1, stderr: 'hc took longer than 30 s and was stopped' }
            : { code: 0, stderr: '' };
    },
}));
const { createDeliver, createSender } = await import('./pitcher-send.js');
const slept: number[] = [];
const { deliver } = createDeliver({
    hasLanded: () => false,
    sleep: async (ms) => {
        slept.push(ms);
    },
});
beforeEach(() => {
    at.ps = '';
    slept.length = 0;
    at.sends = 0;
});

test.each([
    ['still wanted: it goes once more', [true, true], 2],
    ['a newer press replaced it: it does not go again', [true, false], 1],
    ['replaced before it went: it never goes', [false], 0],
])('a send herdr stopped, %s', async (_what, answers, sends) => {
    const left = [...answers];
    expect(
        await deliver('t7', '💥 o3 ticked', '/f', {
            isWanted: () => left.shift() ?? false,
        }),
    ).toBeNull();
    expect(at.sends).toBe(sends);
});

// a second send while the first may still run would reach the thread twice
test.each([
    [
        'its first call never ends',
        '/opt/homebrew/bin/hc send t7 -- 💥 o3 ticked',
    ],
    ['the Mac does not say what runs', null],
])(
    'a send herdr stopped goes no second time when %s, and says it was not sent',
    async (_what, ps) => {
        at.ps = ps;
        expect(await deliver('t7', '💥 o3 ticked', '/f')).toBe(
            'Not sent: hc took longer than 30 s and was stopped',
        );
        expect([at.sends, slept.length, slept.reduce((a, b) => a + b)]).toEqual(
            [1, 20, 10_000],
        );
    },
);

/** a sender over a delivery that records itself, and who types into t7 */
function queue(
    refusal: (typer: string | null, hasWaited: boolean) => string | null,
) {
    const into = new Set<string>();
    const at = {
        deliver: async (message: string): Promise<string | null> => {
            log.push(message);
            return null;
        },
        typer: null as 'chat' | 'orbit' | null,
    };
    const log: string[] = [];
    const send = createSender({
        deliver: (_a: string, message: string) => at.deliver(message),
        refusal,
        typerOf: () => at.typer,
        typingInto: into,
    } as never);
    let waited = 0;
    const sleep = async (ms: number) => {
        waited += ms;
        onWait();
    };
    let onWait = () => {};
    return {
        at,
        into,
        log,
        onWait: (run: () => void) => {
            onWait = run;
        },
        send: (message: string, isWanted?: () => boolean) =>
            send('t7', message, null as never, { isWanted, sleep }),
        waited: () => waited,
    };
}
const waits = (_typer: string | null, hasWaited: boolean) =>
    hasWaited ? 'it holds' : null;

test('two sends asked at once go one after the other, the terminal free in between', async () => {
    const q = queue(waits);
    const held: boolean[] = [];
    q.at.deliver = async (message) => {
        held.push(q.into.has('t7'));
        q.log.push(`${message} in`);
        await Promise.resolve();
        q.log.push(`${message} out`);
        return null;
    };
    expect(await Promise.all([q.send('a'), q.send('b')])).toEqual([null, null]);
    expect(q.log).toEqual(['a in', 'a out', 'b in', 'b out']);
    expect([held, q.into.size]).toEqual([[true, true], 0]);
});

test('it waits while another mod types, and goes once that ends', async () => {
    const q = queue(waits);
    q.at.typer = 'orbit';
    q.onWait(() => {
        if (q.waited() >= 1000) q.at.typer = null;
    });
    expect(await q.send('a')).toBeNull();
    expect([q.log, q.waited()]).toEqual([['a'], 1000]);
});

test('one refused at once never waits; one that waited 45 s says so', async () => {
    const q = queue((typer, hasWaited) =>
        hasWaited ? 'it holds' : typer === 'chat' ? 'pick first' : null,
    );
    q.at.typer = 'chat';
    expect([await q.send('a'), q.waited()]).toEqual(['pick first', 0]);
    q.at.typer = 'orbit';
    expect([await q.send('a'), q.waited()]).toEqual(['it holds', 45_000]);
    expect([q.log, q.into.size]).toEqual([[], 0]);
});

test('one no longer wanted leaves the queue at once, whatever still types there', async () => {
    const q = queue(waits);
    q.at.typer = 'orbit';
    let isWanted = true;
    q.onWait(() => {
        isWanted = false;
    });
    expect(await q.send('a', () => isWanted)).toBeNull();
    expect([q.log, q.waited(), q.into.size]).toEqual([[], 250, 0]);
});

test('unwanted in the very step it takes the terminal: nothing goes and the terminal is let go', async () => {
    const q = queue(waits);
    // asked before the wait, by the wait, and as it takes; the last answer is the one that counts
    const answers = [true, true, true];
    expect(await q.send('a', () => answers.shift() ?? false)).toBeNull();
    expect([q.log, q.into.size]).toEqual([[], 0]);
});

test('one never sent lets go of nothing: a new build of the mod may hold the terminal by then', async () => {
    const q = queue(waits);
    q.at.typer = 'orbit';
    let isWanted = true;
    q.onWait(() => {
        isWanted = false;
        q.into.add('t7');
    });
    expect(await q.send('a', () => isWanted)).toBeNull();
    expect([q.log, q.into.has('t7')]).toEqual([[], true]);
});

test('a delivery that throws is told once, never made twice, and the next send goes', async () => {
    const q = queue(waits);
    let calls = 0;
    q.at.deliver = async () => {
        calls += 1;
        throw new Error('hc is gone');
    };
    expect(await q.send('a')).toBe('Not sent: hc is gone');
    q.at.deliver = async () => null;
    expect([await q.send('b'), calls, q.into.size]).toEqual([null, 1, 0]);
});
