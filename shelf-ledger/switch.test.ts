// the switch against stand-ins: herdr, claude, x and launchd are scripts in one folder, each thread a real process that
// a real signal ends and that its terminal starts again by the command it was told. on a Mac this file starts itself once more
// behind test-wall.ts, whole: no program, no file and no signal gets out, whatever the switch asks for
import { spawn, type SpawnOptions, spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { expect, test } from 'vitest';

import { gitEnv } from '../script/lib/git-fixture.ts';
import { mapText, SHELF_IN_FRAME } from './table.ts';
import { isWalledFrom, programOf, wallRound } from './test-wall.ts';

const ROOT = join(import.meta.dirname, '..');
const SWITCH = join(import.meta.dirname, 'switch.ts');
const JOB = 'com.dima.x-hang-heal';
const THREADS = { codie: 'codie', tilde: 'tilde', fire: null } as const;
type Thread = keyof typeof THREADS;
const names = Object.keys(THREADS) as Thread[];
const [ BUN = '', GIT = '', PS = '' ] = [ 'bun', 'git', 'ps' ].map(programOf);
// 22 s of real programs: on a Mac only when asked for, since a commit's tests are cut at 10
const isMac = process.platform === 'darwin';
// who started this file behind the wall; the kernel says whether it stands there
const outside = Number(process.env.SWITCH_TEST_OUTSIDE);
if (outside && !isWalledFrom(outside)) throw new Error('there is no wall');
const isAsked = !isMac || outside > 0;
const inTurn = isAsked ? test.concurrent : test.skip;

(isMac && !outside && process.env.SWITCH_TEST_HERE === '1' ? test : test.skip)(
  'the whole file, behind one wall',
  async () => {
    const base = realpathSync(mkdtempSync(join(tmpdir(), 'wall.')));
    const [ program = '', ...args ] = [
      ...wallRound(base),
      BUN,
      'test',
      '--timeout=30000',
      `./${ relative(ROOT, import.meta.path) }`,
    ];
    const run = spawn(program, args, {
      cwd: ROOT,
      env: {
        ...process.env,
        SWITCH_TEST_OUTSIDE: String(process.pid),
        TMPDIR:              base,
      },
      stdio: 'inherit',
    });
    const code = await new Promise((done) => run.on('close', done));
    rmSync(base, { force: true, recursive: true });
    expect(code).toBe(0);
  },
  180_000,
);

// herdr's terminal: it ends with its program, and that ends with a test run that was killed
const TERMINAL = `addr=$1; shift
perl -e 'alarm 240; exec @ARGV' "$@" & pid=$!; echo $pid > $W/term/$addr; wait $pid
mv $W/term/$addr $W/ended-$addr`;
// a thread: it hands its waiting words over at its close, as the mod does, and lives till the test ends
const CLAUDE = `sid=$2; me=$HOME_DIR/.claude/sessions/$$.json; joins=$HOME_DIR/.claude/shelf/herdr-joins
echo "$*" >> $W/started-$sid
close() { [ -s $joins/$sid.jsonl ] && { mkdir -p $joins/back; cat $joins/$sid.jsonl >> $joins/back/$sid.jsonl; : > $joins/$sid.jsonl; }; mv $me $W/closed-$$; exit 143; }
trap close TERM
was=; n=0; born=$(TZ=UTC LC_ALL=C ps -o lstart= -p $$); born=$(echo $born)
while [ ! -e $W/stop ]; do
  now=idle; [ -e $W/status-$sid ] && now=$(<$W/status-$sid)
  [ "$now" = "$was" ] || { was=$now; [ -e $W/born-$sid ] && born=$(<$W/born-$sid); n=$((n + 1)); echo "{\\"pid\\":$$,\\"procStart\\":\\"$born\\",\\"sessionId\\":\\"$sid\\",\\"name\\":\\"$sid\\",\\"cwd\\":\\"$W\\",\\"status\\":\\"$now\\",\\"statusUpdatedAt\\":$n}" > $W/s-$$; mv $W/s-$$ $me; }
  sleep 0.25
done`;
// each program a step runs; `trip-<name>` holds what it does the next time instead
const TRIP =
  'trip=$W/trip-$(basename "$0"); if [ -e "$trip" ]; then mv "$trip" "$trip.done"; . "$trip.done"; fi';
const HC = `case $1 in
ls) printf '{"terminals":['; sep=; for t in $W/term/*; do [ -e $t ] && { printf '%s{"address":"%s"}' "$sep" $(basename $t); sep=,; }; done; echo ']}' ;;
get) echo "{\\"address\\":\\"$2\\",\\"pid\\":$(cat $W/term/$2),\\"keep\\":true,\\"name\\":\\"$2\\",\\"labels\\":{\\"herdr.tab\\":\\"tb-$2\\",\\"seat\\":\\"$2\\"}}" ;;
read) [ -e $W/screen-$2 ] && exec cat $W/screen-$2; printf '───\\n❯ %s\\n───\\n' "$(cat $W/box-$2 2>/dev/null)" ;;
attach) printf '❯ %b%s' "$([ -e $W/dim-$3 ] && echo '\\033[0m\\033[38;2;95;95;95m')" "$(cat $W/box-$3)" ;;
run) ${ TRIP }; [ -e $W/no-room ] && case "$*" in *fire.sh*) echo no such folder >&2; exit 1 ;; esac
  t=t$(($(cat $W/count 2>/dev/null || echo 10) + 1)); echo \${t#t} > $W/count; echo "$t $*" >> $W/anew; while [ "$1" != -- ]; do shift; done; shift
  nohup terminal $t "$@" > /dev/null 2>&1 & echo "{\\"address\\":\\"$t\\"}" ;;
label) shift; echo "$*" >> $W/labels ;;
kill) kill $(cat $W/term/$2) ;;
esac`;
// it knows this test's own programs alone
const PS_FAKE = `pids=$(cat $W/term/* 2>/dev/null | paste -sd, -)
case "$*" in
*-Eww*) echo "claude --resume x start it by HERDR_RESUME_FLAGS=<its flags> claude -n HERDR_RESUME_FLAGS=--model opus --remote-control HOME=$(cat $W/home-of 2>/dev/null || echo $HOME_DIR)" ;;
*-p*) ${ PS } "$@" ;;
*) echo "  1 0 launchd"; [ -e $W/herdr ] && echo "  99 1 /Applications/Herdr.app/Contents/MacOS/Herdr"
  [ -z "$pids" ] || ${ PS } -ww -o pid=,ppid=,command= -p $pids; true ;;
esac`;

function world() {
  const base = realpathSync(
    mkdtempSync(join(tmpdir(), 'shelf-ledger-switch.')),
  );
  const home = join(base, 'home');
  const shelf = join(home, 'frame', SHELF_IN_FRAME);
  const put = (path: string, text: string) => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  };
  const git = (...args: string[]) => {
    const run = spawnSync('git', args, {
      cwd:      join(home, 'frame'),
      encoding: 'utf8',
      env:      gitEnv(),
      timeout:  10_000,
    });
    if (run.status !== 0) throw new Error(run.stderr);
  };
  const fake = (name: string, body: string) => {
    put(
      join(base, 'bin', name),
      `#!/bin/bash\nexport W=${ base } HOME_DIR=${ home } PATH=${ base }/bin:/usr/bin:/bin\n${ body }\n`,
    );
    chmodSync(join(base, 'bin', name), 0o755);
  };
  const env: Record<string, string | undefined> = {
    ...gitEnv(),
    HC_TERMINAL_ID:         undefined,
    HOME:                   home,
    PATH:                   `${ base }/bin:/usr/bin:/bin`,
    SHELF_LEDGER_FRAME:     join(home, 'frame'),
    SHELF_LEDGER_HOME:      home,
    SHELF_LEDGER_STAND_INS: join(base, 'bin'),
    X_TEST:                 '1',
  };

  for (const dir of [ 'term', 'loaded', 'home/.claude/sessions' ])
    mkdirSync(join(base, dir), { recursive: true });
  put(join(shelf, 'comms-log.jsonl'), 'case 1\n');
  put(join(home, 'frame/x/reader.ts'), 'old path\n');
  put(join(home, 'frame/.gitignore'), '*\n');
  symlinkSync(shelf, join(home, '.claude/shelf'));
  git('init', '-q', '-b', 'main');
  git('add', '-f', '-A');
  git('commit', '-qm', 'today');
  spawnSync('git', [ 'init', '-q', '--bare', join(base, 'origin') ], {
    env:     gitEnv(),
    timeout: 10_000,
  });
  git('remote', 'add', 'origin', join(base, 'origin'));
  git('push', '-q', 'origin', 'main');
  git('checkout', '-q', '-b', 'codie/FRM-777-shelf-places');
  mkdirSync(join(shelf, 'logs'));
  renameSync(
    join(shelf, 'comms-log.jsonl'),
    join(shelf, 'logs/comms-log.jsonl'),
  );
  put(join(home, 'frame/x/reader.ts'), 'new path\n');
  put(join(shelf, 'MAP.md'), mapText());
  git('add', '-f', '-A');
  git('commit', '-qm', 'the new paths');
  git('checkout', '-q', 'main');

  const rows = names
    .filter((sid) => THREADS[ sid ])
    .map((sid) => ({ at: 1, pid: 1, role: THREADS[ sid ], sessionId: sid }));
  put(join(shelf, 'threads.json'), JSON.stringify({ threads: rows }));
  put(join(shelf, 'herdr-joins/codie.jsonl'), 'for the next turn\n');
  put(join(shelf, 'herdr-joins/back/codie.jsonl'), 'an old one\n');
  put(join(home, `Library/LaunchAgents/${ JOB }.plist`), 'writes the shelf');
  put(join(base, 'loaded', JOB), '');
  put(join(base, 'herdr'), '');

  fake('terminal', TERMINAL);
  fake('claude', CLAUDE);
  fake('hc', HC);
  fake('ps', PS_FAKE);
  fake(
    'launchctl',
    `job=$W/loaded/$(basename "\${3:-$2}" .plist)
case $1 in print) [ -e $job ] ;; bootout) mv $job $W/unloaded ;; bootstrap) : > $job ;; esac`,
  );
  fake(
    'herdr-app',
    `case $1 in do) ${ TRIP }
  mv $W/herdr $W/herdr-off ;; status) [ -e $W/herdr ] ;; ls) echo '{"spaces":[{"id":"sp","tabs":[{"id":"tb-his","terminals":[{"terminal":"t3"}]}]}]}' ;; esac`,
  );
  fake('open', `${ TRIP }\nenv > $W/open-env; : > $W/herdr`);
  fake('x', `${ TRIP }\nexit 0`);
  fake('cp', `${ TRIP }\nexec /bin/cp "$@"`);
  fake('bun', `[ "$1" = run ] || exec "${ BUN }" "$@"`);
  fake('du', 'exec /usr/bin/du "$@"');
  fake('git', `exec "${ GIT }" "$@"`);

  const start = (
    [ program = '', ...args ]: string[],
    options: SpawnOptions = {},
  ) => spawn(program, args, { env: env as NodeJS.ProcessEnv, ...options });

  for (const [ i, sid ] of names.entries())
    start(
      [ join(base, 'bin/terminal'), `t${ i + 1 }`, 'claude', '--resume', sid ],
      {
        stdio: 'ignore',
      },
    );

  const threads = () =>
    readdirSync(join(home, '.claude/sessions')).map(
      (file) =>
        JSON.parse(
          readFileSync(join(home, '.claude/sessions', file), 'utf8'),
        ) as { pid: number; sessionId: string; status: string },
    );
  const live = () =>
    threads()
      .map(({ sessionId }) => sessionId)
      .sort();
  const read = (path: string) =>
    existsSync(join(base, path)) ? readFileSync(join(base, path), 'utf8') : '';
  let pid = 0;
  const type = (...args: string[]) =>
    new Promise<{ code: number | null; last: string; out: string }>((done) => {
      // a group of its own, for the Ctrl-C that reaches it alone
      const run = start([ BUN, SWITCH, ...args ], { detached: true });
      pid = run.pid ?? 0;
      let out = '';
      run.stdout?.on('data', (data) => {
        out += data;
        put(join(base, 'out'), out);
      });
      run.stderr?.on('data', (data) => (out += data));
      run.on('close', (code) =>
        done({ code, last: out.trim().split('\n').at(-1) ?? '', out }),
      );
    });
  const joins = (isMoved: boolean, path: string) =>
    read(`home/.claude/shelf/${ isMoved ? 'board/' : '' }herdr-joins/${ path }`);

  return {
    base,
    env,
    fake,
    // his key reaches every program of the tab's group
    ctrlC:   () => process.kill(-pid, 'SIGINT'),
    // nothing of his is lost, whatever happened: each thread once, its words, herdr, the job, the shelf on one side
    isWhole: (isMoved: boolean) => ({
      back:  joins(isMoved, 'back/codie.jsonl'),
      code:  read('home/frame/x/reader.ts'),
      herdr: existsSync(join(base, 'herdr')),
      job:   existsSync(join(base, 'loaded', JOB)),
      line:  read(`home/.claude/shelf/${ isMoved ? 'logs/' : '' }comms-log.jsonl`),
      live:  live(),
      roles: (
        JSON.parse(
          read(`home/.claude/shelf/${ isMoved ? 'fleet/' : '' }threads.json`),
        ) as { threads: { role: string }[] }
      ).threads
        .map(({ role }) => role)
        .sort(),
      words: joins(isMoved, 'codie.jsonl'),
    }),
    live,
    put:     (path: string, text: string) => put(join(base, path), text),
    read,
    session: (sid: string) => {
      const found = threads().find(({ sessionId }) => sessionId === sid);
      if (!found) throw new Error(`${ sid } is not there`);

      return found;
    },
    start,
    // a shell that still waits is let go too
    stop: () => {
      put(join(base, 'stop'), '');

      for (const sid of names)
        put(
          join(home, `.local/state/x/shelf-ledger-move/threads/${ sid }.go`),
          '',
        );
    },
    type,
    until: async (isDone: () => boolean) => {
      for (const end = Date.now() + 15_000; Date.now() < end;)
        if (isDone()) return;
        else await Bun.sleep(50);
      throw new Error(`waited in vain:\n${ read('out') }`);
    },
  };
}
const whole = (isMoved: boolean) => ({
  back:  'an old one\n',
  code:  isMoved ? 'new path\n' : 'old path\n',
  herdr: true,
  job:   true,
  line:  'case 1\n',
  live:  [ 'codie', 'fire', 'tilde' ],
  roles: [ 'codie', 'tilde' ],
  words: 'for the next turn\n',
});
const isThere = (pid: number) => {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
};
const inWorld =
  (act: (w: ReturnType<typeof world>) => Promise<void>) => async () => {
    const w = world();
    try {
      await w.until(() => w.live().length === names.length);
      await act(w);
    } finally {
      w.stop();
      await Bun.sleep(300);
      rmSync(w.base, { force: true, recursive: true });
    }
  };

inTurn(
  'it waits for a turn, an answer and words not sent, closes the members first, and all come back in their own tabs',
  inWorld(async (w) => {
    w.put('status-codie', 'busy');
    w.put('box-t3', 'half a thought');
    // claude's own offer in tilde's box is nobody's words
    w.put('box-t2', 'commit this');
    w.put('dim-t2', '');
    w.put('status-tilde', 'waiting');
    // a message reaches codie while its tab gets the shell that waits
    w.put(
      'trip-hc',
      `case "$*" in *codie.sh*) echo busy > $W/status-codie; sleep 1 ;; *) mv "$trip.done" "$trip" ;; esac`,
    );
    const run = w.type();
    await w.until(
      () =>
        /waiting: .*codie \(in a turn\)/.test(w.read('out')) &&
        w.read('out').includes('fire (holds words you typed') &&
        w.read('out').includes('tilde (asks you something'),
    );
    expect(w.live()).toEqual([ 'codie', 'fire', 'tilde' ]);
    // codie's ticket changes while the switch waits
    const store = 'home/.claude/shelf/threads.json';
    w.put(store, w.read(store).replace('"role":"codie"', '$&,"lane":"new"'));
    w.put('status-codie', 'idle');
    // his words go aside, then he looks at the transcript, then he takes the thread to plan mode
    w.put('screen-t3', '      draft stashed\n── idle ─\n❯ \n───\n');
    await w.until(() => w.read('out').includes('fire (holds words you put'));
    w.put('screen-t3', 'half a thought\n───\n Showing detailed transcript\n');
    await w.until(() => w.read('out').includes('fire (shows something else'));
    w.put('screen-t3', '───\n❯ \n───\n  ⏸ plan mode on (shift+tab)\n');
    await w.until(() => w.read('trip-hc.done').includes('busy'));
    await w.until(() => w.read('out').includes('closed: fire'));
    await Bun.sleep(1500);
    expect(w.live()).toEqual([ 'codie', 'tilde' ]);
    w.put('status-codie', 'idle');
    await w.until(() => w.read('out').includes('closed: codie'));
    w.put('status-tilde', 'idle');
    const { last, out } = await run;
    expect(last).toMatch(/🟢 done: .* 3 threads are back$/);
    expect(out.match(/(?<=closed: )\w+/g)?.at(-1)).toBe('tilde');
    expect(out.match(/🟡 .* had .*/g)).toEqual([
      '🟡 fire had plan mode on: it is back in its own mode',
    ]);
    expect(w.isWhole(true)).toEqual(whole(true));
    // herdr keeps for days what it is started with
    expect(w.read('open-env')).toMatch(/^HOME=/m);
    expect(w.read('open-env')).not.toMatch(/^(X_TEST|SHELF_LEDGER_\w+)=/m);
    expect(w.read('started-codie')).toMatch(
      /--resume codie you were closed .* failed\. --model opus --remote-control$/m,
    );
    expect(w.read('home/.claude/shelf/fleet/threads.json')).toContain(
      '"lane":"new"',
    );
    expect(w.read('started-fire')).toBe(
      '--resume fire\n--resume fire --model opus --remote-control\n',
    );
    // each in the tab it had, by the window's word, else by its own labels
    expect(
      w
        .read('anew')
        .match(/herdr\.tab=\S+ .*threads\/\w+/g)
        ?.map((line) => line.replace(/ .*\//, ' '))
        .sort(),
    ).toEqual([
      'herdr.tab=tb-his fire',
      'herdr.tab=tb-t1 codie',
      'herdr.tab=tb-t1 codie',
      'herdr.tab=tb-t2 tilde',
    ]);
    expect(w.read('labels')).toMatch(/^t\d+ herdr\.tab=tb-t1 seat=t1$/m);
    expect((await w.type()).last).toMatch(
      /🟢 done: the shelf has moved already/,
    );

    // a way back he stops leaves the move whole; one he lets go takes it back
    w.put('status-tilde', 'busy');
    w.env.SHELF_LEDGER_WAIT_MS = '2500';
    expect((await w.type('--undo')).last).toMatch(
      /🔴 not taken back: still at work /,
    );
    expect(w.isWhole(true)).toEqual(whole(true));
    w.put('status-tilde', 'idle');
    w.env.SHELF_LEDGER_WAIT_MS = undefined;
    expect((await w.type('--undo')).last).toMatch(
      /🟢 done: the shelf is as it was, 3 threads are back/,
    );
    expect(w.isWhole(false)).toEqual(whole(false));
  }),
  60_000,
);

inTurn(
  'a turn that never ends stops it at the limit, named, and whoever was closed is back',
  inWorld(async (w) => {
    w.put('status-codie', 'busy');
    w.env.SHELF_LEDGER_WAIT_MS = '2500';
    const { code, last } = await w.type();
    expect(last).toMatch(
      /🔴 nothing moved: still at work .*codie \(in a turn\)/,
    );
    expect(code).toBe(1);
    expect(w.isWhole(false)).toEqual(whole(false));
  }),
  60_000,
);

inTurn(
  'Ctrl-C ends the wait and brings the closed ones back',
  inWorld(async (w) => {
    w.put('status-tilde', 'busy');
    const run = w.type();
    await w.until(() => w.read('out').includes('closed: codie'));
    w.ctrlC();
    expect((await run).last).toMatch(/🔴 nothing moved: you stopped it/);
    expect(w.isWhole(false)).toEqual(whole(false));
  }),
  60_000,
);

inTurn(
  'Ctrl-C held down while it moves changes nothing',
  inWorld(async (w) => {
    // the one that reaches a step before it stands in its own group (GitHub, 29 Dec)
    w.put('trip-x', 'kill -INT $$; sleep 1; exit 1');
    const run = w.type();
    await w.until(() => w.read('out').includes('the jobs wait'));
    const held = setInterval(w.ctrlC, 60);
    void run.finally(() => clearInterval(held));
    expect((await run).last).toMatch(/🟢 done: .* 3 threads are back/);
    expect(w.isWhole(true)).toEqual(whole(true));
  }),
  60_000,
);

inTurn.each([
  // the log can't be written either, as on a full disk
  [
    'the copy',
    'cp',
    'cd $HOME_DIR/.local/state/x/shelf-ledger-move; mv switch.log log; mkdir switch.log; exit 1',
  ],
  [ 'the push', 'x', 'exit 1' ],
  [ 'the check', 'x', 'echo x > $HOME_DIR/.claude/shelf/events.jsonl' ],
])(
  'a red at %s takes itself back, and the next run moves it',
  (_step, name, body) =>
    inWorld(async (w) => {
      w.put(`trip-${ name }`, body);
      const { last } = await w.type();
      expect(last).toMatch(/🔴 taken back, the shelf is as it was: /);
      expect(w.isWhole(false)).toEqual(whole(false));
      const stray = join(w.base, 'home/.claude/shelf/events.jsonl');
      if (existsSync(stray)) renameSync(stray, join(w.base, 'stray'));
      expect((await w.type()).last).toMatch(/🟢 done/);
      expect(w.isWhole(true)).toEqual(whole(true));
    })(),
  90_000,
);

inTurn.each([
  [ 'the last close', 'hc', [ 'tilde' ]],
  [ 'herdr’s close', 'herdr-app', []],
  [ 'the copy', 'cp', []],
  [ 'the push', 'x', []],
  [ 'herdr’s start', 'open', []],
])(
  'killed at %s, the same command goes on and loses no thread',
  (_step, name, open) =>
    inWorld(async (w) => {
      w.put(
        `trip-${ name }`,
        `case "$*" in *codie.sh*|*fire.sh*) mv "$trip.done" "$trip" ;; *) kill -9 $PPID; exit 1 ;; esac`,
      );
      expect((await w.type()).code).not.toBe(0);
      expect(w.live()).toEqual(open);
      expect((await w.type()).last).toMatch(/🟢 done: .* 3 threads are back/);
      expect(w.isWhole(true)).toEqual(whole(true));
    })(),
  90_000,
);

inTurn(
  'a thread whose tab was lost meanwhile comes back in a new terminal, and one that can’t, or an `open` the system refuses, holds nobody',
  inWorld(async (w) => {
    w.put('trip-cp', 'kill -9 $PPID; exit 1');
    await w.type();

    for (const [ , gate ] of w
      .read('anew')
      .matchAll(/^(t\d+) .*(?:codie|fire)\.sh/gm))
      process.kill(Number(w.read(`term/${ gate }`)), 'SIGKILL');
    w.put('no-room', '');
    chmodSync(join(w.base, 'bin/open'), 0o644);
    expect((await w.type()).last).toMatch(
      /🔴 the shelf has moved, but herdr did not start: .*EACCES.*; fire did not come back: .*no such folder/,
    );
    expect(w.live()).toEqual([ 'codie', 'tilde' ]);
    chmodSync(join(w.base, 'bin/open'), 0o755);
    renameSync(join(w.base, 'no-room'), join(w.base, 'room'));
    expect((await w.type()).last).toMatch(/🟢 done/);
    expect(w.isWhole(true)).toEqual(whole(true));
    expect(w.read('anew').match(/tb-t1 .*codie\.sh/g)).toHaveLength(2);
  }),
  60_000,
);

inTurn.each([
  [ 'started at another time', 'born-codie', 'Sat Dec 26 17:19:21 2026' ],
  [ 'lives in another home', 'home-of', '/Users/somebody' ],
])(
  'a program that %s than its session file says gets no signal',
  (_why, file, text) =>
    inWorld(async (w) => {
      w.put(file, text);
      // a new status makes the stand-in write its session file again
      w.put('status-codie', 'done');
      await w.until(() => w.session('codie').status === 'done');
      const { pid } = w.session('codie');
      expect((await w.type('--dry')).out).toMatch(
        /codie: has another home or start than its session file says/,
      );
      w.env.SHELF_LEDGER_WAIT_MS = '1000';
      expect((await w.type()).last).toMatch(/🔴 nothing moved: still at work/);
      expect(isThere(pid)).toBe(true);
      expect(w.isWhole(false)).toEqual(whole(false));
    })(),
  60_000,
);

inTurn(
  'after a dead run a refusal still brings every thread back',
  inWorld(async (w) => {
    w.put('trip-herdr-app', 'kill -9 $PPID; exit 1');
    await w.type();
    renameSync(join(w.base, 'origin'), join(w.base, 'away'));
    expect((await w.type()).last).toMatch(
      /🔴 nothing moved: GitHub does not answer/,
    );
    expect(w.isWhole(false)).toEqual(whole(false));
  }),
  60_000,
);

inTurn(
  'it refuses on a full disk, inside herdr and at a flag it does not know, and --dry closes nothing',
  inWorld(async (w) => {
    const before = w.live();
    const asked = await w.type('--dry', '--help');
    expect(asked).toMatchObject({
      code: 2,
      out:  expect.stringMatching(/^🔴 nothing done: --help is no flag/),
    });
    expect(w.live()).toEqual(before);
    expect(w.read('home/.local/state/x/shelf-ledger-move/switch.log')).toBe('');
    expect((await w.type('--dry')).last).toMatch(/nothing done: --dry/);
    w.fake('du', 'echo 99999999999');
    expect((await w.type()).last).toMatch(
      /🔴 nothing moved: the disk has \d+ MB free, this wants \d+ MB/,
    );
    w.env.HC_TERMINAL_ID = 't1';
    expect((await w.type()).last).toMatch(/type it in Rex/);
    w.env.HC_TERMINAL_ID = undefined;
    // the Mac's own never takes the place of a stand-in that is gone
    renameSync(join(w.base, 'bin/herdr-app'), join(w.base, 'herdr-app'));
    expect((await w.type()).last).toMatch(/herdr-app has no stand-in/);
    expect(w.isWhole(false)).toEqual(whole(false));
  }),
  60_000,
);

inTurn(
  'a switch whose test was killed ends with it, though it stands in a group of its own',
  inWorld(async (w) => {
    w.put('status-codie', 'busy');
    // it would give up by itself only long after the look below
    w.env.SHELF_LEDGER_WAIT_MS = '60000';
    const its = w.start(
      [
        '/bin/bash',
        '-c',
        'set -m; "$1" "$2" & echo $! > "$3"; wait',
        'a test',
        BUN,
        SWITCH,
        join(w.base, 'run'),
      ],
      { stdio: 'ignore' },
    );
    await w.until(() =>
      w
        .read('home/.local/state/x/shelf-ledger-move/switch.log')
        .includes('waiting: '),
    );
    const run = Number(w.read('run'));
    expect(isThere(run)).toBe(true);
    its.kill('SIGKILL');
    await w.until(() => !isThere(run));
    expect(existsSync(join(w.base, 'herdr'))).toBe(true);
  }),
  60_000,
);
