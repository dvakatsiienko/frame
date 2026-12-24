// 🔒 a path as a hold names it: the real path in its own case, its working tree, whether git calls it clean; and
// this session's claude process

import type { EngineInterface } from 'claude-code';

export const errorText = (err: unknown) =>
  err instanceof Error ? err.message : String(err);

// this session's claude process, so a rival can tell a dead holder from a live one
export let proc: Proc | undefined;
// a read that throws leaves the process unknown, and the caller says so
export async function readProc($: EngineInterface) {
  proc = await procOf($);

  return proc;
}

export type Proc = { pid: number; start: string };

export const short = (sid: string) => sid.slice(0, 8);

export const dirname = (file: string) =>
  file.slice(0, file.lastIndexOf('/')) || '/';

// the key is lowercased on every platform: APFS is case-insensitive and the mod cannot ask which os it runs on
export async function realPath($: EngineInterface, file: string) {
  const resolve = (p: string) =>
    $.fs.stat(p, { resolve: true }).then(
      (s) => s.realPath,
      () => undefined,
    );
  const direct = await resolve(file);
  if (direct) return { file: direct, key: direct.toLowerCase() };
  // a new file has no real path yet; its nearest existing folder does
  let dir = dirname(file);
  let real = await resolve(dir);

  while (!real && dir !== '/') {
    dir = dirname(dir);
    real = await resolve(dir);
  }
  const full = `${ real ?? dir }${ file.slice(dir.length) }`;

  return { file: full, key: full.toLowerCase() };
}

// twin proc-of — a copy lives in x-mod-stash; the twins lint keeps them equal
async function procOf($: EngineInterface): Promise<Proc | undefined> {
  const r = await $.process.run([
    'sh',
    '-c',
    'echo $PPID; ps -o lstart= -p $PPID',
  ]);
  const [ pid, start ] = r.stdout.split('\n').map((s) => s.trim());

  return r.exitCode === 0 && pid && start
    ? { pid: Number(pid), start }
    : undefined;
}
// twin end

// the working tree a path sits in, lowercased; '' outside git
export async function topOf($: EngineInterface, cwd: string) {
  const r = await $.process
    .run([ 'git', 'rev-parse', '--show-toplevel' ], { cwd })
    .catch(() => null);

  return r?.exitCode === 0 ? r.stdout.trim().toLowerCase() : '';
}

export async function isClean($: EngineInterface, file: string) {
  const r = await $.process
    // a name with brackets is a glob to git, and would read a peer's file
    .run([ 'git', 'status', '--porcelain', '--', `:(literal)${ file }` ], {
      cwd: dirname(file),
    })
    .catch(() => null);
  // git runs in the file's folder: a run that never started means the folder is gone, and the file with it, or git failed
  if (!r) return !(await $.fs.exists(dirname(file)).catch(() => true));
  if (r.exitCode === 0) return r.stdout.trim() === '';
  // outside a repo nothing can be committed, so nothing is held
  if (/not a git repository/i.test(r.stderr)) return true;
  $.ui.log(`x-mod-holds: git status failed on ${ file }, hold kept`);

  return false;
}

// twin serial — a copy lives in x-mod-stash; the twins lint keeps them equal
// one job at a time over a read-change-write that spans awaits: each waits for the one before, and a throw never stops
// the queue
export function serial() {
  let tail: Promise<unknown> = Promise.resolve();
  const locked = <T>(job: () => Promise<T>) => {
    const run = tail.then(job);
    tail = run.catch(() => undefined);

    return run;
  };
  const reset = () => {
    tail = Promise.resolve();
  };

  return Object.assign(locked, { reset });
}
// twin end
