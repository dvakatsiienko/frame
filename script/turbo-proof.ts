// the proof that a push task's inputs are whole (FRM-740): the task runs in a tree holding nothing but the files turbo
// resolves for it, the real checkout out of reach (a vitest task's HOME empty too), and must pass with the same counts of tests run
// and skipped as in the whole tree; the commit's typecheck, with no test counts, must pass alone as it passes whole. no names: every
// cached task; a cached task outside the proof stops it. two are held elsewhere: x's go suite by the go reads list
// (script/lib/turbo-tasks.test.ts), as its vm run needs the repo's git; the commit's related tests by their inputs, every tracked
// file, and a sandbox stages nothing for them to pick by
import { spawnSync } from 'node:child_process';
import {
    cpSync,
    existsSync,
    lstatSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    symlinkSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { REST, filesOf, vitestTasks } from './lib/turbo-tasks.ts';

type Counts = { failed: number; passed: number; skipped: number };
type Turbo = { tasks: Record<string, { cache?: boolean }> };

const root = process.cwd();
const turbo = JSON.parse(
    readFileSync(join(root, 'turbo.json'), 'utf8'),
) as Turbo;
const { workspaces = [] } = JSON.parse(
    readFileSync(join(root, 'package.json'), 'utf8'),
) as { workspaces?: string[] };
const vitest = vitestTasks(root);
const heldElsewhere = new Set(['gate:test-x-go', 'test:commit']);
const exitOnly = new Set(['typecheck']);
const provable = (task: string) =>
    vitest.has(task) ||
    task === REST ||
    task === 'gate:test-sline' ||
    exitOnly.has(task);
const staged = process.argv[2] === '--staged';
const named = process.argv.slice(staged ? 3 : 2);
const cached = Object.entries(turbo.tasks)
    .filter(([, spec]) => spec.cache !== false)
    .map(([id]) => id.replace(/^\/\/#/, ''))
    .filter((task) => !heldElsewhere.has(task));
const tasks = named.length ? named : staged ? stagedTasks() : cached;
if (!tasks.length) {
    console.log(
        'turbo-proof: no staged file can leave a cached task short of an input',
    );
    process.exit(0);
}
const unknown = tasks.filter((task) => !provable(task));
if (unknown.length) {
    console.error(
        `turbo-proof: no proof for ${unknown.join(', ')}; provable: ${[...vitest.keys(), REST, 'gate:test-sline', ...exitOnly].join(', ')}`,
    );
    process.exit(2);
}

const keys = turboKeys();
const inputs = resolvedInputs(tasks);
let red = 0;
for (const task of tasks) {
    const sandbox = mkdtempSync(join(tmpdir(), 'turbo-proof.'));
    for (const file of inputs.get(task) ?? []) {
        // turbo walks into a tracked dir link (`cc`) too; the link itself is copied, so its files are already there
        if (underLink(file)) continue;
        mkdirSync(join(sandbox, dirname(file)), { recursive: true });
        cpSync(join(root, file), join(sandbox, file));
    }
    // a repo of its own: the gate tools' tests run git on the tree they sit in, never the real checkout; no global gitconfig, so no
    // commit signs, and a sandbox with no HEAD stops the proof rather than read as a missing input
    const seeded = spawnSync(
        'sh',
        [
            '-c',
            'git init -q && git add -A && git -c user.name=proof -c user.email=proof@frame commit -qm proof',
        ],
        {
            cwd: sandbox,
            encoding: 'utf8',
            env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null' },
        },
    );
    if (seeded.status !== 0) {
        console.error(
            `turbo-proof: the sandbox repo for ${task} did not commit: ${seeded.stderr}`,
        );
        rmSync(sandbox, { force: true, recursive: true });
        process.exit(2);
    }
    for (const dir of ['.', ...workspaces]) {
        const modules = join(root, dir, 'node_modules');
        if (existsSync(modules) && existsSync(join(sandbox, dir)))
            symlinkSync(modules, join(sandbox, dir, 'node_modules'));
    }
    const whole = countsOf(task, root);
    const alone = countsOf(task, sandbox);
    rmSync(sandbox, { force: true, recursive: true });
    const same =
        alone.failed === 0 &&
        whole.failed === 0 &&
        alone.passed === whole.passed &&
        alone.skipped === whole.skipped;
    if (!same) red++;
    console.log(
        `${same ? 'ok ' : 'RED'} ${task}: alone ${line(alone)}, whole tree ${line(whole)}${same ? '' : ' — a file it reads is missing from its inputs'}`,
    );
}
process.exit(red ? 1 : 0);

// a commit's own proof: a turbo.json or package.json change can move every task's inputs, so all of them; an added test can read a file
// its task never declared, so the cached tasks whose inputs hold one. an edited test is left to the push: proving it would run the
// suites at every commit again
function stagedTasks() {
    // a failed read proves nothing, so it stops the commit rather than pass it
    const git = (...args: string[]) => {
        const run = spawnSync(
            'git',
            ['diff', '--cached', '--name-only', '--no-renames', ...args],
            { cwd: root, encoding: 'utf8' },
        );
        if (run.status !== 0) {
            console.error(
                `turbo-proof: the staged list did not read: ${run.stderr}`,
            );
            process.exit(2);
        }
        return run.stdout.split('\n').filter(Boolean);
    };
    if (git().some((path) => path === 'turbo.json' || path === 'package.json'))
        return cached;
    const added = git('--diff-filter=A').filter((path) =>
        /(\.test\.(ts|tsx|js)|_test\.go)$/.test(path),
    );
    if (!added.length) return [];
    const inputs = resolvedInputs(cached);
    // the rest hashes every tracked file yet runs only the tests no other task names, so only such a test proves it
    const owned = new Set(filesOf([...vitest.values()].flat(), root));
    // the typecheck hashes every tracked file, so an added test is never missing from it
    return cached.filter(
        (task) =>
            !exitOnly.has(task) &&
            added.some(
                (path) =>
                    inputs.get(task)?.includes(path) &&
                    (task !== REST || !owned.has(path)),
            ),
    );
}

function underLink(file: string) {
    const parts = file.split('/').slice(0, -1);
    return parts.some((_, i) =>
        lstatSync(join(root, ...parts.slice(0, i + 1))).isSymbolicLink(),
    );
}

function line(c: Counts) {
    return `${c.passed} passed, ${c.skipped} skipped, ${c.failed} failed`;
}

// the versions turbo keys on, read through the door every run takes
function turboKeys() {
    const run = spawnSync('bash', ['script/turbo.sh', '--keys'], {
        cwd: root,
        encoding: 'utf8',
    });
    return Object.fromEntries(
        run.stdout
            .split('\n')
            .filter(Boolean)
            .map((l) => l.split(/=(.*)/s).slice(0, 2)),
    ) as Record<string, string>;
}

// the files turbo itself hashes for each task, read off a dry run
function resolvedInputs(names: readonly string[]) {
    const run = spawnSync(
        'bash',
        ['script/turbo.sh', 'run', ...names, '--dry=json'],
        {
            cwd: root,
            encoding: 'utf8',
            env: {
                ...process.env,
                TURBO_CACHE_DIR: join(tmpdir(), 'turbo-proof-dry'),
            },
            maxBuffer: 64 * 1024 * 1024,
        },
    );
    const dry = JSON.parse(run.stdout) as {
        tasks: { taskId: string; inputs: Record<string, string> }[];
    };
    return new Map(
        dry.tasks.map((t) => [
            t.taskId.replace(/^\/\/#/, ''),
            Object.keys(t.inputs),
        ]),
    );
}

function countsOf(task: string, dir: string): Counts {
    const env = { ...process.env, ...keys, CI: '1' };
    // sline through the door its cached run takes, so the proof counts the run that gets stored
    if (task === 'gate:test-sline') {
        const run = spawnSync(
            'bash',
            [join(dir, 'script/turbo-go.sh'), 'sline', '-json'],
            { cwd: dir, encoding: 'utf8', env, maxBuffer: 64 * 1024 * 1024 },
        );
        const events = run.stdout
            .split('\n')
            .filter((l) => l.startsWith('{'))
            .map((l) => JSON.parse(l) as { Action: string; Test?: string });
        const count = (action: string) =>
            events.filter((e) => e.Test && e.Action === action).length;
        return {
            failed: count('fail') + (run.status && !count('fail') ? 1 : 0),
            passed: count('pass'),
            skipped: count('skip'),
        };
    }
    // a task with no test counts: its exit alone; tsc prints its errors on stdout
    if (exitOnly.has(task)) {
        const run = spawnSync('bun', ['run', task], {
            cwd: dir,
            env,
            stdio: ['ignore', 'inherit', 'inherit'],
        });
        return { failed: run.status === 0 ? 0 : 1, passed: 1, skipped: 0 };
    }
    const report = join(
        mkdtempSync(join(tmpdir(), 'turbo-proof-report.')),
        'report.json',
    );
    const run = spawnSync('bun', [join(dir, 'script/turbo-vitest.ts'), task], {
        cwd: dir,
        env: { ...env, TURBO_VITEST_REPORT: report },
        stdio: ['ignore', 'ignore', 'inherit'],
    });
    const written = existsSync(report);
    const r = (written ? JSON.parse(readFileSync(report, 'utf8')) : {}) as {
        numFailedTests: number;
        numFailedTestSuites: number;
        numPassedTests: number;
        numPendingTests: number;
        numTodoTests: number;
    };
    rmSync(dirname(report), { force: true, recursive: true });
    // a red exit with matching counts (an unhandled rejection outside any test) is one more failure
    return {
        failed:
            (r.numFailedTests ?? 0) +
            (r.numFailedTestSuites ?? 0) +
            (run.status === 0 && written ? 0 : 1),
        passed: r.numPassedTests ?? 0,
        skipped: (r.numPendingTests ?? 0) + (r.numTodoTests ?? 0),
    };
}
