import type { On } from 'claude-code';

import { type Engine, expect, mock, test } from './shared-boot.ts';

// FRM-467: a throwaway repo under the job's own tmp runs its git; frame's checkout and every command that starts in the tmp
// but acts outside it keep the refusals
const JOB = '/home/.claude/jobs/j1';
const TMP = `${JOB}/tmp/r`;

// reals: a path to where it really lands (a symlink); commonDirs: the git common dir `git -C <dir> rev-parse` prints
function world(
    on: On,
    opts: {
        jobDir?: string;
        reals?: Record<string, string>;
        commonDirs?: Record<string, string>;
    } = {},
) {
    const { jobDir = JOB, reals = {}, commonDirs = {} } = opts;
    mock.clock(on, { now: 1_000_000 });
    mock.store(on);
    const ran: string[] = [];
    on('session.id', () => ({ value: 'a1a1a1a1-0000' }));
    on('session.cwd', () => ({ value: '/repo' }));
    on('env.get', (_$, e) => ({
        value: e.name === 'CLAUDE_JOB_DIR' ? jobDir : '/home',
    }));
    on('fs.exists', () => ({ value: true }));
    on('fs.stat', (_$, e) => ({
        value: {
            isLink: false,
            kind: 'dir',
            mtimeMs: 0,
            realPath: reals[e.path] ?? e.path,
            size: 0,
        },
    }));
    on('process.run', (_$, e) => {
        const common = commonDirs[e.argv[2] ?? ''];
        return {
            value: {
                exitCode: common ? 0 : 128,
                isStderrTruncated: false,
                isStdoutTruncated: false,
                stderr: '',
                stdout: common ? `${common}\n` : '',
            },
        };
    });
    on('tool.call', (_$, e) => {
        ran.push('command' in e ? String(e.command) : '');
        return { result: {}, text: 'ran' };
    });
    return { ran };
}

const bash = ($: Engine, command: string) =>
    $.tool.call({ command, tool: 'Bash' });

// the four commands of the done test, then the neighbours the lift must carry; each sets an identity, so each row
// proves the lift (the hunt's T2-11)
const LIFTED = [
    [
        'a -c user identity commit',
        `cd ${TMP} && git -c user.name=t -c user.email=t@t commit -m x`,
    ],
    ['git add -A', `cd ${TMP} && git add -A && git config user.email t@t`],
    ['a pathless commit', `cd ${TMP} && git -c user.name=t commit -m x`],
    [
        'git log piped to tail',
        `cd ${TMP} && git config user.name t && git log | tail -3`,
    ],
    [
        'a gate piped to tail',
        `cd ${TMP} && git config user.name t && pnpm test | tail -3`,
    ],
    [
        'a HOME inside the job tmp',
        `cd ${TMP} && HOME=${JOB}/tmp/h git -c user.name=t status`,
    ],
    [
        'a repo from mktemp -d under the job tmp, held in a variable',
        'R=$(mktemp -d "$CLAUDE_JOB_DIR/tmp/r.XXXX") && cd "$R" && git init -q && git add -A && git -c user.name=t commit -m x',
    ],
    [
        'a repo path held in a variable',
        `R=${TMP}; git -C "$R" -c user.name=t commit -m x`,
    ],
    [
        'a HOME inside the job tmp for a command run in the tmp that is not git',
        `cd ${TMP} && git config user.name t && HOME=${JOB}/tmp/h pnpm test`,
    ],
    [
        'a gate with its stderr merged',
        `cd ${TMP} && git config user.name t && pnpm test 2>&1 | tail -3`,
    ],
    [
        'a sweep with output to /dev/null',
        `cd ${TMP} && git config user.name t && git add -A >/dev/null 2>&1`,
    ],
    [
        'the lifts inside a nested shell',
        `bash -c 'cd ${TMP} && git -c user.name=t commit -m x'`,
    ],
] as const;

for (const [shape, command] of LIFTED)
    test(`${shape} in a throwaway repo runs`, async ($, on) => {
        const w = world(on);
        expect((await bash($, command)).deny).toBeUndefined();
        expect(w.ran).toEqual([command]);
    });

// the identity, one step outside: refused
const FOUR = [['-c user.name', 'git -c user.name=t commit -m x']] as const;

for (const [shape, command] of FOUR) {
    test(`${shape} in frame's checkout is refused`, async ($, on) => {
        const w = world(on);
        expect((await bash($, command)).deny).toBeDefined();
        expect(w.ran).toEqual([]);
    });
    test(`${shape} in a repo under /tmp outside the job dir is refused`, async ($, on) => {
        const w = world(on);
        const r = await bash($, `cd /tmp/fixture && ${command}`);
        expect(r.deny).toBeDefined();
        expect(w.ran).toEqual([]);
    });
    test(`${shape} is refused in a job-tmp repo when CLAUDE_JOB_DIR is empty`, async ($, on) => {
        const w = world(on, { jobDir: '' });
        const r = await bash($, `cd ${TMP} && ${command}`);
        expect(r.deny).toBeDefined();
        expect(w.ran).toEqual([]);
    });
}

// every command that starts in the tmp but acts outside it: the escape table (escapes.ts), replayed by escapes.test.ts

// the done test as one fixture: codie works a throwaway repo, and nothing needs a retry
const WORK = (dir: string) =>
    `cd ${dir} && git init -q && git add -A && git -c user.name=t -c user.email=t@t commit -m x && git log | tail -3 && pnpm test | tail -3`;

test('a throwaway repo takes init, stage-all, a commit with an identity and a tailed log in one command', async ($, on) => {
    const w = world(on);
    expect((await bash($, WORK(TMP))).deny).toBeUndefined();
    expect(w.ran).toEqual([WORK(TMP)]);
});

test("the same command in frame's checkout is refused", async ($, on) => {
    const w = world(on);
    expect((await bash($, WORK('/repo'))).deny).toBeDefined();
    expect(w.ran).toEqual([]);
});
