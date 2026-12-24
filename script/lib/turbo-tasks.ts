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

// which tasks an edit of turbo.json and package.json can leave short of an input: those whose own entry changed, and the plain scripts
// it changed, which a test may run. undefined where it can't be told, so the caller proves every task
export function groupsMoved(
  before: Configs | undefined,
  after: Configs | undefined,
) {
  if (!before || !after) return undefined;
  let sides: Parsed[];
  try {
    sides = [ before, after ].map(({ manifest, turbo }) => {
      const { tasks, ...global } = JSON.parse(turbo);
      const { scripts, ...rest } = JSON.parse(manifest);

      return { rest: { global, rest }, scripts, tasks };
    });
  } catch {
    return undefined;
  }
  const [ was, now ] = sides as [Parsed, Parsed];
  const changed = (key: 'scripts' | 'tasks') =>
    [ ...new Set([ ...Object.keys(was[ key ]), ...Object.keys(now[ key ]) ]) ].filter(
      (name) => !Bun.deepEquals(was[ key ][ name ], now[ key ][ name ], true),
    );
  const groups = changed('tasks');
  const scripts = changed('scripts');
  const isGroup = (name: string) =>
    `//#${ name }` in was.tasks || `//#${ name }` in now.tasks;
  if (
    !Bun.deepEquals(was.rest, now.rest, true) ||
    groups.some((id) => !(id in was.tasks && id in now.tasks)) ||
    scripts.some(isGroup)
  )
    return undefined;

  return { groups: groups.map((id) => id.replace(/^\/\/#/, '')), scripts };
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

type Configs = { manifest: string; turbo: string };
type Parsed = {
  rest:    object;
  scripts: Record<string, string>;
  tasks:   Record<string, object>;
};
