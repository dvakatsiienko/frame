// the door's choice alone: no program starts here. the break only this catches: a real program in the place of a lost stand-in
import { expect, test } from 'vitest';

import {
  homeOfUser,
  isRealRun,
  pickProgram,
  type ProgramName,
  PROGRAMS,
} from './program-at.ts';

const names = Object.keys(PROGRAMS) as ProgramName[];
const REAL = {
  code:     '/Users/me/frame/shelf-ledger',
  env:      {},
  home:     '/Users/me',
  realHome: '/Users/me',
};

test('one mark of a test or one place that is not his makes the run no real one', () => {
  expect(isRealRun(REAL)).toBe(true);

  for (const change of [
    { env: { X_TEST: '1' } },
    // an empty one is a mark too
    { env: { X_TEST: '' } },
    { env: { SHELF_LEDGER_HOME: '/Users/me' } },
    { env: { SHELF_LEDGER_FRAME: '/Users/me/frame' } },
    { env: { SHELF_LEDGER_STAND_INS: '/w/bin' } },
    { home: '/tmp/home' },
    { code: '/Users/me/frame/.claude/worktrees/a/shelf-ledger' },
  ])
    expect(isRealRun({ ...REAL, ...change })).toBe(false);
});

test.each(names)(
  '%s: a run that is not real gets its stand-in or a refusal',
  (name) => {
    const pick = (standIns: string | undefined, there: string[]) => () =>
      pickProgram(name, {
        // the Mac holds every real one
        exists:   (path) => !path.startsWith('/w/') || there.includes(path),
        isReal:   false,
        realHome: '/Users/me',
        standIns,
      });
    expect(pick('/w/bin', [ `/w/bin/${ name }` ])()).toBe(`/w/bin/${ name }`);

    for (const refused of [
      pick('/w/bin', []),
      pick(undefined, []),
      pick('', []),
      pick('bin', []),
    ])
      expect(refused).toThrow(`${ name } has no stand-in`);
  },
);

test('the real home is the system’s word, never the one the environment names', () => {
  const { HOME } = process.env;
  process.env.HOME = '/tmp/made-up';
  try {
    expect(homeOfUser()).not.toBe('/tmp/made-up');
    expect(homeOfUser()).toMatch(/^\/\w/);
  } finally {
    process.env.HOME = HOME;
  }
});

test.each(names)(
  '%s: a real run gets the full path, never a bare name',
  (name) => {
    const pick = (isThere: boolean) => () =>
      pickProgram(name, {
        exists:   () => isThere,
        isReal:   true,
        realHome: '/Users/me',
        standIns: undefined,
      });
    expect(pick(true)()).toMatch(new RegExp(`^/.*/${ name }$`));
    expect(pick(false)).toThrow(`${ name } is not at /`);
  },
);
