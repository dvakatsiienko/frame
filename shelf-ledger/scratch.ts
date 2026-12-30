// scratch.ts — why a thread's temp folder stays, for clean.ts: a live thread uses it, or a repo in it holds work saved
// nowhere else. and the program and file reads the two share
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join, relative } from 'node:path';

import { onDisk } from './check.ts';

// a thread's temp folder as its transcript names it
const SCRATCH = /claude-501\/s\/(\d+)/g;
// the repos a temp folder's commits may live on in
const REAL_REPOS = [ '~/frame', '~/projects/bytes' ];
const BUNDLE = /\.bundle(\.\w+)?$/i;

// one locale for every program: lsof writes a name it can't spell in the caller's as escapes
export const run = (
  cmd: string,
  args: string[],
  from: { cwd?: string; input?: string } = {},
) =>
  spawnSync(cmd, args, {
    ...from,
    encoding:  'utf8',
    env:       { ...process.env, LC_ALL: 'C.UTF-8' },
    maxBuffer: 1 << 28,
  });

export const filesIn = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? filesIn(join(dir, e.name)) : [ join(dir, e.name) ],
  );

export const textOf = (path: string) => readFileSync(path, 'utf8');

// the commits and tags no ref of a real repo reaches: an object that is merely there, in a store a worktree shares, is not saved
function unsavedIn(shas: readonly string[]) {
  let left = [ ...shas ];

  for (const real of REAL_REPOS) {
    if (!left.length) break;
    const from = { input: `${ left.join('\n') }\n` };
    const git = (...args: string[]) =>
      run('git', [ '-C', onDisk(real), ...args ], from);
    const found = git('cat-file', '--batch-check');
    // --glob, not --all: that one counts each worktree's own HEAD too
    const unreached = git(
      'rev-list',
      '--stdin',
      '--ignore-missing',
      '--not',
      '--glob=*',
    );
    if (found.status !== 0 || unreached.status !== 0) continue;
    const missing = new Set(
      found.stdout
        .split('\n')
        .filter((line) => line.endsWith(' missing'))
        .map((line) => line.split(' ')[ 0 ]),
    );
    const loose = new Set(unreached.stdout.split('\n'));
    left = left.filter((sha) => missing.has(sha) || loose.has(sha));
  }

  return left;
}

// a temp folder's own check, in place of unsavedWhy: each repo in it is clean and its commits are in a real repo
export function repoWhy(dir: string): string | null {
  const entries = readdirSync(dir, { recursive: true, withFileTypes: true });
  const at = (name: string) =>
    new Set(entries.filter((e) => e.name === name).map((e) => e.parentPath));
  const bundle = entries.find((e) => BUNDLE.test(e.name));
  if (bundle) return `${ bundle.name } may hold work saved nowhere else`;
  const objects = at('objects');
  const bare = [ ...at('HEAD') ].filter(
    (path) => objects.has(path) && basename(path) !== '.git',
  );

  for (const repo of [ ...at('.git'), ...bare ]) {
    const isBare = bare.includes(repo);
    const name = relative(dir, repo) || basename(dir);
    // no optional lock: a status that rewrites the index would make the folder new again
    const git = (...args: string[]) =>
      run('git', [
        '--no-optional-locks',
        '-c',
        'core.fsmonitor=false',
        `--git-dir=${ isBare ? repo : join(repo, '.git') }`,
        ...(isBare ? [] : [ `--work-tree=${ repo }` ]),
        ...args,
      ]);
    const head = git('rev-parse', '--verify', 'HEAD');
    // an annotated tag gives its own id and its commit's
    const refs = git('for-each-ref', '--format=%(objectname)%0a%(*objectname)');
    // a linked worktree's `.git` is a file, and its --all is the main repo's logs too
    const isLinked = !isBare && lstatSync(join(repo, '.git')).isFile();
    // the older stashes, and what a reset or an amend left behind
    const log = git('reflog', isLinked ? 'HEAD' : '--all', '--format=%H');
    const status = isBare
      ? null
      : git('status', '--porcelain', '--untracked-files=normal');
    const shas = [
      ...new Set(
        `${ head.stdout }${ refs.stdout }${ log.stdout }`.split('\n').filter(Boolean),
      ),
    ];
    // no HEAD is fine only in a repo nothing was ever committed to
    if (
      refs.status !== 0 ||
      log.status !== 0 ||
      (status?.status ?? 0) !== 0 ||
      (head.status !== 0 && shas.length)
    )
      return `git can’t read the repo ${ name }`;
    if (status?.stdout) return `${ name } has uncommitted changes`;
    if (unsavedIn(shas).length)
      return `${ name } holds a commit neither ${ REAL_REPOS.join(' nor ') } has`;
  }

  return null;
}

// what of one transcript line is a use of a temp folder: the thread's own, as its environment record says, and what a
// tool call was given. a result or talk of one is none; a line that can't be parsed counts whole
function usedIn(line: string) {
  if (!line.includes('claude-501/s/')) return '';
  try {
    const { attachment, message, type } = JSON.parse(line) as Line;
    const content = type === 'assistant' ? message?.content : undefined;
    const given = (Array.isArray(content) ? content : [])
      .filter((part) => part.type === 'tool_use')
      .map((part) => part.input);

    return JSON.stringify([
      attachment?.snapshot?.scratchpadDirectory,
      ...given,
    ]);
  } catch {
    return line;
  }
}

// why a live thread keeps a temp folder: its transcript uses it. a thread whose transcript is not there keeps them all
export function threadUse(threads: readonly Thread[]) {
  // an empty list is more likely a lost one: nothing can be ruled out by it
  if (!threads.length) return () => 'no live thread is listed';
  try {
    const projects = onDisk('~/.claude/projects');
    const dirs = readdirSync(projects);
    const named = new Map<string, string>();

    for (const t of threads) {
      const files = dirs
        .map((dir) => join(projects, dir, `${ t.sessionId }.jsonl`))
        .filter((file) => existsSync(file));
      if (!files.length) throw new Error(`${ t.name } has none`);
      const helpers = dirs
        .map((dir) => join(projects, dir, t.sessionId, 'subagents'))
        .filter((dir) => existsSync(dir))
        .flatMap(filesIn)
        .filter((file) => file.endsWith('.jsonl'));

      for (const file of [ ...files, ...helpers ])
        for (const line of textOf(file).split('\n'))
          for (const [ , folder = '' ] of usedIn(line).matchAll(SCRATCH))
            named.set(folder, t.name);
    }

    return (folder: string) => {
      const by = named.get(folder);

      return by ? `${ by } is live and uses it` : null;
    };
  } catch (error) {
    const why = (error as Error).message.split('\n')[ 0 ];

    return () => `a live thread’s transcript can’t be read: ${ why }`;
  }
}

/* Types */

export type Thread = {
  sessionId: string;
  name:      string;
  cwd:       string;
  lane?:     string;
  ticket?:   string;
};
type Line = {
  type?:       string;
  attachment?: { snapshot?: { scratchpadDirectory?: string } };
  message?:    { content?: string | { type: string; input?: unknown }[] };
};
