#!/usr/bin/env node
// every clio lane at a glance, read from what each lane already keeps (PK-351:W22, W24, W76)
// usage: node clio-lanes-radar.ts          the view
//        node clio-lanes-radar.ts --hook   SessionStart: the same, silent for a parked sidecar
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

import { staleNameLines } from './thread-names.ts';

const claudeDir =
  process.env.CLIO_LANES_RADAR_CLAUDE ?? join(homedir(), '.claude');
const root = process.env.CLIO_LANES_RADAR_ROOT ?? join(homedir(), 'frame');
const traceDir =
  process.env.CLIO_LANES_RADAR_TRACES ??
  join(homedir(), '.local/state/x/traces');
const STALE_GLIDE_MS = 2 * 60_000;
// a coder's newest commit is looked for in the last days' traces alone: its ticket matters while it works on it
const COMMIT_DAYS = 2;
const unread: string[] = [];
// inside the hook's 10 s, so a slow tree reads «unread» and the view still prints
const gitDeadline = Date.now() + 7000;

const sessions = readSessions();

if (process.argv.includes('--hook') && isSidecar(readFileSync(0, 'utf8'))) {
  process.exit(0);
}

const store = readStore();
const threads = new Map<string, Thread>();
placeSessions();
placeFlyways();
placeCards();
const orphanTrees = placeTrees();

const blocks = sortedThreads().map(renderThread);
const staleNames = staleNameLines(claudeDir);
if (staleNames.length > 0) {
  blocks.push(`stale thread names:\n${ staleNames.join('\n') }`);
}
const staleLanes = staleLaneLines();
if (staleLanes.length > 0) {
  blocks.push(`lanes at an old ticket:\n${ staleLanes.join('\n') }`);
}
if (orphanTrees.length > 0) {
  blocks.push(`trees outside a thread:\n${ bullets(orphanTrees) }`);
}
if (unread.length > 0) {
  blocks.push(`📌 unread, so this view may miss things: ${ unread.join(', ') }`);
}
console.log(
  `🛫 every clio lane, read live by \`node ~/frame/_clio/script/clio-lanes-radar.ts\`; a thread's tickets, which this skips: \`x linear list --team FRM --label clio-wing-<N>\`\n\n${ blocks.join('\n\n') }`,
);

function readJson(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    unread.push(path);

    return undefined;
  }
}

function readText(path: string) {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    unread.push(path);

    return '';
  }
}

function listDir(path: string): string[] {
  try {
    return readdirSync(path);
  } catch {
    unread.push(path);

    return [];
  }
}

function readSessions() {
  const dir = join(claudeDir, 'sessions');

  return listDir(dir)
    .filter((file) => file.endsWith('.json'))
    .map((file) => readJson(join(dir, file)) as Session | undefined)
    .filter((session) => session !== undefined);
}

function isSidecar(hookInput: string) {
  const match = /"session_id":\s*"([^"]+)/.exec(hookInput);

  return sessions.some((session) => {
    return session.sessionId === match?.[ 1 ] && session.kind === 'bg';
  });
}

function readStore() {
  const dir = join(claudeDir, 'plugins', 'store');
  const files = listDir(dir).filter((file) => {
    return file.startsWith('x-mod-stash_inline-');
  });
  if (files.length === 0) {
    unread.push('the board store');
  }
  const merged: Store = {};

  for (const file of files) {
    Object.assign(merged, readJson(join(dir, file)));
  }

  return merged;
}

function threadKey(name: string | null | undefined) {
  const match = /^🦉🪽? clio(?:: (wing \d+))?$/u.exec(name ?? '');

  return match && (match[ 1 ] ?? 'main');
}

function thread(key: string) {
  let found = threads.get(key);
  if (!found) {
    found = { cards: [], flyway: [], key, trees: [] };
    threads.set(key, found);
  }

  return found;
}

function isAlive(session: Session) {
  try {
    process.kill(session.pid, 0);
  } catch {
    return false;
  }
  if (!session.procStart) {
    return true;
  }
  // a pid gets reused, and a stale registry file would then read alive; the registry writes this in utc
  const started = spawnSync('ps', [ '-o', 'lstart=', '-p', `${ session.pid }` ], {
    encoding: 'utf8',
    env:      { ...process.env, LC_ALL: 'C', TZ: 'UTC' },
  }).stdout;

  return started.trim() === session.procStart;
}

function placeSessions() {
  for (const session of sessions) {
    const key = threadKey(session.name);
    if (!key || session.kind === 'bg') {
      continue;
    }
    const held = thread(key);
    const isLive = isAlive(session);
    const isNewer =
      session.statusUpdatedAt > (held.session?.statusUpdatedAt ?? 0);
    if (
      !held.session ||
      (isLive && !held.isAlive) ||
      (isLive === held.isAlive && isNewer)
    ) {
      held.session = session;
      held.isAlive = isLive;
    }
  }
}

function placeFlyways() {
  const dir = join(root, '_clio', 'pocket', 'tasks');

  for (const file of listDir(dir)) {
    const text = readText(join(dir, file));
    const key = /^title: ['"]?flyway: (main|wing \d+)['"]?$/m.exec(text)?.[ 1 ];
    if (!key) {
      continue;
    }
    const open = [ ...text.matchAll(/^- \[ \] #\d+ (.+)$/gm) ].flatMap(
      (match) => {
        return match[ 1 ] ?? [];
      },
    );
    // the flyway's own order is the reading order: open, then ⏳, then 🦥 (pocket-check holds it)
    thread(key).flyway = open;
  }
}

function placeCards() {
  const board = readJson(join(claudeDir, 'shelf', 'lanes.json')) as
    | { lanes: Card[] }
    | undefined;

  for (const card of board?.lanes ?? []) {
    // a card with no runner is main's, from before cards named one
    const key = card.runner ? threadKey(card.runner) : 'main';
    if (key && !card.endedAt) {
      thread(key).cards.push(card);
    }
  }
}

// a dispatch is what renames a lane, so both misses are named with it: a coder's newest commit for a ticket nobody ever
// dispatched, and a glide card still titled for the ticket before (FRM-783)
function staleLaneLines() {
  const shelf = join(claudeDir, 'shelf');
  if (!existsSync(join(shelf, 'threads.json'))) {
    return [];
  }
  const records = readJson(join(shelf, 'threads.json')) as
    | { threads?: ThreadRecord[] }
    | undefined;
  const coders = (records?.threads ?? []).filter((record) => {
    const session = sessions.find((s) => s.sessionId === record.sessionId);

    return (
      record.role === 'codie' && record.lane && session && isAlive(session)
    );
  });
  if (coders.length === 0) {
    return [];
  }
  const committed = committedTickets();
  const cards = [ ...threads.values() ].flatMap((held) => held.cards);

  return coders.flatMap((coder) => {
    const rename = (ticket: string) =>
      `x lane dispatch ${ ticket } --session ${ coder.sessionId } --lane ${ coder.lane } --apply`;
    const ticket = committed.get(coder.sessionId);
    const lines: string[] = [];
    if (ticket && ticket !== coder.ticket && !isDispatched(ticket)) {
      lines.push(
        `🔴 lane ${ coder.lane }: its coder commits for ${ ticket }, never dispatched; rename it: ${ rename(ticket) }`,
      );
    }
    const at = coder.dispatchedAt ?? 0;
    const card = cards.find((c) =>
      c.plan?.endsWith(`/lanes/${ coder.lane }/lane-plan.md`),
    );
    // a title given by hand since the dispatch is hers and stands
    const isHers = card?.history?.some((move) => {
      return [ 'edit', 'take' ].includes(move.act) && move.at >= at;
    });
    if (
      card &&
      coder.ticket &&
      !isHers &&
      Date.now() - at > STALE_GLIDE_MS &&
      !card.title.split(/[^\w-]+/).includes(coder.ticket)
    ) {
      lines.push(
        `🔴 lane ${ coder.lane }: its glide still reads «${ card.title }», dispatched on ${ coder.ticket }; rename it: ${ rename(coder.ticket) }`,
      );
    }

    return lines;
  });
}

function traceRows(files: string[], verb: string) {
  return files.flatMap((file) => {
    return readText(join(traceDir, file))
      .split('\n')
      .filter((line) => line.includes(`"name":"${ verb }"`))
      .flatMap((line) => {
        try {
          return [ JSON.parse(line) as TraceRow ];
        } catch {
          // the day's last line may be mid-write
          return [];
        }
      })
      .filter((row) => row[ 'process.exit.code' ] === 0);
  });
}

function traceFiles() {
  return listDir(traceDir)
    .filter((file) => file.endsWith('.jsonl'))
    .sort();
}

// each session's ticket as its newest commit names it, x's own reading of the body (x/go/trace.go)
function committedTickets() {
  return new Map(
    traceRows(traceFiles().slice(-COMMIT_DAYS), 'lane commit').flatMap(
      (row): [string, string][] => {
        const [ ticket ] = row[ 'x.ids' ] ?? [];

        return ticket && !row[ 'x.flags' ]?.includes('dry')
          ? [[ row[ 'session.id' ] ?? '', ticket ]]
          : [];
      },
    ),
  );
}

function isDispatched(ticket: string) {
  return traceRows(traceFiles(), 'lane dispatch').some((row) => {
    return row[ 'x.flags' ]?.includes('apply') && row[ 'x.ids' ]?.includes(ticket);
  });
}

function placeTrees() {
  const dir = join(root, '.claude', 'worktrees');
  if (!existsSync(dir)) {
    return [];
  }
  const orphans: string[] = [];

  for (const name of readdirSync(dir).sort()) {
    const wing = /^clio-wing-(\d+)$/.exec(name)?.[ 1 ];
    const fork = /^fork-(.+)$/.exec(name)?.[ 1 ];
    if (!wing && !fork) {
      continue;
    }
    const line = renderTree(name, join(dir, name));
    const holder = wing
      ? thread(`wing ${ wing }`)
      : [ ...threads.values() ].find((held) => {
          return held.session?.sessionId.startsWith(fork ?? '');
        });
    const other = sessions.find((session) => {
      return session.sessionId.startsWith(fork ?? '\0');
    });
    if (holder) {
      holder.trees.push(line);
    } else {
      orphans.push(other?.name ? `${ line }, ${ other.name }` : line);
    }
  }

  return orphans;
}

function git(tree: string, ...args: string[]) {
  const timeout = gitDeadline - Date.now();
  if (timeout <= 0) {
    return undefined;
  }
  // a read must never take the index lock from the thread working in that tree
  const run = spawnSync('git', [ '--no-optional-locks', '-C', tree, ...args ], {
    encoding: 'utf8',
    timeout,
  });

  return run.status === 0 ? run.stdout.trim() : undefined;
}

function renderTree(name: string, tree: string) {
  const counts = git(
    tree,
    'rev-list',
    '--left-right',
    '--count',
    'refs/heads/main...HEAD',
  );
  const dirty = git(tree, 'status', '--porcelain');
  if (counts === undefined || dirty === undefined) {
    return `tree ${ name }: unread`;
  }
  const [ behind, ahead ] = counts.split(/\s+/);
  const edited = dirty === '' ? 0 : dirty.split('\n').length;
  const parts = [
    behind !== '0' && `${ behind } behind main`,
    ahead !== '0' && `${ ahead } not on main`,
    edited > 0 && `${ edited } uncommitted`,
  ].filter(Boolean);

  return `tree ${ name }: ${ parts.join(', ') || 'level with main, clean' }`;
}

function sortedThreads() {
  const rank = (key: string) => {
    return key === 'main' ? 0 : Number(key.replace('wing ', ''));
  };

  return [ ...threads.values() ].sort((a, b) => rank(a.key) - rank(b.key));
}

function bullets(lines: string[]) {
  return lines.map((line) => `  - ${ line }`).join('\n');
}

function renderHead(held: Thread) {
  const name = held.key === 'main' ? '🦉 clio' : `🦉🪽 clio: ${ held.key }`;
  if (!held.session || !held.isAlive) {
    return `${ name }: dead`;
  }
  const minutes = Math.round(
    (Date.now() - held.session.statusUpdatedAt) / 60_000,
  );

  return `${ name }: alive, ${ held.session.status } ${ minutes } min`;
}

function renderCard(card: Card) {
  const members = Object.values(card.members ?? {}).join(', ');
  const item = card.items[ card.current ];
  const step = item
    ? `step ${ card.current + 1 } of ${ card.items.length }, ${ item.text }`
    : `all ${ card.items.length } steps done`;

  return `${ card.title }: ${ step }${ members && `; ${ members }` }`;
}

function renderThread(held: Thread) {
  const sid = held.session?.sessionId;
  const phases = held.isAlive
    ? store[ `kept:${ sid }` ]?.orbit?.plan?.lines
    : undefined;
  const waits = held.isAlive ? store[ `reply:${ sid }` ]?.wait : undefined;
  const parts = [ renderHead(held) ];
  if (phases?.length) {
    parts.push(`phases:\n${ bullets(phases) }`);
  }
  if (waits) {
    parts.push(`waits: ${ waits }`);
  }
  if (held.flyway.length > 0) {
    parts.push(
      `${ held.isAlive ? 'flyway' : 'flyway, parked' }:\n${ bullets(held.flyway) }`,
    );
  }
  if (held.cards.length > 0) {
    parts.push(`lanes:\n${ bullets(held.cards.map(renderCard)) }`);
  }
  parts.push(...held.trees);

  return parts.join('\n');
}

/* Types */
interface Session {
  kind:            string;
  name?:           string;
  pid:             number;
  procStart?:      string;
  sessionId:       string;
  status:          string;
  statusUpdatedAt: number;
}

interface Card {
  current:  number;
  endedAt?: number;
  history?: { act: string; at: number }[];
  items:    { text: string }[];
  members?: Record<string, string>;
  plan?:    string;
  runner?:  string | null;
  title:    string;
}

interface ThreadRecord {
  dispatchedAt?: number;
  lane?:         string;
  role?:         string;
  sessionId:     string;
  ticket?:       string;
}

interface TraceRow {
  'process.exit.code': number;
  'session.id'?:       string;
  'x.flags'?:          string[];
  'x.ids'?:            string[];
}

interface Thread {
  cards:    Card[];
  flyway:   string[];
  isAlive?: boolean;
  key:      string;
  session?: Session;
  trees:    string[];
}
type Store = Record<
  string,
  { orbit?: { plan?: { lines?: string[] } }; wait?: string }
>;
