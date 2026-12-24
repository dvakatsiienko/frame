// the proof that a push task's inputs are whole (FRM-740): the task runs in a tree holding nothing but the files turbo
// resolves for it, the real checkout out of reach (a test task's HOME empty too), and must pass with the same counts of tests run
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
  statSync,
  symlinkSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { MAC_ONLY_SUITE } from './lib/piece-suites.ts';
import { testFiles } from './lib/test-files.ts';
import { filesOf, groupsToProve, REST, testTasks } from './lib/turbo-tasks.ts';

type Counts = { failed: number; passed: number; skipped: number };
type Turbo = { tasks: Record<string, { cache?: boolean }> };

const root = process.cwd();
const turbo = JSON.parse(
  readFileSync(join(root, 'turbo.json'), 'utf8'),
) as Turbo;
const { workspaces = [] } = JSON.parse(
  readFileSync(join(root, 'package.json'), 'utf8'),
) as { workspaces?: string[] };
const testing = testTasks(root);
const heldElsewhere = new Set([
  'gate:test-x-go',
  'test:commit',
  // no swift for the mac on GitHub's runner
  ...(process.platform === 'darwin' ? [] : [ MAC_ONLY_SUITE ]),
]);
const exitOnly = new Set([ 'gate:test-hotkey-chord', 'typecheck' ]);
const provable = (task: string) =>
  testing.has(task) ||
  task === REST ||
  task === 'gate:test-sline' ||
  exitOnly.has(task);
const staged = process.argv[ 2 ] === '--staged';
const named = process.argv.slice(staged ? 3 : 2);
const cached = Object.entries(turbo.tasks)
  .filter(([ , spec ]) => spec.cache !== false)
  .map(([ id ]) => id.replace(/^\/\/#/, ''))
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
    `turbo-proof: no proof for ${ unknown.join(', ') }; provable: ${ [ ...testing.keys(), REST, 'gate:test-sline', ...exitOnly ].join(', ') }`,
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
      cwd:      sandbox,
      encoding: 'utf8',
      env:      { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null' },
    },
  );
  if (seeded.status !== 0) {
    console.error(
      `turbo-proof: the sandbox repo for ${ task } did not commit: ${ seeded.stderr }`,
    );
    rmSync(sandbox, { force: true, recursive: true });
    process.exit(2);
  }

  for (const dir of [ '.', ...workspaces ]) {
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
    `${ same ? 'ok ' : 'RED' } ${ task }: alone ${ line(alone) }, whole tree ${ line(whole) }${ same ? '' : ' — a file it reads is missing from its inputs' }`,
  );
}
process.exit(red ? 1 : 0);

// a commit's own proof: the cached tasks a turbo.json or package.json change can leave short of an input, all of them where that can't be
// told; an added test can read a file its task never declared, so the cached tasks whose inputs hold one. an edited test is left to the
// piece's end: proving it would run the suites at every commit again
function stagedTasks() {
  // a failed read proves nothing, so it stops the commit rather than pass it
  const git = (...args: string[]) => {
    const run = spawnSync(
      'git',
      [ 'diff', '--cached', '--name-only', '--no-renames', ...args ],
      { cwd: root, encoding: 'utf8' },
    );
    if (run.status !== 0) {
      console.error(`turbo-proof: the staged list did not read: ${ run.stderr }`);
      process.exit(2);
    }

    return run.stdout.split('\n').filter(Boolean);
  };
  let inputs: Map<string, string[]> | undefined;
  const files = (task: string) =>
    (inputs ??= resolvedInputs(cached)).get(task) ?? [];
  // the rest hashes every tracked file yet runs only the tests no other task names, so only such a test proves it
  const owned = new Set(filesOf([ ...testing.values() ].flat(), root));
  const isConfig = git().some(
    (path) => path === 'turbo.json' || path === 'package.json',
  );
  const moved = isConfig
    ? groupsToProve(configsAt('HEAD'), configsAt(''), {
        cached,
        namesScript: (task, scripts) =>
          // the rest's list is every file, so none can be missing from it
          task !== REST &&
          !exitOnly.has(task) &&
          files(task).some(
            (path) =>
              path !== 'package.json' &&
              !underLink(path) &&
              holds(path, scripts),
          ),
        readsConfig: (task) =>
          (task === REST
            ? testFiles(root).filter((path) => !owned.has(path))
            : filesOf(testing.get(task) ?? [], root)
          ).some((path) => holds(path, [ 'turbo.json' ])),
        testGroups: testing,
      })
    : [];
  if (!moved) return cached;
  const added = git('--diff-filter=A').filter((path) =>
    /(\.test\.(ts|tsx|js)|_test\.go)$/.test(path),
  );

  // the typecheck hashes every tracked file, so an added test is never missing from it
  return cached.filter(
    (task) =>
      moved.includes(task) ||
      (!exitOnly.has(task) &&
        added.some(
          (path) =>
            files(task).includes(path) && (task !== REST || !owned.has(path)),
        )),
  );
}

// a list can name a link to a folder, whose files it names too
function holds(path: string, words: readonly string[]) {
  const file = join(root, path);
  if (!statSync(file, { throwIfNoEntry: false })?.isFile()) return false;
  const text = readFileSync(file, 'utf8');

  return words.some((word) => text.includes(word));
}

function configsAt(sha: string) {
  const [ manifest, config ] = [ 'package.json', 'turbo.json' ].map((path) =>
    spawnSync('git', [ 'show', `${ sha }:${ path }` ], {
      cwd:      root,
      encoding: 'utf8',
    }),
  );

  return manifest?.status === 0 && config?.status === 0
    ? { manifest: manifest.stdout, turbo: config.stdout }
    : undefined;
}

function underLink(file: string) {
  const parts = file.split('/').slice(0, -1);

  return parts.some((_, i) =>
    lstatSync(join(root, ...parts.slice(0, i + 1))).isSymbolicLink(),
  );
}

function line(c: Counts) {
  return `${ c.passed } passed, ${ c.skipped } skipped, ${ c.failed } failed`;
}

// the versions turbo keys on, read through the door every run takes
function turboKeys() {
  const run = spawnSync('bash', [ 'script/turbo.sh', '--keys' ], {
    cwd:      root,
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
    [ 'script/turbo.sh', 'run', ...names, '--dry=json' ],
    {
      cwd:      root,
      encoding: 'utf8',
      env:      {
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
      [ join(dir, 'script/turbo-go.sh'), 'sline', '-json' ],
      { cwd: dir, encoding: 'utf8', env, maxBuffer: 64 * 1024 * 1024 },
    );
    const events = run.stdout
      .split('\n')
      .filter((l) => l.startsWith('{'))
      .map((l) => JSON.parse(l) as { Action: string; Test?: string });
    const count = (action: string) =>
      events.filter((e) => e.Test && e.Action === action).length;

    return {
      failed:  count('fail') + (run.status && !count('fail') ? 1 : 0),
      passed:  count('pass'),
      skipped: count('skip'),
    };
  }
  // a task with no test counts: its exit alone; tsc prints its errors on stdout
  if (exitOnly.has(task)) {
    const run = spawnSync('bun', [ 'run', task ], {
      cwd:   dir,
      env,
      stdio: [ 'ignore', 'inherit', 'inherit' ],
    });

    return { failed: run.status === 0 ? 0 : 1, passed: 1, skipped: 0 };
  }
  const report = join(
    mkdtempSync(join(tmpdir(), 'turbo-proof-report.')),
    'report.xml',
  );
  const run = spawnSync('bun', [ join(dir, 'script/turbo-test.ts'), task ], {
    cwd:   dir,
    env:   { ...env, TURBO_TEST_REPORT: report },
    stdio: [ 'ignore', 'ignore', 'inherit' ],
  });
  const written = existsSync(report);
  // the whole run's own row: `<testsuites … tests="6" … failures="2" skipped="2" …>`, a todo among the skipped
  const head = written
    ? (readFileSync(report, 'utf8').match(/<testsuites [^>]*>/)?.[ 0 ] ?? '')
    : '';
  const count = (name: string) =>
    Number(head.match(new RegExp(` ${ name }="(\\d+)"`))?.[ 1 ] ?? 0);
  rmSync(dirname(report), { force: true, recursive: true });

  // a red exit with no failed row is one more failure
  return {
    failed:  count('failures') + (run.status === 0 && head ? 0 : 1),
    passed:  count('tests') - count('failures') - count('skipped'),
    skipped: count('skipped'),
  };
}
