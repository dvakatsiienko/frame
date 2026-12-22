// every test file of ours that runs on bun, by git's own list: ignored scratch, worktrees and links never appear in it
import { spawnSync } from 'node:child_process';

const NAME = /\.(?:test|spec)\.[cm]?[jt]sx?$/;
const OTHERS = [
  // cc mods import the engine's own `claude-code/testing`: `bun run mods:test` runs them. the scripts beside them stay here
  /(?:^|\/)plugin-x\/mods\/[^/]+\//,
  // a package of its own, with its own runner: `pnpm -C _clio/blueprints/excalidraw test`
  /^_clio\/blueprints\/excalidraw\//,
];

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
