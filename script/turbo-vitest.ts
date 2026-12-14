// one push task's vitest run, its files read from turbo.json: a cached task runs the test files its inputs list, and
// `gate:test-rest` runs every other file; the run takes an empty HOME and CI=1 itself, so a run by hand stores no green
// this mac's own files made, and it refuses with a version turbo keys on unset (FRM-740)
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const REST = 'gate:test-rest';
const KEYS = [
    'X_TURBO_GO',
    'X_TURBO_BUN',
    'X_TURBO_NODE',
    'X_TURBO_CLAUDE',
] as const;

const task = process.argv[2];
const unset = KEYS.filter((key) => !process.env[key]);
if (unset.length) {
    console.error(
        `turbo-vitest: ${unset.join(', ')} unset; run through \`bun run turbo\`, which keys the cache on them`,
    );
    process.exit(2);
}
const tasks = testFilesByTask();
if (!task || (task !== REST && !tasks.has(task))) {
    console.error(
        `turbo-vitest: name a task: ${[...tasks.keys(), REST].join(', ')}`,
    );
    process.exit(2);
}
const files = task === REST ? [] : (tasks.get(task) ?? []);
const others = task === REST ? [...tasks.values()].flat() : [];
const home = mkdtempSync(join(tmpdir(), 'turbo-vitest-home.'));
const cache = mkdtempSync(join(tmpdir(), 'turbo-vitest-cache.'));
const run = Bun.spawnSync(
    [
        'bun',
        '--bun',
        'x',
        '--no-install',
        'vitest',
        'run',
        '--reporter=dot',
        '--fsModuleCachePath',
        cache,
        ...others.flatMap((f) => ['--exclude', f]),
        ...files,
    ],
    {
        env: { ...process.env, CI: '1', HOME: home },
        stdio: ['inherit', 'inherit', 'inherit'],
    },
);
// go's module cache in the empty home is read-only, and rm needs its dirs writable
Bun.spawnSync(['chmod', '-R', 'u+w', home]);
rmSync(home, { force: true, recursive: true });
rmSync(cache, { force: true, recursive: true });
process.exit(run.exitCode ?? 1);

// every root task of turbo.json whose script runs this file, bar the rest, to the test files its inputs match
function testFilesByTask() {
    const config = JSON.parse(readFileSync('turbo.json', 'utf8')) as {
        tasks: Record<string, { inputs?: string[] }>;
    };
    const { scripts } = JSON.parse(readFileSync('package.json', 'utf8')) as {
        scripts: Record<string, string>;
    };
    const byTask = new Map<string, string[]>();
    for (const [id, spec] of Object.entries(config.tasks)) {
        const name = id.replace(/^\/\/#/, '');
        if (name === REST || !scripts[name]?.includes('script/turbo-vitest.ts'))
            continue;
        const inputs = spec.inputs ?? [];
        const skipped = inputs
            .filter((glob) => glob.startsWith('!'))
            .map((glob) => new Bun.Glob(glob.slice(1)));
        const tests = inputs
            .filter((glob) => !glob.startsWith('!'))
            .flatMap((glob) => [...new Bun.Glob(glob).scanSync({ dot: true })])
            .filter(
                (path) =>
                    /\.test\.tsx?$/.test(path) &&
                    !skipped.some((skip) => skip.match(path)),
            );
        byTask.set(name, [...new Set(tests)].sort());
    }
    return byTask;
}
