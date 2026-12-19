import { describe, expect, test } from 'vitest';

import { BATCH, orderOf } from './gate-queue-kit.ts';

describe('gate-queue --long', () => {
    // each queues in its own state dir and mostly waits, so they wait side by side
    test.concurrent.each([
        ['a package’s own suite', ['pnpm', '--filter', 'speak', 'test']],
        ['a package by one word', ['pnpm', '--filter=speak', 'test']],
        ['a timed suite', ['env', 'A=1', 'claude', 'plugin', 'test', 'mod']],
        ['a shell line of suites', ['sh', '-c', 'pnpm mods:test && pnpm test']],
        ['a bun suite', ['bun', 'run', 'mods:test', 'x-mod-stash']],
        ['a bun package suite', ['bun', 'run', '--filter', 'speak', 'test']],
        ['a bun shell line', ['sh', '-c', 'bun run typecheck && bun run test']],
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
});
