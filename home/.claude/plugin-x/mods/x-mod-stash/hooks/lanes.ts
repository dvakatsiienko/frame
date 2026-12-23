// 🛼 the glide op (FRM-385): who may write a card — main clio, tilde and a wing on a lane they run — a plan file's steps taken at
// create, and the op run on the lanes file as its lock holds it; the orbit tool and the dispatch poll both call it

import type { EngineInterface } from 'claude-code';

import type { StashLane } from '../types/stash.d.ts';
import { laneSeat } from './lanes-owner.ts';
import { readPlanSteps } from './lanes-reads.ts';
import {
  glideOp,
  LANE_OWNER,
  LANE_TEXT_MAX,
  LANE_WRITERS,
  PLAN_UNWRITTEN,
  plansFollowed,
} from './lanes-rules.ts';
import { changeLanes, LANES_UNREAD, laneStore } from './lanes-store.ts';
import { currentOrbit } from './orbit-store.ts';
import { memberOf, registry } from './roster.ts';
import { homeDir, selfRecord } from './session-identity.ts';
import { markWork } from './turn.ts';
import { expandHome, oneLine } from './util.ts';

export async function laneCall(
  $: EngineInterface,
  input: Record<string, unknown>,
  // the follower's alone: the ticket of a dispatched lane whose plan file may not be written yet
  unwrittenFor?: string,
): Promise<{ result: string } | { deny: string }> {
  // main clio, tilde or a wing by its record; the cards tilde and a wing make carry their display, drawn from that record
  const seat = await laneSeat($);
  const self = await selfRecord($);
  if (!seat || !self)
    return {
      deny: `orbit glide: only ${ LANE_WRITERS } write the lanes; every board shows them`,
    };
  const { side } = seat;
  const before = await laneStore($);
  if (!before) return { deny: `orbit glide: ${ LANES_UNREAD }` };
  const home = (await homeDir($).catch(() => undefined)) ?? '';
  // tilde and a wing write only a lane they run, and an edit never links a plan: asked of the read above, and again of
  // the file as the lock holds it, where a card made or moved since would otherwise skip it
  const refusalOn = async (lanes: StashLane[]) => {
    const card = lanes.find((l) => l.id === oneLine(input.id));
    const isHers =
      !side ||
      input.act === 'create' ||
      !card ||
      (await seat.runs(card).catch(() => undefined));
    if (isHers === undefined)
      return 'orbit glide: the session registry did not read, so who runs the lane is unknown and nothing was written; send it again';
    if (!isHers)
      return `orbit glide: lane ${ card.id } is not one ${ side } runs; its own coordinator writes it, or ${ LANE_OWNER }`;
    if (
      input.act === 'edit' &&
      typeof input.plan === 'string' &&
      expandHome(card?.plan, home) !== expandHome(input.plan, home)
    )
      return `orbit glide: edit cannot link a plan; lane ${ oneLine(input.id) } takes one at create`;

    return undefined;
  };
  // a link keeps the member's registry name, so the card finds its asks after a /clear or by a desktop id, and the
  // session id that name resolved to, so a rename after the link keeps the member (FRM-605)
  const linkTo =
    input.act === 'link' && typeof input.session === 'string'
      ? memberOf(await registry($), input.session.trim())?.base
      : undefined;
  // a create that names its lane plan takes its first steps from that file, so the card is never drawn from a guess
  let given = linkTo
    ? { ...input, linkedId: linkTo.sid, session: linkTo.name }
    : input;
  if (
    (input.act === 'create' || input.act === 'edit') &&
    typeof input.plan === 'string'
  ) {
    if (!/^(?:\/|~\/)/.test(input.plan))
      return {
        deny: 'orbit glide: plan is an absolute or ~/ path to the lane plan file',
      };
    const read = await readPlanSteps($, expandHome(input.plan, home));
    const isUnwritten =
      'state' in read && read.state === 'gone' && Boolean(unwrittenFor);
    if ('state' in read && !isUnwritten)
      return {
        deny:
          read.state === 'gone'
            ? `orbit glide: plan file ${ input.plan } cannot be read`
            : `orbit glide: x lane plan-steps could not read ${ input.plan }; run it by hand to see why`,
      };
    // the op's own input shape, `done`, which laneItems reads as a hand step's
    const lines =
      'steps' in read
        ? read.steps
        : [{ done: false, text: PLAN_UNWRITTEN, ticket: unwrittenFor }];
    const steps = lines.map((s) => ({
      done: s.done,
      text: [ ...s.text ].slice(0, LANE_TEXT_MAX).join(''),
      ...(s.ticket ? { ticket: s.ticket } : {}),
    }));
    if (!steps.length)
      return {
        deny: `orbit glide: ${ input.plan } holds no numbered step line («- [ ] 01 · FRM-1 text»)`,
      };
    const unticketed = steps.find((s) => !s.ticket);
    if (unticketed)
      return {
        deny: `orbit glide: ${ input.plan } has a step with no ticket id, «${ unticketed.text }»: every line reads «- [ ] NN · FRM-N text»`,
      };
    if (input.act === 'create')
      given = { ...given, items: steps, planHome: home };
  }
  // an ended card keeps the plan as it stood at the end, never as the last poll read it: whether every step was done then
  // says if the lane may open a card again
  const ending =
    input.act === 'end' &&
    before.find((l) => l.id === oneLine(input.id) && !l.endedAt)?.plan;
  const reads = new Map(
    ending ? [[ ending, await readPlanSteps($, expandHome(ending, home)) ]] : [],
  );
  const early = await refusalOn(before);
  if (early) return { deny: early };
  const turns = (await currentOrbit($)).turns;
  const now = await $.clock.now();
  // the op runs on the file as the lock holds it, so a peer's card written since the read above is never lost
  let refused: string | undefined;
  const done = await changeLanes($, async (fresh) => {
    refused = await refusalOn(fresh);
    if (refused) return undefined;
    const read = reads.size
      ? plansFollowed(fresh, reads, now, turns)?.lanes
      : undefined;
    const op = glideOp(read ?? fresh, given, turns, now);
    if ('deny' in op) {
      refused = op.deny;

      return undefined;
    }
    const known = new Set(fresh.map((l) => l.id));

    return {
      lanes: side
        ? op.lanes.map((l) => (known.has(l.id) ? l : { ...l, runner: side }))
        : op.lanes,
      out: op.result,
    };
  });
  if (refused) return { deny: refused };
  if ('why' in done) return { deny: `orbit glide: ${ done.why }` };
  markWork();

  return { result: done.out ?? '' };
}
