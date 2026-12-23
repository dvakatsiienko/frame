// ❄️ a SendMessage to a cold thread comes back unsent (FRM-784:W9): its prompt cache is gone, so one message reads its whole
// context anew, and dima is asked first. his tick on an ask whose pick quotes the thread's name lets one message through.
// a warm thread refused stalls a lane in the night, the worse mistake: a clock this cannot read lets the message through.
// trial until 2027-01-06

import type { EngineInterface } from 'claude-code';

import { emoji } from './emoji-names.ts';
import { afkInEffect } from './keep-warm.ts';
import { isColdCache, span } from './look.ts';
import { giveWakeBack, takeWake } from './orbit-store.ts';
import { isUnstarted, type Registered, registry, rowsOfTo } from './roster.ts';
import {
  homeDir,
  isMember,
  MAIN_ROLE,
  ownerOf,
  selfRecord,
  type ThreadRecord,
  threadRecords,
  TILDE_ROLE,
} from './session-identity.ts';
import { partsShown } from './settings-store.ts';
import { REPLY, type Reply, warmSinceOf } from './store-keys.ts';
import { text } from './util.ts';

type Cache =
  | { state: 'warm' }
  | { state: 'unknown'; why: string }
  | { state: 'cold'; at: number; now: number; tokens: number | undefined };

export type ColdSend = {
  // the message never leaves
  deny?: string;
  // what the sender reads once it left
  note?: string;
  // his tick this message spends, given back when the send goes nowhere
  wake?: { id: string; sids: string[] };
};

export async function coldSend(
  $: EngineInterface,
  e: Record<string, unknown>,
): Promise<ColdSend> {
  const to = text(e.to);
  // a bare subscribe (`notify_when_idle`, no words) wakes nobody
  if (!to || !String(e.message ?? '').trim()) return {};
  if (!(await partsShown($))('stash.cold')) return {};
  const rows = await registry($);
  const named = rowsOfTo(rows, to);
  const row = named[ 0 ];
  if (!row) return {};
  const { name, sid } = row.base;
  const caches = await Promise.all(named.map((r) => cacheOf($, r)));
  if (caches.every((c) => c.state === 'warm')) return {};
  if (caches.length > 1 && caches.some((c) => c.state !== 'cold'))
    return {
      note: `${ emoji('cold-cache') } ${ caches.length } live threads are called ${ name }, not all of them cold; sent`,
    };
  const cache = caches[ 0 ] as Cache;
  if (cache.state === 'warm') return {};
  if (cache.state === 'unknown')
    return {
      note: `${ emoji('cold-cache') } ${ name }: ${ cache.why }, so nobody can say if it is cold; sent`,
    };
  const sids = named.map((r) => r.base.sid);
  const id = await takeWake($, sids);
  if (id) return { wake: { id, sids } };
  const cost = `its last request was ${ clockTime(cache.at) }, ${ span(cache.now - cache.at) } ago, and a wake reads ${
    cache.tokens === undefined
      ? 'its whole context'
      : `about ${ Math.round(cache.tokens / 1000) }k tokens`
  } anew`;
  const records = await threadRecords($);
  const target = records.find((t) => t.sessionId === sid);
  const door = await leadDoor($, rows, records, target);
  if (door.shutWhy)
    return {
      note: `${ emoji('cold-cache') } ${ name } was cold: ${ cost }; sent, since ${ door.shutWhy }`,
    };

  return {
    deny: `not sent: ${ name } is cold: ${ cost }. ${
      door.main
        ? `a member neither wakes nor replaces its coordinator: send this to ${ door.main }`
        : (await afkInEffect($))
          ? `dima is afk, so nobody can tick: start a fresh thread from its handoff (\`x handoff list\`), archive this one with \`bun run --cwd ~/frame thread:stop '${ name }'\` and name both in your report; a member asks its coordinator for that`
          : `ask dima on orbit, never past him: a fresh start from its handoff, or a wake, its pick opening «wake \`${ name }\`»; his tick on that lets one message through, his 🔓 none`
    }`,
  };
}

// a send that went nowhere spends no tick
export async function coldSendEnd(
  $: EngineInterface,
  send: ColdSend,
  isLanded: boolean,
) {
  if (send.wake && !isLanded)
    await giveWakeBack($, send.wake.id, send.wake.sids);
}

// two clocks, both past the hour: the mod's own record of the thread, then its transcript's last request, which stands when
// the first is stale (a thread whose mod was off, a turn that ended with no Stop)
async function cacheOf($: EngineInterface, row: Registered): Promise<Cache> {
  const { sid, status } = row.base;
  // inside a turn, its first one included
  if (!isColdCache(status, Number.POSITIVE_INFINITY)) return { state: 'warm' };
  const now = await $.clock.now();
  const since = warmSinceOf(
    (await $.store.get(REPLY + sid)) as Reply | undefined,
  );
  const home = await homeDir($);
  if (since === undefined)
    return (await isUnstarted($, home, row.cwd, sid))
      ? { state: 'warm' }
      : { state: 'unknown', why: 'no turn of it on record' };
  if (!isColdCache(status, now - since)) return { state: 'warm' };
  const last = await lastRequest($, home, row);
  if (!last)
    return { state: 'unknown', why: 'its transcript shows no request' };
  if (!isColdCache(status, now - last.at)) return { state: 'warm' };

  return {
    at:     Math.max(since, last.at),
    now,
    state:  'cold',
    tokens: last.tokens,
  };
}

// enough of a transcript's end to hold a request past one big tool result
const TAIL_BYTES = '400000';
async function lastRequest(
  $: EngineInterface,
  home: string | undefined,
  row: Registered,
) {
  if (!home || !row.cwd) return undefined;
  const dir = row.cwd.replace(/[^a-zA-Z0-9]/g, '-');
  const out = await $.process.run([
    'tail',
    '-c',
    TAIL_BYTES,
    `${ home }/.claude/projects/${ dir }/${ row.base.sid }.jsonl`,
  ]);
  if (out.exitCode !== 0) return undefined;

  return lastRequestIn(out.stdout);
}
// the newest request of the main loop, and what its context held: read, written and answered
export function lastRequestIn(jsonl: string) {
  let at: number | undefined;
  let tokens: number | undefined;

  for (const line of jsonl.split('\n').reverse()) {
    if (!/"type":"assistant"|"subtype":"compact_boundary"/.test(line)) continue;
    let row: TranscriptRow;
    try {
      row = JSON.parse(line) as TranscriptRow;
    } catch {
      // the tail opens inside a line
      continue;
    }
    const time = Date.parse(row.timestamp ?? '');
    if (row.isSidechain || Number.isNaN(time)) continue;
    at = Math.max(at ?? 0, time);
    const u = row.message?.usage;
    tokens =
      row.compactMetadata?.postTokens ??
      (u &&
        (u.input_tokens ?? 0) +
          (u.cache_read_input_tokens ?? 0) +
          (u.cache_creation_input_tokens ?? 0) +
          (u.output_tokens ?? 0));
    if (tokens) break;
  }

  return at === undefined ? undefined : { at, tokens: tokens || undefined };
}

// a member, or tilde, writing up to a cold coordinator: it can neither tick nor start one, so main clio is its door, and with
// main cold too, or main the one it writes to, the message goes, else a «done» dies in the night
async function leadDoor(
  $: EngineInterface,
  rows: Registered[],
  records: ThreadRecord[],
  target: ThreadRecord | undefined,
): Promise<{ shutWhy?: string; main?: string }> {
  const role = (await selfRecord($))?.role;
  if (!ownerOf(target) || !(isMember(role) || role === TILDE_ROLE)) return {};
  if (target?.role === MAIN_ROLE) return { shutWhy: 'nobody stands above it' };
  const main = records
    .filter((t) => t.role === MAIN_ROLE)
    .map((t) => rows.find((r) => r.isAlive && r.base.sid === t.sessionId))
    .find((r) => r !== undefined);
  if (!main) return { shutWhy: 'no main clio runs' };
  if ((await cacheOf($, main)).state === 'cold')
    return { shutWhy: 'main clio is cold too' };

  return { main: main.base.name };
}

const clockTime = (at: number) => new Date(at).toTimeString().slice(0, 5);

type TranscriptRow = {
  compactMetadata?: { postTokens?: number };
  isSidechain?:     boolean;
  message?: {
    usage?: {
      cache_creation_input_tokens?: number;
      cache_read_input_tokens?:     number;
      input_tokens?:                number;
      output_tokens?:               number;
    };
  };
  timestamp?: string;
};
