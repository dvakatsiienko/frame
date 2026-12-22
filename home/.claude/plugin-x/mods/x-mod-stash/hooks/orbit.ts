// orbit's rules as pure steps over one session's orbit: the tool's ops, dima's marks joining a turn, the turn's end.
// register.tsx owns every $ call: it reads the orbit from $.state, applies a step here, and saves the result.
import type {
    OrbitAsk,
    RemoteMark,
    StashOrbit,
    StashPlan,
    StashTick,
} from '../types/stash.d.ts';
import { emoji } from './emoji-names.ts';
import { NO_FIELDS, RETIRED_TEXT, askFields } from './orbit-ask-fields.ts';
import { hiddenAtTake, isFixing, pastOpening } from './orbit-ask-kind.ts';
import { type OriginRead, askOrigin } from './orbit-ask-origin.ts';
import { ORBIT_TEXT_MAX, onOneLine, oneLine } from './util.ts';

export const ORBIT_TOOL = 'mcp__x-mod-stash__orbit';
export const PLAN_MAX = 7;
// a followed-up ask's mark, before its id so the text keeps the full width — a try, dima may swap the glyph (o6)
export const CHANGED_MARK = '🆕';
// an ask's one link: an https url, a page this mac serves (design-loupe), an obsidian://open url, or an absolute or home path to a file, spaces allowed in the
// path (an iCloud vault lives under «Mobile Documents»; FRM-426 rider); only open, since new/overwrite writes his vault in one click
export const ASK_LINK =
    /^(?:https:\/\/\S+|http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?(?:[/?#]\S*)?|obsidian:\/\/open\?\S+|(?:\/|~\/).+)$/;
// the label a non-https link draws: a path's file name, an obsidian url's note, a local page's host
export function linkLabel(target: string) {
    if (target.startsWith('http://'))
        return target.slice('http://'.length).split(/[/?#]/)[0] ?? target;
    if (target.startsWith('obsidian://')) {
        const file = target.match(/[?&]file=([^&]+)/)?.[1];
        // a stray % in the url must not throw into the board's draw
        let decoded = file;
        try {
            decoded = file ? decodeURIComponent(file) : undefined;
        } catch {}
        return decoded?.split('/').filter(Boolean).pop() ?? 'obsidian';
    }
    return target.split('/').filter(Boolean).pop() ?? target;
}

const idsOf = (v: unknown) =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];

const wordsOf = (v: unknown) =>
    v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
// a resolve names its asks by `ids`, or with none by its `words` keys (FRM-729 H)
// an empty ids list names nothing, as an absent one: the words keys name the asks
const isIdsNamed = (input: Record<string, unknown>) =>
    input.ids !== undefined && idsOf(input.ids).length > 0;
const resolveIds = (input: Record<string, unknown>) =>
    isIdsNamed(input) ? idsOf(input.ids) : Object.keys(wordsOf(input.words));
// the asks an op would close or ask anew
export const opAskIds = (input: Record<string, unknown>) =>
    input.op === 'follow'
        ? idsOf([input.id])
        : input.op === 'resolve'
          ? resolveIds(input)
          : [];

const isMergeAsk = (text: string) =>
    /^(?:merge|land)\b/iu.test(pastOpening(text));
// what ✅ marks: an open ask he has not marked; a ⚠️ or a merge ask takes its own 🛎️, so one press never unlocks what he has not read
export const isAllAsksMarkable = (a: OrbitAsk) =>
    !a.mark &&
    !a.isLocked &&
    !a.isResolved &&
    !a.text.includes('⚠️') &&
    !isMergeAsk(a.text);

// twin tick-spans — a copy lives in x-mod-guard; the twins lint keeps them equal
// a bare word («`main` stays») is a name; a path, `pbcopy` and an `mcp__` tool are one-word commands
const isCommand = (q: string) => /[\s/]|^(?:pbcopy$|mcp__)/.test(q.trim());
// a span never crosses a line, so a stray backtick in a title opens none into the body
const quoted = (s: string) =>
    [...s.matchAll(/`([^`\n]+)`/g)].map((m) => m[1] as string);
// twin end

// the one command a message asks to run (FRM-742): the single backtick span it holds, spacing aside; two spans, a fence or
// none leave a yes nothing to tick, so a message asking several things still goes to orbit
export function onlyQuoted(text: string) {
    if (text.includes('```')) return undefined;
    const spans = new Set(
        quoted(text)
            .map((q) => q.trim().replace(/\s+/g, ' '))
            .filter(Boolean),
    );
    const [only] = spans;
    return spans.size === 1 ? only : undefined;
}

// the record x-mod-guard reads as dima's word, one per ask his press marks, as it stands at the press: what its pick
// quotes, a command of any length (FRM-661), so one the body turns down is no word of his (his o9 tick, 25 Nov); a pick
// with none leaves what both quote. a path the text quotes stays, for x-mod-holds' pass: the guard stops no bare path
export const allAsksTicks = (
    asks: (Pick<OrbitAsk, 'id' | 'pick' | 'text'> & { herdrAt?: number })[],
    at: number,
): StashTick[] =>
    asks.map(({ herdrAt, id, pick, text }) => ({
        at,
        id,
        ...(herdrAt === undefined ? {} : { pressedAt: herdrAt }),
        targets: [
            ...quoted(text).filter(
                (q) => !quoted(pick).some(isCommand) || /^~?\/\S+$/.test(q),
            ),
            ...quoted(pick),
        ],
        text,
    }));

// herdr's board writes one press per line of `~/.claude/shelf/orbit-ticks/<sid>.jsonl`, each `at` above the line before:
// the presses past `after`, the newest per ask, as marks (a steer typed there replaces the ask's own), each with the ask
// text he pressed on, since a follow keeps the id; a line that is no press is skipped. the
// newest wins, as at x-mod-guard: his ↩️ then 🛎 is a tick (sixth sense round 1 on FRM-544, his 16:26 no-lockout rule); his
// untick there takes the mark and its steer back, so the ask is open again and a later tick marks it (FRM-574, PK-363:W934)
const HERDR_MARK = {
    replay: 'rejected',
    tick: 'accepted',
    untick: undefined,
} as const;
export function herdrTicks(text: string, after: number) {
    // `isRetaken`: a tick given anew over one he took back in between, never the same tick pressed on
    const marks: Record<
        string,
        RemoteMark & { isRetaken?: true; pick?: string; text?: string }
    > = {};
    let last = after;
    for (const { row: press } of jsonRows(text)) {
        const { at, id, pick, steer, text: asked, verdict } = press;
        if (
            typeof id !== 'string' ||
            typeof at !== 'number' ||
            at <= after ||
            (verdict !== 'tick' && verdict !== 'replay' && verdict !== 'untick')
        )
            continue;
        last = Math.max(last, at);
        const was = marks[id];
        if ((was?.at ?? -1) > at) continue;
        // an empty steer is one he cleared since his last press, an untick takes back the steer his tick brought, and a
        // press with none leaves the steer an earlier press on the same question changed
        const said =
            verdict === 'untick' || typeof steer === 'string'
                ? {
                      steeredAt: at,
                      ...(verdict !== 'untick' &&
                      typeof steer === 'string' &&
                      steer.trim()
                          ? { steer }
                          : {}),
                  }
                : was && was.text === asked && was.pick === pick
                  ? { steer: was.steer, steeredAt: was.steeredAt }
                  : {};
        marks[id] = {
            at,
            mark: HERDR_MARK[verdict],
            ...said,
            ...(verdict === 'tick' &&
            was &&
            (was.isRetaken || was.mark !== 'accepted')
                ? { isRetaken: true as const }
                : {}),
            ...(typeof asked === 'string' ? { text: asked } : {}),
            ...(typeof pick === 'string' ? { pick } : {}),
        };
    }
    return { last, marks };
}
// a press marks only the question he read: its text, and its pick when the deck wrote one, as the ask has them now; a
// follow that swaps either puts a new round under the same id (FRM-661, wisphunter on 6e0349e9)
export const isPressOn = (
    h: { pick?: string; text?: string } | undefined,
    a: Pick<OrbitAsk, 'pick' | 'text'>,
) =>
    h !== undefined &&
    (h.text === undefined || h.text === a.text) &&
    (h.pick === undefined || h.pick === a.pick);

// the one reader of herdr's shelf files: each line an object, a broken or half-written line skipped
function jsonRows(text: string) {
    const rows: { line: string; row: Record<string, unknown> }[] = [];
    for (const line of text.split('\n')) {
        let row: unknown;
        try {
            row = JSON.parse(line);
        } catch {
            continue;
        }
        if (typeof row === 'object' && row && !Array.isArray(row))
            rows.push({ line, row: row as Record<string, unknown> });
    }
    return rows;
}

// herdr's chatter appends each message dima joins to a thread as one line of `~/.claude/shelf/herdr-joins/<sid>.jsonl`,
// `{id, text, kind?, level?}`: the rows in the order written, an id's first row only; a row with no id or no text is skipped.
// its kind is the one herdr wrote (`grade` today), kept as written for the door to look up in the kinds table; a row
// with none is known by its words: an annotation by its `dima on "` head, a slash command by its slash. a reaction
// (FRM-582) carries no text: `{id, kind: "reaction", op, emoji, messageId, firstWords, at}`, its first words its text
// herdr's note on words he selected, «dima on "<the words>": <his note>»
export const isAnnotation = (text: string) => text.startsWith('dima on "');
export type JoinRow = {
    id: string;
    kind: string;
    line: string;
    reaction?: Reaction;
    text: string;
};
export type Reaction = {
    // the press time herdr wrote, the clock his yes on a command ticks from; a row with none grants nothing
    at?: number;
    emoji: string;
    firstWords: string;
    // herdr marked the bubble not the thread's newest reply at his press; a row with no mark reads as the newest
    isOlder: boolean;
    messageId: string;
    op: 'add' | 'remove';
};
// a reaction row missing a field, or whose emoji is no short word, reads as no reaction and is skipped, as a row with no
// text is; its first words go on one line, capped, so a row never brings a head of its own into a turn
const reactionOf = (row: Record<string, unknown>): Reaction | undefined =>
    (row.op === 'add' || row.op === 'remove') &&
    typeof row.emoji === 'string' &&
    /^\S{1,16}$/u.test(row.emoji) &&
    typeof row.messageId === 'string' &&
    row.messageId
        ? {
              ...(typeof row.at === 'number' && Number.isFinite(row.at)
                  ? { at: row.at }
                  : {}),
              emoji: row.emoji,
              firstWords:
                  typeof row.firstWords === 'string'
                      ? row.firstWords.replace(/\s+/g, ' ').trim().slice(0, 80)
                      : '',
              isOlder: row.isLatest === false,
              messageId: row.messageId,
              op: row.op,
          }
        : undefined;
// a kind herdr wrote that is no text still names a kind, kept as written, so it fails loud as unknown; a grade whose
// `level` is «hot» is its own kind, the one that pushes (FRM-722)
const joinKindOf = (kind: unknown, text: string, level?: unknown) =>
    kind === 'grade' && level === 'hot'
        ? 'grade-hot'
        : typeof kind === 'string' && kind
          ? kind
          : kind !== undefined && kind !== null && kind !== ''
            ? JSON.stringify(kind)
            : isAnnotation(text)
              ? 'annotation'
              : text.startsWith('/')
                ? 'slash'
                : 'typed';
export function joinRows(text: string) {
    const rows: JoinRow[] = [];
    for (const { line, row } of jsonRows(text)) {
        const { id, kind, level, text: said } = row;
        if (kind === 'reaction') {
            const reaction = reactionOf(row);
            if (
                typeof id === 'string' &&
                id &&
                reaction &&
                !rows.some((r) => r.id === id)
            )
                rows.push({
                    id,
                    kind,
                    line,
                    reaction,
                    text: reaction.firstWords,
                });
            continue;
        }
        if (
            typeof id !== 'string' ||
            !id ||
            typeof said !== 'string' ||
            !said.trim() ||
            rows.some((r) => r.id === id)
        )
            continue;
        rows.push({
            id,
            kind: joinKindOf(kind, said, level),
            line,
            text: said,
        });
    }
    return rows;
}

// a marked ask no turn has taken yet
export const isFresh = (a: OrbitAsk) =>
    Boolean(a.mark) && !a.isLocked && !a.isResolved && !a.rides?.length;

// a prompt of his queued behind a running turn carries his marks in its own context, wherever it lands: they ride it,
// kept from every other step, and lock to the turn that gets it (FRM-757). the orbit keeps the queue as Claude Code does,
// every prompt of his in order: a landing names its prompt by its words alone, and two may say the same
const pressTime = (a: OrbitAsk) => Math.max(a.pressedAt ?? 0, a.steeredAt ?? 0);
export const isRiding = (a: OrbitAsk) =>
    Boolean(a.rides?.length && a.mark) && !a.isResolved;
// what a prompt queued now carries: every press no prompt before it holds
export const isRideable = (a: OrbitAsk) =>
    Boolean(a.mark) &&
    !a.isLocked &&
    !a.isResolved &&
    a.rides?.at(-1)?.at !== pressTime(a);
export function ridden(
    o: StashOrbit,
    asks: OrbitAsk[],
    text: string,
): StashOrbit {
    const ids = new Set(asks.map((a) => a.id));
    const queue = o.queue ?? [];
    const n = (queue.at(-1)?.n ?? 0) + 1;
    return {
        ...o,
        asks: o.asks.map((a) =>
            ids.has(a.id)
                ? {
                      ...a,
                      rides: [...(a.rides ?? []), { at: pressTime(a), n }],
                  }
                : a,
        ),
        queue: [...queue, { n, text }],
    };
}
// a prompt that lands mid-turn comes in Claude Code's own words around his (probed 21 Dec, cc 2.1.353)
const isSaidIn = (landed: string, text: string) =>
    landed.trim() === text.trim() ||
    landed.includes(
        `while you were working:\n${text}\n\nThis is how Claude Code`,
    );
const unqueued = (
    o: StashOrbit,
    isOut: (n: number) => boolean,
): StashOrbit => ({
    ...o,
    asks: o.asks.map((a) => {
        if (!a.rides) return a;
        const { rides, ...rest } = a;
        const left = rides.filter((r) => !isOut(r.n));
        return left.length ? { ...rest, rides: left } : rest;
    }),
    queue: o.queue?.filter((q) => !isOut(q.n)),
});
// Claude Code keeps a record as a prompt enters its queue, and one as it leaves for the running turn or his prompt box,
// each with its words alone (probed 21 Dec, cc 2.1.353); one that leaves to start a turn has none
export function queueMoved(o: StashOrbit, text: string): StashOrbit {
    const said = o.queue?.filter((q) => q.text.trim() === text.trim()) ?? [];
    const moved = said.find((q) => !q.at) ?? said.find((q) => q.at === 'in');
    if (!moved) return o;
    return {
        ...o,
        queue: o.queue?.map((q) =>
            q.n === moved.n ? { ...q, at: q.at ? 'out' : 'in' } : q,
        ),
    };
}
// a prompt of his that left the queue and landed in no turn before his next one: he took it back, so his next carries its marks
export function takenBack(o: StashOrbit): StashOrbit {
    const out = new Set(o.queue?.flatMap((q) => (q.at === 'out' ? [q.n] : [])));
    return out.size ? unqueued(o, (n) => out.has(n)) : o;
}
// a queued prompt reached a turn, the first with those words: its marks lock to it, the others ride on, and a mark he
// pressed anew since stays his next answer. of two that say the same, one that went into the running turn has left the
// queue, one that starts a turn has not
export function rideOver(
    o: StashOrbit,
    landed: string,
    door: 'delivery' | 'prompt',
): StashOrbit {
    const said = o.queue?.filter((q) => isSaidIn(landed, q.text)) ?? [];
    const n = (
        said.find((q) => (q.at === 'out') === (door === 'delivery')) ?? said[0]
    )?.n;
    if (n === undefined) return o;
    const read = o.asks.filter(
        (a) =>
            isRiding(a) &&
            a.rides?.some((r) => r.n === n && r.at === pressTime(a)),
    );
    return unqueued(lockJoined(o, read), (x) => x === n);
}
// the queue is empty, he took the rest back: every mark is fresh
export const queueEmptied = (o: StashOrbit) => unqueued(o, () => true);
// the prompt queued last never went in: a hook below dropped it
export const rideGivenBack = (o: StashOrbit, text: string): StashOrbit => {
    const n = o.queue?.findLast((q) => q.text === text)?.n;
    return n === undefined ? o : unqueued(o, (x) => x === n);
};

// a text kept under the fields' old name, «note», before the steer rename (dima's o57, 17:39): read once as its steer
export function steered<T extends { steer?: string }>(x: T): T {
    if (!('note' in x)) return x;
    const { note, ...rest } = x as T & { note?: unknown };
    return (
        typeof note === 'string' && rest.steer === undefined
            ? { ...rest, steer: note }
            : rest
    ) as T;
}

// an orbit kept before the 🐠 catch shelf left (dima, 2026-10-28) or the assumed list (FRM-708) drops its pieces at the load
export const steeredOrbit = (kept: StashOrbit): StashOrbit => {
    const {
        assumed: _a,
        caught: _c,
        ...o
    } = kept as StashOrbit & { assumed?: unknown; caught?: unknown };
    return { ...o, asks: o.asks.map(steered) };
};

// a steer the turn carried has gone out: its field clears for the next one, so a second tick never resends it
const unsteer = <T extends { steer?: string }>(x: T): T => {
    const { steer: _, ...rest } = x;
    return rest as T;
};

// the asks a turn takes are locked to it until it ends; the time x-mod-guard reads a remote mark by is spent
export function lockJoined(o: StashOrbit, asks: OrbitAsk[]): StashOrbit {
    const ids = new Set(asks.map((a) => a.id));
    return {
        ...o,
        asks: o.asks.map((a) =>
            ids.has(a.id)
                ? {
                      ...a,
                      hidden: hiddenAtTake(a),
                      isLocked: true,
                      markedAt: undefined,
                  }
                : a,
        ),
    };
}

// a turn that never ran gives his marks back as it took them, unheard, also after another turn's end spent them; one
// followed, resolved or marked again since stays as it is
export function marksGivenBack(o: StashOrbit, asks: OrbitAsk[]): StashOrbit {
    return {
        ...o,
        asks: o.asks.map((a) => {
            const was = asks.find((x) => x.id === a.id);
            return was &&
                !a.isResolved &&
                a.text === was.text &&
                Boolean(a.isChanged) === Boolean(was.isChanged) &&
                // a press since, his take-back in herdr included, is his newer word
                (a.pressedAt ?? was.pressedAt) === was.pressedAt &&
                a.mark === (a.isLocked ? was.mark : undefined)
                ? {
                      ...a,
                      hidden: was.hidden,
                      isHerdrMark: was.isHerdrMark,
                      isLocked: undefined,
                      mark: was.mark,
                      markedAt: undefined,
                      pressedAt: was.pressedAt,
                      steer: was.steer,
                      steeredAt: was.steeredAt,
                  }
                : a;
        }),
    };
}

// a mark its turn heard is spent: the ask is open again
export const spentMark = (a: OrbitAsk): OrbitAsk => ({
    ...unsteer(a),
    isHerdrMark: undefined,
    isLocked: false,
    mark: undefined,
    pressedAt: undefined,
    steeredAt: undefined,
});

// the turn's answers leave, one with a closing word drawn dim one turn more; a marked ask it never resolved unlocks
// with its mark spent, so the tick reached the model once and a re-tick arrives fresh (PK-262). a turn that failed or was stopped (`isLanded` false) unlocks its marks unspent, so
// the next turn hears them once, as herdr's joins are handed in again (FRM-712)
export function turnEnded(o: StashOrbit, isLanded = true): StashOrbit {
    return {
        ...o,
        asks: o.asks
            .filter((a) => !a.isClosed && (!a.isResolved || a.word))
            .map((a) => (a.isResolved ? { ...a, isClosed: true } : a))
            .map((a) =>
                !a.isLocked
                    ? a
                    : isLanded
                      ? spentMark(a)
                      : { ...a, isLocked: undefined },
            ),
        turns: o.turns + 1,
    };
}

const markWord = (mark: OrbitAsk['mark']) =>
    mark === 'accepted' ? `${emoji('tick')} accepted` : '↩️ rejected';

// a line for each marked ask: the mark, the ask, its pick, both steers; its head is the kinds table's. crow finds his
// ticks by that head's fixed prefix «orbit: dima marked N asks.», so only the sentence after it is his to reword (herdr's
// settings, FRM-640)
export const tickLines = (asks: OrbitAsk[]) =>
    asks.map(
        (a) =>
            `- ${a.id} ${markWord(a.mark)}${a.isHerdrMark ? ' from herdr' : ''}: ${onOneLine(a.text)} (your pick: ${a.pick})${
                a.steer ? ` · his steer: «${a.steer.trim()}»` : ''
            }${a.hiddenNote ? ` · your note: «${a.hiddenNote}»` : ''}`,
    );

const named = (x: string) => `«${[...x].slice(0, 40).join('')}»`;
const overCapText = (x: string) =>
    [...x].length > ORBIT_TEXT_MAX
        ? `«${[...x].slice(0, 40).join('')}…» is ${[...x].length} chars; keep it ≤${ORBIT_TEXT_MAX}, subject first, detail he need not read in hiddenNote`
        : undefined;
// the first text over the cap, named with its length, so the session can shorten that one
function overCap(op: string, texts: string[]) {
    const long = texts.map(overCapText).find(Boolean);
    return long ? { deny: `orbit ${op}: ${long}` } : undefined;
}

// a ticked ask shipped as picked, or changed with a new round beside it (PK-204: twice reported done narrower than ticked)
const AS_TICKED = /\bas ticked\b/i;
const CHANGED = /\bchanged:\s*\S/i;
function tickedWord(
    a: OrbitAsk,
    word: string,
    isAmended: boolean,
): string | undefined {
    if (a.mark !== 'accepted' || AS_TICKED.test(word)) return undefined;
    if (!CHANGED.test(word))
        return `orbit resolve: ${a.id} was ticked; its closing word says «as ticked» when it shipped as picked, or «changed: <what>» beside a follow or an add in the same call`;
    if (!isAmended)
        return `orbit resolve: ${a.id} «changed: …» needs a follow or an add in the same call (ops), so dima sees the new round`;
    return undefined;
}

// the tool's ops on orbit; `isTurn` decides whether a plan set now counts from this turn's end or the last one;
// `isAmended`: the same call carries a follow or an add, which a «changed:» resolve needs
export function orbitOp(
    o: StashOrbit,
    input: Record<string, unknown>,
    isTurn: boolean,
    planMax: number = PLAN_MAX,
    isAmended = false,
    read: OriginRead = { areas: [] },
): { orbit: StashOrbit; result: string } | { deny: string } {
    switch (input.op) {
        case 'add': {
            const raw = Array.isArray(input.asks) ? input.asks : [];
            const added: OrbitAsk[] = [];
            const wrong: string[] = [];
            let isRetired = false;
            let next = o.next;
            for (const item of raw) {
                const v = (item ?? {}) as Record<string, unknown>;
                const said = askFields(v);
                if (!said) {
                    wrong.push(NO_FIELDS);
                    continue;
                }
                const hiddenNote = oneLine(v.hiddenNote);
                const link = oneLine(v.link);
                const misses: string[] = [];
                if (link && !ASK_LINK.test(link))
                    misses.push(
                        `link «${link.slice(0, 40)}» is neither an https url, a local page (http://localhost:…), an obsidian://open url nor a file path (/… or ~/…)`,
                    );
                const told = askOrigin(v, read, false);
                if ('deny' in told) misses.push(told.deny);
                if ('deny' in said) misses.push(said.deny);
                if (misses.length)
                    wrong.push(`${named(said.name)}: ${misses.join('; ')}`);
                if ('deny' in said) continue;
                const long = said.isRetired && overCapText(said.fields.text);
                if (long) wrong.push(long);
                isRetired ||= said.isRetired;
                added.push({
                    ...('deny' in told ? {} : told.origin),
                    hiddenNote: hiddenNote || undefined,
                    id: `o${next++}`,
                    ...(link ? { link } : {}),
                    pick: oneLine(v.pick) || 'no pick',
                    ...said.fields,
                });
            }
            if (wrong.length) return { deny: `orbit add: ${wrong.join('\n')}` };
            if (!added.length)
                return {
                    deny: 'orbit add: asks needs one { title, body, pick, area, why } or more',
                };
            return {
                orbit: { ...o, asks: [...o.asks, ...added], next },
                result: `added ${added.map((a) => a.id).join(', ')} to dima's orbit; never repeat them in the reply${isRetired ? RETIRED_TEXT : ''}`,
            };
        }
        case 'resolve': {
            const ids = resolveIds(input);
            const isByWords = !isIdsNamed(input);
            // a words key is the whole call's target, so one naming no open ask is refused, never skipped: a second
            // resolve would overwrite the word the first one closed it with
            const unknown = ids.filter(
                (id) =>
                    !o.asks.some(
                        (a) =>
                            a.id === id &&
                            !(isByWords && (a.isResolved || a.isClosed)),
                    ),
            );
            if (isByWords && unknown.length)
                return {
                    deny: `orbit resolve: no open ask ${unknown.join(', ')}; name one from your orbit`,
                };
            const words = wordsOf(input.words);
            for (const a of o.asks) {
                if (!ids.includes(a.id)) continue;
                if (a.isAlarm && !a.mark)
                    return {
                        deny: `orbit resolve: ${a.id} is a hang-heal alarm; only dima's tick clears it`,
                    };
                const deny = tickedWord(a, oneLine(words[a.id]), isAmended);
                if (deny) return { deny };
            }
            const asks = o.asks.map((a) => {
                if (!ids.includes(a.id)) return a;
                const word = oneLine(words[a.id]);
                return word
                    ? { ...a, isResolved: true, word }
                    : { ...a, isResolved: true };
            });
            return {
                orbit: {
                    ...o,
                    // outside a turn the turn end already passed: a worded one lingers to the next, the rest leave
                    asks: isTurn
                        ? asks
                        : asks
                              .filter((a) => !a.isResolved || a.word)
                              .map((a) =>
                                  a.isResolved ? { ...a, isClosed: true } : a,
                              ),
                },
                result: `resolved ${ids.filter((id) => !unknown.includes(id)).join(', ') || 'nothing'}${unknown.length ? `; no ask ${unknown.join(', ')}` : ''}`,
            };
        }
        case 'follow': {
            // a round counts what dima is shown: a hiding follow adds none, and a hidden ask keeps the words he last saw
            const nextRound = (a: OrbitAsk, isHide: boolean) => ({
                asked: a.steer ?? a.asked,
                before: a.hidden
                    ? a.before
                    : {
                          body: a.body,
                          pick: a.pick,
                          text: a.text,
                          title: a.title,
                      },
                round: (a.round ?? 1) + (isHide ? 0 : 1),
            });
            const id = typeof input.id === 'string' ? input.id : '';
            const was = o.asks.find((a) => a.id === id);
            const said = askFields({ ...input, kind: '' }, was);
            if (!was || !said)
                return {
                    deny: `orbit follow: needs a known id and a title or a body, got «${id}»`,
                };
            if ('deny' in said)
                return {
                    deny: `orbit follow: ${id} ${named(said.name)}: ${said.deny}`,
                };
            const retired = said.isRetired ? RETIRED_TEXT : '';
            const isHide = isFixing(said.fields.kind, oneLine(input.why));
            // «fixing …» says why it hides, never why the ask exists, so it is no why to check or keep
            const told = askOrigin(
                isHide ? { ...input, why: undefined } : input,
                read,
                true,
            );
            if ('deny' in told)
                return { deny: `orbit follow: ${id}: ${told.deny}` };
            const tooLong =
                said.isRetired && overCap('follow', [said.fields.text]);
            if (tooLong) return tooLong;
            return {
                orbit: {
                    ...o,
                    asks: o.asks.map((a) =>
                        a.id === id
                            ? {
                                  ...a,
                                  ...told.origin,
                                  ...nextRound(a, isHide),
                                  // a retired `text` replaces the whole question, its title and body with it
                                  body: undefined,
                                  hidden: isHide ? {} : undefined,
                                  isChanged: true,
                                  isClosed: undefined,
                                  isHerdrMark: undefined,
                                  // a new question is no longer the running turn's: dima's next tick on it must land (o88)
                                  isLocked: undefined,
                                  isResolved: false,
                                  mark: undefined,
                                  pick: oneLine(input.pick) || a.pick,
                                  pressedAt: undefined,
                                  // his steer answered the old question
                                  steer: undefined,
                                  steeredAt: undefined,
                                  title: undefined,
                                  ...said.fields,
                                  word: undefined,
                              }
                            : a,
                    ),
                },
                result: isHide
                    ? `${id} hidden from dima; your next follow with another why shows it${retired}`
                    : `${id} changed in place${retired}`,
            };
        }
        case 'plan': {
            const lines = (Array.isArray(input.lines) ? input.lines : [])
                .map(oneLine)
                .filter(Boolean)
                .slice(0, planMax);
            const tooLong = overCap('plan', lines);
            if (tooLong) return tooLong;
            return {
                orbit: {
                    ...o,
                    // dima's steer outlives the session's new lines: dropping it cleared the box he was typing in, so the
                    // field remounted and threw his text away (PK-149)
                    plan: lines.length
                        ? {
                              at: isTurn ? o.turns + 1 : o.turns,
                              lines,
                              ...(o.plan?.steer ? { steer: o.plan.steer } : {}),
                          }
                        : undefined,
                },
                // the board shows the 🎛️ phase lines (7 by default); a shorter plan leaves dima guessing past it (dima's o74)
                result: lines.length
                    ? `plan set, ${lines.length} line${lines.length === 1 ? '' : 's'}${lines.length < planMax ? ` — plan has ${lines.length} of ${planMax}, fill to ${planMax}` : ''}`
                    : 'plan cleared',
            };
        }
        default:
            return {
                deny: `orbit: op is add, resolve, follow, plan or glide, got «${String(input.op)}»; a guess goes into an ask's body`,
            };
    }
}

// o84: a row moves one place up or down; the list stays the same set
export function moved<T>(list: readonly T[], i: number, by: -1 | 1): T[] {
    const j = i + by;
    if (i < 0 || j < 0 || i >= list.length || j >= list.length)
        return [...list];
    const out = [...list];
    [out[i], out[j]] = [out[j] as T, out[i] as T];
    return out;
}

// dima's hand on the phases card — a reorder or a tick, his steer riding with them — that a turn has not taken yet
// herdr's phases header presses the whole plan under `id: 'plan'` (FRM-618 rider 4d): a tick marks it with its steer, an
// untick takes both back, as the board's own plan tick does
export function planMarked(
    plan: StashPlan | undefined,
    press: RemoteMark | undefined,
): StashPlan | undefined {
    if (!plan || !press) return plan;
    return press.mark === 'accepted'
        ? { ...plan, mark: 'accepted', steer: press.steer ?? plan.steer }
        : { ...plan, mark: undefined, steer: undefined };
}
export const hasPlanMark = (p: StashPlan | undefined): p is StashPlan =>
    Boolean(p && (p.isMoved || p.mark));

// what the session reads once dima's phases mark joins a turn
export function planText(p: StashPlan) {
    return [
        `🌔 phases: dima ${
            [
                p.isMoved ? 'reordered your phases' : '',
                p.mark ? `${emoji('tick')} ticked their order` : '',
            ]
                .filter(Boolean)
                .join(' and ') || 'left a steer on your phases'
        }; take it into account in this reply.`,
        ...(p.isMoved ? p.lines.map((l, i) => `${i + 1}. ${l}`) : []),
        ...(p.steer ? [`his steer: «${p.steer.trim()}»`] : []),
    ].join('\n');
}

// the mark is spent once a turn takes it: the lines stay as dima left them
export const planTaken = (p: StashPlan): StashPlan => ({
    at: p.at,
    lines: p.lines,
});

// herdr's band appends dima's presses (🐦‍🔥 🍃 🔥 💨) to `~/.claude/shelf/band-presses/band.jsonl` (dima's name, 21:36)
export const PRESS_DIR = 'band-presses';
const BAND_BUTTONS = ['afk', 'auto', 'hot', 'override', 'wind'] as const;
// the range the 🎛️ `hot-hours` row holds, so herdr's menu can set no value the default could not
const isHotHours = (h: unknown): h is number =>
    Number.isInteger(h) && (h as number) >= 1 && (h as number) <= 168;
type BandPress = {
    at: number;
    button: (typeof BAND_BUTTONS)[number];
    on: boolean;
    // 💨 alone: his hand or the Mac's idle clock
    by?: 'clock' | 'hand';
    sid?: string;
    // a 🔥 press from a thread's menu in herdr: its own cool-off in hours, null back to its seat's default
    hours?: number | null;
};
// the lines past `after`, none dated ahead of now (a forged future line would outrank every later press), oldest first
export function bandPressLines(text: string, after: number, now: number) {
    const out: BandPress[] = [];
    for (const line of text.split('\n')) {
        let p: unknown;
        try {
            p = JSON.parse(line);
        } catch {
            continue;
        }
        const { at, button, by, hours, on, sid } = (p ?? {}) as Record<
            string,
            unknown
        >;
        if (
            typeof at !== 'number' ||
            at <= after ||
            at > now ||
            typeof on !== 'boolean' ||
            !BAND_BUTTONS.some((b) => b === button) ||
            (sid !== undefined && typeof sid !== 'string')
        )
            continue;
        out.push({
            at,
            button: button as BandPress['button'],
            on,
            ...(button === 'afk' && (by === 'clock' || by === 'hand')
                ? { by }
                : {}),
            ...(typeof sid === 'string' ? { sid } : {}),
            ...(button === 'hot' && (hours === null || isHotHours(hours))
                ? { hours }
                : {}),
        });
    }
    return out.sort((a, b) => a.at - b.at);
}
