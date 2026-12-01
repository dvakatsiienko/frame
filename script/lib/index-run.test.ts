import { execFileSync, spawnSync } from 'node:child_process';
import {
    copyFileSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    readdirSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test } from 'vitest';

import { gitEnv } from './git-fixture.ts';

const root = resolve(import.meta.dirname, '../..');
const env = gitEnv();

// the typecheck job's run line, read from frame's lefthook.yaml as the hook runs it
function hookLine(job: string) {
    const lefthook = readFileSync(join(root, 'lefthook.yaml'), 'utf8');
    const line = new RegExp(
        `\\n    ${job}:\\n(?:      #.*\\n)*      run: (.+)\\n`,
    ).exec(lefthook)?.[1];
    if (!line)
        throw new Error(`no pre-commit ${job} run line in lefthook.yaml`);
    return line;
}

test("the hook's typecheck passes a commit while a peer's unstaged edit is broken", () => {
    const repo = mkdtempSync(join(tmpdir(), 'index-run-'));
    mkdirSync(join(repo, 'script'));
    copyFileSync(
        join(root, 'script/index-run.sh'),
        join(repo, 'script/index-run.sh'),
    );
    writeFileSync(join(repo, 'bunfig.toml'), '');
    writeFileSync(
        join(repo, 'package.json'),
        JSON.stringify({
            name: 'fixture',
            private: true,
            scripts: { typecheck: '! grep -q BROKEN peer.ts' },
        }),
    );
    writeFileSync(join(repo, 'peer.ts'), 'export const ok = 1;\n');
    execFileSync('git', ['init', '-q'], { cwd: repo, env, timeout: 10_000 });
    execFileSync('git', ['add', '-A'], { cwd: repo, env, timeout: 10_000 });
    execFileSync('git', ['commit', '-q', '-m', 'seed'], {
        cwd: repo,
        env,
        timeout: 10_000,
    });
    writeFileSync(
        join(repo, 'peer.ts'),
        'export const ok: number = "BROKEN";\n',
    );

    const run = spawnSync('sh', ['-c', hookLine('typecheck')], {
        cwd: repo,
        encoding: 'utf8',
        env,
        timeout: 10_000,
    });

    expect(run.status, run.stdout + run.stderr).toBe(0);
});

test('the index copy leaves nothing behind', () => {
    const scratch = mkdtempSync(join(tmpdir(), 'index-run-tmp-'));

    const run = spawnSync('bash', [join(root, 'script/index-run.sh'), 'true'], {
        cwd: root,
        encoding: 'utf8',
        env: { ...env, TMPDIR: scratch },
        timeout: 10_000,
    });

    expect(run.status, run.stderr).toBe(0);
    expect(readdirSync(scratch)).toEqual([]);
});

test('the index copy registers no worktree', () => {
    const repo = mkdtempSync(join(tmpdir(), 'index-run-list-'));
    mkdirSync(join(repo, 'script'));
    copyFileSync(
        join(root, 'script/index-run.sh'),
        join(repo, 'script/index-run.sh'),
    );
    writeFileSync(join(repo, 'bunfig.toml'), '');
    execFileSync('git', ['init', '-q'], { cwd: repo, env, timeout: 10_000 });
    execFileSync('git', ['add', '-A'], { cwd: repo, env, timeout: 10_000 });
    execFileSync('git', ['commit', '-q', '-m', 'seed'], {
        cwd: repo,
        env,
        timeout: 10_000,
    });
    const listed = () =>
        execFileSync('git', ['worktree', 'list', '--porcelain'], {
            cwd: repo,
            encoding: 'utf8',
            env,
            timeout: 10_000,
        });
    const before = listed();

    const run = spawnSync('bash', ['script/index-run.sh', 'true'], {
        cwd: repo,
        encoding: 'utf8',
        env,
        timeout: 10_000,
    });

    expect(run.status, run.stderr).toBe(0);
    expect(listed()).toBe(before);
});

// a worktree's mod types are the ones its seed copied, never rewritten: a gate run there reads the main checkout's,
// which live engines keep current
test("a gate run in a worktree reads the main checkout's engine types", () => {
    const repo = mkdtempSync(join(tmpdir(), 'index-run-types-'));
    const mod = 'home/.claude/plugin-x/mods/m';
    const types = `${mod}/.claude-plugin/types/claude-code.d.ts`;
    mkdirSync(join(repo, 'script'));
    mkdirSync(join(repo, mod, '.claude-plugin/types'), { recursive: true });
    copyFileSync(
        join(root, 'script/index-run.sh'),
        join(repo, 'script/index-run.sh'),
    );
    writeFileSync(join(repo, 'bunfig.toml'), '');
    writeFileSync(
        join(repo, '.gitignore'),
        '**/.claude-plugin/types/\ntrees/\n',
    );
    writeFileSync(join(repo, mod, '.claude-plugin/plugin.json'), '{}\n');
    const git = (args: string[], cwd = repo) =>
        execFileSync('git', args, { cwd, env, timeout: 10_000 });
    git(['init', '-q']);
    git(['add', '-A']);
    git(['commit', '-q', '-m', 'seed']);
    git(['worktree', 'add', '-q', 'trees/w']);
    const tree = join(repo, 'trees/w');
    mkdirSync(join(tree, mod, '.claude-plugin/types'), { recursive: true });
    writeFileSync(join(tree, types), 'the seed copy\n');
    writeFileSync(join(repo, types), 'the live engine\n');

    const run = spawnSync('bash', ['script/index-run.sh', 'cat', types], {
        cwd: tree,
        encoding: 'utf8',
        env,
        timeout: 10_000,
    });

    expect(run.stdout, run.stderr).toBe('the live engine\n');
});

test('a gate started in a subdir copies the whole index and runs', () => {
    const repo = mkdtempSync(join(tmpdir(), 'index-run-subdir-'));
    const mod = 'home/.claude/plugin-x/mods/m';
    mkdirSync(join(repo, 'script'));
    mkdirSync(join(repo, 'x/go'), { recursive: true });
    mkdirSync(join(repo, mod, '.claude-plugin/types'), { recursive: true });
    copyFileSync(
        join(root, 'script/index-run.sh'),
        join(repo, 'script/index-run.sh'),
    );
    writeFileSync(join(repo, 'bunfig.toml'), '');
    // a mod only the main checkout holds, its ignored tsconfig listed last: no dir for it in the copy
    writeFileSync(
        join(repo, '.gitignore'),
        '**/.claude-plugin/types/\nhome/.claude/plugin-x/mods/*/tsconfig.json\n',
    );
    mkdirSync(join(repo, 'home/.claude/plugin-x/mods/zz'));
    writeFileSync(
        join(repo, 'home/.claude/plugin-x/mods/zz/tsconfig.json'),
        '{}\n',
    );
    writeFileSync(join(repo, mod, '.claude-plugin/plugin.json'), '{}\n');
    writeFileSync(join(repo, 'x/go/main.go'), 'package main\n');
    const git = (args: string[]) =>
        execFileSync('git', args, { cwd: repo, env, timeout: 10_000 });
    git(['init', '-q']);
    git(['add', '-A']);
    git(['commit', '-q', '-m', 'seed']);
    writeFileSync(
        join(repo, mod, '.claude-plugin/types/claude-code.d.ts'),
        'types\n',
    );

    const run = spawnSync(
        'bash',
        [
            join(repo, 'script/index-run.sh'),
            'cat',
            `${mod}/.claude-plugin/plugin.json`,
        ],
        { cwd: join(repo, 'x/go'), encoding: 'utf8', env, timeout: 10_000 },
    );

    expect([run.status, run.stdout], run.stderr).toEqual([0, '{}\n']);
});

// a repo whose shared index holds a peer's staged new file, and a pathspec commit's own index that lacks it
function peerStaged() {
    const repo = mkdtempSync(join(tmpdir(), 'index-run-peer-'));
    mkdirSync(join(repo, 'script'));
    copyFileSync(
        join(root, 'script/index-run.sh'),
        join(repo, 'script/index-run.sh'),
    );
    writeFileSync(join(repo, 'bunfig.toml'), '');
    writeFileSync(join(repo, 'a.txt'), 'a\n');
    const git = (args: string[], extra: NodeJS.ProcessEnv = {}) =>
        execFileSync('git', args, {
            cwd: repo,
            encoding: 'utf8',
            env: { ...gitEnv(), ...extra },
            timeout: 10_000,
        });
    git(['init', '-q']);
    git(['add', '-A']);
    git(['commit', '-q', '-m', 'seed']);
    writeFileSync(join(repo, 'peer.test.ts'), 'export {};\n');
    git(['add', 'peer.test.ts']);
    writeFileSync(join(repo, 'mine.txt'), 'mine\n');
    const commitIndex = join(
        mkdtempSync(join(tmpdir(), 'index-run-idx-')),
        'index',
    );
    git(['read-tree', 'HEAD'], { GIT_INDEX_FILE: commitIndex });
    git(['add', 'mine.txt'], { GIT_INDEX_FILE: commitIndex });
    // a gate's git as a test runs it: gitEnv() strips GIT_INDEX_FILE
    const gate = (command: string, extra: NodeJS.ProcessEnv = {}) =>
        spawnSync(
            'bash',
            [
                join(repo, 'script/index-run.sh'),
                'sh',
                '-c',
                `env -u GIT_INDEX_FILE ${command}`,
            ],
            {
                cwd: repo,
                encoding: 'utf8',
                env: { ...gitEnv(), ...extra },
                timeout: 10_000,
            },
        );
    return { commitIndex, gate, repo };
}

test("a pathspec commit's gate lists the commit's files, never a peer's staged one", () => {
    const { commitIndex, gate } = peerStaged();

    const run = gate('git ls-files', { GIT_INDEX_FILE: commitIndex });

    expect(run.stdout.split('\n').filter(Boolean), run.stderr).toEqual([
        'a.txt',
        'bunfig.toml',
        'mine.txt',
        'script/index-run.sh',
    ]);
});

test('a gate with no commit index lists exactly the real index', () => {
    const { gate } = peerStaged();

    const run = gate('git ls-files');

    expect(run.stdout.split('\n').filter(Boolean), run.stderr).toEqual([
        'a.txt',
        'bunfig.toml',
        'peer.test.ts',
        'script/index-run.sh',
    ]);
});

test("a fixture's git inside a gate never reaches the real repo under a hook's GIT_DIR", () => {
    const { gate, repo } = peerStaged();
    const fixture = mkdtempSync(join(tmpdir(), 'index-run-fixture-'));

    const run = gate(
        `sh -c 'cd ${fixture} && git init -q && git config user.name escaped'`,
        { GIT_DIR: join(repo, '.git') },
    );

    expect(run.status, run.stderr).toBe(0);
    const config = readFileSync(join(repo, '.git/config'), 'utf8');
    expect(config).toContain('bare = false');
    expect(config).not.toContain('escaped');
    expect(readFileSync(join(fixture, '.git/config'), 'utf8')).toContain(
        'escaped',
    );
});

test('a gate that sets core.bare in the shared repo goes red and puts it back', () => {
    const { gate, repo } = peerStaged();

    const run = gate('git config core.bare true');

    expect(run.status).toBe(1);
    expect(run.stderr).toContain('set core.bare=true');
    expect(readFileSync(join(repo, '.git/config'), 'utf8')).toContain(
        'bare = false',
    );
});

// what git itself exports to a commit's hook; a pre-push hook gets no index, a cc shell neither var (GIT_EDITOR is cc's own)
const execPath = execFileSync('git', ['--exec-path'], {
    encoding: 'utf8',
    env,
    timeout: 10_000,
}).trim();

test.each([
    ['a commit hook', { GIT_EXEC_PATH: execPath }, true, 'commit'],
    ["a cc session's GIT_EDITOR", { GIT_EDITOR: 'true' }, false, 'other'],
    ['a dry run, an index and no hook', {}, true, 'other'],
    ['a push hook, no index', { GIT_EXEC_PATH: execPath }, false, 'other'],
    ['any other caller', {}, false, 'other'],
])(
    "%s's gate logs one step row, with its exit",
    (_name, extra, hasIndex, source) => {
        const { commitIndex, gate, repo } = peerStaged();
        const state = mkdtempSync(join(tmpdir(), 'index-run-state-'));
        execFileSync('git', ['switch', '-q', '-c', 'codie/FRM-1-x'], {
            cwd: repo,
            env: gitEnv(),
            timeout: 10_000,
        });

        const run = gate('sh -c "exit 7"', {
            ...extra,
            ...(hasIndex ? { GIT_INDEX_FILE: commitIndex } : {}),
            VITEST: '',
            X_STATE: state,
        });

        expect(run.status, run.stderr).toBe(7);
        const row = readFileSync(join(state, 'gate-steps.log'), 'utf8')
            .trimEnd()
            .split('\t');
        expect(row).toHaveLength(9);
        expect(row.slice(2, 4)).toEqual([source, 'codie/FRM-1-x']);
        expect(row[4]).toMatch(/^[0-9a-f]+$/);
        expect(row[6]).toBe('7');
        expect(row[7]).toContain('exit 7');
        expect(row[8]).toBe('-');
    },
);

// the commit gate with every branch kind taken off related_kinds: the one way left to a whole test step at commit
function wholeTestCommit() {
    const dir = mkdtempSync(join(tmpdir(), 'index-run-whole-'));
    mkdirSync(join(dir, 'lib'));
    const body = readFileSync(join(root, 'script/test-commit.sh'), 'utf8');
    const lever = body.replace(/^related_kinds=.*$/m, "related_kinds=' '");
    expect(lever).not.toBe(body);
    writeFileSync(join(dir, 'test-commit.sh'), lever);
    copyFileSync(
        join(root, 'script/lib/memory-only.sh'),
        join(dir, 'lib/memory-only.sh'),
    );
    return join(dir, 'test-commit.sh');
}

// a bun whose vitest finds the peer's staged test related, as the real one would, so the related step runs green
function bunStub() {
    const bin = mkdtempSync(join(tmpdir(), 'index-run-bin-'));
    writeFileSync(join(bin, 'bun'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    return `${bin}:${process.env.PATH}`;
}

test.each([
    ['a whole test step logs its cpu', wholeTestCommit, /^\d+\.\d$/],
    [
        'a related test step logs a dash',
        () => join(root, 'script/test-commit.sh'),
        /^-$/,
    ],
])('%s', (_name, testCommit, want) => {
    const { gate, repo } = peerStaged();
    const state = mkdtempSync(join(tmpdir(), 'index-run-state-'));
    execFileSync('git', ['switch', '-q', '-C', 'main'], {
        cwd: repo,
        env: gitEnv(),
        timeout: 10_000,
    });

    const run = gate(`bash ${testCommit()} true`, {
        PATH: bunStub(),
        VITEST: '',
        X_STATE: state,
    });

    expect(run.status, run.stderr).toBe(0);
    const row = readFileSync(join(state, 'gate-steps.log'), 'utf8')
        .trimEnd()
        .split('\t');
    expect(row[8]).toMatch(want);
});

test('a whole step nested under vitest leaves its parent row a dash', () => {
    const { gate } = peerStaged();
    const state = mkdtempSync(join(tmpdir(), 'index-run-state-'));

    const nested = `VITEST=1 bash ${wholeTestCommit()} true`;
    const run = gate(`sh -c '${nested}'`, { VITEST: '', X_STATE: state });

    expect(run.status, run.stderr).toBe(0);
    const row = readFileSync(join(state, 'gate-steps.log'), 'utf8')
        .trimEnd()
        .split('\t');
    expect(row[8]).toBe('-');
});

test('the test step logs the source its gate row logs', () => {
    const { commitIndex, gate } = peerStaged();
    const state = mkdtempSync(join(tmpdir(), 'index-run-state-'));

    const run = gate(`bash ${join(root, 'script/test-commit.sh')} true`, {
        GIT_EXEC_PATH: execPath,
        GIT_INDEX_FILE: commitIndex,
        VITEST: '',
        X_STATE: state,
    });

    expect(run.status, run.stderr).toBe(0);
    const row = (file: string) =>
        readFileSync(join(state, file), 'utf8').trimEnd().split('\t');
    expect(row('gate-steps.log')[2]).toBe('commit');
    expect(row('test-commit.log')[8]).toBe('commit');
});

test('a gate under vitest writes no step row', () => {
    const { gate } = peerStaged();
    const state = mkdtempSync(join(tmpdir(), 'index-run-state-'));

    gate('true', { VITEST: 'true', X_STATE: state });

    expect(readdirSync(state)).toEqual([]);
});

test("a gate's staged diff names only the commit's files", () => {
    const { commitIndex, gate } = peerStaged();

    const run = gate('git diff --cached --name-only', {
        GIT_INDEX_FILE: commitIndex,
    });

    expect(run.stdout.trim(), run.stderr).toBe('mine.txt');
});

test('a gate reads the branch its detached copy cannot', () => {
    const { gate, repo } = peerStaged();
    execFileSync('git', ['switch', '-q', '-c', 'codie/FRM-1-x'], {
        cwd: repo,
        env: gitEnv(),
        timeout: 10_000,
    });

    const run = gate('printenv INDEX_RUN_BRANCH');

    expect(run.stdout.trim(), run.stderr).toBe('codie/FRM-1-x');
});

test('the gate copy never shows in git worktree list, and its temp dir is gone after', () => {
    const { commitIndex, gate, repo } = peerStaged();
    const scratch = mkdtempSync(join(tmpdir(), 'index-run-tmp-'));

    const run = gate(`git -C ${repo} worktree list`, {
        GIT_INDEX_FILE: commitIndex,
        TMPDIR: scratch,
    });

    expect([
        run.stdout.trim().split('\n').length,
        readdirSync(scratch),
    ]).toEqual([1, []]);
});
