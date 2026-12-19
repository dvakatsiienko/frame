import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

import { BATCH, orderOf, script } from './gate-queue-kit.ts';

describe('gate-queue --long', () => {
    // each queues in its own state dir and mostly waits, so they wait side by side
    test.concurrent.each([
        ['a whole mods suite', ['pnpm', 'mods:test', 'x-mod-stash']],
        ['x’s own suite', ['claude', 'plugin', 'test', 'mod']],
        ['a suite run by its file', ['pnpm', 'node', 'mods/test.ts', 'm']],
        ['a go suite', ['pnpm', 'x-go:test']],
        ['a whole go test', ['go', 'test', '-count=1', './...']],
        ['a go suite of a dir', ['go', '-C', 'x/go', 'test', '-count=1', '.']],
    ])(
        '%s takes the turn before a batch queued ahead of it',
        { timeout: 30_000 },
        async (_name, args) => {
            const order = await orderOf([
                ['batch', BATCH],
                ['suite', args],
            ]);
            expect([...new Set(order)]).toEqual(['holder', 'suite', 'batch']);
        },
    );

    test.concurrent('one file of a suite, a red round, a go test by name and a run that only holds a suite’s words keep their order', {
        timeout: 60_000,
    }, async () => {
        expect(
            await orderOf([
                ['batch', BATCH],
                ['only', ['pnpm', 'mods:test', '--only', 'a.test.ts']],
                ['red', ['batch', 'verify', 'red', '--pairs', 'mods:test']],
                ['named', ['go', 'test', '-run=TestX', './...']],
                ['proof', ['batch', 'red-proof', 'plugin test mod']],
                ['extra', ['pnpm', 'mods:test', 'm', '--extra', 'f']],
                ['file', ['pnpm', 'test', 'a.test.ts']],
                ['words', ['batch', 'claude plugin test mod; pnpm test']],
                ['loop', ['sh', '-c', 'batch; claude plugin test mod']],
                ['mutants', ['sh', '-c', 'pnpm mods:test && batch']],
            ]),
        ).toEqual([
            'holder',
            'batch',
            'only',
            'red',
            'named',
            'proof',
            'extra',
            'file',
            'words',
            'loop',
            'loop',
            'mutants',
            'mutants',
        ]);
    });

    test.concurrent('two suites keep their order, and a batch behind both waits', {
        timeout: 30_000,
    }, async () => {
        expect(
            await orderOf([
                ['batch', BATCH],
                ['first', ['pnpm', 'mods:test', 'x-mod-stash']],
                ['second', ['pnpm', 'mods:test', 'x-mod-guard']],
            ]),
        ).toEqual(['holder', 'first', 'second', 'batch']);
    });

    // the class of a command alone, read by the script's own functions: no queue, no wait
    test.each([
        // what `pnpm mods:test` queues itself as
        ['suite', ['/opt/x/bin/node', '/f/mods/test.ts', 'x-mod-stash']],
        ['suite', ['claude', 'plugin', 'test', '/f/x-mod-stash']],
        [
            'suite',
            [
                '/usr/bin/time',
                '-p',
                '-o',
                '/f',
                'go',
                '-C',
                'x/go',
                'test',
                '.',
            ],
        ],
        [
            'suite',
            [
                'env',
                'GIT_TRACE2_EVENT=/x',
                '/usr/bin/time',
                '-p',
                'go',
                'test',
                './...',
            ],
        ],
        ['suite', ['env', '-C', 'x/go', 'go', 'test', './...', '-count=1']],
        [
            'suite',
            ['../../script/test-vm-go.sh', 'go', 'test', '-json', './...'],
        ],
        ['suite', ['/opt/homebrew/bin/pnpm', '-s', 'mods:test', 'x-mod-guard']],
        ['suite', ['sh', '-c', 'pnpm --silent mods:test x-mod-guard']],
        [
            'suite',
            ['zsh', '-c', 'pnpm daemon:test && pnpm test && pnpm typecheck'],
        ],
        ['suite', ['bash', '-c', 'pnpm typecheck && pnpm test']],
        ['suite', ['bash', '-c', 'cd x/go && go test ./... -count=1']],
        ['suite', ['sh', '-c', 'go -C x/go test -count=1 . >out 2>&1']],
        [
            'suite',
            ['sh', '-c', 'cd x/go && ../../script/test-vm-go.sh go test ./...'],
        ],
        ['suite', ['sh', '-c', 'timeout 60 pnpm mods:test x']],
        ['batch', ['sh', '-c', 'pnpm mods:test --only "$PWD/a.test.ts"']],
        ['batch', ['sh', '-c', 'pnpm test && pnpm exec x verify red f a b']],
        ['batch', ['sh', '-c', 'pnpm mods:test && node mut.mjs']],
        ['batch', ['sh', '-c', 'pnpm mods:test a; node mut.mjs']],
        ['batch', ['sh', '-c', 'pnpm mods:test a | node mut.mjs']],
        ['batch', ['sh', '-c', 'pnpm mods:test a $(node mut.mjs)']],
        ['batch', ['sh', '-c', 'pnpm mods:test a & node mut.mjs']],
        ['batch', ['sh', '-c', 'pnpm mods:test a <(node mut.mjs)']],
        ['batch', ['sh', '-c', 'pnpm mods:test a &&& node mut.mjs']],
        ['batch', ['sh', '-c', 'pnpm mods:test a\nnode mut.mjs']],
        ['batch', ['sh', '-c', '{ pnpm mods:test a']],
        ['suite', ['sh', '-c', 'pnpm mods:test a >/x/a.log 2>&1']],
        ['batch', ['sh', '-c', 'pnpm test | tee out']],
        ['batch', ['sh', '-c', 'pnpm test $(python3 mut.py)']],
        ['batch', ['sh', '-c', 'cd x && pnpm typecheck']],
        ['batch', ['go', 'test', '--run', 'TestX', './...']],
        ['batch', ['go', 'test', '-test.run=X', './...']],
        ['batch', ['timeout', '2400', 'python3', '/x/mut21b.py']],
        ['batch', ['pnpm', 'vitest', 'run', 'script/lib/a.test.ts']],
        [
            'batch',
            ['/x/bin/x', 'verify', 'red', '--pairs', 'f', 'a', 'mods:test'],
        ],
        ['batch', ['x', 'mods', 'edit', 'push']],
        ['batch', ['mut', 'claude plugin test mod; pnpm test']],
        ['suite', ['pnpm', '--filter', 'speak', 'daemon:build']],
        ['suite', ['pnpm', 'build']],
        ['batch', ['pnpm', 'builder']],
        ['batch', ['sh', 'run.sh']],
        ['batch', ['env']],
        ['batch', ['timeout']],
    ])('%s: %j', (kind, args) => {
        const text = readFileSync(script, 'utf8');
        const read = text.slice(
            text.indexOf('kind_of() {'),
            text.indexOf('is_suite=\n[ "$slot'),
        );
        const got = spawnSync(
            '/bin/bash',
            [
                '-c',
                `set -u\n${read}\nis_suite_run "$@" && echo suite || echo batch`,
                'q',
                ...args,
            ],
            { encoding: 'utf8', timeout: 10_000 },
        );
        expect([got.stdout.trim(), got.stderr]).toEqual([kind, '']);
    });
});
