import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';

import { testFiles } from './test-files.ts';
import { filesOf, groupsToProve, testTasks } from './turbo-tasks.ts';

const root = join(import.meta.dirname, '../..');
const turbo = JSON.parse(readFileSync(join(root, 'turbo.json'), 'utf8')) as {
  tasks: Record<string, { inputs?: string[] }>;
};
const inputsOf = (task: string) => turbo.tasks[ `//#${ task }` ]?.inputs ?? [];
const matches = (globs: readonly string[], path: string) =>
  globs.some(
    (glob) => !glob.startsWith('!') && new Bun.Glob(glob).match(path),
  ) &&
  !globs.some(
    (glob) => glob.startsWith('!') && new Bun.Glob(glob.slice(1)).match(path),
  );

test('every test file runs in one push task at most, and each file a task names is one the runner finds', () => {
  const found = new Set(testFiles(root));
  const owners = new Map<string, string[]>();

  for (const [ task, globs ] of testTasks(root))
    for (const file of filesOf(globs, root))
      owners.set(file, [ ...(owners.get(file) ?? []), task ]);
  const twice = [ ...owners ]
    .filter(([ , tasks ]) => tasks.length > 1)
    .map(([ file, tasks ]) => `${ file }: ${ tasks.join(', ') }`);
  expect(owners.size).toBeGreaterThan(0);
  const unrun = [ ...owners.keys() ].filter((file) => !found.has(file));
  expect({ twice, unrun }).toEqual({ twice: [], unrun: [] });
});

test("a task's test files are all among its turbo inputs, so no edit to one replays a stale green", () => {
  const outside = [ ...testTasks(root) ].flatMap(([ task, globs ]) =>
    filesOf(globs, root)
      .filter((file) => !matches(inputsOf(task), file))
      .map((file) => `${ task }: ${ file }`),
  );
  expect(outside).toEqual([]);
});

test('the go task reads every line of the go reads list and all of script/lib', () => {
  const reads = readFileSync(join(root, 'script/lib/x-go-reads.txt'), 'utf8')
    .split('\n')
    .filter((line) => line && !line.startsWith('#'));
  const inputs = inputsOf('gate:test-x-go');
  const missing = [ ...reads, 'script/lib/' ].filter((line) =>
    line.endsWith('/') ? !inputs.includes(`${ line }**`) : !matches(inputs, line),
  );
  expect(missing).toEqual([]);
});

test('an edit of turbo.json or package.json proves the groups it can leave short of a file, or all it can not tell', () => {
  const inputs = (...globs: string[]) => ({ inputs: globs });
  const tasks = {
    '//#gate:a':    inputs('a/**', 'x'),
    '//#gate:b':    inputs('b/**'),
    '//#gate:go':   inputs('go/**'),
    '//#gate:rest': {},
    '//#types':     inputs('**'),
  };
  const scripts = {
    all:         'bun run lint',
    'gate:a':    'bun a',
    'gate:b':    'bun b',
    lint:        'x',
    types:       'bun run types:mod',
    'types:mod': 'tsc',
  };
  const at = (turbo: object, manifest: object = {}) => ({
    manifest: JSON.stringify({ name: 'frame', scripts, ...manifest }),
    turbo:    JSON.stringify({ globalEnv: [ 'GIT' ], tasks, ...turbo }),
  });
  const proven = (
    after: ReturnType<typeof at> | undefined,
    before: ReturnType<typeof at> | undefined = at({}),
  ) =>
    groupsToProve(before, after, {
      cached:      [ 'gate:a', 'gate:b', 'gate:rest', 'types' ],
      // b's files run `all` alone
      namesScript: (task, names) => task === 'gate:b' && names.includes('all'),
      readsConfig: (task) => task === 'gate:rest',
      testGroups:  new Set([ 'gate:a', 'gate:b' ]),
    });
  const entry = (more: object) => at({ tasks: { ...tasks, ...more } });
  const lines = (more: object) => at({}, { scripts: { ...scripts, ...more } });

  for (const [ name, after, want ] of [
    [ 'no change', at({}), []],
    [ "one group's list", entry({ '//#gate:a': inputs('a/**') }), [ 'gate:a' ]],
    [
      'a file that moves over',
      entry({ '//#gate:a': inputs('a/**'), '//#gate:b': inputs('b/**', 'x') }),
      [ 'gate:a', 'gate:b' ],
    ],
    [
      'a list only a test holds',
      entry({ '//#gate:go': inputs('go/*') }),
      [ 'gate:rest' ],
    ],
    [
      'the typecheck’s list',
      entry({ '//#types': inputs('*') }),
      [ 'gate:rest', 'types' ],
    ],
    [ 'a script run two steps away', lines({ lint: 'y' }), [ 'gate:b' ]],
    [ 'a script a task runs', lines({ 'types:mod': 'tsc -b' }), [ 'types' ]],
    [
      'a script renamed under a task',
      at(
        {},
        { scripts: { ...scripts, 'types:mod': undefined, 'types:m': 'tsc' } },
      ),
      [ 'types' ],
    ],
    [ 'a dependency', at({}, { dependencies: { a: '1.0.0' } }) ],
    [ 'a global part', at({ globalEnv: [ 'GIT', 'JQ' ] }) ],
    [ 'a new group', entry({ '//#gate:c': {} }) ],
    [ 'a group that is gone', entry({ '//#gate:a': undefined }) ],
    [ "a group's test line", lines({ 'gate:a': 'bun c' }) ],
    [ 'a broken file', { ...at({}), turbo: '{' }],
    [ 'no staged version', undefined ],
  ] as const)
    expect(proven(after), name).toEqual(want as string[] | undefined);
  expect(
    groupsToProve(undefined, at({}), {} as never),
    'no HEAD',
  ).toBeUndefined();
});
