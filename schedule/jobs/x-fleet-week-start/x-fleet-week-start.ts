/**
 * x-fleet-week-start — starts «🦉 clio» with a saved plan once the weekly usage window refills.
 *   arm --handoff <slug> --plan <path> [--at <ISO>] [--probe] | status | disarm | tick (launchd's)
 * the start itself mirrors _clio/script/clio-start.sh; change the two together
 */

import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { homedir, userInfo } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

const NAME = 'x-fleet-week-start';
const LABEL = `com.dima.${ NAME }`;
const REPO = resolve(import.meta.dir, '../../..');
const CLIO = '🦉 clio';
// bun's exit code for a child its time limit killed
const TIMED_OUT = 143;
const BOOT_PROMPT =
  '/clio:boot {handoff}\nthe week starts by itself: dima said yes to this plan when it was armed on {date}. his word is given, so do not stop at the board: start the lane from {plan} at once. he sleeps and checks in around noon.';
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export function decide({ now, state, facts }: DecideInput): Action {
  if (!state) return { kind: 'off' };
  if (now < Date.parse(state.startAt))
    return { kind: 'wait', why: 'before the start' };
  // a proof that came after its tick ended still counts, however late
  if (facts.replied === undefined) return { fact: 'replied', kind: 'look' };
  if (facts.replied) return { kind: 'started' };
  if (now > Date.parse(state.giveUpAt)) return { kind: 'expire' };
  if (facts.online === undefined) return { fact: 'online', kind: 'look' };
  if (!facts.online) return { kind: 'wait', why: 'no internet' };
  if (facts.hasSpace === undefined) return { fact: 'hasSpace', kind: 'look' };
  if (!facts.hasSpace) return { kind: 'wait', why: 'herdr has no space' };
  if (facts.terminal === undefined) return { fact: 'terminal', kind: 'look' };
  if (!facts.terminal) {
    if (state.probe) return { kind: 'start' };
    if (facts.outside === undefined) return { fact: 'outside', kind: 'look' };
    if (facts.outside === null) return { kind: 'start' };

    return {
      kind: 'stuck',
      why:  `a clio runs outside herdr (pid ${ facts.outside }), so none is started`,
    };
  }

  const { address, sid, status } = facts.terminal;
  if (status === 'blocked' || status === 'error')
    return { kind: 'stuck', why: `clio in ${ address } is ${ status }` };
  // the terminal our last try opened or typed into: proven against, never told twice
  const isTried =
    state.sent && (state.sent.address === address || state.sent.sid === sid);
  // working is no proof, she may be on something else: only a new reply is
  if (state.probe || isTried) return { kind: 'recheck' };
  if ((status === 'idle' || status === 'done') && sid)
    return { address, kind: 'send', sid };

  return {
    kind: 'wait',
    why:  `clio in ${ address } is ${ status ?? 'not up yet' }, not told yet`,
  };
}

export async function arm(d: Doors, argv: string[]) {
  const { values } = parseArgs({
    args:    argv,
    options: {
      at:      { type: 'string' },
      handoff: { type: 'string' },
      plan:    { type: 'string' },
      probe:   { type: 'boolean' },
    },
  });
  const { at, handoff, probe } = values;
  const armed = readState(d);
  if (armed)
    throw new Error(`already armed for ${ armed.startAt }, disarm first`);
  if (!handoff || !values.plan)
    throw new Error(
      'usage: arm --handoff <slug> --plan <path> [--at <ISO>] [--probe]',
    );

  const usage = readJson(
    join(d.home, '.claude/shelf/fleet/cc-usage-window.json'),
  );
  const resets: number | undefined = usage?.rate_limits?.seven_day?.resets_at;
  if (!at && !resets)
    throw new Error('no weekly reset time on file, pass --at');
  if (!at && resets! * 1000 < d.now())
    throw new Error('the weekly reset on file is in the past, pass --at');
  const startMs = at ? Date.parse(at) : resets! * 1000 + 2 * MINUTE;
  if (Number.isNaN(startMs)) throw new Error(`--at is no ISO time: ${ at }`);
  const giveUpMs = startMs + 6 * HOUR;

  const plan = resolve(values.plan);
  if (!existsSync(plan)) throw new Error(`no plan file at ${ plan }`);
  const listed = await json(d, words('x handoff list --for clio --json'));
  if (!listed.data.entries.some((e: { slug: string }) => e.slug === handoff))
    throw new Error(`no pending handoff ${ handoff } for clio`);
  const auth = await json(d, words('claude auth status'));
  const loginEnds = Date.parse(auth.loginExpiresAt);
  if (!auth.loggedIn || !(loginEnds >= giveUpMs))
    throw new Error(
      'the Claude login is missing or ends before the start window closes: log in again',
    );
  const power = await d.run(words('pmset -g batt'));
  if (!power.out.includes("'AC Power'"))
    throw new Error('the Mac is not on AC power');

  const update = await d.run([ 'sh', '-c', 'softwareupdate -l 2>&1' ], {
    timeoutMs: 1.5 * MINUTE,
  });
  if (update.out.includes('* Label'))
    d.log(
      '⚠️ a macOS update is waiting: a restart at night leaves the Mac locked and nothing starts',
    );
  else if (!update.out.includes('No new software available'))
    d.log('⚠️ could not check for a macOS update');
  if (loginEnds < startMs + 7 * 24 * HOUR)
    d.log(
      `⚠️ the Claude login ends ${ auth.loginExpiresAt }, within 7 days of the start`,
    );

  const state: State = {
    armedAt:  new Date(d.now()).toISOString(),
    giveUpAt: new Date(giveUpMs).toISOString(),
    handoff,
    name:     '🧪 week-start probe',
    plan,
    probe,
    sid:      crypto.randomUUID(),
    startAt:  new Date(startMs).toISOString(),
  };

  // launchd may not summon (no tty, no clio above it), so the role record is made here, in clio's own session
  if (!probe) {
    const line = `hc run --bg --no-parent --keep --cwd ${ join(d.home, 'frame/_clio') } -- env HERDR_RESUME_FLAGS='' claude -n ${ quote(CLIO) } ${ quote(bootPrompt(state)) } --remote-control`;
    // reserved, else the record dies 10 minutes after arm with no thread behind it
    const until = new Date(giveUpMs + 15 * MINUTE).toISOString();
    const summon = words('x brief summon --apply --role coordinator');
    summon.push('--reserve-from', state.startAt, '--reserve-until', until);
    const summoned = await json(d, [ ...summon, '--json', line ]);
    state.sid = summoned.data.sessionId;
    state.name = summoned.data.display;
  }

  writeJson(stateFile(d, '.json'), state);
  const installed = await d.run([ 'bun', 'run', 'schedule:install', NAME ], {
    cwd: REPO,
  });
  if (installed.code !== 0) {
    rmSync(stateFile(d, '.json'), { force: true });
    if (!probe) await cancelReservation(d);
    throw new Error(
      `not armed, schedule:install failed: ${ installed.out.trim() }`,
    );
  }
  d.log(`armed: starts ${ state.startAt }, gives up ${ state.giveUpAt }`);
}

export async function disarm(d: Doors) {
  rmSync(stateFile(d, '.json'), { force: true });
  rmSync(join(d.home, 'Library/LaunchAgents', `${ LABEL }.plist`), {
    force: true,
  });
  // last: from inside a tick this ends our own process
  await d.run([ 'launchctl', 'bootout', `gui/${ userInfo().uid }/${ LABEL }` ]);
}

// the verb, never the tick's own disarm: a start that will not come gives its reservation back
export async function disarmByHand(d: Doors) {
  const state = readState(d);
  if (state && !state.probe && d.now() < Date.parse(state.startAt))
    await cancelReservation(d);
  await disarm(d);
}

export function status(d: Doors) {
  const state = readState(d);
  const last = readJson(stateFile(d, '-last.json'));
  d.log(state ? `armed: ${ JSON.stringify(state) }` : 'off');
  if (last)
    d.log(`last: ${ last.at } ${ last.ok ? 'ok' : 'failed' } — ${ last.why }`);
}

// no lock: launchd never overlaps one job
export async function tick(d: Doors) {
  try {
    const facts: Facts = {};
    const state = readState(d);
    let action = decide({ facts, now: d.now(), state });

    while (action.kind === 'look') {
      Object.assign(facts, await look(d, action.fact, state!));
      action = decide({ facts, now: d.now(), state });
    }
    await act(d, state, action);
  } catch (error) {
    log(
      d,
      `tick failed, the next one retries: ${ error instanceof Error ? error.message : error }`,
    );
  }
}

/* Helpers */
async function cancelReservation(d: Doors) {
  const got = await d.run(
    words('x brief summon --apply --role coordinator --reserve-cancel'),
  );
  if (got.code !== 0)
    log(
      d,
      `the reservation was not cancelled: ${ got.out.trim().split('\n')[ 0 ] }`,
    );
}

async function act(d: Doors, state: State | null, action: Action) {
  if (action.kind === 'off') return disarm(d);
  // decide answers anything but `off` only with a state
  const armed = state!;

  switch (action.kind) {
    case 'look':
      return;
    case 'wait':
      return log(d, action.why);
    case 'stuck':
      return alert(d, action.why, armed.armedAt);
    case 'expire':
      await alert(d, `no start by ${ armed.giveUpAt }, disarmed`, armed.armedAt);

      return disarm(d);
    case 'started':
      return succeed(d, armed);
    case 'recheck':
      return settle(d, armed, armed.sent ?? { replies: 0, sid: armed.sid });
    case 'send': {
      const sent = {
        address: action.address,
        replies: replies(d, action.sid),
        sid:     action.sid,
      };
      // saved before the send: a killed tick must not send again
      save(d, { ...armed, sent });
      const send = words('env -u HC_TERMINAL_ID hc send');
      const got = await d.run([ ...send, action.address, bootPrompt(armed) ]);
      if (got.code === 0) return settle(d, armed, sent);
      log(d, `hc send failed: ${ got.out.trim() }`);
      // one that timed out may have gone through
      if (got.code !== TIMED_OUT) save(d, armed);

      return;
    }
    case 'start': {
      const sent = { replies: replies(d, armed.sid), sid: armed.sid };
      save(d, { ...armed, sent });
      const address = await start(d, armed);
      if (!address) return;
      save(d, { ...armed, sent: { ...sent, address } });

      return settle(d, armed, sent);
    }
    default:
      return action satisfies never;
  }
}

async function look(d: Doors, fact: Fact, state: State): Promise<Facts> {
  if (fact === 'replied')
    return {
      replied: !!state.sent && replies(d, state.sent.sid) > state.sent.replies,
    };
  if (fact === 'outside') return { outside: outsideClio(d) };
  if (fact === 'online') {
    const head = await d.run(
      words('curl -sI -m 10 -o /dev/null https://api.anthropic.com'),
    );

    return { online: head.code === 0 };
  }
  if (fact === 'hasSpace') return { hasSpace: await openSpace(d) };

  return { terminal: await findTerminal(d, state) };
}

async function openSpace(d: Doors) {
  const hasSpace = async () => {
    const got = await d.run([ 'herdr-app', 'status' ]);

    return got.code === 0 && JSON.parse(got.out).space != null;
  };
  if (await hasSpace()) return true;
  if ((await d.run([ 'pgrep', '-xq', 'Herdr' ])).code !== 0) {
    await d.run([ 'open', '-a', 'Herdr' ]);

    for (let i = 0; i < 30; i++) {
      if ((await d.run([ 'herdr-app', 'status' ])).code === 0) break;
      await d.sleep(1000);
    }
    await d.sleep(2000);
  }
  if (await hasSpace()) return true;
  const newSpace = words('herdr-app do space.new --name frame --folder');
  await d.run([ ...newSpace, join(d.home, 'frame') ]);

  return hasSpace();
}

async function findTerminal(d: Doors, armed: State): Promise<Terminal | null> {
  const { terminals } = await json(d, [ 'hc', 'ls', '--json' ]);

  for (const { address, state } of terminals) {
    if (state !== 'live') continue;
    const got = await json(d, [ 'hc', 'get', address, '--json' ]);
    const isCandidate = armed.probe
      ? got.name === probeName(armed)
      : got.name === 'clio' || got.labels?.seat === 'clio';
    if (!isCandidate) continue;
    // claude's own file names the session it is on now; argv goes stale after /clear
    const session = readJson(
      join(d.home, '.claude/sessions', `${ got.foreground?.pid }.json`),
    );
    // a wing that was once main keeps the seat label; the terminal we opened counts before claude has its file
    const isOpened = address === armed.sent?.address;
    if (!armed.probe && !isOpened && !isClio(session?.name)) continue;

    return {
      address,
      sid:    session?.sessionId ?? '',
      status: got.status?.state,
    };
  }

  return null;
}

// asked only when herdr holds no clio, so any live one found here is outside it
function outsideClio(d: Doors): number | null {
  const root = join(d.home, '.claude/sessions');
  if (!existsSync(root)) return null;

  for (const file of new Bun.Glob('*.json').scanSync(root)) {
    const session = readJson(join(root, file));
    if (isClio(session?.name) && d.isAlive(session.pid)) return session.pid;
  }

  return null;
}

// the name without spaces and joiners
function isClio(name?: string) {
  const bare = (text: string) =>
    text.replace(/\s|\u200B|\u200C|\u200D|\u2060/g, '');

  return !!name && bare(name) === bare(CLIO);
}

function probeName(state: State) {
  return `week-start-probe-${ state.sid.slice(0, 8) }`;
}

async function start(d: Doors, state: State) {
  const settings = readJson(join(d.home, '.claude/settings.json'));
  const model = state.probe
    ? 'haiku'
    : (settings?.model ?? 'opus').split('[')[ 0 ];
  const effort = state.probe
    ? []
    : [ '--effort', settings?.effortLevel ?? 'medium' ];
  const flags = [ '--model', model, ...effort ];
  const remote = state.probe ? [] : [ '--remote-control' ];
  const unset = words(
    'CLAUDECODE CLAUDE_CODE_CHILD_SESSION CLAUDE_CODE_SKIP_PROMPT_HISTORY CLAUDE_JOB_DIR SESSION_KIND',
  );
  // an earlier try left a transcript: claude takes that id again only as a resume
  const how = transcripts(d, state.sid).length ? '--resume' : '--session-id';
  const got = await d.run(
    words('hc run --bg --no-parent --no-notify --json').concat(
      state.probe
        ? [ '--name', probeName(state), '--cwd', d.probeDir(probeName(state)) ]
        : [
            '--keep',
            '--name',
            'clio',
            '--label',
            'seat=clio',
            '--cwd',
            join(d.home, 'frame/_clio'),
          ],
      [ '--', 'env', ...unset.flatMap((key) => [ '-u', key ]) ],
      state.probe
        ? []
        : [
            `HERDR_RESUME_FLAGS=${ [ ...flags, ...remote ].join(' ') }`,
            'HERDR_RESUME_ROLE=coordinator',
          ],
      [ 'claude', how, state.sid, '-n', state.name, ...flags ],
      [ state.probe ? 'reply with the one word ok' : bootPrompt(state) ],
      remote,
    ),
  );
  if (got.code !== 0) {
    log(d, `hc run failed: ${ got.out.trim() }`);

    return null;
  }

  const { address } = JSON.parse(got.out);
  const tab = await d.run([
    'bun',
    join(REPO, 'home/.claude/plugin-x/skills/herdr/scripts/thread-tab.ts'),
    address,
    state.name,
  ]);
  log(
    d,
    `started ${ address } on ${ state.sid }${ tab.code === 0 ? '' : ', with no herdr tab' }`,
  );

  return address as string;
}

function transcripts(d: Doors, sid: string) {
  const root = join(d.home, '.claude/projects');
  if (!sid || !existsSync(root)) return [];

  return [ ...new Bun.Glob(`*/${ sid }.jsonl`).scanSync(root) ].map((file) =>
    join(root, file),
  );
}

// assistant messages in a session's transcript; an api error (a limit, a lost login) is no reply
function replies(d: Doors, sid: string) {
  let count = 0;

  for (const file of transcripts(d, sid))
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      if (!line.includes('"assistant"')) continue;
      try {
        const entry = JSON.parse(line);
        if (entry.type === 'assistant' && !entry.isApiErrorMessage) count++;
      } catch {
        // a line still being written
      }
    }

  return count;
}

// a new assistant message within 4 min; none is no failure yet, the next tick looks again
async function settle(d: Doors, state: State, sent: Sent) {
  const deadline = d.now() + 4 * MINUTE;

  while (replies(d, sent.sid) <= sent.replies) {
    if (d.now() >= deadline) return log(d, 'no proof of a start yet');
    await d.sleep(5000);
  }
  await succeed(d, state);
}

async function succeed(d: Doors, state: State) {
  const at = new Date(d.now()).toISOString();
  writeJson(stateFile(d, '-last.json'), { at, ok: true, why: 'clio started' });
  log(d, `clio started for ${ state.startAt }, disarmed`);
  await disarm(d);
}

// a write after a disarm would arm it again
function save(d: Doors, state: State) {
  if (readState(d)) writeJson(stateFile(d, '.json'), state);
}

async function alert(d: Doors, why: string, armedAt: string) {
  log(d, `🔴 ${ why }`);
  const last = readJson(stateFile(d, '-last.json'));
  const at = new Date(d.now()).toISOString();
  writeJson(stateFile(d, '-last.json'), { at, ok: false, why });
  // the same words twice in a row are shown once
  if (last?.why === why && last.at >= armedAt) return;
  const show = `display notification (item 1 of argv) with title "${ NAME }"`;
  await d.run([
    'osascript',
    '-e',
    'on run argv',
    '-e',
    show,
    '-e',
    'end run',
    why,
  ]);
}

function bootPrompt(state: State) {
  return BOOT_PROMPT.replace('{handoff}', state.handoff)
    .replace('{date}', new Date(state.armedAt).toLocaleDateString('sv-SE'))
    .replace('{plan}', state.plan);
}

// zsh's (qq): single quotes, so a leading `/` and a newline reach claude as they are
function quote(word: string) {
  return `'${ word.replaceAll("'", "'\\''") }'`;
}

async function json(d: Doors, argv: string[]) {
  const got = await d.run(argv);
  if (got.code !== 0)
    throw new Error(`${ argv.join(' ') } failed: ${ got.out.trim() }`);

  return JSON.parse(got.out);
}

function log(d: Doors, line: string) {
  d.log(`${ new Date(d.now()).toISOString() } ${ line }`);
}

function words(line: string) {
  return line.split(' ');
}

// '.json' the armed state, '-last.json' the last outcome
function stateFile(d: Doors, tail: '.json' | '-last.json') {
  return join(d.home, '.local/state/x', NAME + tail);
}

function readState(d: Doors): State | null {
  return readJson(stateFile(d, '.json'));
}

function readJson(path: string) {
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null;
}

function writeJson(path: string, value: unknown) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(`${ path }.tmp`, JSON.stringify(value));
  renameSync(`${ path }.tmp`, path);
}

const doors: Doors = {
  home:    homedir(),
  isAlive: (pid) => {
    try {
      return process.kill(pid, 0);
    } catch {
      // no such process
      return false;
    }
  },
  log:      (line) => console.log(line),
  now:      () => Date.now(),
  // under /private/tmp claude asks no trust question; named by the sid, so a resume finds its cwd again
  probeDir: (name) => {
    const dir = join('/private/tmp', name);
    mkdirSync(dir, { recursive: true });

    return dir;
  },
  run: async (argv, options) => {
    const child = Bun.spawn(argv, {
      cwd:     options?.cwd,
      stderr:  'pipe',
      stdout:  'pipe',
      timeout: options?.timeoutMs ?? MINUTE,
    });
    const [ out, err, code ] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);

    // stdout alone on success keeps json clean
    return { code, out: code === 0 && out.trim() ? out : out + err };
  },
  sleep: (ms) => Bun.sleep(ms),
};

if (import.meta.main) {
  const [ verb, ...rest ] = process.argv.slice(2);
  try {
    if (verb === 'arm') await arm(doors, rest);
    else if (verb === 'status') status(doors);
    else if (verb === 'disarm') {
      await disarmByHand(doors);
      doors.log('off');
    } else if (verb === 'tick') await tick(doors);
    else throw new Error(`usage: ${ NAME } arm|status|disarm|tick`);
  } catch (error) {
    console.error(`🔴 ${ error instanceof Error ? error.message : error }`);
    process.exitCode = 1;
  }
}

/* Types */
export interface Doors {
  home:     string;
  isAlive:  (pid: number) => boolean;
  log:      (line: string) => void;
  now:      () => number;
  probeDir: (name: string) => string;
  run: (
    argv: string[],
    options?: { cwd?: string; timeoutMs?: number },
  ) => Promise<{ code: number; out: string }>;
  sleep: (ms: number) => Promise<unknown>;
}

export interface State {
  armedAt:  string;
  giveUpAt: string;
  handoff:  string;
  name:     string;
  plan:     string;
  probe?:   boolean;
  sent?:    Sent;
  sid:      string;
  startAt:  string;
}

// the last try: whom it told or opened, and her reply count before it
interface Sent {
  address?: string;
  replies:  number;
  sid:      string;
}

interface Terminal {
  address: string;
  sid:     string;
  status?: string;
}

interface Facts {
  hasSpace?: boolean;
  online?:   boolean;
  outside?:  number | null;
  replied?:  boolean;
  terminal?: Terminal | null;
}

type Fact = keyof Facts;

interface DecideInput {
  facts: Facts;
  now:   number;
  state: State | null;
}

type Action =
  | { kind: 'off' }
  | { kind: 'expire' }
  | { kind: 'started' }
  | { kind: 'start' }
  | { kind: 'recheck' }
  | { kind: 'look'; fact: Fact }
  | { kind: 'wait' | 'stuck'; why: string }
  | { kind: 'send'; address: string; sid: string };
