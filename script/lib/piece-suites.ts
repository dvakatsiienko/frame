// which push tasks a set of changed paths reaches, read off turbo.json: the inputs that decide a replay decide the run too, so there
// is no second list (FRM-780)
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const MODS = 'home/.claude/plugin-x/mods/';

export function suitesReached(root: string, paths: readonly string[]) {
  const { globalDependencies = [], tasks } = JSON.parse(
    readFileSync(join(root, 'turbo.json'), 'utf8'),
  ) as {
    globalDependencies?: string[];
    tasks:               Record<string, { inputs?: string[] }>;
  };
  const isGlobal = paths.some((path) => matches(globalDependencies, path));

  return Object.entries(tasks)
    .map(([ id, { inputs }]) => ({ inputs, task: id.replace(/^\/\/#/, '') }))
    .filter(
      ({ inputs, task }) =>
        task.startsWith('gate:') &&
        paths.length > 0 &&
        // a task that names no inputs reads every tracked file
        (isGlobal || !inputs || paths.some((path) => matches(inputs, path))),
    )
    .map(({ task }) => task)
    .sort();
}

// the cc mods the paths touch; their own runner sits outside turbo, and no mods test reads an .md
export function modsReached(paths: readonly string[]) {
  const mods = paths
    .filter((path) => path.startsWith(MODS) && !path.endsWith('.md'))
    .map((path) => path.slice(MODS.length).split('/'))
    .flatMap(([ mod = '', file ]) => (file ? [ mod ] : []));

  return [ ...new Set(mods) ].sort();
}

function matches(globs: readonly string[], path: string) {
  const hits = (glob: string) => new Bun.Glob(glob).match(path);

  return (
    globs.some((glob) => !glob.startsWith('!') && hits(glob)) &&
    !globs.some((glob) => glob.startsWith('!') && hits(glob.slice(1)))
  );
}
