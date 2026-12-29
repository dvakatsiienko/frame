// program-at.ts — the one door to every program the shelf's move and switch start, by a full path, never by a name on the PATH.
// a run that is not wholly on the real home gets its stand-ins alone: a program whose stand-in is gone is refused, and the
// Mac's own never takes its place. a run a test started ends itself here once the test is gone
import { dlopen } from 'bun:ffi';
import { existsSync } from 'node:fs';
import { homedir, userInfo } from 'node:os';
import { join } from 'node:path';

export const PROGRAMS = {
  bun:         '/opt/homebrew/bin/bun',
  claude:      '~/.local/bin/claude',
  cp:          '/bin/cp',
  du:          '/usr/bin/du',
  git:         '/opt/homebrew/bin/git',
  hc:          '~/.local/bin/hc',
  'herdr-app': '/opt/homebrew/bin/herdr-app',
  launchctl:   '/bin/launchctl',
  open:        '/usr/bin/open',
  ps:          '/bin/ps',
  x:           '~/.local/bin/x',
} as const;

// one mark of a test, one place that is not his, and the run is no real one
export const isRealRun = ({ code, env, home, realHome }: Run) =>
  ![
    'X_TEST',
    'SHELF_LEDGER_FRAME',
    'SHELF_LEDGER_HOME',
    'SHELF_LEDGER_STAND_INS',
  ].some((name) => env[ name ] !== undefined) &&
  home === realHome &&
  code === `${ realHome }/frame/shelf-ledger`;

export function pickProgram(
  name: ProgramName,
  { exists, isReal, realHome, standIns }: Choice,
) {
  if (isReal) {
    const path = PROGRAMS[ name ].replace(/^~/, realHome);
    if (exists(path)) return path;
    throw new Error(`${ name } is not at ${ path }`);
  }
  const path = standIns?.startsWith('/') ? join(standIns, name) : null;
  if (path && exists(path)) return path;
  throw new Error(
    `${ name } has no stand-in, and a run that is not on the real home starts no real program`,
  );
}

// the system's word: with a made-up HOME `homedir()` follows it and this does not (ran; bun's own page says otherwise)
export const homeOfUser = () => userInfo().homedir;
const realHome = homeOfUser();
const isReal = isRealRun({
  code: import.meta.dirname,
  env:  process.env,
  home: homedir(),
  realHome,
});

// asked of the system each time: `process.ppid` stays the first one for ever
const parentNow = isReal
  ? null
  : dlopen(process.platform === 'darwin' ? 'libSystem.B.dylib' : 'libc.so.6', {
      getppid: { args: [], returns: 'i32' },
    }).symbols.getppid;
const parent = parentNow?.();

export function programAt(name: ProgramName) {
  // no way back for it either: whom it would call is gone with the test
  if (parentNow && (parent === 1 || parentNow() !== parent))
    process.kill(process.pid, 'SIGKILL');

  return pickProgram(name, {
    exists:   existsSync,
    isReal,
    realHome,
    standIns: process.env.SHELF_LEDGER_STAND_INS,
  });
}

/* Types */

export type ProgramName = keyof typeof PROGRAMS;
type Run = {
  code:     string;
  env:      Record<string, string | undefined>;
  home:     string;
  realHome: string;
};
type Choice = {
  exists:    (path: string) => boolean;
  isReal:    boolean;
  realHome:  string;
  standIns?: string;
};
