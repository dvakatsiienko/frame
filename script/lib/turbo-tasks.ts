// frame's test push tasks, one reader for the runner and its ownership test: a task is a package.json script running
// script/turbo-test.ts, its test files the globs after its name; `gate:test-rest` runs every file no other task holds (FRM-740)
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const REST = 'gate:test-rest';
const RUNNER = 'bun script/turbo-test.ts ';

// each test task but the rest, to the globs its script names
export function testTasks(root: string) {
  const { scripts } = JSON.parse(
    readFileSync(join(root, 'package.json'), 'utf8'),
  ) as {
    scripts: Record<string, string>;
  };
  const tasks = new Map<string, string[]>();

  for (const [ name, line ] of Object.entries(scripts)) {
    if (!line.startsWith(RUNNER) || name === REST) continue;
    const [ , ...globs ] = line.slice(RUNNER.length).split(' ');
    tasks.set(
      name,
      globs.map((glob) => glob.replace(/^'|'$/g, '')),
    );
  }

  return tasks;
}

// the tracked-or-not files under root a task's globs match, node_modules and worktrees aside
export function filesOf(globs: readonly string[], root: string) {
  const files = globs.flatMap((glob) => [
    ...new Bun.Glob(glob).scanSync({ cwd: root, dot: true }),
  ]);

  return [ ...new Set(files) ]
    .filter((path) => !/(^|\/)node_modules\/|^\.claude\/worktrees\//.test(path))
    .sort();
}
