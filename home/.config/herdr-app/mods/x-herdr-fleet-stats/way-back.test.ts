import { spawn, spawnSync } from 'node:child_process';
import {
  chmodSync,
  mkdtempSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';

import { wayBackArgs } from './dark-screens.js';

test('with herdr gone the last way back lights the screens itself, an older one nothing', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'afk-way-back-'));
  const [ beat, log ] = [ join(dir, 'beat'), join(dir, 'log') ];
  const fake = (name: string, body: string) => {
    writeFileSync(join(dir, name), `#!/bin/sh\n${ body }\n`);
    chmodSync(join(dir, name), 0o755);
  };
  // a call's limit, its `sleep 3`, stays long enough for a full Mac to start the call it would end
  fake(
    'sleep',
    'case $1 in 3) exec /bin/sleep 1.5 ;; *) exec /bin/sleep 0.3 ;; esac',
  );
  fake(
    'betterdisplaycli',
    `echo "$*" >> "${ log }"; case "$*" in "set --soft"*=stubborn) echo x >> "${ log }.no"; [ "$(grep -c x "${ log }.no")" -gt 2 ] ;; *=hangs) [ -e "${ log }.hung" ] && echo 0.5 && exit; : > "${ log }.hung"; exec /bin/sleep 20 ;; "get --hardwareBrightness --UUID=mute") exit 1 ;; "get --hardwareBrightness --UUID="[dw][ai]*) echo 0.0 ;; get*) echo 0.5 ;; esac`,
  );
  const env = { ...process.env, PATH: `${ dir }:${ process.env.PATH }` };
  const screens = [
    { auto: false, from: 1, id: 'hangs', light: 0.1 },
    { auto: true, from: 1, id: 'dark', light: 0.063 },
    { auto: false, from: 1, id: 'raised', light: 0.2 },
    { auto: false, from: 1, id: 'mute', light: 0.3 },
    { auto: false, from: 1, id: 'wide', light: 0.24, soft: 0.8 },
    { auto: false, from: 1, id: 'locked', light: null, soft: 1 },
    { auto: false, from: 1, id: 'stubborn', light: null, soft: 0.7 },
  ];
  const older = spawn(
    '/bin/sh',
    wayBackArgs(beat, [{ auto: true, from: 1, id: 'older', light: 0.063 }]),
    { env },
  );
  const isOver = new Promise((over) => older.on('exit', over));
  await expect
    .poll(() => {
      try {
        return readFileSync(beat, 'utf8');
      } catch {
        return '';
      }
    })
    .not.toBe('');
  // herdr is gone, so nobody reads its pipes: python makes such a pipe, since bun holds the ends of its own
  const last = spawn(
    'python3',
    [
      '-c',
      'import os, signal, sys; signal.signal(signal.SIGPIPE, signal.SIG_DFL); r, w = os.pipe(); os.close(r); os.dup2(w, 1); os.dup2(w, 2); os.execv(sys.argv[1], sys.argv[1:])',
      '/bin/sh',
      ...wayBackArgs(beat, screens),
    ],
    { env, timeout: 10_000 },
  );
  await Promise.all([ isOver, new Promise((over) => last.on('exit', over)) ]);
  // a slow Mac lets a hanging call go before it wrote its line, so how many did is not counted
  const asked = readFileSync(log, 'utf8').trim().split('\n');
  const askedOf = (id: string) =>
    asked.filter((line) => line.endsWith(`=${ id }`));
  expect(
    [ 'older', 'dark', 'raised', 'mute', 'wide', 'locked', 'stubborn' ].map(
      askedOf,
    ),
  ).toEqual([
    [],
    [
      'get --hardwareBrightness --UUID=dark',
      'set --autoBrightness=on --UUID=dark',
      'set --hardwareBrightness=0.063 --UUID=dark',
    ],
    [ 'get --hardwareBrightness --UUID=raised' ],
    [
      ...Array(3).fill('get --hardwareBrightness --UUID=mute'),
      'set --hardwareBrightness=0.3 --UUID=mute',
    ],
    [
      'set --softwareBrightness=0.8 --UUID=wide',
      'get --hardwareBrightness --UUID=wide',
      'set --hardwareBrightness=0.24 --UUID=wide',
    ],
    [ 'set --softwareBrightness=1 --UUID=locked' ],
    Array(3).fill('set --softwareBrightness=0.7 --UUID=stubborn'),
  ]);
  // the screens are lit side by side, so which is named first is chance
  const lit = readFileSync(beat, 'utf8');
  expect(lit.trim().split(' ').sort()).toEqual([
    'dark',
    'lit',
    'locked',
    'mute',
    'stubborn',
    'wide',
  ]);
  // herdr only hung: neither its next tick nor his touch takes the names away before they are read
  const written = statSync(beat).mtimeMs;
  spawnSync('/bin/sh', wayBackArgs(beat, [], 12), { env, timeout: 10_000 });
  expect(statSync(beat).mtimeMs).toBe(written);
  spawnSync('/bin/sh', wayBackArgs(beat, [], 0), { env, timeout: 10_000 });
  expect(readFileSync(beat, 'utf8')).toBe(`${ lit.trim() } now\n`);
});
