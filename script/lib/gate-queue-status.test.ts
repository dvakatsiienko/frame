import { spawn } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { describe, expect, test } from 'vitest';

import {
  fixture,
  liveSince,
  logRows,
  long,
  plantHolder,
  plantTicket,
  queue,
  queueEnv,
  script,
} from './gate-queue-kit.ts';

const DEAD = 'Fri Nov  6 10:00:00 2026';
const me = String(process.pid);

function filesOf(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .map((at) => {
      const path = join(at.parentPath, at.name);

      return at.isFile() ? `${ path }: ${ readFileSync(path, 'utf8') }` : path;
    })
    .toSorted();
}

describe('gate-queue --status', () => {
  test('each turn and each waiter reads as what it is, in the line order, and the folder stays the same to the byte', () => {
    const { state, gateTurn, turn } = fixture();
    const other = (name: string) =>
      join(state, `gate-queue.checkout.${ name }.turn`);
    mkdirSync(gateTurn);
    writeFileSync(
      join(gateTurn, 'holder'),
      `${ me }\n${ liveSince() }\nx lane push\n1796000000\nsid-1\n/a b\n`,
    );
    plantTicket(gateTurn, `20.${ me }`, `${ liveSince() }\nlate\nsid-3\n/c`);
    plantTicket(gateTurn, `10.${ me }`, liveSince());
    plantTicket(gateTurn, '5.999999', `${ DEAD }\ngone\nsid-4\n/d`);
    plantTicket(turn, `0.30.${ me }`, `${ liveSince() }\na suite\n\n/e`);
    plantHolder(turn, '999999', DEAD);
    plantHolder(other('reused'), me, DEAD);
    plantHolder(other('old'), me, liveSince());
    mkdirSync(other('broken'));
    writeFileSync(join(other('broken'), 'holder'), 'not a pid\n');
    mkdirSync(other('taking'));
    const before = filesOf(state);
    const got = queue(state, [ '--status' ]);
    expect([ got.status, got.stderr ]).toEqual([ 0, '' ]);
    const rows = got.stdout.trimEnd().split('\n');
    expect(rows.filter((row) => row.startsWith('turn')).toSorted()).toEqual(
      [
        'turn\t\theld\t1796000000\tsid-1\t/a b\tx lane push',
        'turn\tlong\tdied\t\t\t\told run',
        'turn\tcheckout.reused\tdied\t\t\t\told run',
        'turn\tcheckout.old\theld\t\t\t\told run',
        'turn\tcheckout.broken\tdied\t\t\t\t',
        'turn\tcheckout.taking\ttaking\t\t\t\t',
      ].toSorted(),
    );
    expect(rows.filter((row) => row.startsWith('wait\t\t'))).toEqual([
      'wait\t\twaiting\t10\t\t\t',
      'wait\t\twaiting\t20\tsid-3\t/c\tlate',
      'wait\t\tdied\t5\tsid-4\t/d\tgone',
    ]);
    expect(rows).toContain('wait\tlong\twaiting\t30\t\t/e\ta suite');
    expect(filesOf(state)).toEqual(before);
  });

  test('an empty state folder has nothing to say', () => {
    const got = queue(fixture().state, [ '--status' ]);
    expect([ got.status, got.stdout, got.stderr ]).toEqual([ 0, '', '' ]);
  });
});

describe('a run that ended before its own row', () => {
  test.each([
    [ 'SIGTERM', 143 ],
    [ 'SIGHUP', 129 ],
  ] as const)(
    'a %s in the wait leaves a row with no run seconds',
    async (signal, code) => {
      const { state, turn } = fixture();
      plantHolder(turn, me, liveSince());
      const child = spawn(script, [ '--long', 'echo', 'never' ], {
        env:   { ...queueEnv(state), CLAUDE_CODE_SESSION_ID: 'abcdefgh-1' },
        stdio: 'ignore',
      });
      const ended = new Promise((done) => child.on('exit', done));

      while (!readdirIf(`${ turn }.tickets`).some((name) => /^\d/.test(name)))
        await sleep(20);
      child.kill(signal);
      expect(await ended).toBe(code);
      expect(logRows(state).map((row) => row.slice(4))).toEqual([
        [ '-', String(code), 'abcdefgh', 'echo never' ],
      ]);
      expect(readdirSync(`${ turn }.tickets`)).toEqual([]);
    },
  );

  test('a killed waiter and a killed holder get their rows from the next run', () => {
    const { state, turn } = fixture();
    plantTicket(turn, '1796000000.999999', `${ DEAD }\nwaiter\nabcdefgh-1\n/d`);
    mkdirSync(turn);
    writeFileSync(
      join(turn, 'holder'),
      `999999\n${ DEAD }\nholder\n1796000001\nijklmnop-2\n/d\n`,
    );
    expect(long(state, [ 'sh', '-c', 'exit 6' ]).status).toBe(6);
    const rows = logRows(state);
    expect(rows.slice(0, 2).map((row) => row.slice(1))).toEqual([
      [ '-', 'long', '-', '-', 'died', 'abcdefgh', 'waiter' ],
      [ '-', 'long', '-', '-', 'died', 'ijklmnop', 'holder' ],
    ]);
    expect(
      rows.slice(0, 2).map((row) => Date.parse(row[ 0 ] ?? '') / 1000),
    ).toEqual([ 1_796_000_000, 1_796_000_001 ]);
    expect(rows[ 2 ]?.[ 5 ]).toBe('6');
  });

  test('a log that takes no row changes neither the exit nor the turn', () => {
    const { state, turn } = fixture();
    mkdirSync(join(state, 'gate-queue.log'));
    plantTicket(turn, '1.999999', DEAD);
    plantHolder(turn, '999999', DEAD);
    expect(long(state, [ 'sh', '-c', 'exit 6' ]).status).toBe(6);
    expect(existsSync(turn)).toBe(false);
    expect(readdirSync(`${ turn }.tickets`)).toEqual([]);
  });

  test('a state folder nobody may write runs nothing and ends at its deadline', () => {
    const { state, turn } = fixture();
    chmodSync(state, 0o555);
    const got = long(state, [ 'sh', '-c', 'exit 6' ], '1');
    chmodSync(state, 0o755);
    expect(got.status).toBe(75);
    expect(existsSync(turn)).toBe(false);
  });
});

const readdirIf = (dir: string) => (existsSync(dir) ? readdirSync(dir) : []);
