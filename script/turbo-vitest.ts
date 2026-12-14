// one push task's vitest run: a task runs the test files its package.json script names, `gate:test-rest` every other file
// (script/lib/turbo-tasks.ts); the run takes an empty HOME and CI=1 itself, so a run by hand stores no green this mac's own
// files made, and it refuses with a version turbo keys on unset (FRM-740)
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { REST, filesOf, vitestTasks } from './lib/turbo-tasks.ts';

const KEYS = [
    'X_TURBO_GIT',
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
const root = process.cwd();
const tasks = vitestTasks(root);
if (!task || (task !== REST && !tasks.has(task))) {
    console.error(
        `turbo-vitest: name a task: ${[...tasks.keys(), REST].join(', ')}`,
    );
    process.exit(2);
}
// absolute paths: vitest reads a path as a substring filter, and `script/` also ran `_clio/script`
const files =
    task === REST
        ? []
        : filesOf(tasks.get(task) ?? [], root).map((f) => join(root, f));
// no file would hand vitest no filter, the whole suite stored under this task's narrow inputs
if (task !== REST && !files.length) {
    console.error(
        `turbo-vitest: ${task} names no test file; fix its globs in package.json`,
    );
    process.exit(2);
}
const others = task === REST ? filesOf([...tasks.values()].flat(), root) : [];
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
        // the proof's counts (script/turbo-proof.ts); a turbo run's strict env never carries it
        ...(process.env.TURBO_VITEST_REPORT
            ? [
                  '--reporter=json',
                  `--outputFile.json=${process.env.TURBO_VITEST_REPORT}`,
              ]
            : []),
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
