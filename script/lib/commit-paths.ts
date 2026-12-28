// what commits changed, one reader for the finished piece and the push (FRM-780)
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

import type { turboAt } from './piece-suites.ts';
import { isReadByTests, modsReached } from './piece-suites.ts';

// both ends of a rename, so a moved file still reaches what read its old path; a merge's side paths count too
export function pathsByCommit(shas: readonly string[]) {
  const paths = new Map<string, string[]>(shas.map((sha) => [ sha, []]));
  if (!shas.length) return paths;
  const { status, stderr, stdout } = spawnSync(
    'git',
    [
      '-c',
      'core.quotePath=false',
      'log',
      '--no-walk=unsorted',
      '--stdin',
      '-m',
      '--root',
      '--no-renames',
      '--name-only',
      '--format=%x00%H',
    ],
    {
      encoding:  'utf8',
      input:     `${ shas.join('\n') }\n`,
      maxBuffer: 64 * 1024 * 1024,
    },
  );
  if (status !== 0) throw new Error(`git log: ${ stderr.trim() }`);

  for (const block of stdout.split('\0')) {
    const [ sha = '', ...changed ] = block.split('\n').filter(Boolean);
    paths.get(sha)?.push(...changed);
  }

  return paths;
}

// prose, the pocket and memory leaves reach no suite, since the commit ran the tests that read memory; bar what a suite reads as data,
// the rules and the skills with it
export function withoutProse(
  root: string,
  turbo: ReturnType<typeof turboAt>,
  paths: readonly string[],
) {
  const { status, stdout } = spawnSync(
    'bash',
    [
      '-c',
      '. "$0"; while IFS= read -r path; do is_memory_path "$path" || printf "%s\\n" "$path"; done',
      join(root, 'script/lib/memory-only.sh'),
    ],
    {
      encoding:  'utf8',
      input:     paths.map((path) => `${ path }\n`).join(''),
      maxBuffer: 64 * 1024 * 1024,
    },
  );
  if (status !== 0) return [ ...paths ];

  const code = new Set(
    stdout.split('\n').filter((path) => path && !path.endsWith('.md')),
  );

  return paths.filter((path) => code.has(path) || isReadByTests(turbo, path));
}

// the cc mods the paths touch that the commit still holds
export function modsAt(sha: string, paths: readonly string[]) {
  return modsReached(paths).filter(
    (mod) =>
      spawnSync('git', [
        'cat-file',
        '-e',
        `${ sha }:home/.claude/plugin-x/mods/${ mod }/.claude-plugin`,
      ]).status === 0,
  );
}
