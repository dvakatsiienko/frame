import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// the commit hook runs the suite with GIT_DIR, GIT_INDEX_FILE and friends set for frame: a git a test spawns with them
// works on frame, not its fixture — one `git init` set core.bare=true in frame and git refused every command for ~3 min (2026-10-08)
export function gitEnv(): NodeJS.ProcessEnv {
  return {
    ...Object.fromEntries(
      Object.entries(process.env).filter(([ key ]) => !key.startsWith('GIT_')),
    ),
    GIT_AUTHOR_EMAIL:    'fixture@example.com',
    GIT_AUTHOR_NAME:     'fixture',
    GIT_COMMITTER_EMAIL: 'fixture@example.com',
    GIT_COMMITTER_NAME:  'fixture',
    GIT_CONFIG_GLOBAL:   '/dev/null',
  };
}

const CALL = /\b(spawnSync|spawn|execFileSync|execFile|execSync|exec)\(/g;
const IMPORTS_GIT_ENV =
  /import\s*\{[^}]*\bgitEnv\b[^}]*\}\s*from\s*['"][^'"]*\/git-fixture\.ts['"]/;

// a call's argument text up to its closing paren; a paren inside a string never closes it
function argsFrom(source: string, open: number) {
  let depth = 1;
  let quote = '';

  for (let i = open; i < source.length; i++) {
    const ch = source[ i ];
    if (quote) {
      if (ch === '\\') i++;
      else if (ch === quote) quote = '';
    } else if (ch === "'" || ch === '"' || ch === '`') quote = ch;
    else if (ch === '(') depth++;
    else if (ch === ')' && --depth === 0) return source.slice(open, i);
  }

  return source.slice(open);
}

// git as the binary, or inside a shell string: `execSync('cd x && git init')`, `spawnSync('sh', ['-c', 'git init'])`
function runsGit(callee: string, args: string) {
  if (/^\s*['"`]git['"`]/.test(args)) return true;
  const isShell =
    callee === 'exec' ||
    callee === 'execSync' ||
    /^\s*['"`](?:ba|z)?sh['"`]/.test(args);

  return isShell && /['"`][^'"`]*\bgit\s/.test(args);
}

// `env: gitEnv()`, or an env naming a binding the file made from gitEnv() — `{ env }`, `{ env: fixtureEnv }`
// an `env` key, never the tail of `process.env` or `opts.env`; its value read whole: `gitEnv()`, `{ ...gitEnv(), … }` or a name
function passesGitEnv(args: string, bound: Set<string>) {
  const value = args.match(
    /(?<![.\w])env\s*:\s*(gitEnv\(\)|\{\s*\.\.\.gitEnv\(\)|[\w.$]+)/,
  )?.[ 1 ];
  if (value !== undefined)
    return value === 'gitEnv()' || value.startsWith('{') || bound.has(value);

  return /(?<![.\w])env\s*[,}\n]/.test(args) && bound.has('env');
}

// the lint: the 1-based line of every git call that does not pass gitEnv's env
export function bareGitSpawns(source: string) {
  const isImported = IMPORTS_GIT_ENV.test(source);
  const bound = new Set(
    [ ...source.matchAll(/\b(?:const|let)\s+(\w+)\s*=\s*gitEnv\(\)/g) ].map(
      (m) => m[ 1 ] ?? '',
    ),
  );
  const lines: number[] = [];

  for (const m of source.matchAll(CALL)) {
    const args = argsFrom(source, m.index + m[ 0 ].length);
    if (!runsGit(m[ 1 ] ?? '', args)) continue;
    if (isImported && passesGitEnv(args, bound)) continue;
    lines.push(source.slice(0, m.index).split('\n').length);
  }

  return lines;
}

// the 1-based line of every spawnSync or execFileSync whose own arguments name no timeout: a child that never ends
// blocks the event loop, so the runner's own test timeout never fires and the run hangs (a reply-check.py on stdin, 18 min)
// any spelling counts: a method (`cp.spawnSync`) or an import alias (`spawnSync as run`); only an options key `timeout:` passes
export function untimedSpawns(source: string) {
  const names = [ 'spawnSync', 'execFileSync' ];

  for (const m of source.matchAll(
    /\b(?:spawnSync|execFileSync)\s+as\s+([A-Za-z_$][\w$]*)/g,
  ))
    names.push(m[ 1 ] ?? '');
  const call = new RegExp(`(?<![\\w$])(?:${ names.join('|') })\\(`, 'g');
  const lines: number[] = [];

  for (const m of source.matchAll(call)) {
    if (/\btimeout\s*:/.test(argsFrom(source, m.index + m[ 0 ].length))) continue;
    lines.push(source.slice(0, m.index).split('\n').length);
  }

  return lines;
}

// a failed ls-files throws: an empty list would pass every lint that scans it
export function trackedFiles(root: string, ...patterns: string[]) {
  const listed = spawnSync('git', [ 'ls-files', ...patterns ], {
    cwd:      root,
    encoding: 'utf8',
    env:      gitEnv(),
  });
  if (listed.status !== 0)
    throw new Error(`git ls-files ${ patterns.join(' ') }: ${ listed.stderr }`);

  return listed.stdout.split('\n').filter(Boolean);
}

// a test file whose programs outlive it, for a minute at most, in every way we know, each calling one made-up name over and over. two folders hold that
// name: the stand-in inside the run's temp folder, and one that plays the Mac's own and writes down each call
const CALLED = 'ftr-made-up-command';
// bash 3.2 knows no $BASHPID
const OWN_PID = `/bin/sh -c 'echo "$NAME $PPID"' >> $PIDS`;
const LOOP = `${ OWN_PID }; for ((n = 0; n < 1200; n++)); do ${ CALLED }; /bin/sleep 0.05; done`;
export const STRAYS = {
  'ignores TERM':            `trap '' TERM HUP INT; ${ LOOP }`,
  'in a session of its own': LOOP,
  'its parent ended':        `( ${ LOOP } ) & exit`,
  'starts others':           `${ OWN_PID }; for ((n = 0; n < 600; n++)); do ( ${ OWN_PID }; for i in 1 2 3 4 5 6 7 8; do ${ CALLED }; /bin/sleep 0.05; done ) & /bin/sleep 0.1; done`,
};
export function strayFixture() {
  const mac = mkdtempSync(join(tmpdir(), 'stray-mac-'));
  const pids = join(mac, 'pids');
  const calls = join(mac, 'calls');
  writeFileSync(join(mac, CALLED), `#!/bin/bash\necho called >> ${ calls }\n`, {
    mode: 0o755,
  });
  const read = () =>
    existsSync(pids)
      ? readFileSync(pids, 'utf8')
          .split('\n')
          .filter(Boolean)
          .map((line) => ({
            name: line.replace(/ \d+$/, ''),
            pid:  Number(line.split(' ').at(-1)),
          }))
      : [];
  const started = () => new Set(read().map(({ name }) => name)).size;
  const alive = () =>
    read().flatMap(({ pid }) => {
      try {
        process.kill(pid, 0);

        return pid;
      } catch {
        return [];
      }
    });

  return {
    alive,
    // the one that stays for the whole of its minute
    lasting: () =>
      read().find(({ name }) => name === 'in a session of its own')?.pid,
    mac,
    pids,
    // the ending of a run killed hard goes on for a moment after it
    expectEnded: async () => {
      for (const end = Date.now() + 5000; alive().length && Date.now() < end;)
        await Bun.sleep(25);
      const left = alive();
      // whoever were still there would call the name within this
      await Bun.sleep(200);
      if (started() < Object.keys(STRAYS).length)
        throw new Error(`not every program started: ${ JSON.stringify(read()) }`);
      if (left.length) throw new Error(`still alive: ${ left.join(', ') }`);
      if (existsSync(calls))
        throw new Error('the Mac’s own command was called');
    },
    source: `
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vitest';
test('leaves programs behind', async () => {
  // a test may empty its temp folder, and what it started is known all the same
  rmSync(join(process.env.TMPDIR, 'mark'));
  const bin = join(process.env.TMPDIR, 'bin');
  mkdirSync(bin);
  writeFileSync(join(bin, '${ CALLED }'), '#!/bin/bash\\n', { mode: 0o755 });
  const env = { ...process.env, PATH: bin + ':${ mac }:/usr/bin:/bin', PIDS: '${ pids }' };
  for (const [name, line] of ${ JSON.stringify(Object.entries(STRAYS)) })
    spawn('/bin/bash', ['-c', line], { detached: true, env: { ...env, NAME: name }, stdio: 'ignore' }).unref();
  await new Promise(() => {});
}, 60_000);
`,
    started: () => started() === Object.keys(STRAYS).length,
    // by the pids they wrote themselves, for a test that failed
    stop:    () => {
      for (const pid of alive())
        try {
          process.kill(pid, 'SIGKILL');
        } catch {}
    },
  };
}
