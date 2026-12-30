// 🪐 the orbit tool (FRM-662): its description and schema, every op it takes — asks, resolve, follow, plan, glide,
// second wind — and the fleet's one ask counter, minted under its lock

import type { EngineInterface } from 'claude-code';

import type { OrbitAsk } from '../types/stash.d.ts';
import { emoji } from './emoji-names.ts';
import {
  LANE_MAX,
  LANE_OWNER,
  LANE_ROLES,
  LANE_TEXT_MAX,
} from './lanes-rules.ts';
import { LANE_STEP } from './lanes-store.ts';
import { laneCall } from './lanes.ts';
import { barePictureNames } from './orbit-ask-fields.ts';
import { isShown, pastOpening } from './orbit-ask-kind.ts';
import {
  AREAS_FILE,
  areasOf,
  areaWords,
  type AskArea,
  type OriginRead,
  STARTER_WORDS,
} from './orbit-ask-origin.ts';
import {
  currentOrbit,
  dropTicks,
  inMarking,
  lateAsk,
  PREFIX,
  saveOrbit,
} from './orbit-store.ts';
import { CHANGED_MARK, orbitOp, PLAN_MAX, wakeSpans } from './orbit.ts';
import { registry, rowsOfTo } from './roster.ts';
import {
  currentId,
  homeDir,
  selfRecord,
  sessionName,
} from './session-identity.ts';
import {
  type PartKey,
  PARTS,
  partsShown,
  readNumber,
  turnParts,
} from './settings-store.ts';
import { waitForShelfLock } from './shelf-lock.ts';
import { noteAsks } from './turn-log.ts';
import { STALE_TURNS } from './turn-notes.ts';
import { turn } from './turn.ts';
import {
  bare,
  expandHome,
  oneLine,
  ORBIT_BODY_MAX,
  ORBIT_TEXT_MAX,
  ORBIT_TITLE_MAX,
  ORBIT_TITLE_WORDS,
} from './util.ts';
import { windReady } from './wind-run.ts';
import { xRead } from './x-cli.ts';

// the running turn, so a mid-turn reload still knows it is busy
const TURN = { key: 'turn', plugin: 'x-mod-stash' } as const;

// the orbit ops a settings switch owns: hidden, the op is refused, so no session writes what nobody sees
const OP_PART: Readonly<Partial<Record<string, PartKey>>> = {
  add:           'stash.orbit',
  follow:        'stash.orbit',
  glide:         'stash.glide',
  plan:          'stash.phases',
  resolve:       'stash.orbit',
  'second-wind': 'stash.second-wind',
};
// 🪐 orbit switched off still leaves dima's asks somewhere: the reply (o152)
const ASKS_IN_REPLY =
  '🪐 orbit is switched off in 🎛️ settings: an ask for dima goes into the reply as one ➡️ line.';

async function partRefusal($: EngineInterface, op: unknown) {
  const key = typeof op === 'string' ? OP_PART[ op ] : undefined;
  if (!key || (await partsShown($))(key)) return undefined;
  const label = PARTS.find((p) => p.key === key)?.label ?? key;

  return key === 'stash.orbit'
    ? `orbit ${ op }: ${ ASKS_IN_REPLY }`
    : `orbit ${ op }: ${ label } is switched off in 🎛️ settings; nothing to write`;
}

export const LANE_STALE = 8;
const TICKET_ID_ALL = /(?<!\[)\b(?:FRM|BYT)-\d+\b(?!\])/g;
// the how-to rules sit here, the tool's own text, so they load with the mod and leave with it (FRM-640; `rules/fleet-mods.md`
// keeps only what holds with the mod off). a rule line never starts with «op »: a test reads the op lines' order.
// when: dima, PK-439:W4, W13 (his tick slipstreams into a running turn). who: FRM-729:W3, 2026-12-08: «codie should
// raise a card to ask me for anything it wants … no parks! it must ask». guard: `x-mod-guard/FTR.md`
export const orbitAbout = (areas: AskArea[]) =>
  [
    `orbit: your asks to dima on the fleet deck; an ask goes here, never into a reply. ${ emoji('tick') } tick = pick good to go, 🔁 replay = another round, plus his steer; marked asks reach you model-only; an unmarked ask means nothing yet. a --bg session has no deck: its asks go here and to its coordinator in its ping.`,
    "when: an ask goes up as soon as it is known, at the turn's start before the work, mid-turn at once: his tick slipstreams into a running turn, and the turn goes on with what does not hang on it; a recommendation, calm, never a rush, but never saved for the turn's end.",
    "who: a pick only dima can make, or his hands, is your own ask here, a lane member's too, never a park; a plan question goes to your coordinator.",
    'a pick names its whole outcome, so a tick needs no follow-up: a rename carries the new name, a choice its option, never the verb alone. a reply names an ask by its subject in plain words; its oN id stays on the deck, never in the reply. another round is a follow.',
    'guard: a command x-mod-guard refuses, or would: the first ask names its target in plain words, the pick quotes it whole in one backtick span, any length, never in words, and his one tick runs exactly that once within 2 h.',
    `op add, asks: title: the topic, led by its area's emoji, ≤${ ORBIT_TITLE_WORDS } words, ≤${ ORBIT_TITLE_MAX } chars, no backtick; body ≤${ ORBIT_BODY_MAX } chars, the fact that decides, crew names and deciding words **bold**, readable alone (no «above», «this»), plain: what happens for him, no plan number («(24)») or unexplained label; pick: your recommendation, the action; area, required: ${ areaWords(areas) || 'one word' }; why, required: 2+ words; from: a starter not you, { who: ${ STARTER_WORDS } }, a codie or sixth sense + lane and ticket or topic; kind: look (ready, only his check is left) or test (he probes something), both pinned; an ask for his hands: its link opens the place itself, ≤3 steps in the body, more in a steps file whose every place is a link; a fenced block alone draws 📋 copy: only what he must paste and your doors can't do; a code span none; hiddenNote: yours alone, source and a tick's meaning, never what he must read or pick; a list for him is bullets or numbers in the body, a longer one in a file; a file or page in link (https, localhost, obsidian or path), named in words in body; pictures: each by its full path in body or link, never a bare name. irreversible (trash, push, close, merge) → lead with ⚠️, name the exact target.`,
    'op resolve, ids, words { id: closing word }: the asks answered this turn; they leave at its end, a worded one a turn later. ticked: «as ticked», or «changed: <what>» plus a follow or add.',
    'ops [{ op, … }]: several ops in one call, a result line each.',
    `op follow, id, title, body, pick, area, why, from|null, link: another round on an answered ask, same place, marked ${ CHANGED_MARK }; on a look or test a why opening «fixing» hides it, your next follow shows it.`,
    `op plan, lines: next ${ PLAN_MAX } moves, each ≤${ ORBIT_TEXT_MAX } chars, topic emoji first; set when your moves change; untouched ${ STALE_TURNS } turns reads stale. step: your lane step, a whole number from 0. a --bg session sets neither.`,
    "op second-wind, slug, pending: the handoff you wrote, «none» or what still runs; the turn's end compacts.",
    `op glide (${ LANE_OWNER }, 🪼 tilde or a wing on its lane): act create, title, items [{ text, ticket, done }] or plan (path to the lane-plan.md: its «- [ ] NN · FRM-N text» lines are the steps, each with its ticket id, any count, a tick there moves the card, a hand step is refused): items 1–${ LANE_MAX } plain steps ≤${ LANE_TEXT_MAX } chars, no paths, op names or pr numbers; its result names the id. act link, id, session (a member's id), role (codie or sixth-sense); a re-link replaces it. act edit, id, title?, items?: in place, a kept step keeps its done flag. act step, id, current: the step we are on, all before it done; the count finishes it. act end, id: at the siesta or halt after it; a running lane's card stays until every plan line is ticked, a parked lane's through the halt. ${ LANE_STALE } of your turns with no move reads stale.`,
  ].join('\n');
const ASK_FROM = {
  properties: {
    lane:   { type: 'string' },
    ticket: { type: 'string' },
    topic:  { type: 'string' },
    who:    { type: 'string' },
  },
  type: [ 'object', 'null' ],
} as const;
const RETIRED = {
  description: 'retired: send title and body instead',
  type:        'string',
} as const;
// the orbit tool's arguments; an `ops` item takes the same ones, since the engine drops any argument a schema does not name
export const ORBIT_PROPS = {
  act: {
    enum: [ 'create', 'edit', 'link', 'step', 'end' ],
    type: 'string',
  },
  area: { type: 'string' },
  asks: {
    items: {
      properties: {
        area:       { type: 'string' },
        body:       { type: 'string' },
        from:       ASK_FROM,
        hiddenNote: { type: 'string' },
        // no enum: the op's own refusal names the two kinds
        kind:       { type: 'string' },
        link:       { type: 'string' },
        pick:       { type: 'string' },
        text:       RETIRED,
        title:      { type: 'string' },
        why:        { type: 'string' },
      },
      // no title: a session still sending `text` is taken, never refused before its op reads it
      required: [ 'pick', 'area', 'why' ],
      type:     'object',
    },
    type: 'array',
  },
  body:    { type: 'string' },
  current: { type: 'number' },
  from:    ASK_FROM,
  id:      { type: 'string' },
  ids:     { items: { type: 'string' }, type: 'array' },
  items:   {
    items: {
      properties: {
        done:   { type: 'boolean' },
        text:   { type: 'string' },
        ticket: { type: 'string' },
      },
      required: [ 'text' ],
      type:     'object',
    },
    type: 'array',
  },
  lines: { items: { type: 'string' }, type: 'array' },
  link:  { type: 'string' },
  op:    {
    enum: [ 'add', 'resolve', 'follow', 'plan', 'glide', 'second-wind' ],
    type: 'string',
  },
  pending: { type: 'string' },
  pick:    { type: 'string' },
  plan:    { type: 'string' },
  role:    { enum: [ ...LANE_ROLES ], type: 'string' },
  session: { type: 'string' },
  slug:    { type: 'string' },
  step:    { type: 'number' },
  text:    RETIRED,
  title:   { type: 'string' },
  why:     { type: 'string' },
  words:   {
    additionalProperties: { type: 'string' },
    type:                 'object',
  },
} as const;
// what each ticket a prompt names is, read through `x linear`, so the session starts with it instead of looking it up;
// x down, slow past xRead's bound or an unknown id adds nothing (dima's o14, 23:07)
type TicketRow = { id?: string; title?: string; state?: string; url?: string };
export async function ticketNote($: EngineInterface, text: string) {
  const ids = [ ...new Set(text.match(TICKET_ID_ALL) ?? []) ];
  if (!ids.length) return undefined;
  const read = await xRead($, [ 'linear', 'read', ...ids ]);
  const tickets =
    (read?.data as { tickets?: TicketRow[] } | undefined)?.tickets ?? [];
  const lines = tickets.flatMap((x) =>
    x.id && x.url
      ? [ `${ x.id }: ${ x.title ?? '' } · ${ x.state ?? '' } · ${ x.url }` ]
      : [],
  );

  return lines.length
    ? `the tickets this prompt names, read from linear:\n${ lines.join('\n') }`
    : undefined;
}
// FRM-649 (FRM-616:W10): one ask counter for the fleet, `ask-counter` in $.store, read and bumped under a lock dir beside
// the shelf (the joins' rule: no compare-and-swap exists); with no live session's `asks:` key no thread holds an open ask,
// so the count starts at 1 again, past any id this thread still draws. `publish` saves the asks before the lock frees, or
// a thread taking it next reads no `asks:` key and mints the same o1 again. `locked`: the lock stayed held; a host that
// runs no process (a test world) mints unlocked. a counter that will not read mints nothing: a guessed o1 may be an open
// ask's id
const ASK_COUNTER = 'ask-counter';
async function mintAsks<T>(
  $: EngineInterface,
  count: number,
  drawn: string[],
  publish: (first: number) => Promise<T>,
): Promise<T | 'locked' | 'unread'> {
  const home = (await homeDir($).catch(() => undefined)) ?? '';
  const lock = `${ home }/.claude/shelf/board/ask-counter.lock`;
  const isLocked = await waitForShelfLock($, lock).catch(() => undefined);
  if (isLocked === false) return 'locked';
  try {
    // a gone session's key outlives it (only its own save deletes it): only a live one holds; a registry that will
    // not read, or lists no session at all, holds on any key, the side that never mints a taken id
    const live = await registry($)
      .then((rs) =>
        rs.length
          ? new Set(rs.filter((r) => r.isAlive).map((r) => r.base.sid))
          : undefined,
      )
      .catch(() => undefined);
    const self = await currentId($);
    const isHeld = (await $.store.keys()).some((k) => {
      const sid = k.slice(PREFIX.length);

      return k.startsWith(PREFIX) && (!live || sid === self || live.has(sid));
    });
    const kept = await $.store.get(ASK_COUNTER).then(
      (value) => ({ value: value as { next?: unknown } | undefined }),
      () => undefined,
    );
    if (!kept) return 'unread';
    let next =
      isHeld && typeof kept.value?.next === 'number' ? kept.value.next : 1;

    while (
      Array.from({ length: count }, (_, i) => `o${ next + i }`).some((id) =>
        drawn.includes(id),
      )
    )
      next++;
    await $.store.set(ASK_COUNTER, { next: next + count });

    return await publish(next);
  } finally {
    if (isLocked) await $.process.run([ 'rmdir', lock ]);
  }
}
// the first picture an add or a follow names by its file name alone that no file beside the session's root answers
async function barePicture($: EngineInterface, input: Record<string, unknown>) {
  const root = await $.session.root().catch(() => '');

  for (const name of barePictureNames(input))
    if (!root || !(await $.fs.exists(`${ root }/${ name }`).catch(() => false)))
      return name;

  return undefined;
}
// one orbit op, as the tool takes it alone or as one item of `ops`
async function orbitCall(
  $: EngineInterface,
  input: Record<string, unknown>,
  isAmended: boolean,
  read?: OriginRead,
  isAlarm = false,
): Promise<{ result: string } | { deny: string }> {
  const hidden = await partRefusal($, input.op);
  if (hidden) return { deny: hidden };
  if (input.op === 'plan' && !(await turnParts($))('stash.phases'))
    return { result: 'phases are off in --bg' };
  if (input.op === 'second-wind') {
    const r = await windReady($, input);

    return 'deny' in r ? r : { result: r.result };
  }
  if (input.op === 'glide') return laneCall($, input);
  const named = await barePicture($, input);
  if (named)
    return {
      deny: `orbit ${ String(input.op) }: «${ named }» names a picture with no absolute path, so it attaches nowhere; give its full path from / or ~`,
    };
  // the turn as $.state holds it: a call that lands before a mid-turn reload's start reads a default isBusy
  const isTurn = (await $.state.get(TURN)).value?.isBusy ?? turn.isBusy;
  const step = input.step;
  const isPlan = input.op === 'plan';
  if (
    isPlan &&
    step !== undefined &&
    !(Number.isInteger(step) && (step as number) >= 0)
  )
    return {
      deny: 'orbit plan: step is your lane step now, a whole number from 0, as your brief numbers it',
    };
  const lines = await readNumber($, 'lines');
  const asked =
    input.op === 'add' && Array.isArray(input.asks) ? input.asks.length : 0;
  const op = await inMarking(async () => {
    const current = await currentOrbit($);
    const late = lateAsk(current, input);
    if (late)
      return {
        deny: `orbit ${ String(input.op) }: dima marked ${ late } after you wrote this, so nothing changed: read his mark, here or at your next step, then call again`,
      };
    const apply = async (first: number) => {
      const made = orbitOp(
        { ...current, next: first },
        input,
        isTurn,
        lines,
        isAmended,
        read,
      );
      if ('deny' in made) return made;
      if (asked) {
        const had = new Set(current.asks.map((a) => a.id));
        const openedAt = await $.clock.now();
        made.orbit = {
          ...made.orbit,
          asks: made.orbit.asks.map((a) =>
            had.has(a.id)
              ? a
              : {
                  ...a,
                  openedAt,
                  ...(isAlarm ? { isAlarm } : {}),
                },
          ),
          next: current.next,
        };
      }
      const isFollow = input.op === 'follow';
      if (isFollow) {
        const openedAt = await $.clock.now();
        made.orbit = {
          ...made.orbit,
          asks: made.orbit.asks.map((a) =>
            a.id === oneLine(input.id) ? { ...a, openedAt } : a,
          ),
        };
      }
      if (asked || isFollow)
        made.orbit = {
          ...made.orbit,
          asks: await withWakes($, made.orbit.asks, (id) =>
            isFollow
              ? id === oneLine(input.id)
              : !current.asks.some((a) => a.id === id),
          ),
        };
      await saveOrbit($, made.orbit);
      // a follow asks a new question: his tick on the old one is no longer his word on it (S3); one step with the
      // save, so a press lands wholly before both or after both
      if (isFollow) await dropTicks($, oneLine(input.id));

      return made;
    };
    if (!asked) return apply(current.next);

    // an add's ids come from the fleet's one counter
    const made = await mintAsks(
      $,
      asked,
      current.asks.map((a) => a.id),
      apply,
    );
    if (made === 'locked')
      return {
        deny: 'orbit add: the ask counter is held by another thread past 2 s; add the ask again in a moment',
      };
    if (made === 'unread')
      return {
        deny: 'orbit add: the ask counter could not be read, so nothing was added; add the ask again in a moment',
      };

    return made;
  });
  if ('deny' in op) return { deny: op.deny };
  await noteAsks($, asked);
  // a grill's Q asks go out with their round: told at the add, before the reply is written, so no Stop re-prompt
  // duplicates the reply (dima, PK-349:W2941–W2942)
  const gridQs =
    input.op === 'add' && Array.isArray(input.asks)
      ? input.asks.flatMap((x) => {
          const said = (x ?? {}) as { text?: unknown; title?: unknown };
          const n = pastOpening(oneLine(said.title ?? said.text)).match(
            /^Q(\d+)\b/,
          )?.[ 1 ];

          return n ? [ `❓ **Q${ n }**` ] : [];
        })
      : [];
  const name = isPlan && step !== undefined && (await sessionName($));
  if (name)
    await $.store.set(LANE_STEP + bare(name), {
      at: await $.clock.now(),
      step,
    });
  const isUnread =
    read &&
    !read.areas.length &&
    (input.op === 'add' || input.area !== undefined);

  return {
    result: `${ op.result }${ gridQs.length ? `; a grill round: this reply prints each, its own line led by ${ gridQs.join(', ') }, its options on lines below it` : '' }${ isUnread ? `; the area list ${ AREAS_FILE } could not be read, so the area stands as typed` : '' }`,
  };
}

// the sessions behind the thread names a new «wake» pick quotes, held on the ask, so his tick wakes the thread he read about and never
// one that took the name since
async function withWakes(
  $: EngineInterface,
  asks: OrbitAsk[],
  isNew: (id: string) => boolean,
) {
  // a follow whose pick wakes nobody drops what the round before it named
  if (!asks.some((a) => isNew(a.id) && (a.wakes || wakeSpans(a).length)))
    return asks;
  const rows = await registry($).catch(() => []);

  return asks.map((a) => {
    if (!isNew(a.id)) return a;
    const wakes = wakeSpans(a).flatMap((name) =>
      rowsOfTo(rows, name).map((r) => r.base.sid),
    );

    return { ...a, wakes: wakes.length ? wakes : undefined };
  });
}

// a hang-heal alarm for dima (FRM-696:W19), raised on this clio's orbit: it stands until his tick
export async function raiseAlarm(
  $: EngineInterface,
  ask: { body: string; pick: string; title: string },
) {
  return orbitCall(
    $,
    {
      asks: [{ ...ask, area: 'fleet', why: 'hang-heal alarm' }],
      op:   'add',
    },
    false,
    undefined,
    true,
  );
}

// the areas as the list names them now; a list that is gone, unreadable or empty holds none, and any word then lands
async function readAreas($: EngineInterface) {
  const home = (await homeDir($).catch(() => undefined)) ?? '';

  return areasOf(await $.fs.read(expandHome(AREAS_FILE, home)).catch(() => ''));
}

export async function registerOrbitTool($: EngineInterface) {
  await $.tool
    .register({
      description: orbitAbout(await readAreas($)),
      inputSchema: {
        properties: {
          ...ORBIT_PROPS,
          ops: {
            items: { properties: ORBIT_PROPS, type: 'object' },
            type:  'array',
          },
        },
        type: 'object',
      },
      // loaded up front: behind ToolSearch a session met «add your asks to orbit» with no schema to call
      isDeferred: false,
      name:       'orbit',
    })
    .catch(() => $.ui.log('x-mod-stash: the orbit tool was not registered'));
}

// one orbit call, its ops in order: a batch lands when one op does, each op's line in the answer
export async function orbitToolCall(
  $: EngineInterface,
  input: Record<string, unknown>,
): Promise<{ result: string } | { deny: string }> {
  const ops = Array.isArray(input.ops)
    ? input.ops.filter(
        (x): x is Record<string, unknown> =>
          typeof x === 'object' && x !== null,
      )
    : [ input ];
  if (!ops.length) return { deny: 'orbit: ops needs one { op, … } or more' };
  // a «changed:» resolve needs a follow or an add that lands: each is tried on the orbit as it stands, op is pure
  const was = await currentOrbit($);
  const read = ops.some((x) => x.op === 'add' || x.op === 'follow')
    ? {
        areas: await readAreas($),
        self:  await selfRecord($).catch(() => undefined),
      }
    : undefined;
  const isAmended = ops.some((x) => {
    if (x.op !== 'follow' && x.op !== 'add') return false;
    if (lateAsk(was, x)) return false;
    const made = orbitOp(was, x, true, undefined, false, read);
    if ('deny' in made) return false;

    // a «fixing» follow hides its ask, so he sees no new round
    return (
      x.op === 'add' || made.orbit.asks.some((a) => a.id === x.id && isShown(a))
    );
  });
  if (ops.length === 1)
    return orbitCall($, ops[ 0 ] as Record<string, unknown>, isAmended, read);
  const lines: string[] = [];
  let landed = 0;

  for (const [ i, x ] of ops.entries()) {
    const r = await orbitCall($, x, isAmended, read);
    if ('deny' in r)
      lines.push(`${ i + 1 } ${ String(x.op) }: refused — ${ r.deny }`);
    else {
      landed++;
      lines.push(`${ i + 1 } ${ String(x.op) }: ${ r.result }`);
    }
  }
  const text = lines.join('\n');

  return landed ? { result: text } : { deny: text };
}
