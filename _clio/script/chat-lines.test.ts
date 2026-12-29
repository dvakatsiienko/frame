import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { expect, test } from 'vitest';

import { linesOf } from './chat-lines.ts';

const at = '2026-12-23T10:00:00';
const clock = '10:00';

test.each([
  [ 'typed', { text: 'ship the kiwi page' }, [ 'ship the kiwi page' ]],
  [
    'typed in herdr',
    { text: '/kiwi stays whole', via: 'herdr' },
    [ '/kiwi stays whole' ],
  ],
  [ 'a command with args', { text: '/clio:boot mini' }, [ '/clio:boot mini' ]],
  [ 'a short path he opened with', { text: '/tmp is full' }, [ '/tmp is full' ]],
  [ 'a bare command', { text: '/clear' }, []],
  [ 'a path he typed', { text: '/Users/kiwi is gone' }, [ '/Users/kiwi is gone' ]],
  [
    'an orbit answer',
    {
      text: 'o2 🛎️ accepted from herdr · «wait, «kiwi» stays»',
      via:  'orbit',
    },
    [ '[o2 steer] wait, «kiwi» stays' ],
  ],
  [ 'a bare tick', { text: 'o1 🛎️ accepted from herdr', via: 'orbit' }, []],
] as const)('a row %s', (_name, row, said) => {
  expect(linesOf([{ at, ...row }], false)).toEqual(
    said.map((line) => `${ clock } · ${ line }`),
  );
});

test('the script asks x for his rows of that session, from the last report on', () => {
  const dir = mkdtempSync(join(tmpdir(), 'chat-lines-'));
  const transcript = join(dir, 'abc12345.jsonl');
  writeFileSync(
    transcript,
    JSON.stringify({
      message:   { content: '📄 last report: none' },
      timestamp: '2026-12-23T09:00:00.000Z',
      type:      'assistant',
    }),
  );
  // the stub answers one row holding the words it was asked with
  writeFileSync(
    join(dir, 'x'),
    `#!/bin/sh\nprintf '{"data":{"rows":[{"at":"${ at }","text":"%s"}]}}' "$*"\n`,
  );
  chmodSync(join(dir, 'x'), 0o755);
  const out = spawnSync(
    'bun',
    [
      join(import.meta.dirname, 'chat-lines.ts'),
      '--transcript',
      transcript,
      '--since-stamp',
    ],
    {
      encoding: 'utf8',
      env:      { ...process.env, PATH: `${ dir }${ delimiter }${ process.env.PATH }` },
      timeout:  20_000,
    },
  );
  expect(out.stdout).toBe(
    `${ clock } · thread search abc12345 --who dima --full --limit 5000 --since 2026-12-23T09:00:00.000Z --json\n`,
  );
});
