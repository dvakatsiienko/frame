import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';

const script = join(import.meta.dirname, 'tilde-start.sh');
const homes: string[] = [];

afterEach(() => {
  for (const home of homes.splice(0))
    rmSync(home, { force: true, recursive: true });
});

// PATH holds the stubs and the system's own tools alone, so no real tilde is started or focused
const start = (terminals: object[] | null) => {
  const home = mkdtempSync(join(tmpdir(), 'tilde-start-'));
  homes.push(home);
  const calls = join(home, 'calls');
  writeFileSync(calls, '');
  const stub = (name: string, body: string) => {
    writeFileSync(
      join(home, name),
      `#!/bin/sh\necho "${ name } $*" >> '${ calls }'\n${ body }\n`,
    );
    chmodSync(join(home, name), 0o755);
  };
  stub(
    'hc',
    `case "$1" in ls) ${ terminals ? `echo '${ JSON.stringify({ terminals }) }'` : 'exit 1' } ;; run) echo '{"address":"t9"}' ;; esac`,
  );
  stub('x', `echo '{"data":{"sessionId":"sid-1","display":"🪼 tilde"}}'`);
  stub('bun', '');
  stub('herdr-app', '');
  const done = spawnSync('zsh', [ '-f', script ], {
    encoding: 'utf8',
    env:      { HOME: home, PATH: `${ home }:/usr/bin:/bin` },
    timeout:  10_000,
  });

  return {
    calls: readFileSync(calls, 'utf8'),
    code:  done.status,
    said:  done.stdout + done.stderr,
  };
};

test('a live tilde is focused and no second one starts', () => {
  const { calls, code, said } = start([
    { address: 't1', name: 'clio', state: 'live' },
    { address: 't2', name: 'tilde', state: 'finished' },
    { address: 't3', name: 'tilde', state: 'live' },
  ]);

  expect(said).toContain('already live in herdr as t3');
  expect(code).toBe(0);
  expect(calls).toContain('herdr-app do pane.focus {"terminal":"t3"}');
  expect(calls).not.toMatch(/^hc run|^x brief summon/m);
});

test('with no live tilde one is recorded and started, once', () => {
  const { calls, code } = start([
    { address: 't2', name: 'tilde', state: 'finished' },
  ]);

  expect(code).toBe(0);
  expect(calls.match(/^x brief summon/gm)).toHaveLength(1);
  expect(calls.match(/^hc run/gm)).toHaveLength(1);
  expect(calls).not.toContain('pane.focus');
});

test('a list that does not read starts nothing', () => {
  const { calls, code } = start(null);

  expect(code).toBe(1);
  expect(calls).not.toMatch(/^hc run|^x brief summon/m);
});
