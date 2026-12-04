import type { On } from 'claude-code';

import { answerPrompts } from './said.ts';
import { type Engine, expect, mock, test } from './shared-boot.ts';
import { liveStore } from './store.ts';

const SID = 'a1a1a1a1-0000';

// broken: the one call planted to throw — the cwd, before any verdict, the session id, read by the record after one, or
// the run beneath, once the guard has let the command go
function world(on: On, broken?: 'cwd' | 'id' | 'run') {
    mock.clock(on, { now: 1_000_000 });
    const logs: string[] = [];
    const ran: string[] = [];
    answerPrompts(on);
    on('session.id', () =>
        broken === 'id' ? { deny: 'no id' } : { value: SID },
    );
    on('session.cwd', () =>
        broken === 'cwd' ? { deny: 'no cwd' } : { value: '/repo' },
    );
    // an empty disk: nothing a command names exists yet
    on('fs.exists', () => ({ value: false }));
    on('env.get', () => ({ value: '/home' }));
    on('ui.log', (_$, e) => {
        logs.push(e.text);
        return { value: undefined };
    });
    on('tool.call', (_$, e) => {
        ran.push('command' in e ? String(e.command) : '');
        if (broken === 'run') throw new Error('the run beneath broke');
        return { result: {}, text: 'ran' };
    });
    return { logs, ran };
}

const bash = ($: Engine, command: string) =>
    $.tool.call({ command, tool: 'Bash' });

// one command per floor family, the door its refusal names, and the target its escape names
const FAMILIES = [
    ['rm', 'rm -rf build', 'trash', 'build'],
    ['find -delete', 'find dist -name "*.map" -delete', 'trash', 'dist'],
    ['xargs rm', 'ls | xargs rm', 'trash', 'rm'],
    ['kill by pattern', 'pkill -f vite', 'claude stop', 'vite'],
    ['kill fed by pgrep', 'kill $(pgrep -f next)', 'claude stop', 'next'],
    [
        'git reset --hard',
        'git reset --hard',
        'git stash push -u -- <your paths>',
        'HEAD',
    ],
    [
        'git checkout --',
        'git checkout -- src/a.ts',
        'git stash push -u -- <your paths>',
        'src/a.ts',
    ],
    ['git clean -f', 'git clean -fd', 'git stash push -u -- <your paths>', '.'],
    ['git stash drop', 'git stash drop', 'ask clio', 'stash@{0}'],
    [
        'force-push',
        'git push --force origin main',
        'x lane rebase-main',
        'origin main',
    ],
    [
        'force-with-lease',
        'git push --force-with-lease origin codie/x',
        'x lane rebase-main',
        'origin codie/x',
    ],
    ['git branch -D', 'git branch -D old', 'x lane landed', 'old'],
    [
        'git worktree remove',
        'git worktree remove .claude/worktrees/w1',
        'ask clio',
        '.claude/worktrees/w1',
    ],
    [
        '--no-verify',
        'git commit --no-verify -F m -- a.ts',
        'without the flag',
        '--no-verify',
    ],
    [
        '-c user.email',
        'git -c user.email=x@y commit -F m -- a.ts',
        'without the flag',
        'user.email',
    ],
] as const;

for (const [family, command, door] of FAMILIES)
    test(`${family} is refused with its door`, async ($, on) => {
        mock.store(on);
        const w = world(on);
        expect((await bash($, command)).deny).toContain(door);
        expect(w.ran).toEqual([]);
    });

// a refusal his tick can open says so, since a quoted command ticked runs once; plain rm never opens
for (const [family, command, door] of FAMILIES)
    test(`${family}'s refusal ${door === 'trash' ? 'names no tick door' : 'names the tick door'}`, async ($, on) => {
        mock.store(on);
        world(on);
        const said = (await bash($, command)).deny ?? '';
        expect(
            said.includes(
                'his tick on an orbit ask whose pick quotes this whole command',
            ),
        ).toBe(door !== 'trash');
    });

// shapes the first review found slipping past the reader
const SLIPS = [
    ['a shell keyword', 'if true; then rm x; fi', 'trash'],
    ['a loop body', 'for f in a; do rm $f; done', 'trash'],
    ['a brace group', '{ rm x; }', 'trash'],
    [
        'a substitution in double quotes',
        'x="$(git reset --hard)"',
        'git stash push -u -- <your paths>',
    ],
    ['git commit -n', 'git commit -n -m x -- a.ts', 'without the flag'],
    ['sudo with a user', 'sudo -u root rm x', 'trash'],
    ['timeout as a wrapper', 'timeout 5 rm x', 'trash'],
    ['find -exec sudo rm', 'find . -exec sudo rm {} +', 'trash'],
    ['a +refspec push', 'git push origin +main', 'x lane rebase-main'],
    ['a :refspec push', 'git push origin :main', 'no safe door'],
    ['a push --delete', 'git push --delete origin old', 'no safe door'],
    ['a push -d', 'git push -d origin old', 'no safe door'],
    ['git branch -d -f', 'git branch -d -f old', 'ask clio'],
    ['bash -lc', "bash -lc 'rm x'", 'trash'],
    [
        'a kill fed by ps',
        "kill -9 $(ps aux | grep x | awk '{print $2}')",
        'claude stop',
    ],
    ['a kill fed through xargs', 'pgrep node | xargs kill', 'claude stop'],
    ['unlink', 'unlink x', 'trash'],
    [
        'git checkout -f',
        'git checkout -f main',
        'git stash push -u -- <your paths>',
    ],
    ['git worktree prune', 'git worktree prune', 'ask clio'],
    ['git worktree prune -v', 'git worktree prune -v', 'ask clio'],
    [
        'a dry run turned off again',
        'git worktree prune -n --no-dry-run',
        'ask clio',
    ],
    ['git config user.name', 'git config user.name bot', 'without the flag'],
    ['a command after arithmetic', 'echo $((1<<2))\nrm x', 'trash'],
    // FRM-703 H11, dima's o23: the two floor holes
    [
        'a kill fed by pgrep through a while loop',
        'pgrep -f vite | while read p; do kill "$p"; done',
        'claude stop',
    ],
    [
        'a kill fed by pgrep through a loop reading a process substitution',
        'while read p; do kill "$p"; done < <(pgrep vite)',
        'claude stop',
    ],
    [
        'a kill fed by pgrep through a for loop',
        'for p in $(pgrep vite); do kill $p; done',
        'claude stop',
    ],
    [
        'git checkout <ref> <file> over uncommitted work',
        'git checkout HEAD src/a.ts',
        'git stash push -u -- <your paths>',
    ],
] as const;

for (const [shape, command, door] of SLIPS)
    test(`${shape} is refused`, async ($, on) => {
        mock.store(on);
        world(on);
        expect((await bash($, command)).deny).toContain(door);
    });

// everyday commands the first review found refused
const NEAR = [
    ['a pgrep beside a kill by pid', 'pgrep -l node; kill 12345'],
    ['a kill of a captured pid', 'kill $(cat .dev.pid)'],
    [
        'a loop over captured pids',
        'while read p; do kill "$p"; done < .dev.pids',
    ],
    // a real line from the week's replay: awk reads a pid file the session wrote
    [
        'a loop over pids awk reads from a pid file',
        "for p in $(awk '{print $NF}' $S/pids); do kill $p 2>/dev/null; done",
    ],
    ['a branch switch', 'git checkout main'],
    // a conflict's side picked for its paths is the merge's own step (clio's o4 relay)
    ['a conflict side picked for two paths', 'git checkout --ours a.ts b.ts'],
    ['a new branch from a ref', 'git checkout -b fix main'],
    ['a search for a flag', "rg -n -- '--no-verify' docs"],
    ['a host and a path', 'scp f $HOST:/tmp'],
    ['a host and a port', 'curl http://$HOST:8080/'],
    ['arithmetic with a shift', 'echo $((1<<2))'],
    ['a pip that only lists', 'python3 -m pip list'],
    // FRM-489 row 48: env -S reads its split string, and a harmless one runs
    ['env -S splitting a harmless string', 'env -S "ls -la docs"'],
    // FRM-519 item 17: a dry run only prints what a prune would remove
    ['a worktree prune dry run', 'git worktree prune -n'],
    ['a verbose worktree prune dry run', 'git worktree prune --dry-run -v'],
    ['a joined worktree prune dry run', 'git worktree prune -nv'],
    [
        'a heredoc commit message in a substitution',
        'git commit -F "$(cat <<\'EOF\'\nfix $PATH:x and rm -rf docs\nEOF\n)" -- a.ts',
    ],
] as const;

for (const [shape, command] of NEAR)
    test(`${shape} runs`, async ($, on) => {
        mock.store(on);
        world(on);
        expect((await bash($, command)).deny).toBeUndefined();
    });

test('a multi-line refusal is kept on one line', async ($, on) => {
    const store = liveStore(on);
    world(on);
    await bash($, 'cd build &&\n  rm -rf out');
    expect([...store.values()][0]).toMatchObject({
        command: 'cd build && rm -rf out',
    });
});

test('a long refusal is cut by whole code points, no half emoji kept (R5)', async ($, on) => {
    const store = liveStore(on);
    world(on);
    const head = `rm x ${'a'.repeat(154)}😀`;
    await bash($, `${head}bbb`);
    expect([...store.values()][0]).toMatchObject({ command: `${head}…` });
});

test('a refusal is kept as a guard event', async ($, on) => {
    const store = liveStore(on);
    world(on);
    await bash($, 'rm -rf build');
    expect([...store.values()][0]).toMatchObject({
        command: 'rm -rf build',
        kind: 'refused',
        sid: SID,
        target: 'build',
    });
});

test("a refusal's event keeps why it was refused", async ($, on) => {
    const store = liveStore(on);
    world(on);
    await bash($, 'rm -rf build');
    expect([...store.values()][0]).toMatchObject({
        why: 'rm deletes for good',
    });
});

test('quoted text and heredoc bodies are never read as commands', async ($, on) => {
    mock.store(on);
    const w = world(on);
    const command =
        "echo 'git reset --hard'; x lane commit -F - <<'EOF'\nrm -rf build\nEOF";
    expect((await bash($, command)).deny).toBeUndefined();
    expect(w.ran).toEqual([command]);
});

test('a script under bash -c is checked too', async ($, on) => {
    mock.store(on);
    world(on);
    expect((await bash($, "bash -c 'rm -rf build'")).deny).toContain('trash');
});

// a checkout over paths git reads clean, or dirty, on a line that is that one command
function checkoutWorld(on: On, status: string) {
    const w = world(on);
    const asked: (readonly string[])[] = [];
    on('process.run', (_$, e) => {
        if (e.argv.includes('status')) asked.push(e.argv);
        return {
            value: {
                exitCode: e.argv.includes('status') ? 0 : 1,
                isStderrTruncated: false,
                isStdoutTruncated: false,
                stderr: '',
                stdout: e.argv.includes('status') ? status : '',
            },
        };
    });
    return { ...w, asked };
}

test('git checkout <ref> <file> over clean paths runs', async ($, on) => {
    mock.store(on);
    const w = checkoutWorld(on, '');
    expect((await bash($, 'git checkout HEAD src/a.ts')).deny).toBeUndefined();
    expect([w.ran, w.asked]).toEqual([
        ['git checkout HEAD src/a.ts'],
        [
            [
                'git',
                '-C',
                '/repo',
                'status',
                '--porcelain',
                '--ignored',
                '--',
                'HEAD',
                'src/a.ts',
            ],
        ],
    ]);
});

test('git checkout <ref> <file> over a changed file is refused', async ($, on) => {
    mock.store(on);
    const w = checkoutWorld(on, ' M src/a.ts\n');
    expect((await bash($, 'git checkout HEAD src/a.ts')).deny).toContain(
        'git stash push -u -- <your paths>',
    );
    expect(w.ran).toEqual([]);
});

test('a checkout over clean paths with more on its line is refused', async ($, on) => {
    mock.store(on);
    checkoutWorld(on, '');
    expect(
        (await bash($, 'echo x > src/a.ts && git checkout HEAD src/a.ts')).deny,
    ).toContain('git stash push -u -- <your paths>');
});

// the lookup would read another file than the checkout writes, so it never runs and the refusal stands
for (const [shape, command] of [
    [
        'a work tree moved by a flag',
        'git --work-tree=/o checkout HEAD src/a.ts',
    ],
    [
        'a work tree moved by the env',
        'GIT_WORK_TREE=/o git checkout HEAD src/a.ts',
    ],
    ['a path the shell expands', 'git checkout HEAD ~/frame/a.ts'],
] as const)
    test(`a checkout over clean paths with ${shape} is refused`, async ($, on) => {
        mock.store(on);
        const w = checkoutWorld(on, '');
        expect([(await bash($, command)).deny !== undefined, w.asked]).toEqual([
            true,
            [],
        ]);
    });

test('a checkout of two paths and no ref looks up both', async ($, on) => {
    mock.store(on);
    const w = checkoutWorld(on, '');
    await bash($, 'git checkout src/a.ts src/b.ts');
    expect(w.asked[0]?.slice(-2)).toEqual(['src/a.ts', 'src/b.ts']);
});

// one written choice (FRM-703 H2): the guard's own crash runs the command with a loud line, never refuses it, so no row
// can pass on a crash
// dima's o4 (2 Dec 16:41): a delete, a raw merge and a brake release stay refused by their words on every crash
for (const command of [
    'rm -rf build',
    'gh pr merge 5 --squash',
    'x lane merge-auto 5 --release-brake --dima-ok 5',
])
    test(`a guard that crashes still refuses by its words: ${command}`, async ($, on) => {
        mock.store(on);
        const w = world(on, 'cwd');
        const r = await bash($, command);
        expect([r.deny?.includes('when the guard crashes'), w.ran]).toEqual([
            true,
            [],
        ]);
    });

test('a guard that crashes runs the command with a loud line', async ($, on) => {
    mock.store(on);
    const w = world(on, 'cwd');
    const r = await bash($, 'git reset --hard');
    expect([
        r.deny,
        w.ran,
        w.logs.some((l) => l.includes('ran unchecked')),
    ]).toEqual([undefined, ['git reset --hard'], true]);
});

test('a command whose run beneath throws runs once', async ($, on) => {
    const w = world(on, 'run');
    await bash($, 'ls').catch(() => undefined);
    expect(w.ran).toEqual(['ls']);
});

test('a refusal whose record throws still refuses', async ($, on) => {
    const w = world(on, 'id');
    expect([(await bash($, 'git reset --hard')).deny, w.ran]).toEqual([
        expect.stringContaining('git stash push -u -- <your paths>'),
        [],
    ]);
});

// FRM-729: a command a skill runs as it loads meets the same floor; PreToolUse never fires for it
const skillRuns = ($: Engine, command: string) =>
    $.classic.PreSkillShellCommand({
        command_name: 'probe-skill',
        cwd: '/repo',
        hook_event_name: 'PreSkillShellCommand',
        invoked_by: 'user',
        permission_mode: 'bypassPermissions',
        session_id: SID,
        tool_input: { command },
        tool_name: 'Bash',
        tool_use_id: 't1',
        transcript_path: '/t.jsonl',
    } as never) as Promise<{ block?: string }>;

for (const [family, command, door] of FAMILIES)
    test(`${family} in a skill's load is blocked with its door`, async ($, on) => {
        mock.store(on);
        world(on);
        on('classic.PreSkillShellCommand', () => ({}));
        expect((await skillRuns($, command)).block).toContain(door);
    });

test("a plain command in a skill's load runs", async ($, on) => {
    mock.store(on);
    world(on);
    on('classic.PreSkillShellCommand', () => ({}));
    expect((await skillRuns($, 'git status --short')).block).toBeUndefined();
});
