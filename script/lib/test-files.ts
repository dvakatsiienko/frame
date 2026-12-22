// every test file of ours that runs on bun, by git's own list: ignored scratch, worktrees and links never appear in it
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';

const NAME = /\.(?:test|spec)\.[cm]?[jt]sx?$/;
const OTHERS = [
  // cc mods import the engine's own `claude-code/testing`: `bun run mods:test` runs them. the scripts beside them stay here
  /(?:^|\/)plugin-x\/mods\/[^/]+\//,
  // a package of its own, with its own runner: `pnpm -C _clio/blueprints/excalidraw test`
  /^_clio\/blueprints\/excalidraw\//,
];

const CODE = /\.[cm]?[jt]sx?$/;
const transpilers = {
  js:  new Bun.Transpiler({ loader: 'jsx' }),
  ts:  new Bun.Transpiler({ loader: 'ts' }),
  tsx: new Bun.Transpiler({ loader: 'tsx' }),
};

const PLAIN = [
  '-c',
  'filter.git-crypt.clean=cat',
  '-c',
  'filter.git-crypt.required=false',
];

// herdr-mods:land copies a mod's `shared` files beside it, so its `./tab-loop.js` resolves there; a test reads the
// tree before land, where the file sits only in `_shared` (herdr/docs/adr/0002)
export function herdrShared(root: string, importer: string, path: string) {
  const mods = join(root, 'home/.config/herdr-app/mods');
  if (!importer.startsWith(mods) || !path.startsWith('./')) return undefined;
  if (existsSync(join(dirname(importer), path))) return undefined;
  const shared = join(mods, '_shared', path.slice(2));

  return existsSync(shared) ? shared : undefined;
}

// null in the list: an import that leads nowhere, or a file that does not parse
function importsOf(root: string, path: string): (string | null)[] {
  let found: { path: string }[];
  try {
    const loader = path.endsWith('.tsx')
      ? 'tsx'
      : /\.[cm]?ts$/.test(path)
        ? 'ts'
        : 'js';
    found = transpilers[ loader ].scanImports(
      // the scanner throws on a shebang
      readFileSync(path, 'utf8').replace(/^#!.*/, ''),
    );
  } catch {
    return [ null ];
  }

  return found.flatMap(({ path: name }) => {
    const shared = herdrShared(root, path, name);
    if (shared) return [ shared ];
    try {
      const at = Bun.resolveSync(name, dirname(path));

      return at.startsWith(root + sep) && !at.includes('/node_modules/')
        ? [ at ]
        : [];
    } catch {
      return name.startsWith('.') ? [ null ] : [];
    }
  });
}

// what differs from HEAD, new files too, and the tests whose imports reach it. bun's own `--changed` never asks a plugin, so a
// change in herdr's `_shared` missed the tests of every mod that imports it
export function changedTests(from: string, files: readonly string[]) {
  // a resolved import comes back by its real path
  const root = realpathSync(from);
  const git = (...args: string[]) => {
    const got = spawnSync('git', [ ...args, '-z' ], {
      cwd:       root,
      encoding:  'utf8',
      maxBuffer: 1 << 28,
    });
    if (got.status !== 0)
      throw new Error(`git ${ args.join(' ') }: ${ got.stderr.trim() }`);

    return got.stdout.split('\0').filter(Boolean);
  };
  const changed = new Set(
    [
      // the commit's copy holds no git-crypt key; unread, an encrypted file at most counts as changed
      ...git(...PLAIN, 'diff', '--name-only', 'HEAD'),
      ...git('ls-files', '--others', '--exclude-standard'),
    ].map((path) => join(root, path)),
  );
  const importers = new Map<string, string[]>();
  const stranded: string[] = [];
  const sources = new Set(files.map((file) => join(root, file)));

  for (const path of sources)
    if (CODE.test(path))
      for (const at of importsOf(root, path)) {
        // what it asked for was moved, deleted or broken: its tests must say so
        if (at === null) {
          stranded.push(path);
          continue;
        }
        const known = importers.get(at);
        if (known) known.push(path);
        else {
          importers.set(at, [ path ]);
          sources.add(at);
        }
      }
  const reached = new Set([ ...changed, ...stranded ]);

  for (const path of reached)
    for (const importer of importers.get(path) ?? []) reached.add(importer);

  return {
    changed: changed.size,
    tests:   files.filter((file) => reached.has(join(root, file))),
  };
}

export function testFiles(root: string) {
  const listed = spawnSync(
    'git',
    [ 'ls-files', '-co', '--exclude-standard', '--deduplicate', '-z' ],
    { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 },
  );
  if (listed.status !== 0)
    throw new Error(`git ls-files: ${ listed.stderr.trim() }`);
  const deleted = new Set(
    spawnSync('git', [ 'ls-files', '-d', '-z' ], {
      cwd:      root,
      encoding: 'utf8',
    }).stdout.split('\0'),
  );

  return listed.stdout
    .split('\0')
    .filter(
      (path) =>
        NAME.test(path) &&
        !deleted.has(path) &&
        !OTHERS.some((other) => other.test(path)),
    )
    .sort();
}
