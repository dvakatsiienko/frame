// which push tasks a set of changed paths reaches, read off turbo.json: the inputs that decide a replay decide the run too, so there
// is no second list (FRM-780)
import { spawnSync } from 'node:child_process';

// swift on dima's mac: no GitHub job runs it, so only a piece proves what reaches it
export const MAC_ONLY_SUITE = 'gate:test-hotkey-chord';
const MODS = 'home/.claude/plugin-x/mods/';
// the .md a test reads through a glob, a folder walk or no input at all: instruction files, the rules, the skills, a fixture.
// a memory leaf's heading and a doc a recipe points at go red on GitHub alone
const READ_PROSE =
  /(^|\/)(AGENTS|CLAUDE)\.md$|^(_crow|herdr\/design|recipes|home\/\.claude\/(output-styles|rules|rules-lazy))\/|x-mod-stash\/GLOSSARY\.md$|(^|\/)plugin-(x|clio)\/skills\/|\/(testdata|fixtures)\//;

type Turbo = {
  globalDependencies?: string[];
  tasks:               Record<string, { inputs?: string[] }>;
};

// of the commit under test, never of the live tree, where a peer may be half through an edit
export function turboAt(sha: string) {
  const { status, stderr, stdout } = spawnSync(
    'git',
    [ 'show', `${ sha }:turbo.json` ],
    { encoding: 'utf8' },
  );
  if (status !== 0) throw new Error(`git show turbo.json: ${ stderr.trim() }`);

  return JSON.parse(stdout) as Turbo;
}

export function suitesReached(
  { globalDependencies = [], tasks }: Turbo,
  paths: readonly string[],
) {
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

// prose a test reads as data, or a file some task names by its whole path. any other .md reaches no suite
export function isReadByTests({ tasks }: Turbo, path: string) {
  return (
    READ_PROSE.test(path) ||
    Object.values(tasks).some(({ inputs = [] }) => inputs.includes(path))
  );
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
