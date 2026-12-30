import { spawn } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';

import { markArchived, pickThreads } from './thread-stop.ts';

const clio = { name: '🦉 clio', pid: 1, sessionId: 'a' };
const codie = { name: '⚡ 🔧 herdr', pid: 2, sessionId: 'b' };
const twin = { name: '⚡ 🔧 herdr', pid: 3, sessionId: 'c' };

test('a name and a pid each find their thread, the same one once', () => {
  expect(pickThreads([ '⚡ 🔧 herdr', '2' ], [ clio, codie ], 'a')).toEqual({
    isOk:    true,
    threads: [ codie ],
  });
});

test.each([
  [ 'an unknown name', [ 'tilde' ], [ clio, codie ], 'no live thread' ],
  [ 'a shared name', [ '⚡ 🔧 herdr' ], [ codie, twin ], 'pass a pid: 2, 3' ],
  [ 'the caller itself', [ '🦉 clio' ], [ clio, codie ], 'running this' ],
  [ 'one bad of two', [ '2', 'tilde' ], [ clio, codie ], 'no live thread' ],
])('%s stops nothing', (_, asked, sessions, reason) => {
  expect(pickThreads(asked, sessions, 'a')).toEqual({
    isOk:   false,
    reason: expect.stringContaining(reason),
  });
});

test('the archive mark lands beside the transcript, and nowhere without one', () => {
  const projects = mkdtempSync(join(tmpdir(), 'thread-stop-'));
  mkdirSync(join(projects, '-frame'));
  writeFileSync(join(projects, '-frame/b.jsonl'), '');
  expect(markArchived('b', projects)).toBe(true);
  const mark = readFileSync(join(projects, '-frame/b/archived.json'), 'utf8');
  expect(JSON.parse(mark)).toMatchObject({ archived: true, by: 'sdk' });
  expect(markArchived('c', projects)).toBe(false);
});

test('a thread that ran /clear takes its earlier rows along, a parent it only came from stays', () => {
  const projects = mkdtempSync(join(tmpdir(), 'thread-stop-'));
  mkdirSync(join(projects, '-frame'));
  const from = (id: string, via: string) =>
    `{"type":"mode"}\n{"type":"derived-from","v":1,"sessions":[{"id":"${ id }","via":"${ via }"}]}\n`;
  writeFileSync(join(projects, '-frame/c.jsonl'), from('b', 'clear'));
  writeFileSync(join(projects, '-frame/b.jsonl'), from('a', 'clear'));
  writeFileSync(join(projects, '-frame/a.jsonl'), from('p', 'subprocess'));
  writeFileSync(join(projects, '-frame/p.jsonl'), '');
  markArchived('c', projects);
  const isMarked = (id: string) =>
    existsSync(join(projects, `-frame/${ id }/archived.json`));
  expect([ 'c', 'b', 'a', 'p' ].map(isMarked)).toEqual([ true, true, true, false ]);
});

/** a home with one thread's transcript, and a program that stands in for its Claude Code */
function leavingThread(onTerm: string) {
  const home = mkdtempSync(join(tmpdir(), 'thread-stop-'));
  const project = join(home, '.claude/projects/-frame');
  mkdirSync(project, { recursive: true });
  mkdirSync(join(home, '.claude/sessions'));
  writeFileSync(join(project, 'b.jsonl'), '');
  const heard = join(home, 'heard');
  const child = spawn(
    '/bin/sh',
    [
      '-c',
      `trap 'echo x >> ${ heard }; ${ onTerm }' TERM; echo up; while :; do sleep 0.1; done`,
    ],
    { stdio: [ 'ignore', 'pipe', 'ignore' ] },
  );
  const pid = child.pid ?? 0;
  const file = (at: number) => join(home, `.claude/sessions/${ at }.json`);

  return {
    breakFile: () => writeFileSync(file(1), '{"pid": 1, "sess'),
    child,
    end:       () => {
      child.kill('SIGKILL');
    },
    heard:    () => (existsSync(heard) ? readFileSync(heard, 'utf8') : ''),
    isMarked: () => existsSync(join(project, 'b/archived.json')),
    isNoted:  () => {
      const notes = join(home, '.claude/shelf/logs/hang-heal/stopped.jsonl');

      return (
        existsSync(notes) && JSON.parse(readFileSync(notes, 'utf8')).sid === 'b'
      );
    },
    list: (at = pid) =>
      writeFileSync(file(at), JSON.stringify({ pid: at, sessionId: 'b' })),
    pid,
    run: (asked = `${ pid }:b`, how = '--leaving') =>
      new Promise<{ code: number | null; ms: number }>((done) => {
        const at = Date.now();
        spawn(
          'bun',
          [ join(import.meta.dirname, 'thread-stop.ts'), how, asked ],
          {
            env:     { ...process.env, HOME: home },
            stdio:   'ignore',
            timeout: 10_000,
          },
        ).on('exit', (code) => done({ code, ms: Date.now() - at }));
      }),
    up: () => new Promise((done) => child.stdout.once('data', done)),
  };
}

test('a thread Claude Code no longer lists is marked only once its process is gone, never told again', async () => {
  const t = leavingThread('');
  await t.up();
  let isOver = false;
  const run = t.run().finally(() => {
    isOver = true;
  });

  // the stop is noted while it still runs, so the watcher never sees it gone with no note (FRM-750); a full mac starts the
  // program late, so the note is waited for, as long as the program runs
  while (!t.isNoted() && !isOver)
    await new Promise((done) => setTimeout(done, 20));
  const early = [ t.isNoted(), t.isMarked() ];
  t.end();
  const { code } = await run;
  expect([ ...early, code, t.isMarked(), t.heard() ]).toEqual([
    true,
    false,
    0,
    true,
    '',
  ]);
});

test('a live thread stopped by its pid is noted for the watcher too', async () => {
  const t = leavingThread('exit 0');
  await t.up();
  t.list();
  const { code } = await t.run(`${ t.pid }`, `${ t.pid }`);
  t.end();
  expect([ code, t.isNoted(), t.isMarked() ]).toEqual([ 0, true, true ]);
});

test('one still listed two seconds on never heard: it is told, then marked', async () => {
  const t = leavingThread('exit 0');
  await t.up();
  t.list();
  const { code } = await t.run();
  t.end();
  expect([ code, t.heard(), t.isMarked() ]).toEqual([ 0, 'x\n', true ]);
});

test('one killed so hard its session file stayed is marked, with nobody left to tell', async () => {
  const t = leavingThread('');
  await t.up();
  t.list();
  const gone = new Promise((done) => t.child.once('exit', done));
  t.end();
  await gone;
  const { code } = await t.run();
  expect([ code, t.isMarked() ]).toEqual([ 0, true ]);
});

// the review of slice A: `[ -f x ] && hc kill t7; echo ok` skips the kill and exits 0, and the mark ended t7 itself
test('--closed leaves a thread no close reached alone: never told, never marked', async () => {
  const t = leavingThread('exit 0');
  await t.up();
  t.list();
  const { code } = await t.run(undefined, '--closed');
  const heard = t.heard();
  t.end();
  expect([ code, heard, t.isMarked() ]).toEqual([ 0, '', false ]);
});

test('--closed marks one its close is still ending', async () => {
  const t = leavingThread('');
  await t.up();
  t.list();
  const run = t.run(undefined, '--closed');
  await new Promise((done) => setTimeout(done, 700));
  t.end();
  expect([ (await run).code, t.isMarked(), t.heard() ]).toEqual([ 0, true, '' ]);
});

test('a session file caught half written or left broken by another thread stops nothing here', async () => {
  const t = leavingThread('');
  await t.up();
  t.breakFile();
  t.end();
  expect([ (await t.run()).code, t.isMarked() ]).toEqual([ 0, true ]);
});

test('one gone already is marked at once', async () => {
  const t = leavingThread('');
  await t.up();
  t.end();
  await new Promise((done) => t.child.once('exit', done));
  expect([ (await t.run()).code, t.isMarked() ]).toEqual([ 0, true ]);
});

test('one resumed under a new pid since is neither told nor marked', async () => {
  const t = leavingThread('');
  await t.up();
  t.list();
  const { code } = await t.run('999999:b');
  const heard = t.heard();
  t.end();
  expect([ code, heard, t.isMarked() ]).toEqual([ 0, '', false ]);
});

test('a session with no pid is refused, nothing marked', async () => {
  const t = leavingThread('');
  const { code } = await t.run('b');
  t.end();
  expect([ code, t.isMarked() ]).toEqual([ 2, false ]);
});
