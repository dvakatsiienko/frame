import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';

import { testFiles } from './test-files.ts';
import { filesOf, groupsMoved, testTasks } from './turbo-tasks.ts';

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

test('an edit of turbo.json or package.json names the groups it can leave short of a file, or none it can tell', () => {
  const at = (turbo: object | string, manifest: object = {}) => ({
    manifest: JSON.stringify({
      name:    'frame',
      scripts: { 'gate:a': 'bun a', 'gate:b': 'bun b', lint: 'x' },
      ...manifest,
    }),
    turbo:
      typeof turbo === 'string'
        ? turbo
        : JSON.stringify({ globalEnv: [ 'GIT' ], tasks, ...turbo }),
  });
  const tasks = {
    '//#gate:a': { inputs: [ 'a/**', 'x' ] },
    '//#gate:b': { inputs: [ 'b/**' ] },
  };
  const a = { '//#gate:a': { inputs: [ 'a/**' ] } };
  const moved = (after?: ReturnType<typeof at>, before = at({})) =>
    groupsMoved(before, after);
  const none = { groups: [], scripts: [] };

  expect(moved(at({}))).toEqual(none);
  expect(moved(at({ tasks: { ...tasks, ...a } }))).toEqual({
    ...none,
    groups: [ 'gate:a' ],
  });
  expect(
    moved(
      at({
        tasks: {
          '//#gate:a': { inputs: [ 'a/**' ] },
          '//#gate:b': { inputs: [ 'b/**', 'x' ] },
        },
      }),
    ),
    'a file that moves over',
  ).toEqual({ ...none, groups: [ 'gate:a', 'gate:b' ] });
  const scripts = { 'gate:a': 'bun a', 'gate:b': 'bun b', lint: 'x' };
  expect(moved(at({}, { scripts: { ...scripts, lint: 'y' } }))).toEqual({
    ...none,
    scripts: [ 'lint' ],
  });

  for (const [ name, after ] of Object.entries({
    'a broken file':        at('{'),
    'a dependency':         at({}, { dependencies: { a: '1.0.0' } }),
    'a global part':        at({ globalEnv: [ 'GIT', 'JQ' ] }),
    'a group that is gone': at({
      tasks: { '//#gate:a': tasks[ '//#gate:a' ] },
    }),
    "a group's test line": at(
      {},
      { scripts: { ...scripts, 'gate:a': 'bun c' } },
    ),
    'a new group':       at({ tasks: { ...tasks, '//#gate:c': {} } }),
    'no staged version': undefined,
  }))
    expect(moved(after), name).toBeUndefined();
  expect(groupsMoved(undefined, at({})), 'no HEAD').toBeUndefined();
});
