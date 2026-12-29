import { beforeEach, expect, test, vi } from 'vitest';

import type { appendPress as AppendPress } from './press-write.js';

const at = vi.hoisted(() => ({
  file:      null as string | null,
  /** herdr drops what a reloaded copy awaits: its next write never answers */
  isDropped: false,
  mkdir:     { code: 0, stderr: '' },
  /** what another writer puts there right before each write of ours */
  races:     [] as string[],
}));
vi.mock('herdr', () => ({
  exec:         async () => at.mkdir,
  readTextFile: async () => {
    if (at.file === null) throw new Error('no such file');

    return at.file;
  },
  writeTextFile: async (_p: string, text: string, was: string | null) => {
    at.file = at.races.shift() ?? at.file;
    if (at.isDropped) {
      at.isDropped = false;

      return new Promise(() => {});
    }
    if (at.file !== was) throw new Error('changed since it was read');
    at.file = text;
  },
}));
let appendPress: typeof AppendPress;
const LINE = { at: 5, button: 'hot', on: true, sid: 'a' } as const;
const theirs = (n: number) => `{"at":5,"button":"afk","on":true,"n":${ n }}\n`;
const mine = `${ JSON.stringify(LINE) }\n`;

// the module keeps a cut press for the next one: each test takes a fresh copy, or it starts with another's
beforeEach(async () => {
  vi.resetModules();
  ({ appendPress } = await import('./press-write.js'));
  Object.assign(at, {
    file:      null,
    isDropped: false,
    mkdir:     { code: 0, stderr: '' },
    races:     [],
  });
});

test('the first press makes the file', async () => {
  await appendPress('/dir', LINE);
  expect(at.file).toBe(mine);
});

test('a press another mod writes between the read and the write stays, and his joins it', async () => {
  at.races = [ theirs(1) ];
  await appendPress('/dir', LINE);
  expect(at.file).toBe(theirs(1) + mine);
});

test('a file that changes under every try is told, never written over', async () => {
  at.races = [ theirs(1), theirs(2), theirs(3) ];
  await expect(appendPress('/dir', LINE)).rejects.toThrow('changed since');
  expect(at.file).toBe(theirs(3));
  // the refused one is told, so the next press takes nothing along
  await appendPress('/dir', { ...LINE, at: 6 });
  expect(at.file).not.toContain(mine);
});

test('three presses in one step all land, in his order', async () => {
  const lines = [ 5, 6, 7 ].map((at) => ({ ...LINE, at }));
  await Promise.all(lines.map((line) => appendPress('/dir', line)));
  expect(at.file).toBe(lines.map((l) => `${ JSON.stringify(l) }\n`).join(''));
});

test('a press that failed never stops the next one', async () => {
  at.mkdir = { code: 1, stderr: 'mkdir: Permission denied\n' };
  await expect(appendPress('/dir', LINE)).rejects.toThrow('Permission');
  at.mkdir = { code: 0, stderr: '' };
  await appendPress('/dir', LINE);
  expect(at.file).toBe(mine);
});

test('a press a reload cut off goes with the next one, and holds up none', async () => {
  at.isDropped = true;
  void appendPress('/dir', LINE);
  await vi.waitFor(() => expect(at.isDropped).toBe(false));
  await appendPress('/dir', { ...LINE, at: 6 });
  expect(at.file).toBe(`${ mine }${ JSON.stringify({ ...LINE, at: 6 }) }\n`);
});

test('a folder that cannot be made is told, in its own words', async () => {
  at.mkdir = { code: 1, stderr: 'mkdir: Permission denied\n' };
  await expect(appendPress('/dir', LINE)).rejects.toThrow(
    /^mkdir: Permission denied$/,
  );
  expect(at.file).toBeNull();
});

test('a press a closed copy never wrote does not go with one he makes hours later', async () => {
  at.isDropped = true;
  void appendPress('/dir', LINE);
  await vi.waitFor(() => expect(at.isDropped).toBe(false));
  const later = { ...LINE, at: 5 * 60 * 60_000 };
  await appendPress('/dir', later);
  expect(at.file).toBe(`${ JSON.stringify(later) }\n`);
});
