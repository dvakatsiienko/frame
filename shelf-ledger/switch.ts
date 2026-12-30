#!/usr/bin/env bun
// switch.ts [--dry | --undo] — the shelf's move in one command, typed in Rex: waits till each thread has ended its turn, closes
// them and herdr's window, moves the shelf, checks it, opens herdr, brings every thread back in its own tab. a red step
// takes itself back. typed again after a stop, it goes on from what it wrote down. `--dry` only says what it would do;
// `--undo` takes a whole move back the same way
import {
  appendFileSync,
  chmodSync,
  closeSync,
  constants,
  existsSync,
  globSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  rmdirSync,
  statfsSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { userInfo } from 'node:os';
import { dirname, join } from 'node:path';

import { hasMoved, HOME, onDisk } from './check.ts';
import {
  ASK_MS,
  CLAUDE,
  DATA,
  isMoveOpen,
  type Job,
  living,
  load,
  move,
  programs,
  Refusal,
  refuseMove,
  refuseUndo,
  root,
  run,
  shelfJobs,
  spawnApart,
  undo,
  unload,
} from './move.ts';
import { programAt, type ProgramName, PROGRAMS } from './program-at.ts';

const isBack = process.argv.includes('--undo');
const DONE = isBack ? 'the shelf is as it was' : 'the shelf has moved';
const NOT_DONE = isBack ? 'not taken back' : 'nothing moved';
const AGAIN = `bun ~/frame/shelf-ledger/switch.ts${ isBack ? ' --undo' : '' }`;
// outside the shelf, so a run that died still knows whom it closed
const STATE = join(DATA, 'switch.json');
const LOG = join(DATA, 'switch.log');
// one run at a time
const LOCK = join(DATA, 'switch.lock');
const GATES = join(DATA, 'threads');
// on a full disk not even a rename goes through: this much is held, and let go for the way back
const HELD_ROOM = join(DATA, 'held-room');
const HELD_BYTES = 32 * 1024 ** 2;
const minutes = (n: number) => n * 60_000;
// the whole wait for the turns to end; the rehearsal sets a short one
const WAIT_MS = Number(process.env.SHELF_LEDGER_WAIT_MS ?? minutes(20));
// a turn that ended a moment ago may start the next one by a message already on its way
const REST_MS = 3000;
const EXIT_MS = 20_000;
const BACK_MS = 90_000;
const START_MS = 10_000;
// the age past which a lock on a file of the shelf is a dead program's
const LOCK_MS = 12_000;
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
const GO_ON =
  'you were closed for the shelf’s move between two turns. go on where you stopped: start your watch scripts and timers again, and send again any message of yours that failed.';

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
  // a full disk costs the log its line, never a thread its way back
  try {
    mkdirSync(DATA, { recursive: true });
    appendFileSync(LOG, `${ new Date().toISOString() } ${ line }\n`);
  } catch {}
};

/* The threads */

const ask = (cmd: ProgramName, ...args: string[]) =>
  run(cmd, args, HOME, { timeout: ASK_MS });

const isSwitch = (pid: number) =>
  spawnApart('ps', [ '-o', 'command=', '-p', String(pid) ]).stdout.includes(
    'switch.ts',
  );
const isAlive = (pid: number) => {
  try {
    process.kill(pid, 0);

    return true;
  } catch {
    return false;
  }
};
function sessions() {
  // a file a power loss left behind may name a program that is no thread
  const claudes = new Set(
    programs().flatMap(({ command, pid }) => (CLAUDE.test(command) ? pid : [])),
  );

  return globSync('*.json', { cwd: join(HOME, '.claude/sessions') })
    .flatMap(
      (file) => readJson<Session>(join(HOME, '.claude/sessions', file)) ?? [],
    )
    .filter(({ pid }) => claudes.has(pid));
}

// herdr's terminals by the program each one runs
function terminals() {
  const { terminals: rows } = JSON.parse(ask('hc', 'ls', '--json')) as {
    terminals: { address: string }[];
  };

  return new Map(
    rows.flatMap(({ address }) => {
      try {
        const terminal = JSON.parse(
          ask('hc', 'get', address, '--json'),
        ) as Terminal;

        return [ [ terminal.pid, terminal ] as const ];
      } catch {
        // it ended since the list
        return [];
      }
    }),
  );
}

// what a running program was given: ps prints it behind the command, a value up to the next NAME=. a brief may quote the
// same name, so the last one counts
function envOf(pid: number, name: string) {
  const line = ask('ps', '-Eww', '-o', 'command=', '-p', String(pid));

  return new RegExp(
    `^.* ${ name }=(.*?)(?= [A-Za-z_][A-Za-z_0-9]*=|\\s*$)`,
    's',
  ).exec(line)?.[ 1 ];
}

// a thread's own shells. one only watches when its line names a watch and so does each program it runs now, or that sleeps
function shellsOf(pid: number) {
  const rows = programs();

  return rows
    .filter(
      ({ command, parent }) =>
        parent === pid && command.includes('/shell-snapshots/'),
    )
    .map((shell) => ({
      isWatch:
        WATCHES.test(shell.command) &&
        rows
          .filter(({ parent }) => parent === shell.pid)
          .every(
            ({ command }) =>
              WATCHES.test(command) || /^(\S*\/)?sleep /.test(command),
          ),
    }));
}

// a dialog on its screen waits for him, in the middle of a turn, and would be gone with the thread
const isAsking = ({ status = '' }: Session) =>
  [ 'blocked', 'needs_input', 'waiting' ].includes(status);

// what of his would die with the thread's screen, in words, or nothing. his box stands between the screen's last two rules
function unsentIn(address: string) {
  const parts = ask('hc', 'read', address, '--lines', '0').split(/^─.*$/m);
  // the transcript, a picker: his words may lie under it
  if (parts.length < 3)
    return 'shows something else than its message box: press Esc there';
  const [ above = '', box = '' ] = parts.slice(-3).map((part) => part.trim());
  // ctrl+s puts his words aside, and claude keeps them nowhere but in the program
  if (/(^|\s)draft stashed$/.test(above))
    return 'holds words you put aside: ctrl+s there brings them back, then send or clear them';
  if (!box.slice(1).trim()) return null;
  const typed = 'holds words you typed and did not send: send or clear them';
  // a shell command, or a box that can't be read, is his
  if (!box.startsWith('❯')) return typed;
  // claude offers words of its own there, dim or grey, his stand in no colour; only the watched screen has the styles,
  // and it ends when the time is up
  const { stdout } = spawnApart('hc', [ 'attach', '--observe', address ], {
    timeout: 1000,
  });

  return /^❯\s*(\[0m)?\[(2|38;2;(\d+);\3;\3|38;5;2[345]\d)m/.test(
    stdout.slice(stdout.lastIndexOf('❯')).replaceAll('\u001b', ''),
  )
    ? null
    : typed;
}

// the last row names the mode he chose by hand. a thread comes back in the one it starts in
const modeIn = (address: string) =>
  /(auto|manual|plan) mode on|accept edits on/.exec(
    ask('hc', 'read', address, '--lines', '0').trimEnd().split('\n').at(-1) ??
      '',
  )?.[ 0 ];

// what keeps a thread open now, in words, or nothing. his words in its box would die with it, so they wait for him
function workOf(session: Session, address: string) {
  const { pid, status, statusUpdatedAt = 0 } = session;
  if (isAsking(session)) return 'asks you something: answer it';
  if (status !== 'idle' && status !== 'shell') return 'in a turn';
  const shells = shellsOf(pid);
  // «shell» with no shell of its own: a helper of it still works
  if (
    shells.some(({ isWatch }) => !isWatch) ||
    (status === 'shell' && !shells.length)
  )
    return 'runs something in the background';

  if (Date.now() - statusUpdatedAt < REST_MS) return 'has just ended its turn';

  return unsentIn(address);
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
  // its word stands before the flags: `--remote-control` takes what follows it as its name
  writeFileSync(
    gate(sid, 'sh'),
    `#!/bin/sh
printf '\\n  the shelf is moving. this thread comes back here by itself.\\n  if it does not, type in Rex: %s\\n' ${ shellWord(AGAIN) }
# its word, and the old one gone; of two shells for one thread the first alone goes on, and with this file gone nobody calls it
until [ -e ${ shellWord(gate(sid, 'go')) } ] && ! ${ shellWord(programAt('ps')) } -o command= -p ${ pid } | /usr/bin/grep -q claude; do [ -e "$0" ] || exit 0; /bin/sleep 0.3; done
/bin/mkdir ${ shellWord(gate(sid, 'lock')) } || exit 0
[ -s ${ shellWord(gate(sid, 'line')) } ] && set -- "$(/bin/cat ${ shellWord(gate(sid, 'line')) })"
exec /usr/bin/env ${ FROM_A_THREAD.map((name) => `-u ${ name }`).join(' ') } ${ env.join(' ') } ${ shellWord(programAt('claude')) } --resume ${ sid } "$@" ${ flags.split(' ').filter(Boolean).map(shellWord).join(' ') }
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
  programs().some(
    ({ command }) =>
      command.startsWith('/bin/sh ') && command.includes(gate(sid, 'sh')),
  );

// each terminal's tab in herdr's window: a terminal with these labels opens in that tab, so the tab keeps its place
function tabsOf() {
  const { status, stdout } = spawnApart('herdr-app', [ 'ls' ], {
    timeout: 10_000,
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
  const started = ask(
    'hc',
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
    '/bin/sh',
    gate(sid, 'sh'),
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
  const lock = `${ own }.lock`;
  // herdr writes the file under the same lock; one this old is a dead program's
  until(LOCK_MS, () => isMade(lock));
  try {
    writeLines(own, [ ...new Set([ ...given, ...linesOf(own) ]) ]);
  } finally {
    rmdirSync(lock);
  }
  writeLines(
    back,
    lines.filter((line) => backBefore.includes(line)),
  );
}
const isMade = (dir: string) => {
  try {
    mkdirSync(dir);

    return true;
  } catch {
    return false;
  }
};

// a signal goes only where the session file, the program's start and its home all fit: a pid may be another program by now
function isItsProgram({ pid, procStart = '' }: Session) {
  const started = run('ps', [ '-o', 'lstart=', '-p', String(pid) ], HOME, {
    // as claude writes it down
    env:     { LC_ALL: 'C', TZ: 'UTC' },
    timeout: ASK_MS,
  });
  const words = (text: string) => text.trim().replace(/ +/g, ' ');

  return words(started) === words(procStart) && envOf(pid, 'HOME') === HOME;
}

function closeThread(state: State, session: Session, terminal: Terminal) {
  const { cwd, name = 'a thread', pid, sessionId: sid } = session;
  const closed: Closed = {
    backBefore: linesOf(joinsOf(sid).back),
    cwd,
    flags:      envOf(pid, 'HERDR_RESUME_FLAGS') ?? '--remote-control',
    labels:     terminal.labels,
    mode:       modeIn(terminal.address),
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
    wasBusy: state.busy.includes(sid) || shellsOf(pid).length > 0,
  };
  clearGate(sid);
  writeGate(closed);
  state.closed = [ ...state.closed.filter((t) => t.sid !== sid), closed ];
  save(state);
  const address = openGate(closed);
  const hasWords = isAlive(pid) && unsentIn(terminal.address);
  const now = sessions().find((s) => s.pid === pid);
  // a message or his words reached it meanwhile, or its file can't be read this moment: the next look decides
  if (
    isAlive(pid) &&
    (hasWords || now?.statusUpdatedAt !== session.statusUpdatedAt)
  ) {
    ask('hc', 'kill', address);

    return;
  }
  if (now && isAlive(pid)) {
    if (!isItsProgram(now))
      throw new Error(`${ name }: program ${ pid } is another one by now`);
    process.kill(pid, 'SIGTERM');
  }
  if (!until(EXIT_MS, () => !isAlive(pid)))
    throw new Error(`${ name } did not close`);
  // what other programs know its terminal by
  const labels = labelArgs({ ...terminal.labels, ...closed.tab });
  if (labels.length) ask('hc', 'label', address, ...labels);
  say(`🟢 closed: ${ name }`);
}

function until(ms: number, isDone: () => boolean) {
  for (const end = Date.now() + ms; Date.now() < end; Bun.sleepSync(200))
    if (isDone()) return true;

  return isDone();
}

// lets a Ctrl-C pressed meanwhile be heard
async function heedStop() {
  await Bun.sleep(1);
  if (isStopAsked) throw new Refusal('you stopped it');
}

// what else may write the shelf and is no part of an open thread: a watch script in a Rex tab, a thread of another app
function strangers(open: Session[]) {
  const parentOf = new Map(
    programs().map(({ parent, pid }) => [ pid, parent ] as const),
  );
  const ours = new Set(open.map(({ pid }) => pid));
  const isOurs = (pid: number): boolean =>
    pid > 1 && (ours.has(pid) || isOurs(parentOf.get(pid) ?? 0));

  return living()
    .filter(
      ({ line, pid }) =>
        !/^(herdr’s window|x at work)/.test(line) && !isOurs(pid),
    )
    .map(({ line }) => line);
}

// a turn that ends takes its thread's place in the line; whoever is left at the limit is named, and all come back
async function closeThreads(state: State) {
  const end = Date.now() + WAIT_MS;
  let told = '';

  for (;;) {
    await heedStop();
    const open = sessions();
    const others = strangers(open);
    if (!open.length && !others.length) return;
    // a role or a thread may be new since the last look
    state.records = recordsNow(state.records);
    const inHerdr = terminals();
    const lowest = Math.min(
      ...open.map((s) => rankOf(s.sessionId, state.records)),
    );
    // nobody closes while one that this command can't close is there
    const works = others.map((line) => `${ line }: close it`);

    for (const session of open) {
      const terminal = inHerdr.get(session.pid);
      const work = workNow(session, terminal);
      if (work) {
        works.push(`${ session.name ?? session.pid } (${ work })`);
        if (work === 'in a turn' && !state.busy.includes(session.sessionId))
          state.busy.push(session.sessionId);
      } else if (
        terminal &&
        !others.length &&
        isAlive(session.pid) &&
        rankOf(session.sessionId, state.records) === lowest
      ) {
        await heedStop();
        closeThread(state, session, terminal);
      }
    }
    const line = works.join(', ');
    if (line && line !== told) say(`⏳ waiting: ${ line }`);
    told = line || told;
    if (Date.now() > end)
      throw new Refusal(
        `still at work after ${ Math.round(WAIT_MS / 60_000) } min: ${ told }. let it finish or press Esc there, then type the same command`,
      );
    await Bun.sleep(500);
  }
}
function workNow(session: Session, terminal?: Terminal) {
  if (!terminal) return 'runs outside herdr: close it';
  try {
    if (!isItsProgram(session))
      return 'has another home or start than its session file says: close it';

    return workOf(session, terminal.address);
  } catch {
    // it ended since the list, or herdr is slow: the next look decides
    return isAlive(session.pid) ? 'does not answer' : null;
  }
}

/* Herdr's window */

const herdrOpen = () =>
  living().some(({ line }) => line.startsWith('herdr’s window'));

function closeHerdr() {
  if (!herdrOpen()) return;
  // it answers nothing once it is gone
  spawnApart('herdr-app', [ 'do', 'app.quit' ], { timeout: 10_000 });
  if (!until(HERDR_MS, () => !herdrOpen()))
    throw new Error('herdr’s window did not close');
}

// `open` hands its caller's environment to the app, and herdr would keep this run's for days
const { shell, username } = userInfo();
const PLAIN_ENV = {
  HOME,
  LOGNAME: username,
  PATH:    '/usr/bin:/bin:/usr/sbin:/sbin',
  SHELL:   shell ?? '/bin/zsh',
  USER:    username,
};
function openHerdr() {
  if (herdrOpen()) return;
  const { status, stderr } = spawnApart('open', [ '-a', 'Herdr' ], {
    env:     PLAIN_ENV,
    timeout: ASK_MS,
  });
  if (status !== 0) throw new Error(`herdr did not start: ${ stderr.trim() }`);
  if (
    !until(
      HERDR_MS,
      () =>
        spawnApart('herdr-app', [ 'status' ], { timeout: 10_000 }).status === 0,
    )
  )
    throw new Error('herdr’s window did not open: open it by hand');
}

/* The way back in */

const recordsAt = () => join(root, hasMoved() ? 'fleet' : '', 'threads.json');

const recordsNow = (before: Row[]) => {
  const now = readJson<{ threads: Row[] }>(recordsAt())?.threads ?? [];

  return [
    ...now,
    ...before.filter((row) => !now.some((t) => t.sessionId === row.sessionId)),
  ];
};

// the record of a thread's role and lane leaves with its process, so it is given back before the thread starts
function giveRecordsBack(state: State) {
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
  const path = recordsAt();
  const lock = lockAsX(`${ path }.lock`);
  try {
    const store = readJson<{ threads: Row[] }>(path) ?? { threads: [] };
    const given = new Set(rows.map(({ sessionId }) => sessionId));
    writeFileSync(
      `${ path }.tmp`,
      `${ JSON.stringify({ ...store, threads: [ ...store.threads.filter((t) => !given.has(t.sessionId)), ...rows ] }) }\n`,
    );
    renameSync(`${ path }.tmp`, path);
  } finally {
    closeSync(lock);
  }
}

// the lock x takes on the file, a flock: macOS gives it with the open, and it goes with the program
function lockAsX(path: string) {
  const O_EXLOCK = 0x20;
  let lock = -1;
  const isHeld = until(LOCK_MS, () => {
    try {
      lock = openSync(
        path,
        constants.O_RDWR | constants.O_CREAT | constants.O_NONBLOCK | O_EXLOCK,
      );

      return true;
    } catch {
      return false;
    }
  });
  if (!isHeld) throw new Error(`${ path } is held by another program`);

  return lock;
}

// who of the closed runs: a thread just started may stand in no session file yet, or lose it for a while when several
// start at once, so its program counts too
const liveOf = (state: State) => () => {
  const files = new Set(sessions().map(({ sessionId }) => sessionId));
  const rows = programs().flatMap(({ command }) =>
    /^(\S*\/)?claude /.test(command) ? command : [],
  );

  return new Set(
    state.closed
      .map(({ sid }) => sid)
      .filter((sid) => files.has(sid) || rows.some((row) => row.includes(sid))),
  );
};

function bringBack(state: State) {
  const live = liveOf(state);
  const away = () => state.closed.filter(({ sid }) => !live().has(sid));
  const wasAway = away();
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

  // one that fails never holds the ones behind it
  const failed = new Map<string, string>();

  for (const thread of away())
    try {
      giveWordsBack(thread);
      // its shell was lost: a restart of the Mac, a tab closed by hand
      if (!isAtGate(thread.sid)) {
        clearGate(thread.sid);
        openGate(thread);
      }
      if (thread.wasBusy && hasRole.has(thread.sid))
        writeFileSync(gate(thread.sid, 'line'), GO_ON);
      writeFileSync(gate(thread.sid, 'go'), '');
      // one after the other: threads that start together strike each other out of the list of the living
      until(START_MS, () => sessions().some((s) => s.sessionId === thread.sid));
    } catch (error) {
      failed.set(thread.sid, `: ${ (error as Error).message }`);
    }
  until(BACK_MS, () => away().every(({ sid }) => failed.has(sid)));

  const lost = new Set(away().map(({ sid }) => sid));

  for (const { mode, name, sid } of wasAway)
    if (mode && !lost.has(sid))
      say(`🟡 ${ name } had ${ mode }: it is back in its own mode`);

  return away().map(
    ({ name, sid }) => `${ name } did not come back${ failed.get(sid) ?? '' }`,
  );
}

/* The whole way */

let isStopAsked = false;

// `isHalf`: what was written down stays for the next run
function reopen(state: State, isHalf = false) {
  letRoomGo();
  const wrong: string[] = [];

  for (const act of [
    // before a job or a thread may write that file too
    () => giveRecordsBack(state),
    () => load(state.jobs),
    openHerdr,
    () => wrong.push(...bringBack(state)),
  ])
    try {
      act();
    } catch (error) {
      wrong.push((error as Error).message);
    }
  if (!wrong.length && !isHalf)
    renameSync(STATE, join(DATA, 'switch.last.json'));

  return wrong;
}

// what the check says of the shelf; the lines it said before the move are no news
function checkLines() {
  const { status, stderr, stdout } = spawnApart(
    'bun',
    [ join(import.meta.dirname, 'check.ts') ],
    { timeout: HERDR_MS },
  );
  const red = stdout.split('\n').filter((line) => line.startsWith('🔴'));
  if (status !== 0 && !red.length)
    throw new Error(`the check itself failed: ${ stderr.trim().slice(0, 200) }`);

  return red;
}

// the push of the path commit would fail with every thread closed
function refuseNoPush() {
  const reach = spawnApart('git', [ 'fetch', '-q', 'origin', 'main' ], {
    cwd:     onDisk('~/frame'),
    timeout: 60_000,
  });
  if (reach.status !== 0)
    throw new Refusal(`GitHub does not answer: ${ reach.stderr.trim() }`);
  const isBehind =
    spawnApart('git', [ 'merge-base', '--is-ancestor', 'FETCH_HEAD', 'HEAD' ], {
      cwd: onDisk('~/frame'),
    }).status !== 0;
  if (isBehind)
    throw new Refusal(
      'GitHub’s main holds commits this Mac does not: git pull',
    );
}

// a move wants the copy, the files on their way and the commit, and as much again for what is built new; a way back little
function refuseNoRoom() {
  // a file that goes while du counts is no fault
  const { stdout } = spawnApart('du', [ '-sk', `${ root }/` ], {
    timeout: ASK_MS,
  });
  const shelf = 1024 * (Number.parseInt(stdout, 10) || 0);
  const wants = isBack || isMoveOpen() ? 4 * HELD_BYTES : 3 * shelf + 1024 ** 3;
  const { bavail, bsize } = statfsSync(root);
  const mb = (bytes: number) => `${ Math.round(bytes / 1024 ** 2) } MB`;
  if (bavail * bsize < wants)
    throw new Refusal(
      `the disk has ${ mb(bavail * bsize) } free, this wants ${ mb(wants) }`,
    );
}

// a program that comes and goes may stand in the way for a moment
function moveOnceStill() {
  for (let tries = 1; ; tries++) {
    if (!until(EXIT_MS, () => !living().length))
      throw new Refusal(
        `still running: ${ living()
          .map(({ line }) => line)
          .join(', ') }`,
      );
    try {
      return move();
    } catch (error) {
      if (!(error instanceof Refusal) || isMoveOpen() || tries === 3)
        throw error;
    }
  }
}

const letRoomGo = () => {
  try {
    unlinkSync(HELD_ROOM);
  } catch {}
};

// the run holds the lock till its end; one a dead run left is taken over
function lockRun(isDry: boolean) {
  mkdirSync(DATA, { recursive: true });
  const holder = existsSync(LOCK) ? Number(readFileSync(LOCK, 'utf8')) : 0;
  if (holder && isSwitch(holder))
    throw new Refusal(`it runs already (${ holder })`);
  if (isDry) return;
  // a run killed on a full disk left it, and this one writes from here on
  letRoomGo();
  // empty when the disk had no room for its number
  if (existsSync(LOCK)) renameSync(LOCK, `${ LOCK }.old`);
  try {
    writeFileSync(LOCK, String(process.pid), { flag: 'wx' });
  } catch {
    throw new Refusal('it was typed twice at once: the other run goes on');
  }
  process.on('exit', () => {
    letRoomGo();
    // one that stays is a dead run's, and the next run takes it over
    try {
      renameSync(LOCK, `${ LOCK }.old`);
    } catch {}
  });
}

// what stands in the way of the whole, before anyone is closed for it
function refuseEarly() {
  for (const name of Object.keys(PROGRAMS) as ProgramName[]) programAt(name);
  if (isBack) refuseUndo();
  // a move a run left halfway is taken back below, once nobody writes the shelf
  else if (!isMoveOpen()) refuseMove();
  refuseNoRoom();
  refuseNoPush();
}

function tellPlan() {
  const open = sessions();
  say(
    `this closes ${ open.length } threads and herdr’s window, ${ isBack ? 'takes the move back' : 'moves the shelf' }, and brings them all back. a thread that asks you something or holds words you did not send waits for you`,
  );
  const inHerdr = terminals();

  for (const session of open)
    say(
      `  ${ session.name ?? session.pid }: ${ workNow(session, inHerdr.get(session.pid)) ?? 'at rest' }`,
    );

  for (const line of strangers(open)) say(`  ${ line }: runs beside them`);
}

function undoOnceStill() {
  until(EXIT_MS, () => !living().length);
  undo();
}

async function switchShelf(isDry: boolean) {
  if (process.env.HC_TERMINAL_ID)
    throw new Refusal('type it in Rex: this tab is herdr’s, and herdr closes');
  lockRun(isDry);
  const left = readJson<State>(STATE);
  if (isBack && !left && !isMoveOpen())
    return 'done: there is no move to take back';
  if (!isBack && !left && hasMoved())
    return 'done: the shelf has moved already';
  if (left) say('an earlier run stopped here; this one goes on from it');
  if (left && isDry) return 'nothing done: --dry';
  // the shelf stands where it should, some thread or herdr does not
  if (left && (isBack ? !isMoveOpen() : left.phase === 'moved'))
    return ended(left);
  // threads an earlier run closed come back even when this one refuses, so it refuses further down
  if (!left) {
    refuseEarly();
    tellPlan();
  }
  if (isDry) return 'nothing done: --dry';

  const state: State = {
    busy:    left?.busy ?? [],
    closed:  left?.closed ?? [],
    jobs:    left?.jobs.length ? left.jobs : shelfJobs(),
    phase:   'closing',
    records: recordsNow(left?.records ?? []),
  };
  let undone = '';
  // the way back has begun: what it left halfway is for the next run
  let isHalfBack = false;
  try {
    save(state);
    if (left) {
      refuseEarly();
      tellPlan();
    }
    writeFileSync(HELD_ROOM, Buffer.alloc(HELD_BYTES, 1));
    unload(state.jobs);
    await closeThreads(state);
    closeHerdr();
    await heedStop();
    if (isMoveOpen()) {
      isHalfBack = true;
      undoOnceStill();
      isHalfBack = false;
    }
    if (!isBack) {
      const before = checkLines();
      state.phase = 'moving';
      save(state);
      moveOnceStill();
      const red = checkLines().filter((line) => !before.includes(line));
      if (red.length) throw new Error(`the check is red: ${ red.join(' · ') }`);
      state.phase = 'moved';
      save(state);
    }
  } catch (error) {
    letRoomGo();
    const why = oneLine(error);
    say(`🔴 ${ why }`);
    undone = `${ NOT_DONE }: ${ why }`;
    // a refusal comes before the first change
    if (isBack && error instanceof Refusal) isHalfBack = false;
    if (isMoveOpen() && (!isBack || isHalfBack))
      try {
        undoOnceStill();
        isHalfBack = false;
        undone = `taken back, the shelf is as it was: ${ why }`;
      } catch (error) {
        isHalfBack = true;
        // the threads and herdr still come back; the same command takes the move back first
        undone = `stopped halfway: ${ why }; ${ oneLine(error) }. type the same command again`;
        say(`🔴 ${ undone }`);
      }
  }
  if (!undone) return ended(state);
  const wrong = reopen(state, isHalfBack);

  return [ undone, ...wrong ].join('. ');
}
const oneLine = (error: unknown) =>
  (error as Error).message.replace(/\s*\n\s*/g, ' ');

function ended(state: State) {
  const wrong = reopen(state);

  return wrong.length
    ? `${ DONE }, but ${ wrong.join('; ') }. type the same command again`
    : `done: ${ DONE }, ${ state.closed.length } threads are back`;
}

if (import.meta.main) {
  const unknown = process.argv
    .slice(2)
    .find((flag) => ![ '--dry', '--undo' ].includes(flag));
  if (unknown !== undefined) {
    console.log(
      `🔴 nothing done: ${ unknown } is no flag of it. bun ~/frame/shelf-ledger/switch.ts moves the shelf for real, --dry only says what it would do, --undo takes the move back`,
    );
    process.exit(2);
  }
  // his hand ends the wait, never a step halfway; a closed Rex tab ends nothing: what a step runs stands in a group of its own
  process.on('SIGINT', () => {
    isStopAsked = true;
  });
  process.on('SIGHUP', () => {});
  process.stdout.on('error', () => {});
  let last = '';
  try {
    last = await switchShelf(process.argv.includes('--dry'));
  } catch (error) {
    const what = isBack === hasMoved() ? `${ NOT_DONE }:` : `${ DONE }, but`;
    last = `${ what } ${ oneLine(error) }`;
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
  procStart?:       string;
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
  mode?:      string;
  name:       string;
  pid:        number;
  role:       string;
  sid:        string;
  tab:        Record<string, string>;
  // it was in a turn when the switch began, or a watch script of its ended with it
  wasBusy:    boolean;
};
type State = {
  busy:    string[];
  closed:  Closed[];
  jobs:    Job[];
  phase:   'closing' | 'moved' | 'moving';
  records: Row[];
};
