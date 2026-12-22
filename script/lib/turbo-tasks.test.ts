import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';

import { testFiles } from './test-files.ts';
import { filesOf, testTasks } from './turbo-tasks.ts';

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
