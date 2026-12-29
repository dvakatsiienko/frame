// test-wall.ts — the wall round a test of the move and the switch on a Mac, switch.test.sb: no program, file, socket or
// signal gets out of it. two programs started behind it one after the other are strangers to the kernel and can't signal
// each other, so whatever belongs together starts behind one
import { existsSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';

const SANDBOX = '/usr/bin/sandbox-exec';
export const programOf = (name: string) => {
  const path = Bun.which(name);
  if (!path) throw new Error(`${ name } is not on the PATH`);

  return path;
};
export const wallRound = (base: string) =>
  existsSync(SANDBOX)
    ? [
        SANDBOX,
        ...Object.entries({
          BUN:   realpathSync(programOf('bun')),
          GIT:   dirname(dirname(realpathSync(programOf('git')))),
          WORLD: base,
        }).flatMap(([ name, path ]) => [ '-D', `${ name }=${ path }` ]),
        '-f',
        join(import.meta.dirname, 'switch.test.sb'),
      ]
    : [];
// the kernel's answer, never a mark: a living program outside is out of a signal's reach
export function isWalledFrom(pid: number) {
  try {
    process.kill(pid, 0);

    return false;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}
