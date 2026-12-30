import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';

import { appendNoteOnce, type Note } from './notes.ts';
import {
  firstSentence,
  newestTips,
  publishTip,
  tipOf,
  writeTips,
} from './tips.ts';

const LONG = `${ 'when the lane is long '.repeat(8).trim() } it ends.`;

// [what it tries, her note's words after the label, the line the bar gets]
test.each([
  [ '180 letters before the stop', `**🪼 tilde**: ${ LONG } Then more.`, LONG ],
  [
    'a dot inside a name',
    '**🦉 clio** main: open `main.js` before you tick. It is short.',
    'open main.js before you tick.',
  ],
  [
    'a dot in a number',
    'GTA took 3.5 minutes on Opus 5.6 today. Try again.',
    'GTA took 3.5 minutes on Opus 5.6 today.',
  ],
  [
    'no thread named',
    'skip any ask you like. It stays.',
    'skip any ask you like.',
  ],
  [
    'no stop at all',
    '**🦉🪽 clio** wing 2: skip any ask you like',
    'skip any ask you like',
  ],
  [
    'no stop, then a paragraph',
    'skip any ask you like\n\nIt stays. Really.',
    'skip any ask you like',
  ],
  [
    'the stop inside its quotes',
    'ask «did you try it?» It helps.',
    'ask «did you try it?»',
  ],
  [
    'a quoted stop, the sentence goes on',
    'your «why?» changed the answer. Good.',
    'your «why?» changed the answer.',
  ],
  [
    'the stop after the quotes',
    'ask «did you try it?». It helps.',
    'ask «did you try it?».',
  ],
  [
    'a short form',
    'name a time, e.g. 22:00, in the ask. It helps.',
    'name a time, e.g. 22:00, in the ask.',
  ],
  [
    'a short form that ends the sentence',
    'be there at 5 p.m. Then tick.',
    'be there at 5 p.m.',
  ],
  [
    'a «no» that ends the sentence',
    'sometimes the answer is no. Then ask why.',
    'sometimes the answer is no.',
  ],
  [
    'a link',
    'read [the page](https://x.y/a.b?c=1) first. Then tick.',
    'read the page first.',
  ],
  [
    'a wing by its thread name, a small letter opens the next sentence',
    '**🦉🪽 clio: wing 1:** skip the ask. it stays on the board.',
    'skip the ask.',
  ],
  [
    'stops inside words he is quoted with',
    'your «not sure… I want a picture. Now?» got an answer. Good.',
    'your «not sure… I want a picture. Now?» got an answer.',
  ],
  [
    'stars in code, words in italics',
    '**run `src/**/*.ts` *twice*.** Then tick.',
    'run src/**/*.ts twice.',
  ],
  [
    'a list behind a colon and a «No. 5»',
    'two things in No. 5 help: 1. ask, 2. tick. Good.',
    'two things in No. 5 help: 1. ask, 2. tick.',
  ],
  [ 'a pause', 'hold on… then tick it. Ok.', 'hold on… then tick it.' ],
  [ 'a numbered list', '1. tick it. 2. leave.', 'tick it.' ],
  [
    'a list of one',
    '\n- **When you wake up, press the reset first.**',
    'When you wake up, press the reset first.',
  ],
  [ 'a wing by its number', 'wing 1: ask twice. Then tick.', 'ask twice.' ],
  [
    'a thread that is the subject, no name in front',
    '**🪼 tilde** waits for your tick. Press it.',
    '🪼 tilde waits for your tick.',
  ],
])('the first sentence: %s', (_what, words, line) => {
  expect(firstSentence(tipOf(`🟢 all good\n\n👀 **for you:** ${ words }`))).toBe(
    line,
  );
});

test('a tip is all its paragraphs up to her next label, and a note without one has none', () => {
  const note =
    '🐦‍⬛ 13:49 wake 1\n\n- 👀 **for you:** **🦉 clio** main: wait.\n\n📌 **Also new for you:** more.\n\n🌤️ **fair:** clean\n\n🔮 **predicts:** a yes';
  expect(tipOf(note)).toBe('wait.\n\n📌 Also new for you: more.');
  expect(tipOf('👀 **for you:** wait.\n\n📌 **also held:** 1, x')).toBe(
    'wait.',
  );
  expect(tipOf('👀 **for you:** wait.\nvet id: 1-opus')).toBe('wait.');
  expect(tipOf('👀 **for you:** wait.\n\n- sent: 10\n- held: 2')).toBe('wait.');
  expect(tipOf('👀 **for you:** wait.\n\n**🔮 predicts:** b')).toBe('wait.');
  expect(tipOf('👀 **for you:** wait.\n\n📊 wing 1 today:\nsent — 10')).toBe(
    'wait.',
  );
  expect(tipOf('👀 **for you:** wait.\n\n🔎 **sixth sense** found two.')).toBe(
    'wait.\n\n🔎 sixth sense found two.',
  );
  expect(tipOf('👀 **for you:** wait.\n\n🔎 **the catch:** b')).toBe('wait.');
  expect(tipOf('none')).toBe('');
  expect(tipOf('🟢 all good\n\n🌤️ **fair:** clean')).toBe('');
});

const place = () => {
  const dir = mkdtempSync(join(tmpdir(), 'crow-tips-'));

  return { notes: join(dir, 'notes.jsonl'), tips: join(dir, 'crow/tips.json') };
};
const DAY = '2026-12-28';
const noteAt = (id: string, time: string, words: string, more = {}) =>
  ({
    at:      new Date(`${ DAY }T${ time }:00`).toISOString(),
    channel: 'session',
    id,
    note:    words,
    ...more,
  }) as Note;

test('the file keeps the three newest of her own session’s day, in the shape herdr reads', () => {
  const at = place();
  const tip = (words: string) => `👀 **for you:** ${ words }`;
  const rows = [
    noteAt('0-opus', '08:00', tip('of the day before'), {
      at: new Date('2026-12-27T23:59:00').toISOString(),
    }),
    noteAt('202612280900-opus', '09:00', tip('first.')),
    noteAt('202612281000w2-opus', '10:00', tip('second.')),
    noteAt('202612281100-fable', '11:00', tip('the other arm’s.'), {
      channel: 'one-shot',
    }),
    noteAt('202612281200t-opus', '12:00', tip('third. And why.\n\nMore.')),
    noteAt('202612281300-opus', '13:00', tip('fourth.')),
  ];

  for (const row of rows) appendNoteOnce(at.notes, row);
  publishTip(rows[ 5 ]!, at.notes, at.tips);
  const written = JSON.parse(readFileSync(at.tips, 'utf8'));
  // herdr/contracts/crow-tips.schema.json, out of this test task's reach
  expect(Object.keys(written.tips[ 0 ])).toEqual([
    'at',
    'id',
    'line',
    'thread',
    'tip',
  ]);
  expect(
    written.tips.map((t: Record<string, string>) => [ t.thread, t.line, t.tip ]),
  ).toEqual([
    [ 'clio main', 'fourth.', 'fourth.' ],
    [ 'tilde', 'third.', 'third. And why.\n\nMore.' ],
    [ 'clio wing 2', 'second.', 'second.' ],
  ]);
});

test('no tip, a none, the other arm and a timeout leave the file as it was', () => {
  const at = place();
  const silent = [
    noteAt('1-opus', '09:00', 'none'),
    noteAt('2-opus', '09:01', '🟢 all good\n\n🌤️ **fair:** clean'),
    noteAt('3-fable', '09:02', '👀 **for you:** not hers.', {
      channel: 'one-shot',
    }),
    noteAt('4-opus', '09:03', 'timeout: no turn end within 15 min'),
  ];

  for (const row of silent) {
    appendNoteOnce(at.notes, row);
    publishTip(row, at.notes, at.tips);
  }
  expect(existsSync(at.tips)).toBe(false);
});

test('a note that comes in between the read and the write is in the file too', () => {
  const at = place();
  const [ one, two ] = [ 'one.', 'two.' ].map((words, i) =>
    noteAt(`${ i }-opus`, `09:0${ i }`, `👀 **for you:** ${ words }`),
  ) as [Note, Note];
  appendNoteOnce(at.notes, one);
  // the other harvester ends here: its note, then its file, which this older read then writes over
  writeTips(at.notes, at.tips, (from, to) => {
    if (!existsSync(at.tips)) {
      appendNoteOnce(at.notes, two);
      writeFileSync(at.tips, '{"tips":[]}');
    }
    renameSync(from, to);
  });
  expect(
    JSON.parse(readFileSync(at.tips, 'utf8')).tips.map(
      (t: { line: string }) => t.line,
    ),
  ).toEqual([ 'two.', 'one.' ]);
  expect(readdirSync(join(at.tips, '..'))).toEqual([ 'tips.json' ]);
});

test('a line cut in half is passed over, and the newest tip’s day decides, whoever writes last', () => {
  const [ late, early ] = [
    [ '1-opus', '2026-12-28T23:59:59', 'the old day.' ],
    [ '2-opus', '2026-12-29T00:00:01', 'the new day.' ],
  ].map(([ id = '', at = '', words ]) =>
    JSON.stringify(
      noteAt(id, '09:00', `👀 **for you:** ${ words }`, {
        at: new Date(at).toISOString(),
      }),
    ),
  );
  expect(
    newestTips(`${ early }\n${ late }\n${ early?.slice(0, 40) }`).map((t) => t.line),
  ).toEqual([ 'the new day.' ]);
});

test('a harvest of her own session’s turn leaves the tip on the shelf', () => {
  const home = mkdtempSync(join(tmpdir(), 'crow-harvest-'));
  const state = join(home, '.local/state/crow');
  const turns = join(home, '.claude/projects', state.replaceAll(/[/.]/g, '-'));
  mkdirSync(state, { recursive: true });
  mkdirSync(turns, { recursive: true });
  writeFileSync(join(state, 'state.json'), JSON.stringify({ arm: 'opus' }));
  const note =
    '🟢 all good\n\n👀 **for you:** **🪼 tilde**: look twice. Then tick.';
  const turn = [
    {
      message: { content: 'crow wake 202612281200t · mode day' },
      type:    'user',
    },
    {
      message: { content: [{ text: note, type: 'text' }], id: 'm' },
      type:    'assistant',
    },
    { durationMs: 1000, subtype: 'turn_duration', type: 'system' },
  ];
  writeFileSync(
    join(turns, 'a.jsonl'),
    turn.map((row) => `${ JSON.stringify(row) }\n`).join(''),
  );
  const run = spawnSync(
    'bun',
    [ join(import.meta.dirname, 'harvest.ts'), '202612281200t', 'day', 'live' ],
    {
      env:     { ...process.env, CROW_STATE_DIR: '', HOME: home },
      timeout: 20_000,
    },
  );
  expect(run.status).toBe(0);
  const { tips } = JSON.parse(
    readFileSync(
      join(home, '.claude/shelf/board/herdr-state/crow/tips.json'),
      'utf8',
    ),
  );
  expect(tips).toMatchObject([
    { line: 'look twice.', thread: 'tilde', tip: 'look twice. Then tick.' },
  ]);
});
