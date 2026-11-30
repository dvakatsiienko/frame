import type { On } from 'claude-code';

import { type Engine, expect, mock, test } from './shared-boot.ts';

const NOW = 10_000_000;
const A = 'b1b1b1b1-aaaa';
const B = 'a2a2a2a2-bbbb';
const SHELF = '/home/.claude/shelf/holds';
const STORE = '/home/.claude/plugins/store';
const STORE_FILE = 'x-mod-holds_inline-abc.json';
const START = 'Sun Oct  4 21:00:00 2026';
const HOLDER = { idleSince: null, pid: 100, start: START };
const HOLD = {
    at: NOW - 60_000,
    file: '/repo/x.ts',
    landed: true,
    top: '/repo',
};

// where A's hold lives: its holds file (the default, with no store at all: the mod's store renamed away), an unreadable
// holds file, only the old mod's store, or a holds file holding nothing beside a store that still holds the file
type Kept = 'file' | 'unreadable' | 'store' | 'file and store';
// a third session's holds file of another shape, beside A's good one
const MALFORMED = ['null', '{"holds":{}}', '{"holder":null,"holds":[null,{}]}'];

// session B in /repo; A holds /repo/x.ts, dirty in git; `pidAlive` false ends A
function world(
    on: On,
    {
        pidAlive = true,
        kept = 'file' as Kept,
        peer = undefined as string | undefined,
    } = {},
) {
    mock.clock(on, { now: NOW });
    mock.store(on);
    const ran: string[] = [];
    const entry = (name: string) => ({
        isLink: false,
        kind: 'file' as const,
        mtimeMs: 0,
        name,
        size: 1,
    });
    const files: Record<string, string> = {};
    if (kept === 'file')
        files[`${SHELF}/${A}.json`] = JSON.stringify({
            holder: HOLDER,
            holds: [HOLD],
        });
    if (kept === 'file and store')
        files[`${SHELF}/${A}.json`] = JSON.stringify({
            holder: HOLDER,
            holds: [],
        });
    if (peer !== undefined) files[`${SHELF}/c3c3c3c3-cccc.json`] = peer;
    if (kept === 'store' || kept === 'file and store')
        files[`${STORE}/${STORE_FILE}`] = JSON.stringify({
            [`hold:${A}:/repo/x.ts`]: HOLD,
            [`holder:${A}`]: HOLDER,
        });
    on('session.id', () => ({ value: B }));
    on('session.cwd', () => ({ value: '/repo' }));
    on('env.get', (_$, e) => ({
        value: e.name === 'HOME' ? '/home' : undefined,
    }));
    on('fs.exists', () => ({ value: false }));
    on('fs.list', (_$, e) => ({
        value:
            kept === 'unreadable' && e.path === SHELF
                ? [entry(`${A}.json`)]
                : Object.keys(files)
                      .filter((p) => p.startsWith(`${e.path}/`))
                      .map((p) => entry(p.slice(e.path.length + 1))),
    }));
    on('fs.read', (_$, e) => {
        const text = files[e.path];
        return text === undefined ? { deny: 'no such file' } : { value: text };
    });
    on('fs.stat', (_$, e) => ({
        value: {
            isLink: false,
            kind: 'file' as const,
            mtimeMs: 0,
            realPath: e.path,
            size: 1,
        },
    }));
    on('process.run', (_$, e) => ({
        value: {
            exitCode: 0,
            isStderrTruncated: false,
            isStdoutTruncated: false,
            stderr: '',
            stdout:
                e.argv[0] === 'ps'
                    ? pidAlive
                        ? `${START}\n`
                        : ''
                    : ' M /repo/x.ts\n',
        },
    }));
    on('tool.call', (_$, e) => {
        ran.push('command' in e ? String(e.command) : '');
        return { result: {}, text: 'ran' };
    });
    return { ran };
}

const bash = ($: Engine, command: string) =>
    $.tool.call({ command, tool: 'Bash' });
const swept = (context: readonly string[] | undefined) =>
    (context ?? []).filter(
        (l) =>
            l.includes('stash-sweep') &&
            l.includes('git stash push -u -- <your paths>'),
    ).length;

// refused since its sixth sense's clean (FRM-428 round 2): nothing runs, the refusal names the door
const SWEEPS = [
    'git stash',
    'git stash -u',
    'git stash push -m wip',
    'git stash save wip',
    'cd /repo && git stash push --include-untracked',
    'git stash push .',
    'git stash push -- .',
    "git stash push ':/'",
] as const;
for (const typed of SWEEPS)
    test(`a whole-tree stash while another session holds a file is refused: ${typed}`, async ($, on) => {
        const w = world(on);
        const r = await bash($, typed);
        expect([
            w.ran,
            r.deny?.includes('git stash push -u -- <your paths>'),
            r.deny?.includes(
                `/repo/x.ts, which session ${A.slice(0, 8)} holds`,
            ),
        ]).toEqual([[], true, true]);
    });

const FINE = [
    'git stash push -- y.ts',
    'git stash push -m wip -- y.ts z.ts',
    'git stash list',
    'git stash pop',
    'git stash show -p',
    'git -C /other stash',
] as const;
for (const typed of FINE)
    test(`no stash-sweep warning: ${typed}`, async ($, on) => {
        world(on);
        expect(swept((await bash($, typed)).context)).toBe(0);
    });

test('a whole-tree stash with no live holder elsewhere runs unwarned', async ($, on) => {
    world(on, { pidAlive: false });
    expect(swept((await bash($, 'git stash -u')).context)).toBe(0);
});

// FRM-571: the holds file is the one door; the store is read only for a session with no holds file (until: the release
// after FRM-571)
for (const [kept, isRefused] of [
    ['store', true],
    ['unreadable', false],
    ['file and store', false],
] as const)
    test(`a whole-tree stash over A's hold kept in ${kept}: ${isRefused ? 'refused' : 'runs'}`, async ($, on) => {
        const w = world(on, { kept });
        const r = await bash($, 'git stash -u');
        expect([w.ran.length, r.deny?.includes('/repo/x.ts')]).toEqual(
            isRefused ? [0, true] : [1, undefined],
        );
    });

for (const peer of MALFORMED)
    test(`a peer's holds file of another shape never lets the stash through: ${peer}`, async ($, on) => {
        const w = world(on, { peer });
        const r = await bash($, 'git stash -u');
        expect([w.ran, r.deny?.includes('/repo/x.ts')]).toEqual([[], true]);
    });
