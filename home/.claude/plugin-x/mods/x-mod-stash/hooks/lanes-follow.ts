// 🛼 glide's followers, each poll (FRM-385): a linked codie's plan step and a linked plan file moving their cards, and a
// dispatch opening its lane's card through the glide op

import type { EngineInterface } from 'claude-code';

import type { StashLane } from '../types/stash.d.ts';
import {
  isSeatLive,
  laneOfPlan,
  laneSeat,
  lanesRun,
  newestCodie,
} from './lanes-owner.ts';
import { laneShown, PLAN_RETRY_MS, readPlanSteps } from './lanes-reads.ts';
import {
  cardsReplaced,
  handMovedAt,
  LANE_ROLES,
  type LaneChange,
  type PlanRead,
  plansFollowed,
  pointed,
  ticketByPlan,
  titleTicket,
} from './lanes-rules.ts';
import {
  changeLanes,
  LANE_STEP,
  laneSteers,
  laneStore,
  readLanes,
  takeHeldLaneMoves,
} from './lanes-store.ts';
import { laneCall } from './lanes.ts';
import { currentOrbit } from './orbit-store.ts';
import { laneMember, type Registered, registry } from './roster.ts';
import {
  coordinatorOf,
  freshThreadRecords,
  homeDir,
  successorOf,
  type ThreadRecord,
  threadRecords,
} from './session-identity.ts';
import { partsShown } from './settings-store.ts';
import { bare, expandHome } from './util.ts';
import { xRead } from './x-cli.ts';

type LaneStep = { at: number; step: number };

// a linked codie's plan step moves its lane forward: a step ahead of the pointer and newer than the lane's last move,
// never the finish, which stays its owner's act; the owner's step back holds until codie names a step again (todo 6)
export async function followCodies($: EngineInterface) {
  if (!(await laneSeat($)) || !(await partsShown($))('stash.glide')) return;
  const now = await $.clock.now();
  const turns = (await currentOrbit($)).turns;
  // clio asks at every step: a read with no move costs no lock
  if (!(await codieMoves($, await readLanes($), now, turns)).moves?.length)
    return;
  await changeLanes($, async (fresh) => {
    const made = await codieMoves($, fresh, now, turns);

    return made.moves?.length ? made : undefined;
  });
}
async function codieMoves(
  $: EngineInterface,
  lanes: StashLane[],
  now: number,
  turns: number,
): Promise<LaneChange> {
  const moves: string[] = [];
  const next: StashLane[] = [];
  const seat = await laneSeat($);

  for (const lane of lanes) {
    const codie = lane.members.codie;
    const m =
      lane.endedAt || lane.plan || !codie
        ? undefined
        : ((await $.store
            .get(LANE_STEP + bare(codie))
            .catch(() => undefined)) as LaneStep | undefined);
    if (
      !m ||
      m.at <= (lane.history.at(-1)?.at ?? 0) ||
      m.step <= lane.current ||
      m.step >= lane.items.length ||
      !(await seat?.runs(lane))
    ) {
      next.push(lane);
      continue;
    }
    const stepped = pointed(lane.items, m.step);
    next.push({
      ...lane,
      current: stepped.current,
      history: [
        ...lane.history,
        {
          act:     'step',
          at:      now,
          by:      codie,
          current: stepped.current,
          done:    stepped.done,
        },
      ],
      items:   stepped.items,
      movedAt: turns,
    });
    moves.push(
      `lane ${ lane.id } «${ lane.title }» moved to step ${ stepped.current } by ${ codie }`,
    );
  }

  return { lanes: next, moves };
}

// the live hand card linked to a codie dispatched into the lane, whoever opened it, the newest of two: it is the lane's
// card, so the dispatch opens no second one beside it, a resummoned codie's included (FRM-527:W139)
async function handCardOf(
  $: EngineInterface,
  lanes: StashLane[],
  codies: string[],
  live: Registered[],
) {
  let hand: StashLane | undefined;

  for (const l of lanes) {
    if (l.endedAt || l.plan) continue;
    // a link made before its registry row counts by the id, an old card holding a name alone by its row
    const { linkedSid, row } = await laneMember($, live, l, 'codie');
    if ([ linkedSid, row?.base.sid ].some((id) => id && codies.includes(id)))
      hand = l;
  }

  return hand;
}

// a card names who runs its lane now: x drops a stopped codie's record, and the name is what then says whose card it is
async function runnerKept(
  $: EngineInterface,
  card: StashLane | undefined,
  side: string | undefined,
) {
  if (!card || card.runner === side) return;
  await changeLanes($, (now) => ({
    lanes: now.map((l) => {
      if (l.id !== card.id || l.endedAt) return l;
      const { runner: _was, ...rest } = l;

      return side ? { ...rest, runner: side } : rest;
    }),
  }));
}

// the open cards a coder's dispatch left, a lane another live codie runs apart
async function olderCards(
  $: EngineInterface,
  lanes: StashLane[],
  cardId: string,
  codie: ThreadRecord,
  fleet: { records: ThreadRecord[]; rows: Registered[] },
) {
  const older: string[] = [];

  for (const l of lanes) {
    const linked = l.linkedIds?.codie;
    const lane = laneOfPlan(l.plan);
    const movedAt = l.plan ? (l.history[ 0 ]?.at ?? 0) : handMovedAt(l);
    if (
      l.id !== cardId &&
      !l.endedAt &&
      linked &&
      movedAt < (codie.dispatchedAt ?? 0) &&
      !(lane && newestCodie(lane, fleet)) &&
      (await successorOf($, linked)) === codie.sessionId
    )
      older.push(l.id);
  }

  return older;
}

// a coder holds one open card (FRM-783:W3): its lane's card takes the place of each older one its dispatch left. asked
// again on the records and cards as the lock holds them: a codie dispatched into the old lane meanwhile keeps its card
async function olderCardsReplaced(
  $: EngineInterface,
  cardId: string,
  codie: ThreadRecord,
  fleet: { records: ThreadRecord[]; rows: Registered[] },
) {
  const { rows } = fleet;
  if (!(await olderCards($, await readLanes($), cardId, codie, fleet)).length)
    return;
  const now = await $.clock.now();
  const steers = await laneSteers($);
  await changeLanes($, async (fresh) => {
    const records = await freshThreadRecords($);
    const mine = records.find((t) => t.sessionId === codie.sessionId);
    if (!mine || mine.lane !== codie.lane) return undefined;
    const older = await olderCards($, fresh, cardId, mine, { records, rows });

    return cardsReplaced(fresh, cardId, older, steers, now);
  });
}

// a card op the follower makes; a refused one is said at the poll's end, never lost
async function followerCall(
  $: EngineInterface,
  refused: string[],
  input: Parameters<typeof laneCall>[ 1 ],
  unwrittenFor?: string,
) {
  const made = await laneCall($, input, unwrittenFor);
  if (!('deny' in made)) return true;
  refused.push(made.deny);

  return false;
}

// a dispatch opens its lane's card (FRM-602): x's record of a live codie names the lane, whose plan file holds the steps,
// and its coordinator, whose session opens the card; a record nobody dispatched (a summon's) opens none. a lane whose card ended after its newest dispatch opens none again, and the newest live codie dispatched into a
// lane holds its link. a lane whose plan is not written yet opens on one step, the plan itself
export async function openDispatchedLanes($: EngineInterface) {
  const seat = await laneSeat($);
  if (!seat || !(await partsShown($))('stash.glide')) return;
  const records = await threadRecords($);
  const live = (await registry($)).filter((r) => r.isAlive);
  const dispatched = records.filter(
    (t): t is ThreadRecord & { lane: string } =>
      t.role === 'codie' &&
      /^[\w.-]+$/.test(t.lane ?? '') &&
      Boolean(t.dispatchedBy),
  );
  if (!dispatched.length) return;
  const home = (await homeDir($).catch(() => undefined)) ?? '';
  const refused: string[] = [];
  const fleet = { records, rows: live };

  for (const codie of dispatched) {
    const member = live.find((r) => r.base.sid === codie.sessionId);
    if (
      !member ||
      newestCodie(codie.lane, fleet) !== codie ||
      coordinatorOf(codie, (owner) => isSeatLive(fleet, owner)) !== seat.label
    )
      continue;
    const plan = `~/.local/state/x/lanes/${ codie.lane }/lane-plan.md`;
    const path = expandHome(plan, home);
    const lanes = await laneStore($);
    if (!lanes) return;
    const onPlan = lanes.filter((l) => expandHome(l.plan, home) === path);
    const open = onPlan.find((l) => !l.endedAt);
    const codies = dispatched
      .filter((t) => t.lane === codie.lane)
      .map((t) => t.sessionId);
    await runnerKept(
      $,
      open ?? (await handCardOf($, lanes, codies, live)),
      seat.side,
    );
    const shown = await laneShown($, codie);
    if (open && shown.isFresh && shown.title && open.title !== shown.title)
      await followerCall($, refused, {
        act:   'edit',
        id:    open.id,
        title: shown.title,
      });
    const sixth = shown.sixth;
    if (
      open &&
      sixth &&
      open.linkedIds?.[ 'sixth-sense' ] !== sixth &&
      live.some((r) => r.base.sid === sixth)
    )
      await followerCall($, refused, {
        act:     'link',
        id:      open.id,
        role:    'sixth-sense',
        session: sixth,
      });
    const linked = open?.linkedIds?.codie;
    const linkedSid = linked && (await successorOf($, linked));
    const isOlders = dispatched.some(
      (t) => t.sessionId === linkedSid && t.sessionId !== codie.sessionId,
    );
    // a resummon's overlap: the older codie's card goes once a hand card links the newer one, so the lane keeps one
    if (
      open &&
      isOlders &&
      (await handCardOf($, lanes, [ codie.sessionId ], live))
    )
      await followerCall($, refused, { act: 'end', id: open.id });
    else if (open) {
      if (bare(open.members.codie ?? '') !== bare(member.base.name))
        await followerCall($, refused, {
          act:     'link',
          id:      open.id,
          role:    'codie',
          session: codie.sessionId,
        });
      await olderCardsReplaced($, open.id, codie, fleet);
      continue;
    }
    // a card ended before this dispatch frees the plan for a new one; one ended after it closed the lane for good.
    // the dispatch's time is `dispatchedAt`: `at` is moved by every x sync, which brought an ended card back
    // but a card that ended with every step done only finished the plan as it stood: an open step written since brings one
    const ended = onPlan.filter(
      (l) => (l.endedAt ?? 0) >= (codie.dispatchedAt ?? 0),
    );
    if (ended.some((l) => !l.items.every((x) => x.isDone))) continue;
    const steps = await readPlanSteps($, path);
    if (
      ended.length &&
      !('steps' in steps && steps.steps.some((s) => !s.done && !s.held))
    )
      continue;
    const text = await $.fs.read(path).catch(() => undefined);
    if (text === undefined && !codie.ticket) continue;
    // read again: a move of hers may have landed while x answered
    const fresh = await laneStore($);
    if (!fresh) return;
    const hand = await handCardOf($, fresh, codies, live);
    if (hand) {
      const at = await $.clock.now();
      // the plan create refuses (no step, one with no ticket) would freeze the card, so it stays by hand
      const isFollowable =
        'steps' in steps &&
        steps.steps.length > 0 &&
        steps.steps.every((x) => x.ticket);
      const title = shown.title ?? hand.title;
      if (
        (isFollowable || title !== hand.title) &&
        (codie.dispatchedAt ?? 0) > handMovedAt(hand)
      )
        // a card she made before the dispatch takes its title and, once it can be followed, its plan (FRM-783). decided again on the card as the lock holds it: one a peer ended, linked to a plan or moved by hand since
        // the read above takes nothing
        await changeLanes($, (now) => {
          const card = now.find((l) => l.id === hand.id);
          if (
            !card ||
            card.endedAt ||
            card.plan ||
            (codie.dispatchedAt ?? 0) <= handMovedAt(card)
          )
            return undefined;

          const { ticket: _was, ...rest } = card;
          const ticket = titleTicket(title);
          const titled = { ...rest, ...(ticket ? { ticket } : {}), title };
          const taken = {
            act:     'take',
            at,
            current: card.current,
            done:    card.items.filter((x) => x.isDone).length,
          };

          return {
            lanes: now.map((l) => {
              if (l !== card) return l;

              return isFollowable
                ? { ...titled, history: [ ...l.history, taken ], plan }
                : titled;
            }),
          };
        });
      continue;
    }
    const title =
      shown.title ||
      text
        ?.match(/^# (.+)$/m)?.[ 1 ]
        ?.replace(/\s+—\s+lane plan\s*$/, '')
        .trim() ||
      codie.lane;
    const input = { act: 'create', plan, title };
    if (!(await followerCall($, refused, input, codie.ticket))) continue;
    const card = (await readLanes($)).find(
      (l) => !l.endedAt && l.plan === plan,
    );
    if (card) {
      await followerCall($, refused, {
        act:     'link',
        id:      card.id,
        role:    'codie',
        session: codie.sessionId,
      });
      await olderCardsReplaced($, card.id, codie, fleet);
    }
  }
  // the poll logs a step's error once, until it passes
  if (refused.length) throw new Error(refused.join('; '));
}

// a linked card is its lane plan file: each poll its numbered lines are the steps; an unreadable file keeps the last state
export async function followPlans($: EngineInterface) {
  if (!(await laneSeat($)) || !(await partsShown($))('stash.glide')) return;
  const lanes = await lanesRun(
    $,
    (await readLanes($)).filter((l) => l.plan && !l.endedAt),
  );
  if (!lanes.length) return;
  const home = (await homeDir($).catch(() => undefined)) ?? '';
  const reads = new Map<string, PlanRead>();

  for (const lane of lanes)
    if (lane.plan && !lane.endedAt && !reads.has(lane.plan))
      reads.set(
        lane.plan,
        await readPlanSteps($, expandHome(lane.plan, home), PLAN_RETRY_MS),
      );
  const now = await $.clock.now();
  const turns = (await currentOrbit($)).turns;
  if (plansFollowed(lanes, reads, now, turns))
    await changeLanes($, (fresh) => plansFollowed(fresh, reads, now, turns));
}

// a plan stepped past its last ticket moves its members' records with it (FRM-784), so their tabs, their names and the
// card's title follow with no dispatch. only a step ticked after the dispatch says so: a chunk sent back for a fix is on
// a ticket whose steps are all ticked still, and a note written into the plan is no step. a sixth sense on an open ticket
// of the plan keeps it
export async function followPlanTickets($: EngineInterface) {
  if (!(await laneSeat($)) || !(await partsShown($))('stash.glide')) return;
  const lanes = await lanesRun(
    $,
    (await readLanes($)).filter((l) => l.plan && !l.endedAt),
  );
  const now = await $.clock.now();
  const home = (await homeDir($).catch(() => undefined)) ?? '';
  const fleet = { records: await threadRecords($), rows: await registry($) };
  const due = new Set<string>();

  for (const lane of lanes) {
    const name = laneOfPlan(lane.plan);
    const codie = name && newestCodie(name, fleet);
    if (!codie || !lane.plan) continue;
    const path = expandHome(lane.plan, home);
    const read = await readPlanSteps($, path, PLAN_RETRY_MS);
    if ('state' in read) continue;
    const { steps } = read;
    const isFollowed = (t: ThreadRecord) =>
      (lane.tickedAt ?? 0) > (t.dispatchedAt ?? 0);
    const ticket = isFollowed(codie)
      ? ticketByPlan(steps, codie.ticket)
      : codie.ticket;
    if (!ticket) continue;
    if (ticket !== codie.ticket) due.add(moveTicket($, codie, ticket, now));

    for (const t of liveMembers(name, fleet))
      if (
        t.role === 'sixth-sense' &&
        t.ticket !== ticket &&
        (!t.ticket ||
          (isFollowed(t) && ticketByPlan(steps, t.ticket) !== t.ticket))
      )
        due.add(moveTicket($, t, ticket, now));
  }

  for (const key of ticketsFailed) if (!due.has(key)) ticketsFailed.delete(key);
  // the poll logs a step's error once, until it passes
  if (ticketsFailed.size)
    throw new Error(
      `x thread sync --ticket failed: ${ [ ...ticketsFailed ].join(', ') }`,
    );
}
type Fleet = Parameters<typeof newestCodie>[ 1 ];
const liveMembers = (lane: string, { records, rows }: Fleet) =>
  records.filter(
    (t) =>
      t.lane === lane &&
      rows.some((r) => r.isAlive && r.base.sid === t.sessionId),
  );

const ticketTries = new Map<string, number>();
const ticketsFailed = new Set<string>();
const TICKET_RETRY_MS = 60_000;
// never awaited: x asks linear for the ticket's title, and the poll's wakes and held messages wait for no network. the
// record's dispatch time goes along, so x refuses a record a newer dispatch wrote meanwhile
function moveTicket(
  $: EngineInterface,
  { dispatchedAt = 0, sessionId }: ThreadRecord,
  ticket: string,
  now: number,
) {
  const key = `${ sessionId } ${ ticket }`;
  if (
    now - (ticketTries.get(key) ?? Number.NEGATIVE_INFINITY) <
    TICKET_RETRY_MS
  )
    return key;
  ticketTries.set(key, now);
  void xRead(
    $,
    [
      'thread',
      'sync',
      sessionId,
      '--ticket',
      ticket,
      '--dispatched-at',
      String(dispatchedAt),
    ],
    TICKET_RETRY_MS,
  ).then((read) => {
    if (read) ticketsFailed.delete(key);
    else ticketsFailed.add(key);
  });

  return key;
}

// a card whose every step is done ends by itself once its members are gone (FRM-784:W13): vellum's stood finished until a
// hand ended it. gone for a minute: one read of the registry may miss a live session, and a restart takes seconds. a card
// that never had a member stays until act end (dima's o57)
const goneSince = new Map<string, number>();
const MEMBERS_GONE_MS = 60_000;
export async function endFinishedLanes($: EngineInterface) {
  if (!(await laneSeat($)) || !(await partsShown($))('stash.glide')) return;
  const finished = await lanesRun(
    $,
    (await readLanes($)).filter(
      (l) =>
        !l.endedAt &&
        LANE_ROLES.some((role) => l.members[ role ] || l.linkedIds?.[ role ]) &&
        l.items.every((x) => x.isDone),
    ),
  );

  for (const id of goneSince.keys())
    if (!finished.some((l) => l.id === id)) goneSince.delete(id);
  if (!finished.length) return;
  const now = await $.clock.now();
  const fleet = { records: await threadRecords($), rows: await registry($) };
  const refused: string[] = [];

  for (const lane of finished) {
    const name = laneOfPlan(lane.plan);
    const members = await Promise.all(
      LANE_ROLES.map((role) => laneMember($, fleet.rows, lane, role)),
    );
    if (
      members.some((m) => m.row?.isAlive) ||
      (name && liveMembers(name, fleet).length)
    ) {
      goneSince.delete(lane.id);
      continue;
    }
    const since = goneSince.get(lane.id) ?? now;
    goneSince.set(lane.id, since);
    if (now - since >= MEMBERS_GONE_MS)
      await followerCall($, refused, { act: 'end', id: lane.id });
  }
  if (refused.length) throw new Error(refused.join('; '));
}
export function resetLaneFollows() {
  ticketTries.clear();
  ticketsFailed.clear();
  goneSince.clear();
}

// a lane owner's every step: a codie's step first, then the moves held for her turn
export async function takeLaneMoves($: EngineInterface) {
  // the marks this turn took are in hand: a pid read that fails here costs a step's news, which the poll reads again
  await followCodies($).catch(() => undefined);

  return takeHeldLaneMoves($);
}
