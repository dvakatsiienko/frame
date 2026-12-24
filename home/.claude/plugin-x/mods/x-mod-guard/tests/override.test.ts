import type { On } from 'claude-code';

import { TOUCH_READ } from '../hooks/script-line.ts';
import { answerPrompts } from './said.ts';
import { type Engine, expect, mock, test } from './shared-boot.ts';
import { liveStore } from './store.ts';

// the off switch: «operator-override all [until HH:MM]» or the band's 🔓 press turns the floor to warn-only, plain rm and the
// brake aside; it is read first, fails open, ends at his word, and logs every call it passed
const SID = 'o1o1o1o1-0000';
const NOW = Date.parse('2026-11-07T14:00:00.000Z');
const REAL = '/real-home/.local/state/x/operator-override.json';
const LOG = '/real-home/.local/state/x/operator-override.log';
const REGISTRY = '/planted-home/.claude/sessions/9.json';
const ROW = JSON.stringify({ kind: 'interactive', pid: 9, sessionId: SID });

type World = {
  brake?:     string;
  files?:     Record<string, string>;
  // the pid ps answers for: running, or gone
  isPidGone?: boolean;
  // the judge's first read, planted to throw or to answer 5 s late
  cwd?:       'throws' | 'slow';
  // the session's id now: a `/clear` mints a new one for the same process
  sid?:       string;
  // dima's ticks, as x-mod-stash keeps them
  ticks?:     { at: number; id: string; targets: string[]; text: string }[];
  // how long before NOW he last touched the Mac, 2 s unless a row says; or how its device read goes wrong
  touch?:     number | 'fails' | 'hangs' | 'names no device';
  // the device he touched, by its page and use: a keyboard unless a row says
  device?:    string;
};

function world(on: On, opts: World = {}) {
  const clock = mock.clock(on, { now: NOW });
  liveStore(on);
  answerPrompts(on);
  const files: Record<string, string> = {
    [ REGISTRY ]: ROW,
    ...opts.files,
  };
  const ran: string[] = [];
  const logged: string[] = [];
  on('state.get', (_$, e, next) =>
    e.plugin === 'x-mod-stash' && e.key === 'ticks'
      ? { value: { value: opts.ticks ?? [], version: 1 } }
      : next(e),
  );
  on('session.id', () => ({ value: opts.sid ?? SID }));
  on('session.cwd', async () => {
    if (opts.cwd === 'throws') return { deny: 'planted throw' };
    if (opts.cwd === 'slow') await clock.sleep(5000);

    return { value: '/repo' };
  });
  on('env.get', (_$, e) =>
    e.name === 'HOME' ? { value: '/planted-home' } : { value: undefined },
  );
  const spawned: string[] = [];
  const reads: string[] = [];
  on('process.run', async (_$, e) => {
    spawned.push(e.argv[ 0 ] ?? '');
    const answer = (exitCode: number, stdout = '') => ({
      value: {
        exitCode,
        isStderrTruncated: false,
        isStdoutTruncated: false,
        stderr:            '',
        stdout,
      },
    });
    if (e.argv[ 2 ] === TOUCH_READ) {
      const { device = '1 6', touch = 2_000 } = opts;
      reads.push(TOUCH_READ);
      if (touch === 'names no device') return answer(0);
      if (touch === 'fails') return answer(1, touchRow(device, NOW));
      if (touch === 'hangs') {
        await clock.sleep(e.init?.timeoutMs ?? 30_000);

        return { deny: 'planted timeout' };
      }

      return answer(0, touchRow(device, NOW - touch));
    }
    if (e.argv[ 0 ] === 'sh') {
      if (e.argv[ 5 ] === LOG) logged.push(e.argv[ 4 ] ?? '');

      return answer(0);
    }
    if (e.argv[ 0 ] === 'id')
      return answer(0, 'dima:********:501:20::0:0:Dima:/real-home:/bin/zsh\n');
    // ps -o lstart= -p 9: the session's start, or nothing for a pid that no longer runs
    if (e.argv[ 0 ] === 'ps')
      return opts.isPidGone ? answer(1) : answer(0, `${ START }\n`);
    if (e.argv.includes('land-on-main') && e.argv.includes('--brake-check'))
      return answer(
        0,
        JSON.stringify({
          data: {
            brake:       opts.brake ?? '',
            holds:       [],
            holdsUnread: '',
          },
        }),
      );

    return answer(1);
  });
  on('fs.exists', (_$, e) => ({
    value: Object.keys(files).some((f) => f.startsWith(e.path)),
  }));
  on('fs.list', (_$, e) => {
    return {
      value: Object.keys(files)
        .filter((f) => f.startsWith(`${ e.path }/`))
        .map((f) => ({
          isLink:  false,
          kind:    'file' as const,
          mtimeMs: 0,
          name:    f.slice(e.path.length + 1),
          size:    1,
        })),
    };
  });
  on('fs.read', (_$, e) => {
    const body = files[ e.path ];

    return body === undefined ? { deny: 'no such file' } : { value: body };
  });
  on('fs.write', (_$, e) => {
    files[ e.path ] = e.text;

    return { value: undefined };
  });
  on('ui.log', () => ({ value: undefined }));
  on('tool.call', (_$, e) => {
    ran.push('command' in e ? String(e.command) : e.tool);

    return { result: {}, text: 'ran' };
  });

  return { clock, files, logged, opts, ran, reads, spawned };
}

// a device's row as the Mac's log gives it, local time
const touchRow = (device: string, at: number) => {
  const t = new Date(at);
  const day = [ t.getFullYear(), t.getMonth() + 1, t.getDate() ];

  return `${ device } ${ day.join('-') } ${ t.toTimeString().slice(0, 8) }.000000\n`;
};

// a session's first typed prompt is read like any other here: the switch works from the first
const say = ($: Engine, text: string, kind = 'composer') =>
  $.prompt.submit({
    origin: { kind } as { kind: 'composer' },
    text,
    wait:   false,
  });
const bash = ($: Engine, command: string) =>
  $.tool.call({ command, run_in_background: true, tool: 'Bash' });
const grant = (files: Record<string, string>) =>
  JSON.parse(files[ REAL ] ?? '{}').all as
    | { at?: string; by?: string; sid?: string; until?: string }
    | undefined;
const START = 'Sat Nov  7 13:00:00 2026';
const ALL_ON = JSON.stringify({
  all: { at: '2026-11-07T13:00:00.000Z', by: 'word', pid: 9, start: START },
});

test('«operator-override all» turns the switch on until this session ends', async ($, on) => {
  const { files } = world(on);
  await say($, 'operator-override all');
  expect(grant(files)).toEqual({
    at:    '2026-11-07T14:00:00.000Z',
    by:    'word',
    pid:   9,
    start: START,
  });
});

/* his own hand (FRM-773): a line a script sent into the pane reads as his typing, so opening takes a touch of the Mac */
const hc = (words: string) => `<hc from="t1p0 tilde">${ words }</hc>`;
const shut = (why: string) => [
  expect.stringContaining(
    `only dima's own hand opens it, so the switch did not move: ${ why }`,
  ),
];

for (const [ words, touch, why ] of [
  [ 'operator-override all', 11_000, 'the Mac was not touched' ],
  [ 'operator-override all', -3_600_000, 'the Mac was not touched' ],
  [ 'operator-override prs', 60_000, 'the Mac was not touched' ],
  [ '/clio:shift tonight', 60_000, 'the Mac was not touched' ],
  [ hc('operator-override all'), 2_000, 'a script sent it' ],
  [
    `<system-reminder>\na note\n</system-reminder>\n${ hc('operator-override prs') }`,
    2_000,
    'a script sent it',
  ],
  [ 'operator-override all', 'fails', "the Mac's devices did not read" ],
  [
    'operator-override all',
    'names no device',
    "the Mac's devices did not read",
  ],
] as const)
  test(`«${ words }», last touch ${ touch }: the switch stays shut, the line says why`, async ($, on) => {
    const { files } = world(on, { touch });
    const r = await say($, words);
    expect([ files[ REAL ], r.context ]).toEqual([ undefined, shut(why) ]);
  });

test('a device read that hangs is dropped at 2 s: shut, the next command judged as before', async ($, on) => {
  const { clock, files, ran } = world(on, { touch: 'hangs' });
  const said = say($, 'operator-override all');
  await clock.advance(2_000);
  expect([ files[ REAL ], (await said).context ]).toEqual([
    undefined,
    shut("the Mac's devices did not read"),
  ]);
  const refused = await bash($, 'git reset --hard');
  await bash($, 'ls');
  expect([ refused.deny !== undefined, ran ]).toEqual([ true, [ 'ls' ]]);
});

for (const [ name, device ] of [
  [ 'keyboard', '1 6' ],
  [ 'mouse', '1 2' ],
  [ 'trackpad', '13 12' ],
] as const)
  test(`a ${ name } touched 9 s before opens it`, async ($, on) => {
    const { files } = world(on, { device, touch: 9_000 });
    await say($, 'operator-override all');
    expect(grant(files)?.by).toBe('word');
  });

test('a light sensor’s event is no touch', async ($, on) => {
  const { files } = world(on, { device: '65280 4' });
  await say($, 'operator-override all');
  expect(files[ REAL ]).toBeUndefined();
});

// `hc send` into a bg session's attach pane arrives as `bridge`, as his phone does
test('a wrapped line coming as from his phone stays shut', async ($, on) => {
  const { files } = world(on);
  const r = await say($, hc('operator-override all'), 'bridge');
  expect([ files[ REAL ], r.context ]).toEqual([
    undefined,
    shut('a script sent it'),
  ]);
});

// a note's close quoted inside the wrapper cuts the wrapper's head off, so its tail alone is left to tell
test('a wrapped shift line that quotes a note’s close opens nothing', async ($, on) => {
  const { files } = world(on);
  const note = '<system-reminder>\na note\n</system-reminder>\n';
  await say($, note + hc('</system-reminder>\n/clio:shift tonight'));
  expect(files[ REAL ]).toBeUndefined();
});

test('from his phone it opens with no read of the Mac', async ($, on) => {
  const { files, reads } = world(on, { touch: 60_000 });
  await say($, 'operator-override all', 'bridge');
  expect([ grant(files)?.by, reads ]).toEqual([ 'word', []]);
});

test('a prompt that asks nothing of the switch reads no device', async ($, on) => {
  const { reads } = world(on);
  await say($, 'fix the test');
  expect(reads).toEqual([]);
});

test("open already, a script's line moves nothing", async ($, on) => {
  const { files } = world(on, {
    files: { [ REAL ]: ALL_ON },
    touch: 60_000,
  });
  await say($, 'operator-override all until 18:30');
  await say($, hc('operator-override prs'));
  expect(files[ REAL ]).toBe(ALL_ON);
});

for (const words of [ 'operator-override off', hc('operator-override off') ])
  test(`«${ words }» closes it with no touch`, async ($, on) => {
    const { files } = world(on, {
      files: { [ REAL ]: ALL_ON },
      touch: 60_000,
    });
    await say($, words);
    expect(files[ REAL ]).toBe('{}');
  });

for (const [ where, row ] of [
  [ 'a bg session', JSON.stringify({ kind: 'bg', pid: 9, sessionId: SID }) ],
  [ 'a session with no registry row', '{}' ],
] as const)
  test(`«operator-override off» in ${ where } closes it`, async ($, on) => {
    const { files } = world(on, {
      files: { [ REAL ]: ALL_ON, [ REGISTRY ]: row },
    });
    await say($, 'operator-override off');
    expect(files[ REAL ]).toBe('{}');
  });

test('a flip lands in the log, naming where the words came from', async ($, on) => {
  const { logged } = world(on);
  await say($, 'operator-override all');
  expect(JSON.parse(logged[ 0 ] ?? '{}')).toMatchObject({
    scope: 'all',
    what:  `flipped all from composer in session ${ SID }`,
  });
});

test('«operator-override all until 18:30» ends at the next 18:30, local', async ($, on) => {
  const { files } = world(on);
  await say($, 'Operator override all until 18:30.');
  const until = new Date(grant(files)?.until ?? '');
  expect([ until.getHours(), until.getMinutes(), until.getTime() > NOW ]).toEqual(
    [ 18, 30, true ],
  );
});

test('an until already past today ends at that time tomorrow', async ($, on) => {
  const { files } = world(on);
  const hour = (new Date(NOW).getHours() + 23) % 24;
  await say(
    $,
    `operator-override all until ${ String(hour).padStart(2, '0') }:00`,
  );
  const until = Date.parse(grant(files)?.until ?? '');
  expect([ until > NOW, until - NOW <= 24 * 60 * 60 * 1000 ]).toEqual([
    true,
    true,
  ]);
});

test('his phrase through a bg composer moves nothing: a spawn prompt reads the same', async ($, on) => {
  const { files } = world(on, {
    files: {
      [ REGISTRY ]: JSON.stringify({ kind: 'bg', pid: 9, sessionId: SID }),
    },
  });
  await say($, 'operator-override all');
  expect(grant(files)).toBeUndefined();
});

test('«operator-override off» ends it', async ($, on) => {
  const { files } = world(on, { files: { [ REAL ]: ALL_ON } });
  await say($, 'operator-override off');
  expect(files[ REAL ]).toBe('{}');
});

const FLOOR = [
  'git push --force origin main',
  'git reset --hard',
  'git branch -D old',
  'pkill -f vite',
  'git commit --no-verify -m x -- a.ts',
];

for (const command of FLOOR) {
  test(`off, the floor refuses: ${ command }`, async ($, on) => {
    const { ran } = world(on);
    expect([ (await bash($, command)).deny !== undefined, ran ]).toEqual([
      true,
      [],
    ]);
  });
  test(`on, the floor runs with a warn and a log line: ${ command }`, async ($, on) => {
    const { logged, ran } = world(on, { files: { [ REAL ]: ALL_ON } });
    const r = await bash($, command);
    expect([
      r.deny,
      ran,
      JSON.stringify(r.context ?? []).includes('operator-override is on'),
      logged.some((l) => l.includes(`let through: ${ command }`)),
    ]).toEqual([ undefined, [ command ], true, true ]);
  });
}

test('on, plain rm stays refused with the trash door', async ($, on) => {
  const { ran } = world(on, { files: { [ REAL ]: ALL_ON } });
  const r = await bash($, 'rm x');
  expect([ r.deny?.includes('trash'), ran ]).toEqual([ true, []]);
});

// FRM-729 E: a herdr close whose target the guard cannot read ends whatever herdr picks, so the switch never opens it
const UNREADABLE = [
  'herdr-app do tab.close',
  'herdr-app do tab.close --id $T',
  `herdr-app do tab.close '{"id":`,
];

for (const command of UNREADABLE) {
  test(`on, an unreadable herdr close stays refused, its door named: ${ command }`, async ($, on) => {
    const { ran } = world(on, { files: { [ REAL ]: ALL_ON } });
    const r = await bash($, command);
    expect([ r.deny?.includes('orbit ask for dima’s tick'), ran ]).toEqual([
      true,
      [],
    ]);
  });
  test(`on, his tick quoting the unreadable close runs it once: ${ command }`, async ($, on) => {
    const { ran } = world(on, {
      files: { [ REAL ]: ALL_ON },
      ticks: [
        {
          at:      NOW - 1,
          id:      'o4',
          targets: [ command ],
          text:    `⚠️ close the probe tab: \`${ command }\``,
        },
      ],
    });
    const first = await bash($, command);
    const second = await bash($, command);
    expect([
      first.deny,
      second.deny?.includes('orbit ask'),
      ran.length,
    ]).toEqual([ undefined, true, 1 ]);
  });
}

// the same close in a skill's load (skillRuns below): PreToolUse never fires for it
test("on, an unreadable herdr close in a skill's load stays blocked", async ($, on) => {
  world(on, { files: { [ REAL ]: ALL_ON } });
  on('classic.PreSkillShellCommand', () => ({}));
  expect((await skillRuns($, 'herdr-app do tab.close')).block).toContain(
    'orbit ask',
  );
});
test("on, his tick quoting the close opens it in a skill's load", async ($, on) => {
  const command = 'herdr-app do tab.close';
  world(on, {
    files: { [ REAL ]: ALL_ON },
    ticks: [
      {
        at:      NOW - 1,
        id:      'o4',
        targets: [ command ],
        text:    `\`${ command }\``,
      },
    ],
  });
  on('classic.PreSkillShellCommand', () => ({}));
  expect((await skillRuns($, command)).block).toBeUndefined();
});

test("his tick on a skill's load command that a hook below blocks stands for the next one", async ($, on) => {
  const command = 'herdr-app do tab.close';
  world(on, {
    files: { [ REAL ]: ALL_ON },
    ticks: [
      {
        at:      NOW - 1,
        id:      'o4',
        targets: [ command ],
        text:    `\`${ command }\``,
      },
    ],
  });
  const below = [ 'blocked below', undefined, undefined ];
  on('classic.PreSkillShellCommand', () => ({ block: below.shift() }));
  const blocks = [];

  for (let i = 0; i < 3; i++) blocks.push((await skillRuns($, command)).block);
  expect([ blocks[ 0 ], blocks[ 1 ], blocks[ 2 ]?.includes('orbit ask') ]).toEqual([
    'blocked below',
    undefined,
    true,
  ]);
});

test('on, a readable herdr close runs with a warn as before', async ($, on) => {
  const { ran } = world(on, { files: { [ REAL ]: ALL_ON } });
  const r = await bash($, 'hc kill t5');
  expect([
    r.deny,
    ran,
    JSON.stringify(r.context ?? []).includes('operator-override is on'),
  ]).toEqual([ undefined, [ 'hc kill t5' ], true ]);
});

test('on, a raw merge runs while the brake is off', async ($, on) => {
  const { ran } = world(on, { files: { [ REAL ]: ALL_ON } });
  expect((await bash($, 'gh pr merge 5 --squash')).deny).toBeUndefined();
  expect(ran).toEqual([ 'gh pr merge 5 --squash' ]);
});

test('on, the brake still stops a raw merge', async ($, on) => {
  const { ran } = world(on, {
    brake: 'revert on main',
    files: { [ REAL ]: ALL_ON },
  });
  const r = await bash($, 'gh pr merge 5 --squash');
  expect([ r.deny?.includes('the brake is on'), ran ]).toEqual([ true, []]);
});

test('on, a release of the brake stays refused', async ($, on) => {
  const { ran } = world(on, { files: { [ REAL ]: ALL_ON } });
  const r = await bash($, 'x lane merge-auto 5 --release-brake --dima-ok 5');
  expect([ r.deny?.includes('brake'), ran ]).toEqual([ true, []]);
});

test('on, a check that throws lets ls run with a warn', async ($, on) => {
  const { ran } = world(on, { cwd: 'throws', files: { [ REAL ]: ALL_ON } });
  const r = await bash($, 'ls');
  expect([ r.deny, ran, JSON.stringify(r.context ?? []) ]).toEqual([
    undefined,
    [ 'ls' ],
    expect.stringContaining('ran unchecked'),
  ]);
});

test('on, a check that throws still refuses an unreadable herdr close', async ($, on) => {
  const { ran } = world(on, { cwd: 'throws', files: { [ REAL ]: ALL_ON } });
  const r = await bash($, 'herdr-app do tab.close');
  expect([ r.deny?.includes('orbit ask'), ran ]).toEqual([ true, []]);
});

test('on, a check that throws still refuses plain rm', async ($, on) => {
  const { ran } = world(on, { cwd: 'throws', files: { [ REAL ]: ALL_ON } });
  expect([ (await bash($, 'rm -rf x')).deny?.includes('trash'), ran ]).toEqual([
    true,
    [],
  ]);
});

test('on, a check that hangs past 2 s lets ls run', async ($, on) => {
  const { clock, ran } = world(on, {
    cwd:   'slow',
    files: { [ REAL ]: ALL_ON },
  });
  const call = bash($, 'ls');
  await clock.advance(2000);
  expect([ (await call).deny, ran ]).toEqual([ undefined, [ 'ls' ]]);
  await clock.advance(3000);
});

test('off, a check that throws lets ls run with a loud line', async ($, on) => {
  const { ran } = world(on, { cwd: 'throws' });
  const r = await bash($, 'ls');
  expect([ r.deny, ran, JSON.stringify(r.context ?? []) ]).toEqual([
    undefined,
    [ 'ls' ],
    expect.stringContaining('ran unchecked'),
  ]);
});

// FRM-703 H10: the switch's store path is read once a process, never an `id` spawn a call
test('three calls cost at most one user record read', async ($, on) => {
  const { spawned } = world(on);

  for (const command of [ 'ls', 'pwd', 'ls -a' ]) await bash($, command);
  expect(spawned.filter((s) => s === 'id').length).toBeLessThan(2);
});

test('a bare all grant ends with its session: a pid that no longer runs reads off', async ($, on) => {
  const { ran } = world(on, { files: { [ REAL ]: ALL_ON }, isPidGone: true });
  expect((await bash($, 'git reset --hard')).deny).toBeDefined();
  expect(ran).toEqual([]);
});

test('a bare all grant lives past /clear: a new session id keeps it on', async ($, on) => {
  const { ran } = world(on, {
    files: { [ REAL ]: ALL_ON },
    sid:   'n2n2n2n2-0000',
  });
  expect((await bash($, 'git reset --hard')).deny).toBeUndefined();
  expect(ran).toEqual([ 'git reset --hard' ]);
});

test('a bare all grant whose pid was reused reads off', async ($, on) => {
  const { files, ran } = world(on);
  files[ REAL ] = JSON.stringify({
    all: {
      at:    '2026-11-07T13:00:00.000Z',
      by:    'word',
      pid:   9,
      start: 'Fri Nov  6 09:00:00 2026',
    },
  });
  expect((await bash($, 'git reset --hard')).deny).toBeDefined();
  expect(ran).toEqual([]);
});

for (const command of [
  'gh pr merge 5 --squash',
  'x lane merge-auto 5 --release-brake --dima-ok 5',
  '/bin/rm -rf x',
  'find . -name "*.map" -delete',
])
  test(`on, a check that hangs still refuses: ${ command }`, async ($, on) => {
    const { clock, ran } = world(on, {
      cwd:   'slow',
      files: { [ REAL ]: ALL_ON },
    });
    const call = bash($, command);
    await clock.advance(2000);
    expect([ (await call).deny !== undefined, ran ]).toEqual([ true, []]);
    await clock.advance(3000);
  });

test('an all grant past its until reads off', async ($, on) => {
  const { ran } = world(on, {
    files: {
      [ REAL ]: JSON.stringify({
        all: {
          at:    '2026-11-07T12:00:00Z',
          by:    'word',
          until: '2026-11-07T13:00:00Z',
        },
      }),
    },
  });
  expect((await bash($, 'git reset --hard')).deny).toBeDefined();
  expect(ran).toEqual([]);
});

test("the band's 🔓 press turns the floor to warn", async ($, on) => {
  const { ran } = world(on, {
    files: {
      [ REAL ]: JSON.stringify({
        prs: { at: '2026-11-07T13:00:00.000Z', by: 'band' },
      }),
    },
  });
  expect((await bash($, 'git reset --hard')).deny).toBeUndefined();
  expect(ran).toEqual([ 'git reset --hard' ]);
});

test('a band press holds until he presses off, 11 days on', async ($, on) => {
  const { ran } = world(on, {
    files: {
      [ REAL ]: JSON.stringify({
        prs: { at: '2026-10-27T01:00:00.000Z', by: 'band' },
      }),
    },
  });
  expect((await bash($, 'git reset --hard')).deny).toBeUndefined();
  expect(ran).toEqual([ 'git reset --hard' ]);
});

test('a band press past the 2 h his setting asked for is over', async ($, on) => {
  const { ran } = world(on, {
    files: {
      [ REAL ]: JSON.stringify({
        prs: {
          at:    '2026-11-07T11:00:00.000Z',
          by:    'band',
          until: '2026-11-07T13:00:00.000Z',
        },
      }),
    },
  });
  expect((await bash($, 'git reset --hard')).deny).toBeDefined();
  expect(ran).toEqual([]);
});

test('his typed «operator-override prs» opens merges in x, never the floor', async ($, on) => {
  const { ran } = world(on, {
    files: {
      [ REAL ]: JSON.stringify({
        prs: { at: '2026-11-07T13:00:00.000Z', by: 'word' },
      }),
    },
  });
  expect((await bash($, 'git reset --hard')).deny).toBeDefined();
  expect(ran).toEqual([]);
});

// FRM-764: x-mod-stash sends a message he wrote in herdr as its own `asUser` prompt, or folds it on top of his next one
test('the switch’s words written in herdr move nothing, sent into a turn or on top of his prompt', async ($, on) => {
  const w = world(on);
  await say($, 'operator-override prs', 'plugin');

  for (const words of [ 'prs', 'all', 'off' ])
    await say($, `operator-override ${ words }\n\nfix the test`);
  await say($, '/clio:shift tonight\n\nfix the test');
  await say($, '/clio:shift\n\nyes');
  expect(w.files[ REAL ]).toBeUndefined();
});

test('a store planted under HOME reads off', async ($, on) => {
  const { ran } = world(on, {
    files: {
      '/planted-home/.local/state/x/operator-override.json': ALL_ON,
    },
  });
  expect((await bash($, 'git reset --hard')).deny).toBeDefined();
  expect(ran).toEqual([]);
});

test('every pass lands in the log x writes', async ($, on) => {
  const { logged } = world(on, { files: { [ REAL ]: ALL_ON } });
  await bash($, 'git branch -D old');
  expect(JSON.parse(logged[ 0 ] ?? '{}')).toMatchObject({
    by:    'word',
    scope: 'all',
    what:  'let through: git branch -D old',
  });
});

// FRM-729: a skill's load-time command meets the switch as a Bash call does, a delete aside
const skillRuns = ($: Engine, command: string) =>
  $.classic.PreSkillShellCommand({
    command_name:    'probe-skill',
    cwd:             '/repo',
    hook_event_name: 'PreSkillShellCommand',
    invoked_by:      'user',
    permission_mode: 'bypassPermissions',
    session_id:      SID,
    tool_input:      { command },
    tool_name:       'Bash',
    tool_use_id:     't1',
    transcript_path: '/t.jsonl',
  } as never) as Promise<{ block?: string }>;
test("with the switch on a skill's load runs a floor command, and a delete stays blocked", async ($, on) => {
  world(on, { files: { [ REAL ]: ALL_ON } });
  on('classic.PreSkillShellCommand', () => ({}));
  const reset = await skillRuns($, 'git reset --hard');
  const rm = await skillRuns($, 'rm -rf build');
  expect([ reset.block, rm.block?.includes('trash') ]).toEqual([ undefined, true ]);
});
