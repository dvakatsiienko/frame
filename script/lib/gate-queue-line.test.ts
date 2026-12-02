import { spawn, spawnSync } from 'node:child_process';
import {
    existsSync,
    mkdirSync,
    readFileSync,
    readdirSync,
    writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { describe, expect, test } from 'vitest';

import { fixture, logRows, queue, queueEnv, script } from './gate-queue-kit.ts';

describe('gate-queue --long', () => {
    // the line cuts only a known batch; anything else runs whole and hears one line past it
    const ENDED = 'was ended';
    const KEPT = 'kept the long turn';
    test.each([
        [
            'a mutant script past its line is ended',
            '0',
            ['mut.py'],
            [124, ENDED],
        ],
        [
            'a python mutant past its line is ended',
            '0',
            ['python3', '-c', 'import time; time.sleep(5)'],
            [124, ENDED],
        ],
        [
            'a node mutant past its line is ended',
            '0',
            ['node', '-e', 'setTimeout(() => {}, 5000)'],
            [124, ENDED],
        ],
        [
            'a run of one test file past its line is ended',
            '0',
            ['pnpm', 'vitest', 'run', 'a.test.ts'],
            [124, ENDED],
        ],
        [
            'a go test by name past its line is ended',
            '0',
            ['go', 'test', '-run', 'TestX', './...'],
            [124, ENDED],
        ],
        [
            'a red round past its line is ended',
            '0',
            ['pnpm', 'x', 'verify', 'red', '--pairs', 'p.tsv'],
            [124, ENDED],
        ],
        [
            'a short batch keeps its exit and says nothing',
            '60',
            ['mut.py', 'fast'],
            [7, ''],
        ],
        [
            'an unknown run runs whole past the line, told once',
            '0',
            ['sh', '-c', 'sleep 1; exit 3'],
            [3, KEPT],
        ],
        [
            'a typecheck runs whole past the line',
            '0',
            ['pnpm', 'typecheck'],
            [0, KEPT],
        ],
        [
            'a typecheck run by node runs whole past the line',
            '0',
            ['node', './home/.claude/plugin-x/mods/typecheck.ts'],
            [0, KEPT],
        ],
        [
            'a whole go suite runs past the line, silent',
            '0',
            ['go', 'test', './...'],
            [0, ''],
        ],
        [
            'a build runs past the line, silent',
            '0',
            ['pnpm', '--filter', 'speak', 'daemon:build'],
            [0, ''],
        ],
    ] as const)('%s', (_name, max, args, [status, says]) => {
        const { state } = fixture();
        const bin = join(state, 'bin');
        mkdirSync(bin);
        const put = (name: string, body: string) =>
            writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`, {
                mode: 0o755,
            });
        put('go', 'case "$*" in *-run*) sleep 5 ;; *) sleep 1 ;; esac');
        put(
            'pnpm',
            'case "$*" in *a.test.ts* | *verify*) sleep 5 ;; *) sleep 1 ;; esac',
        );
        put('mut.py', '[ "$1" = fast ] && exit 7; sleep 5');
        put('node', 'case "$*" in *typecheck*) sleep 1 ;; *) sleep 5 ;; esac');
        const got = queue(state, ['--long', ...args], '20', {
            GATE_QUEUE_BATCH_MAX: max,
            GATE_QUEUE_KILL_GRACE: '0.2',
            PATH: `${bin}:${process.env.PATH}`,
        });
        const told = [ENDED, KEPT].filter((line) => got.stderr.includes(line));
        expect([got.status, told.join()]).toEqual([status, says]);
        expect(logRows(state).at(-1)?.[5]).toBe(String(status));
    });

    // a child that ignores TERM is the one only the KILL after the grace ends
    test.each([
        ['its line', '1', false, ''],
        ['a signal to the queue', '2', true, ''],
        ['its line, a child ignoring TERM', '1', false, `trap '' TERM; `],
        ['a signal, a child ignoring TERM', '2', true, `trap '' TERM; `],
    ])(
        'a batch ended by %s takes every process it started with it',
        async (_name, max, signal, ignore) => {
            const { state } = fixture();
            const pidFile = join(state, 'grandchild');
            const child = spawn(
                script,
                [
                    '--long',
                    'sh',
                    '-c',
                    `${ignore}sleep 30 & echo $! >${pidFile}; wait`,
                    // its $0: a word the line reads as a mutant script
                    'mut.py',
                ],
                {
                    env: {
                        ...queueEnv(state),
                        GATE_QUEUE_BATCH_MAX: max,
                        GATE_QUEUE_KILL_GRACE: '0.2',
                    },
                    stdio: 'ignore',
                },
            );
            const ended = new Promise((done) => child.on('exit', done));
            for (let i = 0; i < 100 && !existsSync(pidFile); i++)
                await sleep(50);
            if (signal) child.kill('SIGTERM');
            await ended;
            const pid = Number(readFileSync(pidFile, 'utf8'));
            // past the line: a line the signal left alive would mark the batch ended after the queue is gone
            await sleep(signal ? 2500 : 200);
            expect(() => process.kill(pid, 0)).toThrow();
            expect(
                readdirSync(state).filter((f) => f.endsWith('.capped')),
            ).toEqual([]);
        },
    );

    // a sleep with a child of its own, both named by this fixture's path, so a leftover is this run's: a kill of one pid, the
    // line's or its sleep's, leaves the child behind
    function sleeps(state: string) {
        const bin = join(state, 'bin');
        mkdirSync(bin);
        const shim = join(bin, 'sleep');
        writeFileSync(
            shim,
            '#!/bin/bash\n(exec -a "$0" /bin/sleep "$@")\nexit $?\n',
            { mode: 0o755 },
        );
        const leftovers = () =>
            spawnSync('ps', ['-ax', '-o', 'command='], {
                encoding: 'utf8',
                timeout: 10_000,
            })
                .stdout.split('\n')
                .filter((c) => c.includes(shim));
        return {
            // a loaded ci runner reaps a sleep late, so wait for it instead of a fixed pause
            async afterReap() {
                for (let i = 0; i < 30 && leftovers().length > 0; i++)
                    await sleep(100);
                return leftovers();
            },
            bin,
            path: `${bin}:${process.env.PATH}`,
        };
    }

    test('a batch that ends before its line leaves no process of the line behind', async () => {
        const { state } = fixture();
        const { afterReap, bin, path } = sleeps(state);
        writeFileSync(join(bin, 'mut.py'), '#!/bin/sh\nexit 0\n', {
            mode: 0o755,
        });
        queue(state, ['--long', 'mut.py'], '20', {
            GATE_QUEUE_BATCH_MAX: '170',
            PATH: path,
        });
        expect(await afterReap()).toEqual([]);
    });

    test('a line group that outlives 2 s of kills is named, and the queue goes on', () => {
        const { state } = fixture();
        const bin = join(state, 'bin');
        mkdirSync(bin);
        // the line's sleep ignores TERM, so its group lives on until the sleep ends by itself, at the 3 s line; the batch
        // ends only once that sleep runs, or the kill lands before it and nothing outlives it
        const started = join(state, 'line-started');
        writeFileSync(
            join(bin, 'sleep'),
            `#!/bin/bash\ntrap "" TERM\n: >${started}\nexec /bin/sleep "$@"\n`,
            { mode: 0o755 },
        );
        writeFileSync(
            join(bin, 'mut.py'),
            `#!/bin/sh\nfor _ in $(seq 50); do [ -e ${started} ] && exit 0; /bin/sleep 0.1; done\nexit 1\n`,
            { mode: 0o755 },
        );
        const r = queue(state, ['--long', 'mut.py'], '20', {
            GATE_QUEUE_BATCH_MAX: '3',
            PATH: `${bin}:${process.env.PATH}`,
        });
        expect([
            r.status,
            /the batch line's group \d+ still lives after 2 s of kills; going on/.test(
                r.stderr,
            ),
        ]).toEqual([0, true]);
    });

    test('a signal while the batch and its line start leaves neither behind', async () => {
        const { state } = fixture();
        const { afterReap, path } = sleeps(state);
        // a copy that pauses between the line's fork and the read of its pid, the window a signal once left the line alive in
        const paused = join(state, 'paused');
        const copy = join(state, 'gate-queue.sh');
        const source = readFileSync(script, 'utf8');
        const widened = source.replace(
            '\nline=$!\n',
            `\n: >${paused}; sleep 1\nline=$!\n`,
        );
        expect(widened).not.toBe(source);
        writeFileSync(copy, widened, { mode: 0o755 });
        const child = spawn(
            copy,
            ['--long', 'sh', '-c', 'sleep 30', 'mut.py'],
            {
                env: {
                    ...queueEnv(state),
                    GATE_QUEUE_KILL_GRACE: '0.2',
                    PATH: path,
                },
                stdio: 'ignore',
            },
        );
        const ended = new Promise((done) => child.on('exit', done));
        for (let i = 0; i < 100 && !existsSync(paused); i++) await sleep(50);
        child.kill('SIGTERM');
        expect(await ended).toBe(143);
        expect(await afterReap()).toEqual([]);
    });

    test("the line's end reaches neither the batch's children nor the caller", async () => {
        const { state } = fixture();
        const pidFile = join(state, 'child');
        // the caller leads its own group, so a run past its bound ends with every process it started
        const caller = spawn(
            'sh',
            [
                '-c',
                '"$@"; echo caller alive',
                'caller',
                script,
                '--long',
                'sh',
                '-c',
                `sleep 30 >/dev/null 2>&1 & echo $! >${pidFile}`,
                // its $0: a word the line reads as a mutant script
                'mut.py',
            ],
            {
                detached: true,
                env: queueEnv(state),
                stdio: ['ignore', 'pipe', 'ignore'],
            },
        );
        let stdout = '';
        caller.stdout.on('data', (chunk) => {
            stdout += chunk;
        });
        let isTimedOut = false;
        const bound = setTimeout(() => {
            isTimedOut = true;
            if (caller.pid) process.kill(-caller.pid, 'SIGKILL');
        }, 10_000);
        await new Promise((done) => caller.on('close', done));
        clearTimeout(bound);
        expect(isTimedOut, 'the caller timed out, its group killed').toBe(
            false,
        );
        const child = Number(readFileSync(pidFile, 'utf8'));
        expect(() => process.kill(child, 0)).not.toThrow();
        process.kill(child);
        expect(stdout).toBe('caller alive\n');
    });
});
