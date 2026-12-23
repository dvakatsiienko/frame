// ⏸️ `called-park:<sid>`: a pace park a coordinator called in words, kept for the 5h window it was called in, so the waker
// can say «back on pace» for it too (FRM-729:W31: 23 Dec, both lanes parked by a message at 18:25, no line till the reset)
import type { EngineInterface } from 'claude-code';

import { readLanes } from './lanes-store.ts';
import { isAck, quietTag } from './quiet.ts';
import { laneMember, registry, rowsOfTo } from './roster.ts';
import { ownerOf, selfRecord } from './session-identity.ts';
import { paceMeterOf } from './usage.ts';
import { text } from './util.ts';
import { isSameWindow } from './waker.ts';

export const CALLED_PARK = 'called-park:';
type CalledPark = { at: number; resetsAt: number };

const QUOTED = /«[^»\n]*»|`[^`\n]*`|^[ \t]*>.*$/gmu;
// the order itself, «stay parked» too: never a told or a past one, a negated or an «if» one
const ORDER =
  /(?<!\b(?:a|before|never|no|nobody|not|the|told|until|need to)[ \t]+(?:pace[ \t]+)?|n['’]t[ \t]+|\bif\b[^.\n]{0,60})\bpark\b|\bstay parked\b/iu;
const PARK_WORD = /\bpark(?:s|ed|ing)?\b/iu;
const GO = /\b(?:continue|go|next|resume|start|take)\b/iu;
const PACE = /\b(?:5h|pace)\b/iu;
const LIFTED = /\bback on pace\b|\bno (?:more |pace |need to )park/iu;
// a park of his own stays until he lifts it
const HIS =
  /\bdima['’]s word\b|\b(?:from|by) dima\b|\bdima (?:asked|called|cancelled|said|says|wants)\b/iu;

// what a coordinator's message does to the park its member stands in: a word about the park, an ack or an answer that sends
// it nowhere leaves it standing
export function parkCallOf(message: string) {
  const own = message.replace(QUOTED, '');
  if (LIFTED.test(own)) return 'lift';
  const isPace = PACE.test(own);
  if (isPace && ORDER.test(own))
    return own
      .split(/(?<=[.!?;])\s+|\n+/u)
      .some((s) => HIS.test(s) && (ORDER.test(s) || PACE.test(s)))
      ? 'lift'
      : 'park';
  const isStill =
    isAck(message) || (quietTag(message) === 'answer' && !GO.test(own));

  return isStill || PARK_WORD.test(own) ? 'keep' : 'lift';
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
      await $.store.set(CALLED_PARK + base.sid, {
        at:       meter.now,
        resetsAt: meter.resetsAt,
      } satisfies CalledPark);
    else await $.store.delete(CALLED_PARK + base.sid);
}

// is any lane running, and the newest park called on a member of one in this window. a member's own state is never asked:
// a keep-hot ping makes a parked one busy, and the coordinator's next word is what ends its park
export async function parkedLanes($: EngineInterface, resetsAt: number) {
  const rows = await registry($).catch(() => []);
  let calledAt: number | undefined;
  let isRunning = false;

  for (const card of await readLanes($)) {
    if (card.endedAt) continue;
    isRunning = true;

    for (const role of [ 'codie', 'sixth-sense' ] as const) {
      const { sid } = await laneMember($, rows, card, role);
      const park = sid
        ? ((await $.store.get(CALLED_PARK + sid)) as CalledPark | undefined)
        : undefined;
      if (park && isSameWindow(park.resetsAt, resetsAt))
        calledAt = Math.max(calledAt ?? 0, park.at);
    }
  }

  return { calledAt, isRunning };
}
