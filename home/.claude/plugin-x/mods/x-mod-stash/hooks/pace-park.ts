// ⏸️ `called-park:<sid>`: a pace park a coordinator called in words, kept for the 5h window it was called in, so the waker
// can say «back on pace» for it too (FRM-729:W31: 23 Dec, both lanes parked by a message at 18:25, no line till the reset)
import type { EngineInterface } from 'claude-code';

import { readLanes } from './lanes-store.ts';
import { laneMember, registry, rowsOfTo } from './roster.ts';
import { ownerOf, selfRecord } from './session-identity.ts';
import { paceMeterOf } from './usage.ts';
import { text } from './util.ts';
import { isSameWindow } from './waker.ts';

const PARK = 'called-park:';
type CalledPark = { at: number; resetsAt: number };

const QUOTED = /«[^»\n]*»|`[^`\n]*`|^[ \t]*>.*$/gmu;
// the order itself: never a told or a past one, a negated or a conditional one
const ORDER =
  /(?<!\b(?:a|before|never|no|nobody|not|the|told|until)[ \t]+(?:pace[ \t]+)?|n['’]t[ \t]+|\b(?:if|when)\b[^.\n]{0,60})\bpark\b/iu;
const PACE = /\b(?:5h|pace)\b/iu;
const LIFTED = /\bback on pace\b|\bno (?:more |pace )park/iu;
// a park of his own stays until he lifts it
const HIS =
  /\bdima['’]s word\b|\b(?:from|by) dima\b|\bdima (?:asked|called|cancelled|said|says|wants)\b/iu;

// what a coordinator's message does to the park its member stands in
export function parkCallOf(message: string) {
  const own = message.replace(QUOTED, '');
  if (LIFTED.test(own) || !ORDER.test(own)) return 'lift';
  if (!PACE.test(own)) return 'keep';
  const said = own.split(/(?<=[.!?;])\s+|\n+/u);

  return said.some((s) => HIS.test(s) && (ORDER.test(s) || PACE.test(s)))
    ? 'lift'
    : 'park';
}

// a clio's or tilde's message that landed: it parks its member for the pace, or ends the park
export async function notePaceParkCall(
  $: EngineInterface,
  send: Record<string, unknown>,
) {
  const [ to, message ] = [ text(send.to), text(send.message) ];
  if (!to || !message?.trim() || !ownerOf(await selfRecord($))) return;
  const call = parkCallOf(message);
  if (call === 'keep') return;
  const meter = call === 'park' ? await paceMeterOf($) : undefined;

  for (const { base } of rowsOfTo(await registry($), to))
    if (meter)
      await $.store.set(PARK + base.sid, {
        at:       meter.now,
        resetsAt: meter.resetsAt,
      } satisfies CalledPark);
    else await $.store.delete(PARK + base.sid);
}

// the running lanes with nobody at work, and the newest park called on one of their members in this window
export async function parkedLanes($: EngineInterface, resetsAt: number) {
  // a registry that does not read parks nobody, so the alarm's own poll never waits on it
  const rows = (await registry($).catch(() => [])).filter((r) => r.isAlive);
  let isAnyIdle = false;
  let calledAt: number | undefined;

  for (const card of await readLanes($)) {
    if (card.endedAt) continue;
    const members = [];

    for (const role of [ 'codie', 'sixth-sense' ] as const) {
      const { row } = await laneMember($, rows, card, role);
      if (row) members.push(row.base);
    }
    if (!members.length || members.some((m) => m.status === 'busy')) continue;
    isAnyIdle = true;

    for (const { sid } of members) {
      const park = (await $.store.get(PARK + sid)) as CalledPark | undefined;
      if (!park) continue;
      if (isSameWindow(park.resetsAt, resetsAt))
        calledAt = Math.max(calledAt ?? 0, park.at);
      else await $.store.delete(PARK + sid);
    }
  }

  return { calledAt, isAnyIdle };
}
