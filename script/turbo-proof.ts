// the proof that a push task's inputs are whole (FRM-740): the task runs in a tree holding nothing but the files turbo
// resolves for it, with an empty HOME and the real checkout out of reach, and must pass with the same counts of tests run
// and skipped as in the whole tree; a task left out of the proof stays `cache: false`. no names: every cached task.
// x's go suite is held instead by the go reads list (script/lib/turbo-tasks.test.ts): its vm run needs the repo's git
import { spawnSync } from 'node:child_process';
import {
    cpSync,
    existsSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    symlinkSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { vitestTasks } from './lib/turbo-tasks.ts';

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
const provable = (task: string) =>
    vitest.has(task) || task === 'gate:test-sline';
const named = process.argv.slice(2);
const tasks = named.length
    ? named
    : Object.entries(turbo.tasks)
          .filter(([, spec]) => spec.cache !== false)
          .map(([id]) => id.replace(/^\/\/#/, ''))
          .filter(provable);
const unknown = tasks.filter((task) => !provable(task));
if (unknown.length) {
    console.error(
        `turbo-proof: no proof for ${unknown.join(', ')}; provable: ${[...vitest.keys(), 'gate:test-sline'].join(', ')}`,
    );
    process.exit(2);
}

const keys = turboKeys();
const inputs = resolvedInputs(tasks);
let red = 0;
for (const task of tasks) {
    const sandbox = mkdtempSync(join(tmpdir(), 'turbo-proof.'));
    for (const file of inputs.get(task) ?? []) {
        mkdirSync(join(sandbox, dirname(file)), { recursive: true });
        cpSync(join(root, file), join(sandbox, file));
    }
    // a repo of its own: the gate tools' tests run git on the tree they sit in, never the real checkout
    spawnSync(
        'sh',
        [
            '-c',
            'git init -q && git add -A && git -c user.name=proof -c user.email=proof@frame commit -qm proof',
        ],
        { cwd: sandbox },
    );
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
    if (task === 'gate:test-sline') {
        const home = mkdtempSync(join(tmpdir(), 'turbo-proof-home.'));
        const run = spawnSync('go', ['test', '-count=1', '-json', './...'], {
            cwd: join(dir, 'home/.claude/sline'),
            encoding: 'utf8',
            env: { ...env, HOME: home },
            maxBuffer: 64 * 1024 * 1024,
        });
        // go's module cache in the empty home is read-only, and rm needs its dirs writable
        spawnSync('chmod', ['-R', 'u+w', home]);
        rmSync(home, { force: true, recursive: true });
        const events = run.stdout
            .split('\n')
            .filter(Boolean)
            .map((l) => JSON.parse(l) as { Action: string; Test?: string });
        const count = (action: string) =>
            events.filter((e) => e.Test && e.Action === action).length;
        return {
            failed: count('fail') + (run.status && !count('fail') ? 1 : 0),
            passed: count('pass'),
            skipped: count('skip'),
        };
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
