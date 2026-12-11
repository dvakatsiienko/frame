import { spawn, spawnSync } from 'node:child_process';
import {
    existsSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    readdirSync,
    rmSync,
    utimesSync,
    writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { describe, expect, test } from 'vitest';

import {
    fixture,
    hold,
    liveSince,
    logRows,
    long,
    plantHolder,
    plantTicket,
    queue,
    queueEnv,
    script,
} from './gate-queue-kit.ts';
import { gitEnv } from './git-fixture.ts';

describe('gate-queue --long on a loaded mac', () => {
    // an uptime that says a loaded mac; a claude that only says it ran
    function loaded(extra: NodeJS.ProcessEnv = {}) {
        const { state } = fixture();
        const bin = join(state, 'bin');
        mkdirSync(bin);
        const put = (name: string, body: string) =>
            writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`, {
                mode: 0o755,
            });
        put('uptime', 'echo "12:27  up 1 day, load averages: 90.00 9.00 9.00"');
        put('claude', 'echo ran');
        return queue(
            state,
            ['--long', 'claude', 'plugin', 'test', 'mod'],
            '1',
            {
                PATH: `${bin}:${process.env.PATH}`,
                ...extra,
            },
        );
    }

    test.each([
        ['in its own turn', {}],
        ['inside a held long turn', { GATE_QUEUE_HELD: 'long' }],
    ])('a mods suite runs at once %s, whatever the load', (_name, extra) => {
        const got = loaded(extra);
        expect([got.status, got.stdout]).toEqual([0, 'ran\n']);
    });
});

describe('gate-queue, no flag: no turn', () => {
    test.each([
        ['a script path', ['landing.sh']],
        ['a chain', ['sh', '-c', 'x lane commit m -- a && x lane push']],
        ['a pnpm script', ['pnpm', 'x-go:gate']],
    ])('%s runs past a live gate holder, and says so', (_name, command) => {
        const { state, gateTurn } = fixture();
        plantHolder(gateTurn, String(process.pid), liveSince());
        const stub = join(state, 'bin');
        mkdirSync(stub);
        for (const name of ['x', 'pnpm', 'landing.sh']) {
            writeFileSync(join(stub, name), '#!/bin/sh\nexit 9\n', {
                mode: 0o755,
            });
        }
        const got = spawnSync(script, command, {
            encoding: 'utf8',
            env: {
                ...queueEnv(state, '1'),
                PATH: `${stub}:${process.env.PATH}`,
            },
            timeout: 10_000,
        });
        expect(got.status).toBe(9);
        expect(got.stderr).toContain('no turn');
        expect(existsSync(gateTurn)).toBe(true);
        const row = logRows(state).at(-1);
        expect(row?.slice(2, 4)).toEqual(['none', '0']);
        expect(row?.[5]).toBe('9');
    });

    test('a TERM still logs its row', { timeout: 15_000 }, async () => {
        const { state } = fixture();
        const ran = join(state, 'ran');
        const child = spawn(script, ['sh', '-c', `touch ${ran}; sleep 1`], {
            env: queueEnv(state),
            stdio: 'ignore',
        });
        while (!existsSync(ran)) await sleep(50);
        child.kill('SIGTERM');
        await new Promise((done) => child.on('exit', done));
        expect(logRows(state).at(-1)?.slice(2, 3)).toEqual(['none']);
        expect(logRows(state).at(-1)?.[5]).toBe('143');
    });

    test('a nested run writes no row of its own', () => {
        const { state } = fixture();
        queue(state, [script, 'sh', '-c', 'exit 0']);
        expect(logRows(state)).toHaveLength(1);
    });

    test('with no command is a usage error', () => {
        const { state } = fixture();
        expect(queue(state, []).status).toBe(2);
    });

    test('a long round inside it inside a long round keeps its turn', () => {
        const { state } = fixture();
        const got = long(
            state,
            [script, script, '--long', 'sh', '-c', 'exit 3'],
            '2',
        );
        expect(got.status).toBe(3);
    });
});

describe('gate-queue --hold: the turn x takes', () => {
    test('prints ready, exits with the code on its stdin, frees the turn', () => {
        const { state, gateTurn } = fixture();
        const got = hold(state, undefined, '7');
        expect(got.stdout.trim()).toBe('turn');
        expect(got.status).toBe(7);
        expect(existsSync(gateTurn)).toBe(false);
    });

    test('its row carries the gate slot, its wait, its run and its label', () => {
        const { state } = fixture();
        hold(state, undefined, '7');
        const [row] = logRows(state);
        expect(row?.[2]).toBe('gate');
        expect(row?.slice(3, 5)).toEqual(
            Array(2).fill(expect.stringMatching(/^\d+$/)),
        );
        expect(row?.slice(5)).toEqual(['7', '-', 'x lane commit']);
    });

    test('a closed stdin frees the turn', () => {
        const { state, gateTurn } = fixture();
        const got = spawnSync(script, ['--hold', 'x'], {
            encoding: 'utf8',
            env: queueEnv(state),
            input: '',
            timeout: 10_000,
        });
        expect(got.stdout.trim()).toBe('turn');
        expect(got.status).toBe(1);
        expect(existsSync(gateTurn)).toBe(false);
    });

    // x died in line, so the ready line meets a closed pipe: bash 3.2, the mac's, once wrote it into the run's own clock read
    test('an x gone before its turn leaves the turn free, its row at exit 141', async () => {
        const { gateTurn, state } = fixture();
        plantHolder(gateTurn, String(process.pid), liveSince());
        // the pipe's reader is `true`, gone at once: bun's stdout.destroy() leaves the parent's end open, so the ready line went through
        const child = spawn('sh', ['-c', '"$0" --hold x | true', script], {
            env: queueEnv(state),
            stdio: ['pipe', 'ignore', 'ignore'],
        });
        const ended = new Promise((done) => child.on('exit', done));
        const tickets = `${gateTurn}.tickets`;
        while (!existsSync(tickets) || readdirSync(tickets).length === 0)
            await sleep(20);
        child.stdin.destroy();
        rmSync(gateTurn, { recursive: true });
        await ended;
        expect(existsSync(gateTurn)).toBe(false);
        expect(logRows(state).map((row) => row[5])).toEqual(['141']);
    });

    test('a hold past its cap frees the turn, logs 124 and names the cap', () => {
        const { state, gateTurn } = fixture();
        const stdin = join(state, 'stdin');
        // an open pipe nobody writes to: a hung hook, x alive above it
        const got = spawnSync(
            'sh',
            [
                '-c',
                `mkfifo ${stdin}; sleep 4 >${stdin} 2>/dev/null & ${script} --hold x <${stdin}`,
            ],
            {
                encoding: 'utf8',
                env: { ...queueEnv(state), GATE_QUEUE_HOLD_CAP: '1' },
                timeout: 20_000,
            },
        );
        expect(got.stderr).toContain('1s cap');
        expect(got.stderr).toContain('goes on: x');
        expect(existsSync(gateTurn)).toBe(false);
        expect(logRows(state).at(-1)?.[5]).toBe('124');
    });

    test('a live holder makes it wait to its deadline, never ready', () => {
        const { state, gateTurn } = fixture();
        plantHolder(gateTurn, String(process.pid), liveSince());
        const got = hold(state, '1');
        expect(got.status).toBe(75);
        expect(got.stdout).toBe('');
        expect(got.stderr).toContain('old run');
        expect(existsSync(gateTurn)).toBe(true);
    });

    test('it does not wait behind a long holder', () => {
        const { state, turn } = fixture();
        plantHolder(turn, String(process.pid), liveSince());
        expect(hold(state, '2', '5').status).toBe(5);
        expect(existsSync(turn)).toBe(true);
    });

    test('inside a long round it still takes the gate slot', () => {
        const { state, gateTurn } = fixture();
        plantHolder(gateTurn, String(process.pid), liveSince());
        const got = long(state, [script, '--hold', 'x'], '1');
        expect(got.status).toBe(75);
    });

    test('with no label is a usage error', () => {
        const { state } = fixture();
        expect(queue(state, ['--hold']).status).toBe(2);
    });

    test('two holds never overlap', { timeout: 15_000 }, async () => {
        const { state } = fixture();
        const log = join(state, 'log');
        const start = (name: string) =>
            new Promise<void>((done) => {
                const child = spawn(script, ['--hold', name], {
                    env: queueEnv(state),
                    stdio: ['pipe', 'pipe', 'ignore'],
                });
                child.stdout.once('data', async () => {
                    writeFileSync(log, 'in\n', { flag: 'a' });
                    await sleep(200);
                    writeFileSync(log, 'out\n', { flag: 'a' });
                    child.stdin.end('0\n');
                });
                child.on('exit', () => done());
            });
        await Promise.all([start('one'), start('two')]);
        expect(readFileSync(log, 'utf8')).toBe('in\nout\nin\nout\n');
    });
});

describe('gate-queue --gate: one heavy run inside a commit', () => {
    test('it takes the gate turn for its command alone, its row in the gate slot', () => {
        const { state, gateTurn } = fixture();
        const got = queue(state, [
            '--gate',
            'sh',
            '-c',
            `test -d ${gateTurn} && exit 4`,
        ]);
        expect([got.status, existsSync(gateTurn)]).toEqual([4, false]);
        expect(logRows(state).map((row) => [row[2], row[5]])).toEqual([
            ['gate', '4'],
        ]);
    });

    test('a live holder makes it wait to its deadline, and nothing runs', () => {
        const { state, gateTurn } = fixture();
        plantHolder(gateTurn, String(process.pid), liveSince());
        const got = queue(state, ['--gate', 'echo', 'ran'], '1');
        expect([got.status, got.stdout]).toEqual([75, '']);
    });

    // a commit inside a long round, its go suite inside the commit, a long run inside that: each takes its own turn or keeps a parent's
    test('no nesting waits for its own parent, and every mark comes back', () => {
        const { state } = fixture();
        const say = 'echo "$GATE_QUEUE_HELD"';
        const got = long(
            state,
            [
                'sh',
                '-c',
                `${script} --checkout ${script} --gate ${script} --long ${script} --checkout ${script} --gate sh -c '${say}'; ${say}`,
            ],
            '2',
        );
        expect(got.status, got.stderr).toBe(0);
        const [inner, outer] = got.stdout.trim().split('\n');
        expect(inner).toMatch(/^long checkout:[0-9a-f]{12} gate$/);
        expect(outer).toBe('long');
        expect(logRows(state).map((row) => row[2])).toEqual([
            'gate',
            'checkout',
            'long',
        ]);
    });
});

describe("gate-queue --checkout: the turn of one checkout's commits", () => {
    const checkout = (state: string) => {
        const dir = mkdtempSync(join(state, 'checkout-'));
        spawnSync('git', ['init', '-q', dir], {
            env: gitEnv(),
            timeout: 10_000,
        });
        return dir;
    };
    const held = (state: string, cwd: string, args: string[], wait = '1') =>
        spawnSync(script, args, {
            cwd,
            encoding: 'utf8',
            env: {
                ...gitEnv(),
                GATE_QUEUE_HELD: '',
                GATE_QUEUE_POLL: '0.1',
                GATE_QUEUE_WAIT: wait,
                X_STATE: state,
            },
            input: '0\n',
            timeout: 10_000,
        });

    test('a holder in one checkout holds that one alone, from any dir in it', () => {
        const { state } = fixture();
        const [mine, other] = [checkout(state), checkout(state)];
        mkdirSync(join(mine, 'deep'));
        const inside = (cwd: string) =>
            `cd ${cwd} && GATE_QUEUE_HELD= GATE_QUEUE_WAIT=1 ${script} --hold-checkout x >/dev/null </dev/null; echo $?`;
        const got = held(state, mine, [
            '--checkout',
            'sh',
            '-c',
            `${inside(join(mine, 'deep'))}; ${inside(other)}`,
        ]);
        // 75 the deadline in the same checkout, 1 a hold whose stdin closed: it had the turn
        expect(got.stdout, got.stderr).toBe('75\n1\n');
    });

    test('it waits behind neither the gate turn nor the long one', () => {
        const { gateTurn, state, turn } = fixture();
        plantHolder(gateTurn, String(process.pid), liveSince());
        plantHolder(turn, String(process.pid), liveSince());
        const got = held(state, checkout(state), [
            '--hold-checkout',
            'x',
            'lane',
        ]);
        expect([got.status, got.stdout]).toEqual([
            0,
            expect.stringMatching(/^turn checkout:[0-9a-f]{12}\n$/),
        ]);
        expect(logRows(state).map((row) => [row[2], row[3], row[7]])).toEqual([
            ['checkout', '0', 'x lane'],
        ]);
    });

    test.each(['gate', 'long gate'])(
        'under a held %s turn it never waits for a checkout',
        (marks) => {
            const { state } = fixture();
            const dir = checkout(state);
            const got = held(state, dir, [
                '--checkout',
                'sh',
                '-c',
                `GATE_QUEUE_HELD='${marks}' ${script} --checkout echo ran`,
            ]);
            expect([got.status, got.stdout], got.stderr).toEqual([0, 'ran\n']);
        },
    );

    test('its hold door under a held gate turn holds, never runs its label', () => {
        const { state } = fixture();
        const dir = checkout(state);
        const got = held(state, dir, [
            '--checkout',
            'sh',
            '-c',
            `GATE_QUEUE_HELD=gate ${script} --hold-checkout x lane commit`,
        ]);
        expect([got.status, got.stdout.split(':')[0]], got.stderr).toEqual([
            0,
            'turn checkout',
        ]);
    });

    test('outside a repo it is an error, never a turn of nothing', () => {
        const { state } = fixture();
        const got = held(state, '/', ['--checkout', 'echo', 'ran']);
        expect([got.status, got.stdout]).toEqual([2, '']);
    });
});

describe('gate-queue session column', () => {
    test.each([
        ['a session', 'f39b1ae2-aaaa-bbbb', 'f39b1ae2'],
        ['none', undefined, '-'],
    ])('%s reads in the column before the command', (_name, session, want) => {
        const { state } = fixture();
        const extra = session ? { CLAUDE_CODE_SESSION_ID: session } : {};
        queue(state, ['sh', '-c', 'exit 0'], undefined, extra);
        queue(state, ['--long', 'sh', '-c', 'exit 0'], undefined, extra);
        const rows = logRows(state);
        expect(rows).toHaveLength(2);
        for (const row of rows) {
            expect(row.slice(-2)).toEqual([want, 'sh -c exit 0']);
        }
    });
});

describe('gate-queue --long', () => {
    test('hands back the command exit code and frees the turn', () => {
        const { state, turn } = fixture();
        expect(long(state, ['sh', '-c', 'exit 7']).status).toBe(7);
        expect(existsSync(turn)).toBe(false);
    });

    test('a live holder makes the run wait to its deadline, and nothing runs', () => {
        const { state, turn } = fixture();
        plantHolder(turn, String(process.pid), liveSince());
        const marker = join(state, 'ran');
        const got = long(state, ['touch', marker], '1');
        expect(got.status).toBe(75);
        expect(got.stderr).toContain('old run');
        expect(existsSync(marker)).toBe(false);
        expect(existsSync(turn)).toBe(true);
    });

    test.each([
        ['a dead pid', '999999', 'Fri Nov  6 10:00:00 2026'],
        ['a reused pid', String(process.pid), 'Fri Nov  6 10:00:00 2026'],
    ])('%s frees the turn', (_name, pid, since) => {
        const { state, turn } = fixture();
        plantHolder(turn, pid, since);
        const got = long(state, ['sh', '-c', 'exit 0']);
        expect(got.status).toBe(0);
        expect(got.stderr).toContain('freed');
    });

    test('a queued run calling a queued run keeps its turn', () => {
        const { state } = fixture();
        const got = long(state, [script, '--long', 'sh', '-c', 'exit 3'], '2');
        expect(got.status).toBe(3);
    });

    test('a long run does not wait behind a gate holder', () => {
        const { state, gateTurn } = fixture();
        plantHolder(gateTurn, String(process.pid), liveSince());
        const got = long(state, ['sh', '-c', 'exit 4'], '2');
        expect(got.status).toBe(4);
        expect(existsSync(gateTurn)).toBe(true);
    });

    test('with no command is a usage error', () => {
        const { state } = fixture();
        expect(queue(state, ['--long']).status).toBe(2);
    });

    test('a finished run logs its slot, wait, run seconds, exit and command', () => {
        const { state } = fixture();
        long(state, ['sh', '-c', 'exit 7']);
        const [row] = logRows(state);
        expect(row?.[2]).toBe('long');
        expect(row?.slice(5)).toEqual(['7', '-', 'sh -c exit 7']);
        // the two seconds columns are wall clock: a number, never a value
        expect(row?.slice(3, 5)).toEqual(
            Array(2).fill(expect.stringMatching(/^\d+$/)),
        );
    });

    test('a wait past its deadline logs no run seconds and exit 75', () => {
        const { state, turn } = fixture();
        plantHolder(turn, String(process.pid), liveSince());
        const marker = join(state, 'ran');
        long(state, ['touch', marker], '1');
        const [row] = logRows(state);
        expect(row?.[1]).toMatch(/^\d+\.\d+$/);
        expect(Number(row?.[3])).toBeGreaterThanOrEqual(1);
        expect(row?.slice(4)).toEqual(['-', '75', '-', `touch ${marker}`]);
    });

    test('a free turn still waits behind an older live ticket', () => {
        const { state, turn } = fixture();
        plantTicket(turn, `1.${process.pid}`, liveSince());
        const marker = join(state, 'ran');
        expect(long(state, ['touch', marker], '1').status).toBe(75);
        expect(existsSync(marker)).toBe(false);
    });

    test.each([
        ['a dead pid', '1.999999', 'Fri Nov  6 10:00:00 2026'],
        ['a reused pid', `1.${process.pid}`, 'Fri Nov  6 10:00:00 2026'],
    ])('%s leaves the line', (_name, name, since) => {
        const { state, turn } = fixture();
        plantTicket(turn, name, since);
        expect(long(state, ['sh', '-c', 'exit 6']).status).toBe(6);
        expect(readdirSync(`${turn}.tickets`)).toEqual([]);
    });

    test('a dead owner with a blank ticket leaves the line', () => {
        const { state, turn } = fixture();
        plantTicket(turn, '1.999999', '');
        expect(long(state, ['sh', '-c', 'exit 6']).status).toBe(6);
    });

    test('a dead holder with a blank start frees the turn', () => {
        const { state, turn } = fixture();
        plantHolder(turn, '999999', '');
        expect(long(state, ['sh', '-c', 'exit 6']).status).toBe(6);
    });

    test('a turn with no holder file frees after its minute, and not before', () => {
        const { state, turn } = fixture();
        mkdirSync(turn);
        expect(long(state, ['sh', '-c', 'exit 0'], '1').status).toBe(75);
        const old = new Date(Date.now() - 300_000);
        utimesSync(turn, old, old);
        expect(long(state, ['sh', '-c', 'exit 6']).status).toBe(6);
    });

    test.each([
        // a pipe nobody reads, and no signal for it: the write fails and the script lives on
        ['cannot be written', ''],
        ['have nowhere to go', ' >&- 2>&-'],
    ])(
        'a waiter whose words %s waits on, and the holder keeps its turn',
        async (_name, closed) => {
            const { state, turn } = fixture();
            plantHolder(turn, String(process.pid), liveSince());
            const ran = join(state, 'ran');
            const child = spawn(
                'sh',
                [
                    '-c',
                    `trap "" PIPE; exec ${script} --long touch ${ran}${closed}`,
                ],
                {
                    env: queueEnv(state, '1'),
                    stdio: ['ignore', 'ignore', 'pipe'],
                },
            );
            child.stderr.destroy();
            const code = await new Promise((done) => child.on('exit', done));
            expect([code, existsSync(ran)]).toEqual([75, false]);
            expect(readFileSync(join(turn, 'holder'), 'utf8')).toContain(
                'old run',
            );
        },
    );

    test.each(['SIGTERM', 'SIGHUP'] as const)(
        'a %s while it frees its turn leaves no turn and keeps its row',
        async (signal) => {
            const { state, turn } = fixture();
            const bin = join(state, 'bin');
            const freeing = join(state, 'freeing');
            mkdirSync(bin);
            writeFileSync(
                join(bin, 'rm'),
                `#!/bin/sh\ncase "$*" in *long.turn) touch ${freeing}; sleep 0.5 ;; esac\nexec /bin/rm "$@"\n`,
                { mode: 0o755 },
            );
            const child = spawn(script, ['--long', 'true'], {
                env: { ...queueEnv(state), PATH: `${bin}:${process.env.PATH}` },
                stdio: 'ignore',
            });
            const ended = new Promise((done) => child.on('exit', done));
            while (
                !existsSync(freeing) &&
                child.exitCode === null &&
                child.signalCode === null
            )
                await sleep(20);
            expect(existsSync(freeing)).toBe(true);
            child.kill(signal);
            await ended;
            expect(existsSync(turn)).toBe(false);
            expect(logRows(state).map((row) => row[5])).toEqual(['0']);
        },
    );

    test('a waiter behind the line never frees a stale turn', () => {
        const { state, turn } = fixture();
        plantTicket(turn, `1.${process.pid}`, liveSince());
        plantHolder(turn, '999999', 'Fri Nov  6 10:00:00 2026');
        const got = long(state, ['sh', '-c', 'exit 0'], '1');
        expect(got.status).toBe(75);
        expect(existsSync(join(turn, 'holder'))).toBe(true);
    });

    test('a ticket leaves with its deadline', () => {
        const { state, turn } = fixture();
        plantHolder(turn, String(process.pid), liveSince());
        long(state, ['sh', '-c', 'exit 0'], '1');
        expect(readdirSync(`${turn}.tickets`)).toEqual([]);
    });

    test('a newcomer never jumps a waiter', { timeout: 30_000 }, async () => {
        const { state, turn } = fixture();
        const log = join(state, 'log');
        const go = join(state, 'go');
        const run = (name: string, wait = 'true') =>
            new Promise<void>((done) => {
                spawn(
                    script,
                    ['--long', 'sh', '-c', `${wait}; echo ${name} >>${log}`],
                    { env: queueEnv(state) },
                ).on('exit', () => done());
            });
        const tickets = () => readdirSync(`${turn}.tickets`).length;
        const lined = async (count: number) => {
            while (!existsSync(`${turn}.tickets`) || tickets() !== count)
                await sleep(50);
        };
        // the holder leaves on the marker: a slow machine cannot end the line early. the bound, past the test's own timeout, ends it when the test died
        const holder = run(
            'holder',
            `i=0; until [ -e ${go} ] || [ $i -ge 600 ]; do sleep 0.1; i=$((i+1)); done`,
        );
        while (!existsSync(turn)) await sleep(50);
        const first = run('first');
        await lined(1);
        await sleep(1100);
        const second = run('second');
        await lined(2);
        writeFileSync(go, '');
        await Promise.all([holder, first, second]);
        expect(readFileSync(log, 'utf8')).toBe('holder\nfirst\nsecond\n');
    });

    test('a holder an older copy wrote is named by its command alone', () => {
        const { state, turn } = fixture();
        plantHolder(turn, String(process.pid), liveSince());
        const got = queue(state, ['--long', 'true'], '1');
        expect(got.stderr).toMatch(/holder: old run\n/);
    });

    test('a wait names the holder, how long it has run and its thread', () => {
        const { state, turn } = fixture();
        const threads = join(state, 'threads.json');
        writeFileSync(
            threads,
            JSON.stringify({
                threads: [{ name: '⚡ 🔧 mods | FRM-1', sessionId: 'sid-1' }],
            }),
        );
        mkdirSync(turn);
        const took = Math.floor(Date.now() / 1000) - 42;
        writeFileSync(
            join(turn, 'holder'),
            `${process.pid}\n${liveSince()}\nold run\n${took}\nsid-1\n`,
        );
        const got = queue(state, ['--long', 'true'], '1', {
            GATE_QUEUE_THREADS: threads,
        });
        expect(got.status).toBe(75);
        expect(got.stderr).toMatch(
            /holder: old run, running 4[2-4]s, from ⚡ 🔧 mods \| FRM-1/,
        );
    });

    test('a ticket of the old form still holds its place', () => {
        const { state, turn } = fixture();
        plantTicket(turn, `1.${process.pid}`, liveSince());
        const marker = join(state, 'ran');
        expect(long(state, ['touch', marker], '1').status).toBe(75);
        expect(existsSync(marker)).toBe(false);
    });

    test("a dead suite's ticket leaves the line", () => {
        const { state, turn } = fixture();
        plantTicket(turn, '0.1.999999', 'Fri Nov  6 10:00:00 2026');
        expect(long(state, ['sh', '-c', 'exit 6']).status).toBe(6);
        expect(readdirSync(`${turn}.tickets`)).toEqual([]);
    });

    test('--hold-long holds the long turn until it is told, its gate twin free', () => {
        const { state, turn } = fixture();
        plantHolder(turn, String(process.pid), liveSince());
        const held = queue(state, ['--hold-long', 'x', 'verify'], '1');
        expect(held.status).toBe(75);
        const free = fixture();
        const got = spawnSync(script, ['--hold-long', 'x', 'verify'], {
            encoding: 'utf8',
            env: queueEnv(free.state),
            input: '0\n',
            timeout: 10_000,
        });
        expect([got.status, got.stdout, existsSync(free.turn)]).toEqual([
            0,
            'turn\n',
            false,
        ]);
        expect(logRows(free.state)[0]?.[2]).toBe('long');
    });

    test('two runs never overlap', { timeout: 15_000 }, async () => {
        const { state } = fixture();
        const log = join(state, 'log');
        const body = `echo in >>${log}; sleep 0.2; echo out >>${log}`;
        const start = () =>
            new Promise<void>((done) => {
                spawn(script, ['--long', 'sh', '-c', body], {
                    env: queueEnv(state),
                }).on('exit', () => done());
            });
        await Promise.all([start(), start()]);
        expect(readFileSync(log, 'utf8')).toBe('in\nout\nin\nout\n');
    });
});
