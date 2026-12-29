// stops threads on every surface: the program, its herdr terminal, its copy at claude.ai, its row in the desktop app.
// cc archives the claude.ai copy on its way out, so it gets SIGTERM and time, never `hc kill`'s hard kill after ~1 s. the
// desktop app lists an ended terminal thread for two days more, unless its archived.json mark stands beside the transcript
import {
  appendFileSync,
  closeSync,
  existsSync,
  globSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

const USAGE =
  'usage: thread-stop <name or pid>… — ends each thread and archives it in the claude apps\n       thread-stop --leaving <pid>:<session id>… — the same for threads told to end a moment ago: waits, tells again only one that never heard\n       thread-stop --closed <pid>:<session id>… — marks the ones a close ended; one still running is left alone';
const SESSIONS = join(homedir(), '.claude/sessions');
const PROJECTS = join(homedir(), '.claude/projects');
// `x hang-heal` reads a member that left as a crash, unless it was told to stop here
const STOPPED = join(homedir(), '.claude/shelf/logs/hang-heal/stopped.jsonl');
const EXIT_WAIT_MS = 20_000;
// cc drops its session file as it starts to leave: a file still there this long after was never told
const HEARD_WAIT_MS = 2_000;
// the line that names the cleared session sits in a transcript's first few rows
const HEAD_BYTES = 65_536;
const LEAVING = /^(\d+):(.+)$/;

/** every asked thread found exactly once and none of them the caller, or the reason to stop nothing at all */
export function pickThreads(
  asked: string[],
  sessions: Session[],
  ownId: string | undefined,
): Pick {
  const threads: Session[] = [];

  for (const key of asked) {
    const found = sessions.filter(
      (s) => s.name === key || String(s.pid) === key,
    );
    const [ thread ] = found;
    if (!thread) return { isOk: false, reason: `no live thread «${ key }»` };
    if (found.length > 1) {
      const pids = found.map((s) => s.pid).join(', ');

      return {
        isOk:   false,
        reason: `«${ key }» names several threads, pass a pid: ${ pids }`,
      };
    }
    if (thread.sessionId === ownId)
      return {
        isOk:   false,
        reason: `«${ key }» is the thread running this`,
      };
    threads.push(thread);
  }

  return { isOk: true, threads: [ ...new Set(threads) ] };
}

/**
 * the mark the desktop app reads and writes itself; false when the thread left no transcript to mark.
 * a `/clear` gives the thread a new id and leaves the old one a row of its own, so the ids it cleared are marked too
 */
export function markArchived(sessionId: string, projects = PROJECTS) {
  const [ transcript ] = globSync(`*/${ sessionId }.jsonl`, { cwd: projects });
  if (!transcript) return false;
  const dir = join(projects, dirname(transcript), sessionId);
  mkdirSync(dir, { recursive: true });
  const mark = { archived: true, at: new Date().toISOString(), by: 'sdk' };
  writeFileSync(join(dir, 'archived.json'), JSON.stringify(mark));

  for (const id of clearedIds(join(projects, transcript)))
    markArchived(id, projects);

  return true;
}

function clearedIds(transcript: string) {
  const head = Buffer.alloc(HEAD_BYTES);
  const file = openSync(transcript, 'r');
  const size = readSync(file, head, 0, HEAD_BYTES, 0);
  closeSync(file);
  const row = head
    .toString('utf8', 0, size)
    .split('\n')
    .find((line) => line.startsWith('{"type":"derived-from"'));
  if (!row) return [];
  const { sessions }: DerivedFrom = JSON.parse(row);

  return sessions.flatMap(({ id, via }) => (via === 'clear' ? id : []));
}

if (import.meta.main) {
  const asked = process.argv.slice(2);
  const leaving = asked.slice(1).flatMap((key) => {
    const [ , pid, sessionId = '' ] = LEAVING.exec(key) ?? [];

    return pid ? [{ pid: Number(pid), sessionId }] : [];
  });
  const isClosed = asked[ 0 ] === '--closed';
  if (
    (asked[ 0 ] === '--leaving' || isClosed) &&
    leaving.length > 0 &&
    leaving.length === asked.length - 1
  ) {
    noteStopped(leaving);
    const left = await Promise.all(
      leaving.map((thread) => markOnceGone(thread, !isClosed)),
    );
    process.exit(left.every(Boolean) ? 0 : 1);
  }
  if (asked.length === 0 || asked.some((a) => a.startsWith('-'))) {
    console.error(USAGE);
    process.exit(2);
  }
  const pick = pickThreads(
    asked,
    liveSessions(),
    process.env.CLAUDE_CODE_SESSION_ID,
  );
  if (!pick.isOk) {
    console.error(`thread-stop: ${ pick.reason }; nothing stopped`);
    process.exit(2);
  }
  noteStopped(pick.threads);
  const ended = await Promise.all(pick.threads.map(endProgram));

  for (const [ i, { name, pid, sessionId }] of pick.threads.entries()) {
    if (!ended[ i ]) {
      console.log(`🔴 ${ name }: pid ${ pid } is still alive, not archived`);
      continue;
    }
    const isMarked = markArchived(sessionId);
    console.log(
      `${ name }: ended, ${ isMarked ? 'archived' : 'no transcript to archive' }`,
    );
  }
  process.exit(ended.every(Boolean) ? 0 : 1);
}

function noteStopped(threads: Session[]) {
  mkdirSync(dirname(STOPPED), { recursive: true });
  const at = Date.now();
  appendFileSync(
    STOPPED,
    threads
      .map(({ sessionId }) => `${ JSON.stringify({ at, sid: sessionId }) }\n`)
      .join(''),
  );
}

export function liveSessions(): Session[] {
  return readdirSync(SESSIONS)
    .filter((file) => file.endsWith('.json'))
    .flatMap((file) => readSession(join(SESSIONS, file)) ?? [])
    .filter((session) => isAlive(session.pid));
}

/** cc rewrites and removes these files at any moment: one caught half written is read again, one gone is no session */
function readSession(path: string): Session | undefined {
  for (let i = 0; i < 5 && existsSync(path); i++) {
    try {
      return JSON.parse(readFileSync(path, 'utf8'));
    } catch {
      Bun.sleepSync(20);
    }
  }
}

async function markOnceGone({ pid, sessionId }: Session, mayTell: boolean) {
  const runs = () => liveSessions().filter((s) => s.sessionId === sessionId);
  // a hard kill leaves its session file behind, with nobody left to tell
  const isListed = () =>
    isAlive(pid) &&
    readSession(join(SESSIONS, `${ pid }.json`))?.sessionId === sessionId;

  for (const end = Date.now() + HEARD_WAIT_MS; isListed();) {
    if (Date.now() < end) await Bun.sleep(200);
    // its close never came: it lives, so it keeps its row
    else if (!mayTell) return true;
    else {
      process.kill(pid, 'SIGTERM');
      break;
    }
  }
  if (!(await isGone(pid))) {
    console.log(`🔴 pid ${ pid } is still alive, not archived`);

    return false;
  }
  // resumed under a new pid since: it lives, so it keeps its row
  if (runs().length === 0) markArchived(sessionId);

  return true;
}

function isAlive(pid: number) {
  try {
    process.kill(pid, 0);

    return true;
  } catch {
    return false;
  }
}

async function endProgram({ pid }: Session) {
  process.kill(pid, 'SIGTERM');

  return isGone(pid);
}

async function isGone(pid: number) {
  for (const end = Date.now() + EXIT_WAIT_MS; Date.now() < end;) {
    if (!isAlive(pid)) return true;
    await Bun.sleep(200);
  }

  return !isAlive(pid);
}

/* Types */

export type Session = { name?: string; pid: number; sessionId: string };

type Pick =
  | { isOk: false; reason: string }
  | { isOk: true; threads: Session[] };

type DerivedFrom = { sessions: { id: string; via: string }[] };
