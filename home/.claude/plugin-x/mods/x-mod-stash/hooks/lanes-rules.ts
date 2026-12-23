// 🛼 glide's pure rules (FRM-385): the lane ops on the fleet's lanes, a plan file's steps on a card, the window a card
// draws; no `$`, the file and its lock are lanes-store.ts's

import type { LaneItem, StashLane } from '../types/stash.d.ts';
import { expandHome, oneLine } from './util.ts';

// a change a writer works out from the lanes file as the lock holds it: the lanes to keep, the moves they make, what the
// caller hands back; none changes nothing
export type LaneChange<T = undefined> = {
  lanes:  StashLane[];
  moves?: string[];
  out?:   T;
};

export const LANE_OWNER = '🦉 clio';
export const LANE_WRITERS = `${ LANE_OWNER }, 🪼 tilde and a wing`;
export const LANE_ROLES = [ 'codie', 'sixth-sense' ] as const;
// read-both: lanes linked before the 10-29 rename keep the old role keys; both words resolve
const LANE_ROLE_OLD: Readonly<Record<string, (typeof LANE_ROLES)[ number ]>> = {
  coder:    'codie', // read-both
  verifier: 'sixth-sense', // read-both
};
export const LANE_MAX = 7;
export const LANE_TEXT_MAX = 60;
const LANE_TICKET = /^[A-Z]{2,5}-\d+$/;
// the lane ops on the fleet's lanes: validate, then keep each pointer honest — every step before it done, never on a done one
export function glideOp(
  lanes: StashLane[],
  input: Record<string, unknown>,
  turns: number,
  now: number,
): { lanes: StashLane[]; result: string } | { deny: string } {
  const act = input.act;
  if (act === 'create') return laneCreate(lanes, input, turns, now);
  const id = oneLine(input.id);
  const lane = lanes.find((l) => l.id === id && !l.endedAt);
  if (act !== 'link' && act !== 'step' && act !== 'end' && act !== 'edit')
    return { deny: 'orbit glide: act is create, edit, link, step or end' };
  if (!lane)
    return {
      deny: `orbit glide: no live lane «${ id }»; live: ${
        lanes
          .filter((l) => !l.endedAt)
          .map((l) => l.id)
          .join(', ') || 'none'
      }`,
    };
  const done = lane.items.filter((x) => x.isDone).length;
  const put = (next: StashLane, result: string) => ({
    lanes: lanes.map((l) => (l.id === lane.id ? next : l)),
    result,
  });
  if (act === 'end')
    return put(
      {
        ...lane,
        endedAt: now,
        history: [
          ...lane.history,
          { act, at: now, current: lane.current, done },
        ],
      },
      `lane ${ lane.id } «${ lane.title }» ended`,
    );
  // a card refreshed in place: the id, members and history stay; a step whose text survives keeps its done flag, and
  // the pointer lands on the first step not done (clio's ask, 18:01: ending and re-creating lost all three)
  if (act === 'edit') {
    if (lane.plan && input.items !== undefined)
      return {
        deny: `orbit glide: lane ${ lane.id } follows ${ lane.plan }; its steps are that file's lines, edit them there`,
      };
    const title = oneLine(input.title) || lane.title;
    const fresh =
      input.items === undefined ? lane.items : laneItems(input.items);
    if (!Array.isArray(fresh)) return fresh;
    const wasDone = new Set(
      lane.items.filter((x) => x.isDone).map((x) => x.text),
    );
    const stepped = pointed(
      fresh.map((x) => ({
        ...x,
        isDone: x.isDone || wasDone.has(x.text),
      })),
      0,
    );

    return put(
      {
        ...lane,
        current: stepped.current,
        history: [
          ...lane.history,
          {
            act,
            at:      now,
            current: stepped.current,
            done:    stepped.done,
          },
        ],
        items:   stepped.items,
        movedAt: turns,
        ticket:  titleTicket(title),
        title,
      },
      laneSummary(lane.id, title, stepped),
    );
  }
  if (act === 'link') {
    const session = oneLine(input.session);
    const role = LANE_ROLE_OLD[ input.role as string ] ?? input.role;
    if (!session)
      return { deny: 'orbit glide: link names the member session id' };
    if (role !== 'codie' && role !== 'sixth-sense')
      return { deny: 'orbit glide: role is codie or sixth-sense' };
    const linked = oneLine(input.linkedId) || session;
    // a rename re-links the same session under its new name: no new member
    const isNew = lane.linkedIds?.[ role ] !== linked;

    return put(
      {
        ...lane,
        history: isNew
          ? [
              ...lane.history,
              {
                act:     `link ${ role }`,
                at:      now,
                current: lane.current,
                done,
              },
            ]
          : lane.history,
        linkedIds: { ...lane.linkedIds, [ role ]: linked },
        members:   { ...lane.members, [ role ]: session },
      },
      `lane ${ lane.id }: ${ role } is ${ session }`,
    );
  }
  if (lane.plan)
    return {
      deny: `orbit glide: lane ${ lane.id } follows ${ lane.plan }; tick the step there, a hand step is refused`,
    };
  const at = input.current;
  if (
    typeof at !== 'number' ||
    !Number.isInteger(at) ||
    at < 0 ||
    at > lane.items.length
  )
    return {
      deny: `orbit glide: current is a step from 0 to ${ lane.items.length }`,
    };
  // a step back reopens the steps from the pointer on, or pointed skips forward over them again
  const stepped = pointed(
    at < lane.current
      ? lane.items.map((x, i) => (i >= at ? { ...x, isDone: false } : x))
      : lane.items,
    at,
  );
  const isMoved = stepped.current !== lane.current || stepped.done !== done;

  return put(
    {
      ...lane,
      current: stepped.current,
      history: isMoved
        ? [
            ...lane.history,
            {
              act,
              at:      now,
              current: stepped.current,
              done:    stepped.done,
            },
          ]
        : lane.history,
      items:   stepped.items,
      movedAt: isMoved ? turns : lane.movedAt,
    },
    laneSummary(lane.id, lane.title, stepped),
  );
}

function laneCreate(
  lanes: StashLane[],
  input: Record<string, unknown>,
  turns: number,
  now: number,
): { lanes: StashLane[]; result: string } | { deny: string } {
  const title = oneLine(input.title);
  if (!title) return { deny: 'orbit glide: a title names the lane' };
  const plan = oneLine(input.plan);
  const expanded = (path: string | undefined) =>
    expandHome(path, oneLine(input.planHome));
  // the same lane is the same lane plan file, whatever the titles say; a card with no plan is known by its topic
  const open = lanes.find(
    (l) =>
      !l.endedAt &&
      (plan
        ? expanded(l.plan) === expanded(plan)
        : laneTopic(l.title) === laneTopic(title)),
  );
  if (open)
    return {
      deny: `orbit glide: lane ${ open.id } «${ open.title }» is live: step it (glide step ${ open.id }) or edit it (glide edit ${ open.id }); end it (glide end ${ open.id }) only when the lane is over`,
    };
  if (plan && !/^(?:\/|~\/)/.test(plan))
    return {
      deny: 'orbit glide: plan is an absolute or ~/ path to the lane plan file',
    };
  // a lane plan file holds any number of steps: the card windows what it draws
  const items = laneItems(input.items, plan ? Infinity : LANE_MAX);
  if (!Array.isArray(items)) return items;
  const id = `l${ 1 + Math.max(0, ...lanes.map((l) => Number(l.id.slice(1)) || 0)) }`;
  const stepped = pointed(items, 0);
  // a plan whose card ended goes on from its last tick, so a pair done with its ticket moves on with the new card too
  const tickedAt = Math.max(
    0,
    ...lanes
      .filter((l) => plan && expanded(l.plan) === expanded(plan))
      .map((l) => l.tickedAt ?? 0),
  );
  const lane: StashLane = {
    current: stepped.current,
    history: [
      {
        act:     'create',
        at:      now,
        current: stepped.current,
        done:    stepped.done,
      },
    ],
    id,
    items:   stepped.items,
    members: {},
    movedAt: turns,
    ...(plan ? { plan } : {}),
    ...(tickedAt ? { tickedAt } : {}),
    ticket:  titleTicket(title),
    title,
  };

  return {
    lanes:  [ ...lanes, lane ],
    result: laneSummary(id, title, stepped),
  };
}

// the ticket a card's title runs, «mods — FRM-555 …», kept beside it so herdr's deck links it with no parse
export const titleTicket = (title: string) =>
  /^.*? — ([A-Z]+-\d+) /.exec(title)?.[ 1 ];
// one topic, one open lane: the topic is the title before « — », « | » or «:», case-blind; a finished lane counts until ended
const laneTopic = (title: string) =>
  (title.split(/ — | \| |:/)[ 0 ] ?? '').trim().toLowerCase();
// a lane plan's step lines as x parses them (lanes-reads.ts); gone: no such file; stale: x failed, the caller keeps its last steps
type PlanSteps = {
  done:    boolean;
  held?:   boolean;
  text:    string;
  ticket?: string;
}[];
// the one step of a card whose plan file is not written yet; the file's steps take its place
export const PLAN_UNWRITTEN = 'the lane plan';
// the ticket a member's record holds by its lane's plan (FRM-784): its own while the plan has an open step of it, or names it
// nowhere (a dispatch the plan has not caught up with), else the first open step's past the ticket's first one, a held step
// passed over: a fix line of the ticket stands at the plan's end, past the steps still to come.
// an older chunk's open close line is behind it, so it is passed over, as the card's pointer does
export function ticketByPlan(steps: PlanSteps, ticket: string | undefined) {
  const own = ticket ? steps.filter((s) => s.ticket === ticket) : [];
  if (ticket && (!own.length || own.some((s) => !s.done))) return ticket;
  const from = ticket
    ? steps.findIndex((s) => s.ticket === ticket)
    : steps.findLastIndex((s) => s.done) + 1;
  const next = steps.slice(from).find((s) => !s.done && !s.held);

  return next ? next.ticket : ticket;
}
// changedAt: the plan file's mtime
export type PlanRead =
  | { changedAt: number; steps: PlanSteps }
  | { state: 'gone' | 'stale' };

// ended cards past a week leave the shelf file for the archive; the newest card stays at any age, the next id counts
// from it, and a week keeps a dispatch's compare with an ended card (FRM-743)
export const LANE_ARCHIVE_AFTER_MS = 7 * 86_400_000;
export function lanesAged(lanes: StashLane[], now: number) {
  const numberOf = (l: StashLane) => Number(l.id.slice(1)) || 0;
  const newest = Math.max(0, ...lanes.map(numberOf));

  return lanes.filter(
    (l) =>
      l.endedAt &&
      now - l.endedAt > LANE_ARCHIVE_AFTER_MS &&
      numberOf(l) !== newest,
  );
}

// her own last move of a card, a codie's followed step (`by`) left out; one at or past the dispatch keeps it a hand card
// till the lane's next one
export const handMovedAt = (lane: StashLane) =>
  Math.max(
    0,
    ...lane.history
      .filter((h) => !h.by && [ 'create', 'edit', 'step' ].includes(h.act))
      .map((h) => h.at),
  );

// a card takes the place of its coder's older ones, which end; their open steps are told, since no card draws them now
export function cardsReplaced(
  lanes: StashLane[],
  cardId: string,
  olderIds: string[],
  steers: Record<string, { steer?: string }>,
  now: number,
): LaneChange | undefined {
  const card = lanes.find((l) => l.id === cardId && !l.endedAt);
  const older = lanes.filter((l) => olderIds.includes(l.id) && !l.endedAt);
  if (!card || !older.length) return undefined;
  const moves = older.flatMap((l) => {
    const left = l.items.filter((x) => !x.isDone).map((x) => x.text);
    const steer = steers[ l.id ]?.steer;
    if (!left.length && !steer) return [];

    return [
      `lane ${ l.id } «${ l.title }» gave its place to ${ card.id }: its coder was dispatched on${ left.length ? `; ${ left.length } open: ${ left.join(' / ') }` : '' }${ l.plan ? `; its plan stays in ${ l.plan }` : '' }${ steer ? `; dima's steer on it: «${ steer }»` : '' }`,
    ];
  });

  return {
    lanes: lanes.flatMap((l) => {
      if (l === card) return [];
      if (!older.includes(l)) return [ l ];
      const done = l.items.filter((x) => x.isDone).length;
      const ended = {
        ...l,
        endedAt: now,
        history: [
          ...l.history,
          { act: 'end', at: now, current: l.current, done },
        ],
      };

      return l === older[ 0 ] ? [ ended, card ] : [ ended ];
    }),
    moves,
  };
}

// each card linked to a plan read this poll takes its steps; a card the poll did not read stays as it is
export function plansFollowed(
  lanes: StashLane[],
  reads: Map<string, PlanRead>,
  now: number,
  turns: number,
): LaneChange | undefined {
  let isChanged = false;
  const next: StashLane[] = [];

  for (const lane of lanes) {
    const read = lane.plan && !lane.endedAt && reads.get(lane.plan);
    if (!read) {
      next.push(lane);
      continue;
    }
    if ('state' in read) {
      const isUnwritten =
        read.state === 'gone' && lane.items[ 0 ]?.text === PLAN_UNWRITTEN;
      const isMarked =
        isUnwritten ||
        (read.state === 'gone' ? lane.isPlanGone : lane.isPlanStale);
      if (!isMarked) isChanged = true;
      next.push(
        isMarked
          ? lane
          : read.state === 'gone'
            ? { ...lane, isPlanGone: true }
            : { ...lane, isPlanStale: true },
      );
      continue;
    }
    const steps = read.steps.map((s) => ({
      isDone: s.done,
      text:   [ ...s.text ].slice(0, LANE_TEXT_MAX).join(''),
      ...(s.ticket ? { ticket: s.ticket } : {}),
    }));
    const items: LaneItem[] = steps.length ? steps : lane.items;
    // «we are here» is the first open step of the ticket the card runs; an older chunk's open close line is passed
    // over (clio's ruling, FRM-649 step 132), the plan's first open line when none of its steps carry that ticket
    const runs = items.some((x) => x.ticket && x.ticket === lane.ticket);
    const running = items.findIndex(
      (x) => !x.isDone && (!runs || x.ticket === lane.ticket),
    );
    // a running ticket with every step done leaves the pointer on the plan's first open step, not past its end
    const current = running < 0 ? items.findIndex((x) => !x.isDone) : running;
    const at = current < 0 ? items.length : current;
    const isSame =
      !lane.isPlanGone &&
      !lane.isPlanStale &&
      at === lane.current &&
      JSON.stringify(items) === JSON.stringify(lane.items);
    if (isSame) {
      next.push(lane);
      continue;
    }
    isChanged = true;
    const { isPlanGone: _, isPlanStale: __, ...rest } = lane;
    const doneOf = (list: LaneItem[]) => list.filter((x) => x.isDone).length;
    next.push({
      ...rest,
      current: at,
      history:
        at === lane.current
          ? lane.history
          : [
              ...lane.history,
              {
                act:     'plan',
                at:      now,
                current: at,
                done:    doneOf(items),
              },
            ],
      items,
      movedAt: at === lane.current ? lane.movedAt : turns,
      ...(doneOf(items) > doneOf(lane.items)
        ? { tickedAt: read.changedAt }
        : {}),
    });
  }

  return isChanged ? { lanes: next } : undefined;
}

// a card draws at most LANE_MAX rows: the current step with its neighbours, the rest named in the head
const LANE_WINDOW = LANE_MAX - 2;
function laneBounds(count: number, current: number) {
  if (count <= LANE_MAX) return { from: 0, to: count };
  const from = Math.min(Math.max(current - 1, 0), count - LANE_WINDOW);

  return { from, to: from + LANE_WINDOW };
}
export const laneRows = (lane: StashLane) => {
  const { from, to } = laneBounds(lane.items.length, lane.current);

  return lane.items.map((item, i) => ({ i, item })).slice(from, to);
};
export const laneSpan = (lane: StashLane) => {
  const { from, to } = laneBounds(lane.items.length, lane.current);

  return lane.items.length > LANE_MAX
    ? ` · ${ from + 1 }–${ to } of ${ lane.items.length }`
    : '';
};

// a lane's steps as clio sends them: 1 to `max`, each plain text ≤LANE_TEXT_MAX, an optional ticket id
function laneItems(
  input: unknown,
  max = LANE_MAX,
): LaneItem[] | { deny: string } {
  const raw = Array.isArray(input) ? input : [];
  if (raw.length < 1 || raw.length > max)
    return {
      deny: `orbit glide: 1 to ${ max } steps, got ${ raw.length }`,
    };
  const items: LaneItem[] = [];

  for (const item of raw) {
    const v = (item ?? {}) as Record<string, unknown>;
    const text = oneLine(v.text);
    if (!text) return { deny: 'orbit glide: every step needs its text' };
    if ([ ...text ].length > LANE_TEXT_MAX)
      return {
        deny: `orbit glide: «${ [ ...text ].slice(0, 30).join('') }…» is ${ [ ...text ].length } chars; keep it ≤${ LANE_TEXT_MAX }, plain words`,
      };
    const ticket = oneLine(v.ticket);
    if (ticket && !LANE_TICKET.test(ticket))
      return {
        deny: `orbit glide: ticket «${ ticket }» is not an id like FRM-12`,
      };
    items.push({
      isDone: v.done === true,
      text,
      ...(ticket ? { ticket } : {}),
    });
  }

  return items;
}

// the pointer moves past what is done, and everything behind it is done
export function pointed(items: LaneItem[], at: number) {
  let current = at;

  while (current < items.length && items[ current ]?.isDone) current++;
  const marked = items.map((x, i) => ({
    ...x,
    isDone: x.isDone || i < current,
  }));

  return {
    current,
    done:  marked.filter((x) => x.isDone).length,
    items: marked,
  };
}

function laneSummary(
  id: string,
  title: string,
  { current, done, items }: ReturnType<typeof pointed>,
) {
  return current >= items.length
    ? `lane ${ id } «${ title }» done: it stays on every board, all done, until act end, or by itself once its members are gone`
    : `lane ${ id } «${ title }»: ${ done } of ${ items.length } done, on «${ items[ current ]?.text }»`;
}

// read-both: a lane stored before the 10-29 rename names its members coder and verifier
export function laneRolesNow(lane: StashLane): StashLane {
  const now = (r?: Partial<Record<string, string>>) =>
    r &&
    Object.fromEntries(
      Object.entries(r).map(([ k, v ]) => [ LANE_ROLE_OLD[ k ] ?? k, v ]),
    );

  return {
    ...lane,
    members: now(lane.members) ?? {},
    ...(lane.memberSids ? { memberSids: now(lane.memberSids) } : {}),
    ...(lane.linkedIds ? { linkedIds: now(lane.linkedIds) } : {}),
  };
}
// the chunk is the run of steps around the pointer that share its ticket; its last step is the close `x lane landed` ticks,
// so a codie's chunk is built once every step before it is done
export function hasBuildStepsLeft(card: Pick<StashLane, 'current' | 'items'>) {
  const { current, items } = card;
  if (current >= items.length) return false;
  const ticket = items[ current ]?.ticket;
  let first = current;

  while (first > 0 && items[ first - 1 ]?.ticket === ticket) first--;
  let last = current;

  while (last + 1 < items.length && items[ last + 1 ]?.ticket === ticket) last++;

  return items.slice(first, last).some((item) => !item.isDone);
}
