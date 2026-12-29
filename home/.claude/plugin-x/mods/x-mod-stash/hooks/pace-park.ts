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
// a lifted one says since when, so a park the waker called ends for this member too
type CalledPark = { at: number; isLifted?: true; resetsAt: number };

const QUOTED = /«[^»\n]*»|`[^`\n]*`|^[ \t]*>.*$/gmu;
// a rule for later, «past 90 % everyone parks; then write your state and park», parks nobody now
const RULE_FOR_LATER = /^[ \t*-]*past \d+ ?% .*$/gimu;
// the order itself, «stay parked» too: never a told or a past one, a negated or an «if» one
const ORDER =
  /(?<!\b(?:a|before|never|no|nobody|not|the|told|until|need to)[ \t]+(?:pace[ \t]+)?|n['’]t[ \t]+|\bif\b[^.\n]{0,60})\bpark\b|\bstay parked\b/iu;
const PARK_WORD = /\bpark(?:s|ed|ing)?\b/iu;
const GO =
  /\b(?:build|continue|fix|go|next|resume|run|ship|start|take|write)\b/iu;
// work sent beside a word on the park: «you are parked, go on with B», never «parked until I resume you»
const GO_ON =
  /(?<!\b(?:until|till|nothing|before)\b[^.\n]{0,20})\b(?:continue|go (?:ahead|on)|resume|start|take)\b/iu;
const PACE = /\b(?:5h|pace)\b/iu;
const LIFTED =
  /\bback on pace\b|\bno (?:more |pace |(?:need|reason) to (?:stay )?)park|(?:\bnot|n['’]t) (?:have|need) to (?:stay )?park|\bneedn['’]t (?:stay )?park|\bpark(?: is|['’]s) (?:done|lifted|off|over)\b|\b(?:cancel(?:led|s)?|ended|lift(?:ed|s)?) the (?:pace )?park\b/iu;
// a park of his own stays until he lifts it
const HIS =
  /\bdima['’]s word\b|\b(?:from|by) dima\b|\bdima (?:asked|called|cancelled|said|says|wants)\b/iu;

// what a coordinator's message does to the park its member stands in: a word about the park, an ack or an answer that sends
// it nowhere leaves it standing
export function parkCallOf(message: string) {
  const own = message.replace(QUOTED, '').replace(RULE_FOR_LATER, '');
  if (LIFTED.test(own)) return 'lift';
  const isPace = PACE.test(own);
  if (isPace && ORDER.test(own))
    return own
      .split(/(?<=[.!?;])\s+|\n+/u)
      .some((s) => HIS.test(s) && (ORDER.test(s) || PACE.test(s)))
      ? 'lift'
      : 'park';
  if (isAck(message) || ORDER.test(own)) return 'keep';
  if (quietTag(message) === 'answer' && !GO.test(own)) return 'keep';

  return PARK_WORD.test(own) && !GO_ON.test(own) ? 'keep' : 'lift';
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
  const meter = await paceMeterOf($);

  for (const { base } of rowsOfTo(await registry($), to))
    if (meter)
      await $.store.set(CALLED_PARK + base.sid, {
        at:       meter.now,
        ...(call === 'lift' ? { isLifted: true } : {}),
        resetsAt: meter.resetsAt,
      } satisfies CalledPark);
    else await $.store.delete(CALLED_PARK + base.sid);
}

// a prompt of dima's or its sixth sense's answer sets the thread to work again: its coordinator's park is over, and a stall
// after it is told
export async function endCalledPark($: EngineInterface, sid: string) {
  const park = (await $.store.get(CALLED_PARK + sid)) as CalledPark | undefined;
  if (!park || park.isLifted) return;
  await $.store.set(CALLED_PARK + sid, {
    at:       await $.clock.now(),
    isLifted: true,
    resetsAt: park.resetsAt,
  } satisfies CalledPark);
}

// when the park called on a thread ends: at its window's reset, or already at the word that lifted it
export async function parkedUntilOf($: EngineInterface, sid: string) {
  const park = (await $.store.get(CALLED_PARK + sid)) as CalledPark | undefined;

  return park ? (park.isLifted ? park.at : park.resetsAt) : null;
}

// the newest park called on a member of a running lane in this window, and whether a lane still stands under the park the
// waker called at `rungAt`: one whose member was sent on since is working. a member's own state is never asked: a keep-hot
// ping makes a parked one busy, and the coordinator's next word is what ends its park
export async function parkedLanes(
  $: EngineInterface,
  resetsAt: number,
  rungAt = 0,
) {
  const rows = await registry($).catch(() => []);
  let calledAt: number | undefined;
  let isUnderRung = false;

  for (const card of await readLanes($)) {
    if (card.endedAt) continue;
    let isSentOn = false;

    for (const role of [ 'codie', 'sixth-sense' ] as const) {
      const { sid } = await laneMember($, rows, card, role);
      const park = sid
        ? ((await $.store.get(CALLED_PARK + sid)) as CalledPark | undefined)
        : undefined;
      if (!park || !isSameWindow(park.resetsAt, resetsAt)) continue;
      if (park.isLifted) isSentOn ||= park.at > rungAt;
      else calledAt = Math.max(calledAt ?? 0, park.at);
    }
    isUnderRung ||= !isSentOn;
  }

  return { calledAt, isUnderRung };
}
