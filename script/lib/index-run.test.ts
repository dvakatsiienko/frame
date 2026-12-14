import { execFileSync, spawnSync } from 'node:child_process';
import {
    copyFileSync,
    existsSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    readdirSync,
    symlinkSync,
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
        `\\n    ${job}:\\n(?:      #.*\\n)*      run: (?:>-\\n {8})?(.+)\\n`,
    ).exec(lefthook)?.[1];
    if (!line)
        throw new Error(`no pre-commit ${job} run line in lefthook.yaml`);
    return line;
}

// a repo the hook's typecheck and test lines run in as in frame: through script/turbo.sh, their tasks frame's own, keys and inputs
function typecheckRepo() {
    const repo = mkdtempSync(join(tmpdir(), 'index-run-'));
    mkdirSync(join(repo, 'script'));
    mkdirSync(join(repo, 'script/lib'));
    for (const file of [
        'index-run.sh',
        'turbo.sh',
        'test-commit.sh',
        'lib/memory-only.sh',
    ])
        copyFileSync(join(root, 'script', file), join(repo, 'script', file));
    symlinkSync(join(root, 'node_modules'), join(repo, 'node_modules'));
    writeFileSync(join(repo, '.gitignore'), 'node_modules\n.turbo\n');
    writeFileSync(join(repo, 'bunfig.toml'), '');
    const { packageManager, scripts } = JSON.parse(
        readFileSync(join(root, 'package.json'), 'utf8'),
    ) as { packageManager: string; scripts: Record<string, string> };
    writeFileSync(
        join(repo, 'package.json'),
        JSON.stringify({
            name: 'fixture',
            packageManager,
            private: true,
            scripts: {
                'test:commit': scripts['test:commit'],
                turbo: 'bash script/turbo.sh',
                typecheck: '! grep -q BROKEN peer.ts',
            },
        }),
    );
    // a one-package repo names a task without the root's `//#`
    const { tasks } = JSON.parse(
        readFileSync(join(root, 'turbo.json'), 'utf8'),
    ) as { tasks: Record<string, Record<string, unknown>> };
    const own = (id: string) => {
        const { description: _, ...task } = tasks[`//#${id}`] ?? {};
        return task;
    };
    writeFileSync(
        join(repo, 'turbo.json'),
        JSON.stringify({
            tasks: {
                'test:commit': own('test:commit'),
                typecheck: own('typecheck'),
            },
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
    return repo;
}

// an empty cache dir: an inherited one is frame's own shared cache
function hookGate(
    job: 'test' | 'typecheck',
    repo: string,
    extra: Record<string, string> = {},
) {
    return spawnSync('sh', ['-c', hookLine(job)], {
        cwd: repo,
        encoding: 'utf8',
        env: { ...env, TURBO_CACHE_DIR: '', ...extra },
        timeout: 30_000,
    });
}

test("the hook's typecheck passes a commit while a peer's unstaged edit is broken", () => {
    const repo = typecheckRepo();
    writeFileSync(
        join(repo, 'peer.ts'),
        'export const ok: number = "BROKEN";\n',
    );

    const run = hookGate('typecheck', repo);

    expect(run.status, run.stdout + run.stderr).toBe(0);
});

test("the hook's typecheck replays from turbo's cache on an index an earlier green read", () => {
    const repo = typecheckRepo();
    hookGate('typecheck', repo);

    const run = hookGate('typecheck', repo);

    expect(run.status, run.stdout + run.stderr).toBe(0);
    expect(run.stdout).toContain('cache hit');
});

test("the hook's typecheck misses once herdr's own types change", () => {
    const repo = typecheckRepo();
    const herdr = mkdtempSync(join(tmpdir(), 'index-run-herdr-'));
    writeFileSync(join(herdr, 'herdr.d.ts'), 'export type A = 1;\n');
    hookGate('typecheck', repo, { HERDR_APP_HOME: herdr });
    writeFileSync(join(herdr, 'herdr.d.ts'), 'export type A = 2;\n');

    const run = hookGate('typecheck', repo, { HERDR_APP_HOME: herdr });

    expect(run.stdout, run.stderr).toContain('cache miss');
});

test("the hook's related tests miss on the same tree once its staged list differs", () => {
    const repo = typecheckRepo();
    writeFileSync(join(repo, 'next.ts'), 'export const next = 1;\n');
    execFileSync('git', ['add', 'next.ts'], {
        cwd: repo,
        env,
        timeout: 10_000,
    });
    execFileSync('git', ['commit', '-q', '-m', 'next'], {
        cwd: repo,
        env,
        timeout: 10_000,
    });
    hookGate('test', repo);
    execFileSync('git', ['reset', '-q', '--soft', 'HEAD~1'], {
        cwd: repo,
        env,
        timeout: 10_000,
    });

    const run = hookGate('test', repo);

    expect(run.stdout, run.stderr).toContain('cache miss');
});

test('a replayed test step still writes its test-commit.log row, marked replayed', () => {
    const repo = typecheckRepo();
    const state = mkdtempSync(join(tmpdir(), 'index-run-state-'));
    hookGate('test', repo, { X_STATE: state });

    hookGate('test', repo, { X_STATE: state });

    const modes = readFileSync(join(state, 'test-commit.log'), 'utf8')
        .trim()
        .split('\n')
        .map((row) => row.split('\t')[3]);
    expect(modes).toEqual(['none', 'replayed']);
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

// a repo with a workspace package and git's own trace, which shows each checkout: a hook puts git's exec path first, so a stub git is never met
function stageRepo() {
    const { commitIndex, repo } = peerStaged();
    mkdirSync(join(repo, 'pkg'));
    writeFileSync(join(repo, 'pkg/index.js'), 'staged\n');
    writeFileSync(
        join(repo, 'package.json'),
        JSON.stringify({ name: 'fixture', private: true, workspaces: ['pkg'] }),
    );
    mkdirSync(join(repo, 'node_modules/@fixture'), { recursive: true });
    symlinkSync('../../pkg', join(repo, 'node_modules/@fixture/pkg'));
    mkdirSync(join(repo, 'script/lib'));
    copyFileSync(
        join(root, 'script/lib/lefthook-rc.sh'),
        join(repo, 'script/lib/lefthook-rc.sh'),
    );
    const bin = mkdtempSync(join(tmpdir(), 'index-run-stage-bin-'));
    const calls = join(bin, 'trace');
    writeFileSync(calls, '');
    const temp = mkdtempSync(join(tmpdir(), 'index-run-stage-tmp-'));
    const stageEnv: NodeJS.ProcessEnv = {
        ...gitEnv(),
        GIT_INDEX_FILE: commitIndex,
        GIT_TRACE: calls,
        PATH: `${bin}:${process.env.PATH}`,
        TMPDIR: temp,
    };
    delete stageEnv.INDEX_RUN_STAGE;
    execFileSync(
        'git',
        ['add', 'pkg', 'package.json', 'script/lib/lefthook-rc.sh'],
        { cwd: repo, env: { ...gitEnv(), ...stageEnv }, timeout: 10_000 },
    );
    return {
        bin,
        checkouts: () =>
            readFileSync(calls, 'utf8').split('built-in: git checkout-index')
                .length - 1,
        left: () => readdirSync(temp),
        repo,
        stage: (script: string, extra: NodeJS.ProcessEnv = {}) =>
            spawnSync(
                'bash',
                ['script/index-run.sh', '--stage', 'sh', '-c', script],
                {
                    cwd: repo,
                    encoding: 'utf8',
                    env: { ...stageEnv, ...extra },
                    timeout: 20_000,
                },
            ),
        stageEnv,
    };
}

const gateRun = (command: string) => `script/index-run.sh sh -c '${command}'`;

test("a stage's gates read one checkout, and a gate that writes changes no other's tree", () => {
    const s = stageRepo();

    const run = s.stage(
        [
            gateRun(
                'echo mine >a.txt; echo mine >>pkg/index.js; git rm -q --cached a.txt',
            ),
            gateRun('cat a.txt node_modules/@fixture/pkg/index.js'),
            gateRun('git ls-files a.txt mine.txt peer.test.ts'),
        ].join(' && '),
    );

    expect([run.status, run.stdout], run.stderr).toEqual([
        0,
        'a\nstaged\na.txt\nmine.txt\n',
    ]);
    expect([s.checkouts(), s.left()]).toEqual([1, []]);
});

test("a gate's copy links no vitest cache of the tree", () => {
    const s = stageRepo();
    for (const name of ['.vite', '.vite-temp', '.vitest-cache', '.kept'])
        mkdirSync(join(s.repo, 'node_modules', name));

    const run = s.stage(gateRun('ls -A node_modules'));

    expect(run.stdout.split('\n').filter(Boolean), run.stderr).toEqual([
        '.kept',
        '@fixture',
    ]);
});

// what one run on the kept path shows: where it ran, and what the run before left in its vitest cache
const keptRun = (mark: string, more = '') =>
    `script/index-run.sh --same-path sh -c 'pwd; ls node_modules/.vitest-cache; touch node_modules/.vitest-cache/${mark}; ${more}'`;

test('a run on the kept path finds the last one there, its cache kept and its tree gone', () => {
    const s = stageRepo();

    const [path, again, cached] = s
        .stage(`${keptRun('one', 'touch stray')} && ${keptRun('two', 'ls')}`)
        .stdout.split('\n');

    expect([again, cached]).toEqual([path, 'one']);
    expect(existsSync(path ?? '')).toBe(false);
    expect(s.left()).toEqual([expect.stringMatching(/^index-run-same-path\./)]);
});

test('two runs at once: the second has a path and a cache of its own', () => {
    const s = stageRepo();

    const inner = `cd ${s.repo} && ${keptRun('two').replaceAll("'", '"')}`;
    const run = s.stage(keptRun('one', inner));

    const [first, second, ...rest] = run.stdout.split('\n').filter(Boolean);
    expect(second, run.stderr).not.toBe(first);
    expect(second).toMatch(/\/index-run\.\d+\./);
    expect(rest).toEqual([]);
});

test('a killed run leaves the kept path free', () => {
    const s = stageRepo();

    const run = s.stage(
        `${keptRun('one', 'touch stray; kill -KILL $PPID')}; INDEX_RUN_STAGE=none ${keptRun('two', 'ls stray')}`,
    );

    const [first, second, cached, stray] = run.stdout.split('\n');
    expect([second, cached, stray], run.stderr).toEqual([first, 'one', '']);
});

test.each([
    ['new.ts', []],
    // in the fixture already: its content alone changes
    ['package.json', []],
    ['new.md', ['one']],
])('a staged %s leaves the cache %j', (path, kept) => {
    const s = stageRepo();
    s.stage(keptRun('one'));
    writeFileSync(join(s.repo, path), '{ "name": "changed" }\n');
    execFileSync('git', ['add', path], {
        cwd: s.repo,
        env: { ...gitEnv(), ...s.stageEnv },
        timeout: 10_000,
    });

    const run = s.stage(keptRun('two'));

    expect(run.stdout.split('\n').filter(Boolean).slice(1), run.stderr).toEqual(
        kept,
    );
});

test("a workspace package resolves inside the gate's own clone", () => {
    const s = stageRepo();

    const run = s.stage(gateRun('pwd -P; realpath node_modules/@fixture/pkg'));

    const [tree, pkg] = run.stdout.split('\n');
    expect(pkg, run.stderr).toBe(`${tree}/pkg`);
});

// a stub that fails as the tool would; the clone falls to `cp -cR`, then to a plain copy, and the gate still runs
test.each([
    ['clonefile', { perl: 'exit 1' }],
    [
        'clonefile and cp -cR',
        {
            cp: 'case $1 in -cR) mkdir -p "$3/half"; exit 1 ;; esac\nexec /bin/cp "$@"',
            perl: 'exit 1',
        },
    ],
])('a failed %s falls back and the gate still runs', (_name, stubs) => {
    const s = stageRepo();
    for (const [name, body] of Object.entries(stubs))
        writeFileSync(join(s.bin, name), `#!/bin/sh\n${body}\n`, {
            mode: 0o755,
        });

    const run = s.stage(gateRun('cat a.txt; ls -d half 2>/dev/null; true'));

    expect([run.status, run.stdout], run.stderr).toEqual([0, 'a\n']);
    expect([s.checkouts(), s.left()]).toEqual([1, []]);
});

test('no clone at all: the gate checks out its own copy', () => {
    const s = stageRepo();
    writeFileSync(join(s.bin, 'perl'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
    writeFileSync(
        join(s.bin, 'cp'),
        '#!/bin/sh\ncase $1 in -*R) exit 1 ;; esac\nexec /bin/cp "$@"\n',
        { mode: 0o755 },
    );

    const run = s.stage(gateRun('cat a.txt'));

    expect([run.status, run.stdout], run.stderr).toEqual([0, 'a\n']);
    expect(s.checkouts()).toBe(2);
});

test("a gate whose index holds another tree never reads the stage's copy", () => {
    const s = stageRepo();

    const run = s.stage(
        `echo later >a.txt && git add a.txt && ${gateRun('cat a.txt')}`,
    );

    expect([run.status, run.stdout], run.stderr).toEqual([0, 'later\n']);
    expect(s.checkouts()).toBe(2);
});

test('a stage that ends while a gate clones it: the gate drops that clone', () => {
    const s = stageRepo();
    // the owner's rename lands before the clone is done, so what was cloned may be half gone; every copy door does it here
    const halfGone =
        'for last; do :; done\nmkdir "$last"\nmv "$INDEX_RUN_TEST_STAGE/tree" "$INDEX_RUN_TEST_STAGE/gone"\nexit 0';
    const tool = process.platform === 'darwin' ? 'perl' : 'cp';
    writeFileSync(
        join(s.bin, tool),
        `#!/bin/sh\n${tool === 'cp' ? 'case $1 in -R) ;; *) exec /bin/cp "$@" ;; esac\n' : ''}${halfGone}\n`,
        { mode: 0o755 },
    );

    const run = s.stage(
        `INDEX_RUN_TEST_STAGE=$INDEX_RUN_STAGE ${gateRun('cat a.txt')}`,
    );

    expect([run.status, run.stdout], run.stderr).toEqual([0, 'a\n']);
    expect(s.checkouts()).toBe(2);
});

test.each([
    ['fails', gateRun('exit 7'), 7],
    ['times out', `timeout 1 ${gateRun('exec sleep 20')}`, 124],
    [
        'gets a TERM',
        `${gateRun('kill -TERM $PPID; sleep 0.2')}; [ $? -ne 0 ] && exit 9`,
        9,
    ],
])('a gate that %s leaves no copy behind', (_name, script, code) => {
    const s = stageRepo();

    const run = s.stage(script);

    expect(run.status, run.stderr).toBe(code);
    expect(s.left()).toEqual([]);
});

test('a stage that gets a TERM leaves no copy behind', () => {
    const s = stageRepo();

    const run = s.stage('kill -TERM $PPID; sleep 0.2');

    expect(run.status, run.stderr).not.toBe(0);
    expect(s.left()).toEqual([]);
});

test("a killed stage's copy is gone after the next commit, a live one's stays", () => {
    const s = stageRepo();
    s.stage('kill -KILL $PPID');
    expect(s.left()).toHaveLength(1);
    const live = `index-run.${process.pid}.abcdef`;
    mkdirSync(join(s.stageEnv.TMPDIR ?? '', live));

    const run = s.stage('true');

    expect(run.status, run.stderr).toBe(0);
    expect(s.left()).toEqual([live]);
});

test('an index with a conflict has no stage copy, and the command still runs', () => {
    const s = stageRepo();
    const blob = execFileSync('git', ['rev-parse', ':a.txt'], {
        cwd: s.repo,
        encoding: 'utf8',
        env: { ...gitEnv(), ...s.stageEnv },
        timeout: 10_000,
    }).trim();
    execFileSync('git', ['update-index', '--index-info'], {
        cwd: s.repo,
        env: { ...gitEnv(), ...s.stageEnv },
        input: `0 ${'0'.repeat(40)}\ta.txt\n100644 ${blob} 1\ta.txt\n100644 ${blob} 2\ta.txt\n`,
        timeout: 10_000,
    });

    const run = s.stage('echo "$INDEX_RUN_STAGE"');

    expect([run.status, run.stdout], run.stderr).toEqual([0, 'none\n']);
});

test("a plain git commit's hook runs under one owner, its exit kept", () => {
    const s = stageRepo();
    const hook = join(s.repo, '.git/hooks/pre-commit');
    const body = (last: string) =>
        `#!/bin/sh\n[ -f ./script/lib/lefthook-rc.sh ] && . ./script/lib/lefthook-rc.sh\n${gateRun('test -f mine.txt')} && ${gateRun('test ! -f peer.test.ts')} && ${last}\n`;
    const commit = () => {
        const commitEnv = { ...s.stageEnv };
        delete commitEnv.GIT_INDEX_FILE;
        return spawnSync(
            'git',
            ['commit', '-q', '-m', 'mine', '--', 'mine.txt'],
            {
                cwd: s.repo,
                encoding: 'utf8',
                env: { ...gitEnv(), ...commitEnv },
                timeout: 20_000,
            },
        );
    };
    execFileSync('git', ['add', 'mine.txt'], {
        cwd: s.repo,
        env: gitEnv(),
        timeout: 10_000,
    });
    writeFileSync(hook, body('exit 3'), { mode: 0o755 });

    const refused = commit();
    expect([refused.status, s.checkouts(), s.left()]).toEqual([1, 1, []]);

    writeFileSync(hook, body('exit 0'), { mode: 0o755 });
    const landed = commit();
    expect([landed.status, s.checkouts()], landed.stderr).toEqual([0, 2]);
});
