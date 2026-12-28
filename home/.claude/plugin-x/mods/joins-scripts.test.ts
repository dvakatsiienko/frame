import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';

import { gitEnv } from '../../../../script/lib/git-fixture.ts';

// by its path, so tsc never reads the mod's hooks here, where the engine's types are not
const { QUEUED, SKILL_LISTINGS }: Record<'QUEUED' | 'SKILL_LISTINGS', string> =
  await import(
    new URL('./x-mod-stash/hooks/joins-send.ts', import.meta.url).href
  );
const { TOUCH_READ }: Record<'TOUCH_READ', string> = await import(
  new URL('./x-mod-guard/hooks/script-line.ts', import.meta.url).href
);

// the two scripts that read Claude Code's transcript, run by the real sh: the stash's own tests answer for them
const SID = 'a368616d-985f-4182-9ac6-b0eb78bc0b2c';
let home = '';
/** a queue row as Claude Code writes one (22 Dec, cc 2.1.354): his own typed line carries its words, a plugin's prompt none */
const enqueue = (timestamp: string, content?: string) => ({
  operation: 'enqueue',
  sessionId: SID,
  timestamp,
  type:      'queue-operation',
  ...(content === undefined ? {} : { content }),
});
const ROWS = [
  {
    attachment: {
      content:    '- x:cmt: commit',
      isInitial:  true,
      names:      [ 'x:cmt', 'rex' ],
      skillCount: 2,
      type:       'skill_listing',
    },
    timestamp: '2026-12-22T05:04:56.515Z',
    type:      'attachment',
    uuid:      '1a4ad908-f00c-4141-a911-00b88e82ef7a',
  },
  enqueue('2026-12-22T05:07:29.100Z'),
  enqueue('2026-12-22T05:07:29.886Z'),
  enqueue('2026-12-22T05:07:29.887Z'),
  enqueue('2026-12-22T05:07:30.000Z', 'typed by him'),
  { ...enqueue('2026-12-22T05:07:31.000Z'), operation: 'dequeue' },
];

beforeAll(() => {
  home = mkdtempSync(join(tmpdir(), 'joins-scripts-'));
  const dir = join(home, '.claude/projects/-Users-me-app');
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, `${ SID }.jsonl`),
    `${ ROWS.map((r) => JSON.stringify(r)).join('\n') }\n`,
  );
});
afterAll(() => rmSync(home, { force: true, recursive: true }));

const run = (script: string, ...args: string[]) =>
  spawnSync('sh', [ '-c', script, 'sh', home, ...args ], {
    encoding: 'utf8',
    env:      gitEnv(),
    timeout:  10_000,
  });

test.each([
  [ 'two sent since then, two asked for', '2026-12-22T05:07:29.886Z', 2, 0 ],
  [ 'one sent before it does not count', '2026-12-22T05:07:29.886Z', 3, 1 ],
  [ 'his own typed line does not count', '2026-12-22T05:07:29.900Z', 1, 1 ],
])('the queue holds the messages: %s', (_what, since, count, code) => {
  expect(run(QUEUED, SID, since, String(count)).status).toBe(code);
});

test('a thread with no transcript holds none, at once', () => {
  expect(run(QUEUED, 'no-such-thread', '2026', '1').status).toBe(1);
});

test('the skills the model may run are the listing rows, whole', () => {
  const { status, stdout } = run(SKILL_LISTINGS, SID);
  const rows = stdout.trim().split('\n');
  expect([ status, rows.length ]).toEqual([ 0, 1 ]);
  expect(JSON.parse(rows[ 0 ] ?? '').attachment.names).toEqual([ 'x:cmt', 'rex' ]);
});

// `hidutil dump services`, a record a device: its log, then its use and its page. the operator override opens by this read alone
test('the guard reads each device’s newest event, one with none never by its neighbour’s', () => {
  const record = (page: number, use: number, ...times: string[]) => [
    '\t\t<dict>',
    '\t\t\t<key>Built-In</key>',
    '\t\t\t<false/>',
    '\t\t\t<key>EventLog</key>',
    ...times.map((at) => `\t\t\t\t\t<string>${ at }</string>`),
    '\t\t\t<key>PrimaryUsage</key>',
    `\t\t\t<integer>${ use }</integer>`,
    '\t\t\t<key>PrimaryUsagePage</key>',
    `\t\t\t<integer>${ page }</integer>`,
  ];
  const script = TOUCH_READ.replace('/usr/bin/hidutil dump services', 'cat');
  expect(script).not.toBe(TOUCH_READ);
  const said = execFileSync('sh', [ '-c', script ], {
    encoding: 'utf8',
    input:    [
      ...record(65280, 4, '2026-12-21 16:05:59.000000'),
      ...record(1, 6),
      ...record(13, 12, '2026-12-21 16:04:14.401706', '2026-12-21 16:04:13.1'),
    ].join('\n'),
    timeout: 10_000,
  });
  expect(said.trim().split('\n')).toEqual([
    '65280 4 2026-12-21 16:05:59.000000',
    '13 12 2026-12-21 16:04:14.401706',
  ]);
});
