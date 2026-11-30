import { renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

import { downLine, fixture, suite } from './test-vm-go-kit.ts';

describe('the vm is down', () => {
    test.each([
        ['limactl reads it stopped', { vmStatus: 'Stopped' }],
        ['the 5 s ssh probe fails', { probeCode: 255 }],
    ])(
        'when %s, the suite runs on the mac with one line said',
        (_name, world) => {
            const { calls, leg, run } = fixture({ goCode: 3, ...world });

            const got = run(suite);

            expect(got.status, got.stderr).toBe(3);
            expect(calls('go')).toEqual([
                'mac test -count=1 ./... -parallel 5 | good',
            ]);
            expect(got.stderr.split(downLine)).toHaveLength(2);
            expect(leg()).toBe('vm-down');
        },
    );
});

test('with CI set it calls go test directly and says nothing', () => {
    const { calls, run } = fixture({ goCode: 3, vmStatus: 'Stopped' });

    const got = run(suite, { CI: 'true' });

    expect(got.status).toBe(3);
    expect(calls('go')).toEqual(['mac test -count=1 ./... | good']);
    expect(calls('ssh')).toEqual([]);
    expect(got.stderr).not.toContain(downLine);
});

test('a machine with no limactl runs on the mac and says nothing', () => {
    const { calls, leg, run } = fixture({ hasLima: false });

    const got = run(suite);

    expect(got.status, got.stderr).toBe(0);
    expect(calls('go')).toEqual(['mac test -count=1 ./... -parallel 5 | good']);
    expect(got.stderr).not.toContain(downLine);
    expect(leg()).toBe('mac');
});

describe('the vm leg tells a warm run from a cold one', () => {
    test.each([
        [
            'a vm up 3 min is cold: its boot chores and page cache run with the suite',
            '03:10',
            'cold',
        ],
        ['a vm up 9 min 59 s is still cold', '09:59', 'cold'],
        ['a vm up 10 min is warm', '10:00', 'warm'],
        ['a vm up a day and an hour is warm', '1-01:00:00', 'warm'],
        ['a vm whose process age cannot be read says nothing', '', '-'],
    ])('%s', (_name, vmAge, want) => {
        const { leg, run, warmth } = fixture({ vmAge });

        const got = run(suite);

        expect(got.status, got.stderr).toBe(0);
        expect(leg()).toBe('vm');
        expect(warmth()).toBe(want);
    });

    test('a run that fell back to the mac says nothing', () => {
        const { run, warmth } = fixture({
            vmAge: '03:10',
            vmStatus: 'Stopped',
        });

        run(suite);

        expect(warmth()).toBe('-');
    });
});

describe('a cut vm leg', () => {
    test.each([
        ['ssh dies', 255],
        ['the vm stops under the run', 143],
        ['the guest has no go', 127],
    ])(
        'a leg where %s re-runs the suite on the mac once, logged vm-cut',
        (_name, runCode) => {
            const { budget, calls } = fixture({ goCode: 4, runCode });

            const { got, rows } = budget(suite);

            expect(got.status, got.stderr).toBe(4);
            expect(calls('go')).toEqual([
                'mac test -count=1 ./... -parallel 5 | good',
            ]);
            expect(got.stderr).toContain(
                `vm-go-test cut (exit ${runCode}): re-ran on the mac`,
            );
            expect(rows.map((row) => row[9])).toEqual(['vm-cut']);
        },
    );

    test('a leg past its deadline re-runs on the mac once, logged vm-cut', () => {
        const { budget, calls, guestRefs, guestRuns } = fixture({ goCode: 4 });

        const from = Date.now();
        const { got, rows } = budget(suite, {
            GO_SLEEP: '30',
            TEST_VM_GO_DEADLINE: '1',
        });

        // the guest's own timeout ends the leg, well before the host's at deadline + 15
        expect(Date.now() - from).toBeLessThan(10_000);
        expect(got.status, got.stderr).toBe(4);
        expect(calls('go')).toEqual([
            'guest test -count=1 ./... -parallel 7 | good',
            'mac test -count=1 ./... -parallel 5 | good',
        ]);
        expect(rows.map((row) => row[9])).toEqual(['vm-cut']);
        expect(guestRefs()).toBe('');
        expect(guestRuns()).toEqual([]);
    }, 30_000);

    test('a run sweeps the ref of a dead run older than one deadline', () => {
        const { guestGit, guestRefs, run } = fixture();
        run(suite);
        const dead = guestGit(
            'commit-tree',
            '-m',
            'a run the vm lost',
            guestGit('mktree'),
        );
        guestGit('update-ref', 'refs/runs/dead', dead);

        const got = run(suite);

        expect(got.status, got.stderr).toBe(0);
        expect(guestRefs()).toBe('');
    });

    test.each([
        [
            'a checkout lock a dead run left',
            (guest: string) =>
                writeFileSync(
                    join(guest, 'runs.git/worktrees/slot-0/index.lock'),
                    '',
                ),
        ],
        [
            'a slot dir gone while still registered',
            (guest: string) =>
                renameSync(join(guest, 'runs/slot-0'), join(guest, 'gone')),
        ],
    ])('a slot holding %s heals on the next run', (_name, breakSlot) => {
        const { calls, guest, leg, run } = fixture();
        run(suite);
        breakSlot(guest);

        const got = run(suite);

        expect(got.status, got.stderr).toBe(0);
        expect(leg()).toBe('vm');
        expect(calls('go').at(-1)).toBe(
            'guest test -count=1 ./... -parallel 7 | good',
        );
    });

    test('a file a cut run left in its slot dies before the next run reads it', () => {
        const { calls, guest, guestRuns, run } = fixture();
        run(suite);
        writeFileSync(join(guest, 'runs/slot-0/m/v.txt'), 'bad');
        writeFileSync(
            join(guest, 'runs/slot-0/m/left.txt'),
            'a cut run wrote me',
        );

        const got = run(suite);

        expect(got.status, got.stdout).toBe(0);
        expect(calls('go').at(-1)).toBe(
            'guest test -count=1 ./... -parallel 7 | good',
        );
        expect(guestRuns()).toEqual([]);
    });
});
