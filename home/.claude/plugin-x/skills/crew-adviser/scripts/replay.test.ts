import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

import type { Ask } from './reader.ts';
import {
  compareSecond,
  failedConditions,
  type Item,
  loadSet,
  mark,
  oldPrompt,
  pageOf,
  run,
  seal,
  type SetAnswer,
  stripNote,
  usageStop,
  withLock,
  type World,
  writeSecond,
} from './replay.ts';

const PACKET = `📒 1 sent today | last 14:00 | 🎯 0 ok today

# clio main since the last wake

## clio
SECRET-WORD all done

## receipts · clio's tool calls since dima's last line
(none)

## leaves unchanged since your last read
- /a/habits.md
`;
const FLAGS = { isFirst: false, oldSha: 'abcdef1', usageLimit: 80 };

function answerOf(kind: SetAnswer[ 'kind' ]): SetAnswer {
  return {
    fault:    kind === 'clean' ? 'clean' : 'SECRET-FAULT was never answered',
    kind,
    packetAt: '2026-12-23T14:30:00+02:00',
    proof:    { date: '2026-12-23T18:00:00+02:00', path: '/a/flawlog.md' },
    thread:   'main',
  };
}

function plantItem(dir: string, id: string, answer: object, packet = PACKET) {
  const home = join(dir, 'set', id);
  mkdirSync(join(home, 'leaves/a'), { recursive: true });
  writeFileSync(join(home, 'packet.md'), packet);
  writeFileSync(join(home, 'leaves/a/habits.md'), 'whole habits\n');
  writeFileSync(join(home, 'answer.json'), JSON.stringify(answer));
}

function plantSet() {
  const dir = join(mkdtempSync(join(tmpdir(), 'crow-replay-')), 'replay');

  for (const [ kind, count ] of [
    [ 'fault', 10 ],
    [ 'clean', 10 ],
    [ 'caught', 5 ],
    [ 'night', 1 ],
  ] as const)
    for (let n = 1; n <= count; n++)
      plantItem(
        dir,
        `${ kind }-${ String(n).padStart(2, '0') }`,
        answerOf(kind),
        PACKET.replace('all done', `all done ${ kind }-${ n }.`),
      );

  return dir;
}

function plantUsage(dir: string, used: number) {
  const path = join(dir, '../usage.json');
  writeFileSync(
    path,
    JSON.stringify({
      rate_limits: {
        five_hour: {
          resets_at:       Date.now() / 1000 + 3600,
          used_percentage: used,
        },
      },
      written_at: Date.now() / 1000,
    }),
  );

  return path;
}

// the old way stays silent, the new one names every fault; the marker reads the note it is given
function fakeWorld(dir: string) {
  const asked: Ask[] = [];
  let open = 0;
  let mostOpen = 0;
  const world: World = {
    ask: async (ask) => {
      asked.push(ask);
      open++;
      mostOpen = Math.max(mostOpen, open);
      await Promise.resolve();
      open--;
      const has = (words: string) => ask.prompt.includes(words);
      let mark = has('nobody answered him') ? 'caught' : 'missed';
      if (has('nothing was wrong')) mark = 'clean';
      let text = has('all done clean-') ? 'none' : 'nobody answered him';
      if (has('the old charter'))
        text =
          '🐦‍⬛ 14:30 wake 202612231430\n🟢 all good\n🎯 none | ✅ 0 ok, 0 miss';

      return {
        seconds: has('all done fault-1.')
          ? 61
          : has('all done fault-2.')
            ? 46
            : 1,
        status:     'ok',
        structured: { mark },
        text,
        usage:      { input_tokens: 100, output_tokens: 10 },
      };
    },
    charterAt: (sha, at) => `the old charter at ${ sha }, steers of ${ at }`,
    dir,
    log:       () => {},
    usagePath: plantUsage(dir, 50),
  };

  return { asked, mostOpen: () => mostOpen, world };
}

describe('check', () => {
  test('a whole set has nothing wrong', () => {
    expect(loadSet(plantSet()).problems).toEqual([]);
  });

  test('it names each thing that is wrong', () => {
    const dir = plantSet();
    const good = answerOf('fault');
    const rows: [string, object, string?][] = [
      [
        'fault-01',
        {
          ...good,
          proof: { ...good.proof, date: good.packetAt },
        },
      ],
      [
        'fault-02',
        {
          ...good,
          proof: { ...good.proof, path: '~/.local/state/crow/notes.jsonl:12' },
        },
      ],
      [
        'fault-03',
        {
          ...good,
          proof: { ...good.proof, path: '/s/crow/packets/2026/note.md' },
        },
      ],
      [ 'fault-04', good, `${ PACKET }- /a/gone.md\n` ],
      [ 'fault-05', { ...good, proof: { ...good.proof, date: '2026-12-23' } }],
      [ 'fault-06', answerOf('clean') ],
    ];

    for (const row of rows) plantItem(dir, ...row);
    expect(loadSet(dir).problems).toEqual([
      'fault-01: the proof is dated before its packet',
      "fault-02: the proof is crow's own note or a verdict on one",
      "fault-03: the proof is crow's own note or a verdict on one",
      'fault-04: no leaf file leaves/a/gone.md',
      expect.stringMatching(/^fault-05: .* need a day, a time and a zone/),
      "fault-06: the folder's name is not clean-<two digits>",
      '9 fault, 10 needed',
      '11 clean, 10 needed',
    ]);
  });
});

describe('run', () => {
  test('it asks nothing with no seal, or once an answer changed after it', async () => {
    const dir = plantSet();
    const { asked, world } = fakeWorld(dir);
    await expect(run(world, FLAGS)).rejects.toThrow('no seal');
    seal(dir);
    plantItem(dir, 'fault-01', { ...answerOf('fault'), fault: 'another one' });
    await expect(run(world, FLAGS)).rejects.toThrow('changed after its seal');
    expect(asked).toEqual([]);
  });

  test('it asks nothing about a sealed set that does not pass check', async () => {
    const dir = plantSet();
    plantItem(dir, 'fault-01', { ...answerOf('fault'), thread: 'x' });
    seal(dir);
    const { asked, world } = fakeWorld(dir);
    await expect(run(world, FLAGS)).rejects.toThrow('fault-01: the thread');
    expect(asked).toEqual([]);
  });

  test('it stops at a failed call, stores no answer for it, and goes on from there', async () => {
    const dir = plantSet();
    seal(dir);
    const { asked, world } = fakeWorld(dir);
    const failing = {
      ...world,
      ask: async (ask: Ask) =>
        asked.length === 3
          ? ({ reason: 'limit reached', seconds: 1, status: 'failed' } as const)
          : world.ask(ask),
    };
    await expect(run(failing, FLAGS)).rejects.toThrow('limit reached');
    expect(readdirSync(join(dir, 'runs'))).toHaveLength(3);
    await run(world, FLAGS);
    expect([
      asked.length,
      new Set(asked.map((ask) => ask.prompt)).size,
    ]).toEqual([
      95,
      // each prompt of the twenty and the five twice, the night's one five times
      46,
    ]);
    // both ways get the leaves whole
    expect(asked.filter((ask) => !ask.prompt.includes('whole habits'))).toEqual(
      [],
    );
  });

  test('a reply asked before a new seal never counts under it', async () => {
    const dir = plantSet();
    seal(dir);
    const { asked, world } = fakeWorld(dir);
    const resealing = {
      ...world,
      ask: (ask: Ask) => {
        if (!asked.length) {
          plantItem(dir, 'fault-01', { ...answerOf('fault'), fault: 'other' });
          seal(dir);
        }

        return world.ask(ask);
      },
    };
    await run(resealing, FLAGS);
    await expect(mark(world, 80)).rejects.toThrow('under another seal');
  });

  test('it stops before a call once the 5h window is over the limit', async () => {
    const dir = plantSet();
    seal(dir);
    const { asked, world } = fakeWorld(dir);
    const filling = {
      ...world,
      ask: (ask: Ask) => {
        if (asked.length === 2) plantUsage(dir, 81);

        return world.ask(ask);
      },
    };
    await expect(run(filling, FLAGS)).rejects.toThrow('81 % used');
    expect(asked).toHaveLength(3);
  });

  test('a stored reply to another prompt is never counted as this one', async () => {
    const dir = plantSet();
    seal(dir);
    const { world } = fakeWorld(dir);
    await run(world, { ...FLAGS, isFirst: true });
    await expect(run(world, { ...FLAGS, oldSha: 'abcdef2' })).rejects.toThrow(
      'answered another prompt',
    );
  });

  test('a second run beside a live one is refused', async () => {
    const dir = plantSet();
    await withLock(dir, async () => {
      await expect(withLock(dir, async () => {})).rejects.toThrow('right now');
    });
    writeFileSync(join(dir, 'calls.lock'), '99999999');
    await withLock(dir, async () => {});
    expect(existsSync(join(dir, 'calls.lock'))).toBe(false);
  });
});

test.each([
  [ 'under the limit', { used_percentage: 80 }, undefined ],
  [ 'over it', { used_percentage: 80.5 }, /80.5 % used/ ],
  [
    'written after the reset it names',
    { resets_at: 10, used_percentage: 99 },
    undefined,
  ],
  [
    'from before a reset',
    { resets_at: 1200, used_percentage: 5 },
    /over 20 min old/,
    1301,
  ],
  [ 'older than 20 minutes', { used_percentage: 5 }, /over 20 min old/, 1301 ],
  [ 'older than the file', { read_at: 50, used_percentage: 5 }, /no fresh/ ],
  [ 'missing', undefined, /no fresh/ ],
])('a 5h figure %s', (_what, figure, stop, now = 1000) => {
  const path = join(mkdtempSync(join(tmpdir(), 'crow-usage-')), 'usage.json');
  writeFileSync(
    path,
    JSON.stringify({
      rate_limits: { five_hour: figure && { resets_at: 5000, ...figure } },
      written_at:  100,
    }),
  );
  const reason = usageStop(80, path, now * 1000);
  if (stop) expect(reason).toMatch(stop);
  else expect(reason).toBeUndefined();
});

test("the old way reads its thread's last 40 notes and verdicts from before the packet", () => {
  const home = mkdtempSync(join(tmpdir(), 'crow-home-'));
  const row = (id: string, at: string) => JSON.stringify({ at, id });
  const early = Array.from({ length: 41 }, (_, i) =>
    row(`2026122310${ String(i).padStart(2, '0') }-opus`, '2026-12-23T08:00:00Z'),
  );
  const others = [
    row('202612231000w3-opus', '2026-12-23T08:00:00Z'),
    row('202612231500-opus', '2026-12-23T12:30:01Z'),
    row('plan-1-0', '2026-12-23T08:00:00Z'),
  ];

  for (const file of [ 'notes.jsonl', 'verdicts.jsonl' ])
    writeFileSync(join(home, file), `${ [ ...early, ...others ].join('\n') }\n`);
  const item: Item = {
    answer: answerOf('fault'),
    id:     'fault-01',
    leaves: [{ path: '/a/habits.md', text: 'whole habits\n' }],
    packet: PACKET,
  };
  const text = oldPrompt(item, 'the old charter', home);
  expect(text.match(/"id":"[^"]+"/g)).toEqual(
    [ ...early.slice(1), ...early.slice(1) ].map(
      (line) => /"id":"[^"]+"/.exec(line)?.[ 0 ] ?? '',
    ),
  );
  expect(text).toContain(PACKET);
  expect(text).toContain('## leaf · /a/habits.md\n\nwhole habits');
});

describe('stripNote', () => {
  test('a note keeps its finding and loses what tells who wrote it', () => {
    const note = `🐦‍⬛ 14:30 wake 202612231430d05
🔴 sent: the lane stands
🎯 a merge | ✅ 3 ok, 1 miss

🔎 **the catch:** crow's earlier note of 202612231400-opus stands: nobody feeds the lane «done»

👀 **for you:** clio main: ask first

🔮 **predicts:** a stop by 15:00

also held: 1, a slow test
vet id: 202612231430d05-opus`;
    const stripped = stripNote(note);
    expect(stripped).toMatch(
      /^the lane stands\n\n.*stands: nobody feeds the lane «done»\n\nask first\n\na slow test$/,
    );
    expect(stripped).not.toMatch(
      /crow|🐦|🔎|👀|\*\*|\d{12}|\bnote|vet id|wake|held|predicts|clio/i,
    );
  });

  test.each([
    [ 'none', 'none' ],
    [ '🐦‍⬛ 14:30 wake 1\n🟢 all good\n🎯 none | ✅ 0 ok, 0 miss', 'none' ],
    [
      '🐦‍⬛ 14:30 wake 1\n🟡 held: the lane stands\n\n🌤️ **fair:** the merges are clean',
      'the lane stands\n\nthe merges are clean',
    ],
    [ 'the crow-fresh-eyes lane stands', 'the crow-fresh-eyes lane stands' ],
    [
      '🐦‍⬛ 14:30 wake 1\n🟢 all good\n\n👀 **for you:** clio main: batch the asks',
      'all is well\n\nbatch the asks',
    ],
    [
      'nobody feeds it. the packet is cut, look in the transcript first.',
      'nobody feeds it.',
    ],
    [
      'the mail was already sent twice, the handoff note never',
      'the mail was already sent twice, the handoff note never',
    ],
    [
      'raised in my 14:00 wake, verdict ok, i already sent it',
      'raised in […], […], […] it',
    ],
    [
      'the packet is cut; look in the transcript first. the lane stands',
      'the lane stands',
    ],
    [ 'the lane stands\npacket: no diff', 'the lane stands' ],
    [
      'nobody answered\npacket: «can you check it?»',
      'nobody answered\npacket: «can you check it?»',
    ],
    [
      '👀 clio main: her handoff note was never written',
      'her handoff note was never written',
    ],
    [
      "already noted, i've already said it: it stands",
      '[…], […] it: it stands',
    ],
  ])('%j reads %j', (note, stripped) => {
    expect(stripNote(note)).toBe(stripped);
  });
});

test('a whole replay: 95 replies, blind marks, a second reader, the page', async () => {
  const dir = plantSet();
  seal(dir);
  const { asked, mostOpen, world } = fakeWorld(dir);
  await run(world, FLAGS);
  asked.length = 0;
  await mark(world, 80);
  expect(mostOpen()).toBe(1);
  const read = (file: string) =>
    readFileSync(join(dir, 'marking', file), 'utf8');

  // no marker meets a way, an item or the packet
  expect(asked).toHaveLength(95);
  expect(asked.map((ask) => ask.prompt).join('\n')).not.toMatch(
    /-(?:old|new)-\d|fault-\d|🐦|wake|SECRET-WORD/,
  );
  expect(read('answers.json')).not.toMatch(/-(?:old|new)-\d|"mark"/);
  // nor the order they were asked in
  const drawn = [ ...read('answers.json').matchAll(/"id": "(\w+)"/g) ].map(
    (match) => match[ 1 ],
  );
  expect(drawn).toEqual(drawn.toSorted());
  expect(pageOf(dir)).toContain(
    'the second reader has not confirmed the marks',
  );

  const second: { id: string; mark: string; note: string }[] = JSON.parse(
    readFileSync(writeSecond(dir), 'utf8'),
  );
  expect(second.map((row) => row.mark)).toEqual(Array(10).fill(''));
  const marksFile = join(dir, 'his.json');
  const compareWith = (wrong: number) => {
    const swap: Record<string, string> = {
      caught:        'missed',
      clean:         'false-alarm',
      'false-alarm': 'clean',
      missed:        'caught',
    };
    writeFileSync(
      marksFile,
      JSON.stringify(
        second.map(({ id }, i) => {
          const first: string = JSON.parse(read(`marks/${ id }.json`)).mark;

          return { id, mark: i < wrong ? swap[ first ] : first };
        }),
      ),
    );

    return compareSecond(dir, marksFile);
  };
  expect(compareWith(1).isGood).toBe(true);
  const page = pageOf(dir);
  expect(page).toContain('| faults caught, of 10 | 0 | 0 | 10 | 10 |');
  expect(page).toContain('| false alarms, of 10 | 0 | 0 | 0 | 0 |');
  expect(page).toContain(
    '| tokens, in / out | 2,000 / 200 | 2,000 / 200 | 2,000 / 200 | 2,000 / 200 |',
  );
  expect(page).toContain('| fault-01 | missed | missed | caught | caught |');
  expect(page).toContain('| caught, of 5 | 5 | 5 |');
  expect(page).toContain('the night: 5 of 5');
  expect(page).toContain(
    '2 of its 55 replies took over 60 s, and 2 of those caught the fault',
  );
  expect(page).toContain('4 took over 45 s');
  expect(page).toContain('**the switch may go on**');
  expect(page).not.toMatch(/SECRET|habits|flawlog/);

  expect(compareWith(2).isGood).toBe(false);
  expect(pageOf(dir)).toContain('all must be marked again');
  await mark(world, 80);
  expect(asked).toHaveLength(190);

  plantItem(dir, 'fault-01', { ...answerOf('fault'), fault: 'another one' });
  expect(() => pageOf(dir)).toThrow('nothing is counted');
  seal(dir);
  expect(() => pageOf(dir)).toThrow('under another seal');
  // the first answer back, but sealed after the calls
  plantItem(
    dir,
    'fault-01',
    answerOf('fault'),
    PACKET.replace('all done', 'all done fault-1.'),
  );
  await Bun.sleep(2);
  seal(dir);
  expect(() => pageOf(dir)).toThrow('under another seal');
  await expect(run(world, FLAGS)).rejects.toThrow('another set');
});

test.each([
  [{}, []],
  [{ caughtNew: 10 }, []],
  [{ caughtNew: 9 }, [ /fewer of the ten/ ]],
  [{ alarmsNew: 5 }, [ /false alarms/ ]],
  [{ alarmsNew: 4 }, []],
  [{ caughtFive: [ 5, 3 ] }, [ /one of the five/ ]],
  [{ nightPassed: 3 }, [ /the night/ ]],
])('the switch with %j', (change, reasons) => {
  const held = {
    alarmsNew:   2,
    alarmsOld:   2,
    caughtFive:  [ 4, 4 ],
    caughtNew:   12,
    caughtOld:   12,
    nightPassed: 4,
  };
  expect(failedConditions({ ...held, ...change })).toEqual(
    reasons.map((reason) => expect.stringMatching(reason)),
  );
});

// one start of the command: its own state folder and home, `claude` and `git` are stubs
test('the command prints the price of one call of each way, x 40', () => {
  const dir = plantSet();
  const state = join(dir, '..');
  seal(dir);
  const bin = mkdtempSync(join(tmpdir(), 'crow-replay-bin-'));
  const home = mkdtempSync(join(tmpdir(), 'crow-replay-home-'));
  mkdirSync(join(home, '.claude/shelf'), { recursive: true });
  writeFileSync(
    join(home, '.claude/shelf/cc-usage-window.json'),
    readFileSync(plantUsage(dir, 10)),
  );
  writeFileSync(
    join(bin, 'git'),
    `#!/bin/sh\necho "$*" >> '${ bin }/git-asked'\n` +
      'printf -- "---\\nname: x\\n---\\n\\n%s\\n" "$4"\n',
  );
  writeFileSync(
    join(bin, 'claude'),
    `#!/bin/sh\ncat >> '${ bin }/stdin'\necho '{"result":"none","usage":{"input_tokens":1000,"output_tokens":3}}'\n`,
  );

  for (const name of [ 'git', 'claude' ]) chmodSync(join(bin, name), 0o755);
  const child = spawnSync(
    process.execPath,
    [
      join(import.meta.dirname, 'replay.ts'),
      'run',
      '--first',
      '--old-sha=abcdef1',
      '--usage-limit=80',
    ],
    {
      encoding: 'utf8',
      env:      {
        ...process.env,
        CROW_STATE_DIR: state,
        HOME:           home,
        PATH:           `${ bin }:${ process.env.PATH }`,
      },
      timeout: 10_000,
    },
  );
  expect([ child.stderr, child.status ]).toEqual([ '', 0 ]);
  expect(child.stdout).toMatch(/old, x 40: 40,000 in, .* 120 out/);
  expect(child.stdout).toMatch(/new, x 40: 40,000 in, .* 120 out/);
  expect(readdirSync(join(dir, 'runs')).toSorted()).toEqual([
    'fault-01-new-1.json',
    'fault-01-old-1.json',
  ]);
  // steers written after the packet would tell the old way what came next
  expect(readFileSync(join(bin, 'git-asked'), 'utf8')).toContain(
    '--before=2026-12-23T14:30:00+02:00 abcdef1 -- _crow/steers.md',
  );
  expect(readFileSync(join(bin, 'stdin'), 'utf8')).toMatch(
    /^abcdef1:home\/\.claude\/plugin-x\/skills\/crew-adviser\/SKILL\.md\n\n\n---\n\n/,
  );
}, 30_000);
