#!/usr/bin/env bun
// switch.ts [--dry | --undo] — the shelf's move in one command, typed in Rex: waits till each thread has ended its turn, closes
// them and herdr's window, moves the shelf, checks it, opens herdr, brings every thread back in its own tab. a red step
// takes itself back. typed again after a stop, it goes on from what it wrote down. `--dry` only says what it would do;
// `--undo` takes a whole move back the same way
import { spawnSync } from 'node:child_process';
import {
  appendFileSync,
  chmodSync,
  existsSync,
  globSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';

import { hasMoved, HOME, onDisk } from './check.ts';
import {
  DATA,
  isMoveOpen,
  type Job,
  living,
  load,
  move,
  Refusal,
  refuseMove,
  root,
  run,
  shelfJobs,
  undo,
  unload,
} from './move.ts';

const isBack = process.argv.includes('--undo');
const AGAIN = `bun ~/frame/shelf-ledger/switch.ts${ isBack ? ' --undo' : '' }`;
// outside the shelf, so a run that died still knows whom it closed
const STATE = join(DATA, 'switch.json');
const LOG = join(DATA, 'switch.log');
const GATES = join(DATA, 'threads');
const minutes = (n: number) => n * 60_000;
// the whole wait for the turns to end; the rehearsal sets a short one
const WAIT_MS = Number(process.env.SHELF_LEDGER_WAIT_MS ?? minutes(20));
// a turn that ended a moment ago may start the next one by a message already on its way
const REST_MS = 3000;
const EXIT_MS = 20_000;
const BACK_MS = 90_000;
const START_MS = 10_000;
const HERDR_MS = 30_000;
// a thread's program that watches and never ends is no work: it starts again with its thread
const WATCHES =
  /[\w-]*watch[\w-]*\.(sh|ts|py)\b|gh event listen|tail -[fF]|inotifywait/;
// a terminal another thread opened may hold that thread's marks: under them claude keeps no transcript
const FROM_A_THREAD = [
  'CLAUDECODE',
  'CLAUDE_CODE_CHILD_SESSION',
  'CLAUDE_CODE_SKIP_PROMPT_HISTORY',
  'CLAUDE_JOB_DIR',
  'SESSION_KIND',
];
const ASK_AGAIN =
  'you were closed for the shelf’s move while a question of yours to dima stood open, and it is gone from his screen. ask it again, the same words.';
const GO_ON =
  'you were closed for the shelf’s move between two turns. go on where you stopped: start your watch scripts again, and send again any message of yours that failed.';

/* What is written down */

const save = (state: State) => {
  mkdirSync(DATA, { recursive: true });
  // whole or not at all: a run may die between any two lines
  writeFileSync(`${ STATE }.tmp`, `${ JSON.stringify(state, null, 2) }\n`);
  renameSync(`${ STATE }.tmp`, STATE);
};
const readJson = <T>(path: string): T | null => {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as T;
  } catch {
    return null;
  }
};
const say = (line: string) => {
  console.log(line);
  mkdirSync(DATA, { recursive: true });
  appendFileSync(LOG, `${ new Date().toISOString() } ${ line }\n`);
};

/* The threads */

const isSwitch = (pid: number) =>
  spawnSync('ps', [ '-o', 'command=', '-p', String(pid) ], {
    encoding: 'utf8',
  }).stdout.includes('switch.ts');
const isAlive = (pid: number) => {
  try {
    process.kill(pid, 0);

    return true;
  } catch {
    return false;
  }
};
const sessions = () =>
  globSync('*.json', { cwd: join(HOME, '.claude/sessions') })
    .flatMap(
      (file) => readJson<Session>(join(HOME, '.claude/sessions', file)) ?? [],
    )
    .filter(({ pid }) => isAlive(pid));

const terminalOf = (address: string) =>
  JSON.parse(run('hc', [ 'get', address, '--json' ], HOME)) as Terminal;
// herdr's terminals by the program each one runs
function terminals() {
  const { terminals: rows } = JSON.parse(run('hc', [ 'ls', '--json' ], HOME)) as {
    terminals: { address: string }[];
  };

  return new Map(
    rows.map(({ address }) => {
      const terminal = terminalOf(address);

      return [ terminal.pid, terminal ] as const;
    }),
  );
}

// what a running program was given: ps prints it behind the command, a value up to the next NAME=
function envOf(pid: number, name: string) {
  const line = run('ps', [ '-Eww', '-o', 'command=', '-p', String(pid) ], HOME);

  return new RegExp(` ${ name }=(.*?)(?= [A-Za-z_][A-Za-z_0-9]*=|\\s*$)`).exec(
    line,
  )?.[ 1 ];
}

// a thread's own shells that do work; the ones that only watch are left out
function shellsOf(pid: number) {
  const rows = run('ps', [ '-axww', '-o', 'ppid=,command=' ], HOME).split('\n');

  return rows
    .filter(
      (row) =>
        Number(/^\s*(\d+)/.exec(row)?.[ 1 ]) === pid &&
        row.includes('/shell-snapshots/'),
    )
    .map((row) => ({ isWatch: WATCHES.test(row) }));
}

// a dialog on its screen waits for him: no work, but no thread comes back with it open
const isAsking = ({ status = '' }: Session) =>
  [ 'blocked', 'needs_input', 'waiting' ].includes(status);

// what he typed in a thread's box and did not send, between the screen's last two rules
function unsentIn(address: string) {
  const box = run('hc', [ 'read', address, '--lines', '0' ], HOME)
    .split(/^─.*$/m)
    .at(-2)
    ?.trim();
  if (!box?.startsWith('❯') || !box.slice(1).trim()) return false;
  // claude offers words of its own there, dim or grey, his stand in no colour; only the watched screen has the styles,
  // and it ends when the time is up
  const { stdout } = spawnSync('hc', [ 'attach', '--observe', address ], {
    encoding: 'utf8',
    timeout:  1000,
  });

  return !/^❯\s*(\[0m)?\[(2|38;2;(\d+);\3;\3|38;5;2[345]\d)m/.test(
    stdout.slice(stdout.lastIndexOf('❯')).replaceAll('\u001b', ''),
  );
}

// what keeps a thread open now, in words, or nothing. his words in its box would die with it, so they wait for him
function workOf(session: Session, address?: string) {
  const { pid, status, statusUpdatedAt = 0 } = session;
  if (isAsking(session)) return null;
  if (status !== 'idle' && status !== 'shell') return 'in a turn';
  if (status === 'shell' && shellsOf(pid).some(({ isWatch }) => !isWatch))
    return 'runs something in the background';

  if (Date.now() - statusUpdatedAt < REST_MS) return 'has just ended its turn';

  return address && unsentIn(address)
    ? 'holds words you typed and did not send: send or clear them'
    : null;
}

// a late word still finds its reader: members first, then who coordinates them, then clio and who reads her
const RANKS: Record<string, number> = {
  adviser:     2,
  coordinator: 2,
  tilde:       1,
  wing:        2,
};
const rankOf = (sid: string, records: Row[]) =>
  RANKS[ records.find((row) => row.sessionId === sid)?.role ?? '' ] ?? 0;

const shellWord = (word: string) => `'${ word.replaceAll("'", "'\\''") }'`;
const gate = (sid: string, end: 'go' | 'line' | 'lock' | 'sh') =>
  join(GATES, `${ sid }.${ end }`);

// what stands in the thread's tab while it is closed: it waits for its word, then becomes the thread again
function writeGate({ flags, pid, role, sid }: Closed) {
  mkdirSync(GATES, { recursive: true });
  const env = [
    `HERDR_RESUME_FLAGS=${ flags }`,
    ...(role ? [ `HERDR_RESUME_ROLE=${ role }` ] : []),
  ].map(shellWord);
  writeFileSync(
    gate(sid, 'sh'),
    `#!/bin/sh
printf '\\n  the shelf is moving. this thread comes back here by itself.\\n  if it does not, type in Rex: %s\\n' ${ shellWord(AGAIN) }
# its word, and the old one gone; of two shells for one thread the first alone goes on
until [ -e ${ shellWord(gate(sid, 'go')) } ] && ! ps -o command= -p ${ pid } | grep -q claude; do sleep 0.3; done
mkdir ${ shellWord(gate(sid, 'lock')) } || exit 0
[ -s ${ shellWord(gate(sid, 'line')) } ] && set -- "$(cat ${ shellWord(gate(sid, 'line')) })"
exec env ${ FROM_A_THREAD.map((name) => `-u ${ name }`).join(' ') } ${ env.join(' ') } claude --resume ${ sid } ${ flags.split(' ').filter(Boolean).map(shellWord).join(' ') } "$@"
`,
  );
  chmodSync(gate(sid, 'sh'), 0o755);
}
const clearGate = (sid: string) => {
  for (const end of [ 'go', 'line', 'lock' ] as const)
    if (existsSync(gate(sid, end)))
      renameSync(gate(sid, end), `${ gate(sid, end) }.used`);
};
const isAtGate = (sid: string) =>
  run('ps', [ '-axww', '-o', 'command=' ], HOME)
    .split('\n')
    .some((row) => row.startsWith('sh ') && row.includes(gate(sid, 'sh')));

// each terminal's tab in herdr's window: a terminal with these labels opens in that tab, so the tab keeps its place
function tabsOf() {
  const { status, stdout } = spawnSync('herdr-app', [ 'ls' ], {
    encoding: 'utf8',
    timeout:  10_000,
  });
  const { spaces } =
    status === 0 ? (JSON.parse(stdout) as { spaces: Space[] }) : { spaces: [] };

  return new Map(
    spaces.flatMap((space) =>
      space.tabs.flatMap((tab) =>
        tab.terminals.map(
          ({ terminal }) =>
            [
              terminal,
              { 'herdr.space': space.id, 'herdr.tab': tab.id },
            ] as const,
        ),
      ),
    ),
  );
}

// the shell that waits in the thread's tab for its word
function openGate({ cwd, sid, tab }: Closed) {
  const started = run(
    'hc',
    [
      'run',
      '--bg',
      '--no-parent',
      '--no-notify',
      '--keep',
      '--json',
      ...labelArgs(tab, '--label'),
      '--cwd',
      cwd,
      '--',
      'sh',
      gate(sid, 'sh'),
    ],
    HOME,
  );
  if (!until(EXIT_MS, () => isAtGate(sid)))
    throw new Error(`no shell waits for ${ sid }`);

  return (JSON.parse(started) as { address: string }).address;
}
const labelArgs = (labels: Record<string, string>, flag?: string) =>
  Object.entries(labels).flatMap(([ key, value ]) => [
    ...(flag ? [ flag ] : []),
    `${ key }=${ value }`,
  ]);

// the words he sent a thread for its next turn. a thread that closes hands them to `back/`, which nobody reads
const joinsOf = (sid: string) => {
  const dir = join(root, hasMoved() ? 'board' : '', 'herdr-joins');

  return {
    back: join(dir, 'back', `${ sid }.jsonl`),
    own:  join(dir, `${ sid }.jsonl`),
  };
};
const linesOf = (path: string) =>
  existsSync(path)
    ? readFileSync(path, 'utf8').split('\n').filter(Boolean)
    : [];
const writeLines = (path: string, lines: string[]) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(`${ path }.tmp`, lines.map((line) => `${ line }\n`).join(''));
  renameSync(`${ path }.tmp`, path);
};

// before the thread starts again its words lie where it reads them: the ones it gave back at its close, then what herdr
// wrote since. what lay in `back/` before stays there
function giveWordsBack({ backBefore, sid }: Closed) {
  const { back, own } = joinsOf(sid);
  const lines = linesOf(back);
  const given = lines.filter((line) => !backBefore.includes(line));
  if (!given.length) return;
  writeLines(own, [ ...new Set([ ...given, ...linesOf(own) ]) ]);
  writeLines(
    back,
    lines.filter((line) => backBefore.includes(line)),
  );
}

function closeThread(state: State, session: Session, terminal: Terminal) {
  const { cwd, name = 'a thread', pid, sessionId: sid } = session;
  const closed: Closed = {
    backBefore: linesOf(joinsOf(sid).back),
    cwd,
    flags:      envOf(pid, 'HERDR_RESUME_FLAGS') ?? '--remote-control',
    labels:     terminal.labels,
    name,
    pid,
    role:       envOf(pid, 'HERDR_RESUME_ROLE') ?? '',
    sid,
    tab:
      tabsOf().get(terminal.address) ??
      Object.fromEntries(
        Object.entries(terminal.labels).filter(([ key ]) =>
          key.startsWith('herdr.'),
        ),
      ),
    wasAsking: isAsking(session),
    wasBusy:   state.busy.includes(sid) || shellsOf(pid).length > 0,
  };
  clearGate(sid);
  writeGate(closed);
  state.closed = [ ...state.closed.filter((t) => t.sid !== sid), closed ];
  save(state);
  const address = openGate(closed);
  const now = sessions().find((s) => s.pid === pid);
  // a message reached it meanwhile: its turn goes first
  if (now && now.statusUpdatedAt !== session.statusUpdatedAt) {
    run('hc', [ 'kill', address ], HOME);

    return;
  }
  if (now) process.kill(pid, 'SIGTERM');
  if (!until(EXIT_MS, () => !isAlive(pid)))
    throw new Error(`${ name } did not close`);
  // what other programs know its terminal by
  const labels = labelArgs({ ...terminal.labels, ...closed.tab });
  if (labels.length) run('hc', [ 'label', address, ...labels ], HOME);
  say(`🟢 closed: ${ name }`);
}

function until(ms: number, isDone: () => boolean) {
  for (const end = Date.now() + ms; Date.now() < end; Bun.sleepSync(200))
    if (isDone()) return true;

  return isDone();
}

// a turn that ends takes its thread's place in the line; whoever is left at the limit is named, and all come back
async function closeThreads(state: State) {
  const end = Date.now() + WAIT_MS;
  let told = '';

  for (;;) {
    const open = sessions();
    const others = living().filter(
      (line) => !/^(herdr’s window|x at work)/.test(line),
    );
    if (!open.length && !others.length) return;
    const inHerdr = terminals();
    const lowest = Math.min(
      ...open.map((s) => rankOf(s.sessionId, state.records)),
    );
    const works: string[] = [];

    for (const session of open) {
      const terminal = inHerdr.get(session.pid);
      const work = terminal
        ? workOf(session, terminal.address)
        : 'runs outside herdr: close it';
      if (work) {
        works.push(`${ session.name ?? session.pid } (${ work })`);
        if (work === 'in a turn' && !state.busy.includes(session.sessionId))
          state.busy.push(session.sessionId);
      } else if (
        terminal &&
        rankOf(session.sessionId, state.records) === lowest
      )
        closeThread(state, session, terminal);
    }
    if (!open.length) works.push(...others);
    const line = works.join(', ');
    if (line && line !== told) say(`⏳ waiting: ${ line }`);
    told = line || told;
    if (isStopAsked) throw new Refusal('you stopped it');
    if (Date.now() > end)
      throw new Refusal(
        `still at work after ${ Math.round(WAIT_MS / 60_000) } min: ${ told }. let it finish or press Esc there, then type the same command`,
      );
    // a pause that lets Ctrl-C be heard
    await Bun.sleep(500);
  }
}

/* Herdr's window */

const herdrOpen = () =>
  living().some((line) => line.startsWith('herdr’s window'));

function closeHerdr() {
  if (!herdrOpen()) return;
  // it answers nothing once it is gone
  spawnSync('herdr-app', [ 'do', 'app.quit' ], { timeout: 10_000 });
  if (!until(HERDR_MS, () => !herdrOpen()))
    throw new Error('herdr’s window did not close');
}

function openHerdr() {
  if (herdrOpen()) return;
  run('open', [ '-a', 'Herdr' ], HOME);
  if (
    !until(
      HERDR_MS,
      () =>
        spawnSync('herdr-app', [ 'status' ], { timeout: 10_000 }).status === 0,
    )
  )
    throw new Error('herdr’s window did not open: open it by hand');
}

/* The way back in */

const recordsAt = () => join(root, hasMoved() ? 'fleet' : '', 'threads.json');

// the record of a thread's role and lane leaves with its process, so it is given back before the thread starts
function giveRecordsBack(state: State) {
  const path = recordsAt();
  const store = readJson<{ threads: Row[] }>(path) ?? { threads: [] };
  const live = liveOf(state)();
  const closed = new Set(
    state.closed.flatMap(({ sid }) => (live.has(sid) ? [] : sid)),
  );
  const rows = state.records
    .filter(({ role, sessionId }) => role && closed.has(sessionId))
    // no process yet: x waits ten minutes for it to start
    .map(({ pid: _pid, procStart: _start, ...row }) => ({
      ...row,
      at: Date.now(),
    }));
  if (!rows.length) return;
  const given = new Set(rows.map(({ sessionId }) => sessionId));
  writeFileSync(
    `${ path }.tmp`,
    `${ JSON.stringify({ ...store, threads: [ ...store.threads.filter((t) => !given.has(t.sessionId)), ...rows ] }) }\n`,
  );
  renameSync(`${ path }.tmp`, path);
}

// who of the closed runs: a thread just started may stand in no session file yet, or lose it for a while when several
// start at once, so its program counts too
const liveOf = (state: State) => () => {
  const files = new Set(sessions().map(({ sessionId }) => sessionId));
  const rows = run('ps', [ '-axww', '-o', 'command=' ], HOME)
    .split('\n')
    .filter((row) => /^(\S*\/)?claude /.test(row));

  return new Set(
    state.closed
      .map(({ sid }) => sid)
      .filter((sid) => files.has(sid) || rows.some((row) => row.includes(sid))),
  );
};

function bringBack(state: State) {
  const live = liveOf(state);
  const away = () => state.closed.filter(({ sid }) => !live().has(sid));
  const hasRole = new Set(
    state.records.flatMap(({ role, sessionId }) => (role ? sessionId : [])),
  );

  // an earlier run died right after it called them: they are on their way
  const called = away().filter(({ sid }) => existsSync(gate(sid, 'go')));
  if (called.length)
    until(EXIT_MS, () => called.every(({ sid }) => live().has(sid)));

  // one that would not close in time may still do so, and finds its way back open
  for (const { sid } of state.closed)
    if (live().has(sid)) writeFileSync(gate(sid, 'go'), '');

  for (const thread of away()) {
    giveWordsBack(thread);
    // its shell was lost: a restart of the Mac, a tab closed by hand
    if (!isAtGate(thread.sid)) {
      clearGate(thread.sid);
      openGate(thread);
    }
    if (thread.wasAsking) writeFileSync(gate(thread.sid, 'line'), ASK_AGAIN);
    else if (thread.wasBusy && hasRole.has(thread.sid))
      writeFileSync(gate(thread.sid, 'line'), GO_ON);
    writeFileSync(gate(thread.sid, 'go'), '');
    // one after the other: threads that start together strike each other out of the list of the living
    until(START_MS, () => sessions().some((s) => s.sessionId === thread.sid));
  }
  until(BACK_MS, () => !away().length);

  return away();
}

/* The whole way */

let isStopAsked = false;

// `isHalf`: what was written down stays for the next run
function reopen(state: State, isHalf = false) {
  const wrong: string[] = [];

  for (const act of [
    // before a job or a thread may write that file too
    () => giveRecordsBack(state),
    () => load(state.jobs),
    openHerdr,
  ])
    try {
      act();
    } catch (error) {
      wrong.push((error as Error).message);
    }
  const missing = bringBack(state);
  wrong.push(...missing.map(({ name }) => `${ name } did not come back`));
  if (!wrong.length && !isHalf)
    renameSync(STATE, join(DATA, 'switch.last.json'));

  return wrong;
}

// what the check says of the shelf; the lines it said before the move are no news
const checkLines = () => {
  const { stdout } = spawnSync('bun', [ join(import.meta.dirname, 'check.ts') ], {
    encoding: 'utf8',
  });

  return stdout.split('\n').filter((line) => line && !line.startsWith('🟢'));
};

// the push of the path commit would fail with every thread closed
function refuseNoPush() {
  const reach = spawnSync('git', [ 'fetch', '-q', 'origin', 'main' ], {
    cwd:      onDisk('~/frame'),
    encoding: 'utf8',
    timeout:  60_000,
  });
  if (reach.status !== 0)
    throw new Refusal(`GitHub does not answer: ${ reach.stderr.trim() }`);
  const isBehind =
    spawnSync('git', [ 'merge-base', '--is-ancestor', 'FETCH_HEAD', 'HEAD' ], {
      cwd: onDisk('~/frame'),
    }).status !== 0;
  if (isBehind)
    throw new Refusal(
      'GitHub’s main holds commits this Mac does not: git pull',
    );
}

// a program that comes and goes may stand in the way for a moment
function moveOnceStill() {
  for (let tries = 1; ; tries++) {
    if (!until(EXIT_MS, () => !living().length))
      throw new Refusal(`still running: ${ living().join(', ') }`);
    try {
      return move();
    } catch (error) {
      if (!(error instanceof Refusal) || isMoveOpen() || tries === 3)
        throw error;
    }
  }
}

async function switchShelf(isDry: boolean) {
  if (process.env.HC_TERMINAL_ID)
    throw new Refusal('type it in Rex: this tab is herdr’s, and herdr closes');
  const left = readJson<State>(STATE);
  if (left && left.pid !== process.pid && isSwitch(left.pid))
    throw new Refusal(`it runs already (${ left.pid })`);
  if (isBack && !left && !isMoveOpen())
    return 'done: there is no move to take back';
  if (!isBack && !left && hasMoved())
    return 'done: the shelf has moved already';
  if (left) say('an earlier run stopped here; this one goes on from it');
  if (left && isDry) return 'nothing done: --dry';
  if (!isBack && left?.phase === 'moved') return ended(left);
  // a move a run left halfway is taken back below, once nobody writes the shelf
  if (!isBack && !isMoveOpen()) refuseMove();
  refuseNoPush();
  const jobs = left?.jobs.length ? left.jobs : shelfJobs();
  const open = sessions();
  say(
    `this closes ${ open.length } threads and herdr’s window, ${ isBack ? 'takes the move back' : 'moves the shelf' }, and brings them all back. a thread that holds words you did not send waits for you`,
  );

  const inHerdr = terminals();

  for (const session of open) {
    const address = inHerdr.get(session.pid)?.address;
    const work = isAsking(session)
      ? 'asks you something: answer it first, or it asks again after'
      : workOf(session, address);
    say(
      `  ${ session.name ?? session.pid }: ${ address ? (work ?? 'at rest') : 'runs outside herdr: close it' }`,
    );
  }
  if (isDry) return 'nothing done: --dry';

  const store = readJson<{ threads: Row[] }>(recordsAt());
  const state: State = {
    busy:    left?.busy ?? [],
    closed:  left?.closed ?? [],
    jobs,
    phase:   'closing',
    pid:     process.pid,
    records: [
      ...(store?.threads ?? []),
      ...(left?.records ?? []).filter(
        (row) => !store?.threads.some((t) => t.sessionId === row.sessionId),
      ),
    ],
  };
  save(state);
  const before = checkLines();
  let undone = '';
  // the way back has begun: what it left halfway is for the next run
  let isHalfBack = false;
  try {
    unload(jobs);
    await closeThreads(state);
    closeHerdr();
    if (isMoveOpen()) {
      until(EXIT_MS, () => !living().length);
      isHalfBack = true;
      undo();
      isHalfBack = false;
    }
    if (!isBack) {
      state.phase = 'moving';
      save(state);
      moveOnceStill();
      const red = checkLines().filter((line) => !before.includes(line));
      if (red.length) throw new Error(`the check is red: ${ red.join(' · ') }`);
      state.phase = 'moved';
      save(state);
    }
  } catch (error) {
    undone = (error as Error).message;
    say(`🔴 ${ undone }`);
    undone = `${ isBack ? 'not taken back' : 'nothing moved' }: ${ undone }`;
    try {
      if (isMoveOpen() && (!isBack || isHalfBack)) undo();
      isHalfBack = false;
    } catch (error) {
      isHalfBack = true;
      // the threads and herdr still come back; the same command takes the move back first
      undone = `stopped halfway: ${ (error as Error).message }. type the same command again`;
      say(`🔴 ${ undone }`);
    }
  }
  if (!undone) return ended(state);
  const wrong = reopen(state, isHalfBack);

  return [ undone, ...wrong ].join('. ');
}

function ended(state: State) {
  const wrong = reopen(state);
  const what = isBack ? 'the shelf is as it was' : 'the shelf has moved';
  if (wrong.length)
    return `${ what }, but ${ wrong.join('; ') }. type the same command again`;

  const asking = state.closed.filter(({ wasAsking }) => wasAsking);

  return [
    `done: ${ what }, ${ state.closed.length } threads are back`,
    ...asking.map(({ name }) => `${ name } asks you its question again`),
  ].join('. ');
}

if (import.meta.main) {
  // his hand ends the wait, never a step halfway; a closed Rex tab ends nothing
  process.on('SIGINT', () => {
    isStopAsked = true;
  });
  process.on('SIGHUP', () => {});
  process.stdout.on('error', () => {});
  let last = '';
  try {
    last = await switchShelf(process.argv.includes('--dry'));
  } catch (error) {
    last = `${ isBack ? 'not taken back' : 'nothing moved' }: ${ (error as Error).message }`;
  }
  const isDone = last.startsWith('done') || last.startsWith('nothing done');
  say(`${ isDone ? '🟢' : '🔴' } ${ last }`);
  process.exit(isDone ? 0 : 1);
}

/* Types */

type Session = {
  cwd:              string;
  name?:            string;
  pid:              number;
  sessionId:        string;
  status?:          string;
  statusUpdatedAt?: number;
};
type Terminal = {
  address: string;
  labels:  Record<string, string>;
  pid:     number;
};
type Space = {
  id:   string;
  tabs: { id: string; terminals: { terminal: string }[] }[];
};
type Row = {
  at?:        number;
  pid?:       number;
  procStart?: string;
  role?:      string;
  sessionId:  string;
};
type Closed = {
  // the words an older close had left in `back/`
  backBefore: string[];
  cwd:        string;
  flags:      string;
  labels:     Record<string, string>;
  name:       string;
  pid:        number;
  role:       string;
  sid:        string;
  tab:        Record<string, string>;
  wasAsking:  boolean;
  // it was in a turn when the switch began, or a watch script of its ended with it
  wasBusy:    boolean;
};
type State = {
  busy:    string[];
  closed:  Closed[];
  jobs:    Job[];
  phase:   'closing' | 'moved' | 'moving';
  pid:     number;
  records: Row[];
};
