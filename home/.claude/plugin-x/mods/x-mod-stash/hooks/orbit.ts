// orbit's rules as pure steps over one session's orbit: the tool's ops, dima's marks joining a turn, the turn's end.
// register.tsx owns every $ call: it reads the orbit from $.state, applies a step here, and saves the result.
import type {
    OrbitAsk,
    OrbitAssumption,
    RemoteMark,
    StashOrbit,
    StashPlan,
    StashTick,
} from '../types/stash.d.ts';
import { NO_FIELDS, RETIRED_TEXT, askFields } from './orbit-ask-fields.ts';
import { hiddenAtTake, isFixing, pastOpening } from './orbit-ask-kind.ts';
import { type OriginRead, askOrigin } from './orbit-ask-origin.ts';
import { ORBIT_TEXT_MAX, onOneLine, oneLine } from './util.ts';

export const ORBIT_TOOL = 'mcp__x-mod-stash__orbit';
export const PLAN_MAX = 7;
// a followed-up ask's mark, before its id so the text keeps the full width — a try, dima may swap the glyph (o6)
export const CHANGED_MARK = '🆕';
// at most this many assumptions a turn, and on the board at once (FRM-382 exit 2: under one a turn on average)
export const ASSUMED_MAX = 3;
// an ask's one link: an https url, an obsidian://open url, or an absolute or home path to a file, spaces allowed in the
// path (an iCloud vault lives under «Mobile Documents»; FRM-426 rider); only open, since new/overwrite writes his vault in one click
export const ASK_LINK =
    /^(?:https:\/\/\S+|obsidian:\/\/open\?\S+|(?:\/|~\/).+)$/;
// the label a non-https link draws: a path's file name, an obsidian url's note
export function linkLabel(target: string) {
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
export const ASSUMED_TURNS = 3;

const idsOf = (v: unknown) =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];

// the asks an op would close or ask anew
export const opAskIds = (input: Record<string, unknown>) =>
    input.op === 'follow'
        ? idsOf([input.id])
        : input.op === 'resolve'
          ? idsOf(input.ids)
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

// the record x-mod-guard reads as dima's word, one per ask his press marks, as it stands at the press: what its pick
// quotes, a command of any length (FRM-661), so one the body turns down is no word of his (his o9 tick, 25 Nov); a pick
// with none leaves what both quote. a path the text quotes stays, for x-mod-holds' pass: the guard stops no bare path
export const allAsksTicks = (
    asks: Pick<OrbitAsk, 'id' | 'pick' | 'text'>[],
    at: number,
): StashTick[] =>
    asks.map(({ id, pick, text }) => ({
        at,
        id,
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
    const marks: Record<string, RemoteMark & { pick?: string; text?: string }> =
        {};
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
        if ((marks[id]?.at ?? -1) > at) continue;
        marks[id] = {
            at,
            mark: HERDR_MARK[verdict],
            ...(verdict !== 'untick' &&
            typeof steer === 'string' &&
            steer.trim()
                ? { isSteerEdit: true, steer }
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
// `{id, text, kind?}`: the rows in the order written, an id's first row only; a row with no id or no text is skipped.
// its kind is the one herdr wrote (`grade` today), kept as written for the door to look up in the kinds table; a row
// with none is known by its words: an annotation by its `dima on "` head, a slash command by its slash. a reaction
// (FRM-582) carries no text: `{id, kind: "reaction", op, emoji, messageId, firstWords, at}`, its first words its text
export type JoinRow = {
    id: string;
    kind: string;
    line: string;
    reaction?: Reaction;
    text: string;
};
export type Reaction = {
    emoji: string;
    firstWords: string;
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
              emoji: row.emoji,
              firstWords:
                  typeof row.firstWords === 'string'
                      ? row.firstWords.replace(/\s+/g, ' ').trim().slice(0, 80)
                      : '',
              messageId: row.messageId,
              op: row.op,
          }
        : undefined;
// a kind herdr wrote that is no text still names a kind, kept as written, so it fails loud as unknown
const joinKindOf = (kind: unknown, text: string) =>
    typeof kind === 'string' && kind
        ? kind
        : kind !== undefined && kind !== null && kind !== ''
          ? JSON.stringify(kind)
          : text.startsWith('dima on "')
            ? 'annotation'
            : text.startsWith('/')
              ? 'slash'
              : 'typed';
export function joinRows(text: string) {
    const rows: JoinRow[] = [];
    for (const { line, row } of jsonRows(text)) {
        const { id, kind, text: said } = row;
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
        rows.push({ id, kind: joinKindOf(kind, said), line, text: said });
    }
    return rows;
}

// a marked ask no turn has taken yet
export const isFresh = (a: OrbitAsk) =>
    Boolean(a.mark) && !a.isLocked && !a.isResolved;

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

// an orbit kept before the 🐠 catch shelf left (dima, 2026-10-28) drops its pieces at the load
export const steeredOrbit = (kept: StashOrbit): StashOrbit => {
    const { caught: _, ...o } = kept as StashOrbit & { caught?: unknown };
    return {
        ...o,
        asks: o.asks.map(steered),
        ...(o.assumed ? { assumed: o.assumed.map(steered) } : {}),
    };
};

// a steer the turn carried has gone out: its field clears for the next one, so a second tick never resends it
const unsteer = <T extends { steer?: string }>(x: T): T => {
    const { steer: _, ...rest } = x;
    return rest as T;
};

// the asks a turn takes are locked to it until it ends; a remote mark's press time is spent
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
// followed, resolved or marked again since stays as it is, with no press time
export function marksGivenBack(o: StashOrbit, asks: OrbitAsk[]): StashOrbit {
    return {
        ...o,
        asks: o.asks.map((a) => {
            const was = asks.find((x) => x.id === a.id);
            return was &&
                !a.isResolved &&
                a.text === was.text &&
                Boolean(a.isChanged) === Boolean(was.isChanged) &&
                a.mark === (a.isLocked ? was.mark : undefined)
                ? {
                      ...a,
                      hidden: was.hidden,
                      isHerdrMark: was.isHerdrMark,
                      isLocked: undefined,
                      mark: was.mark,
                      markedAt: undefined,
                      steer: was.steer,
                  }
                : a;
        }),
    };
}

// the turn's answers leave, one with a closing word drawn dim one turn more; a marked ask it never resolved unlocks
// with its mark spent, so the tick reached the model once and a re-tick arrives fresh (PK-262); an unmarked assumption leaves at its third turn end, the turn it was made in counted;
// one sent back waits for his prompt. a turn that failed or was stopped (`isLanded` false) unlocks its marks unspent, so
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
                      ? {
                            ...unsteer(a),
                            isHerdrMark: undefined,
                            isLocked: false,
                            mark: undefined,
                        }
                      : { ...a, isLocked: undefined },
            ),
        assumed: (o.assumed ?? []).filter(
            (x) => x.isWrong || o.turns + 2 - x.at < ASSUMED_TURNS,
        ),
        turns: o.turns + 1,
    };
}

const markWord = (mark: OrbitAsk['mark']) =>
    mark === 'accepted' ? '🛎️ accepted' : '↩️ rejected';

// a line for each assumption dima sent back: the assumption and his steer; its head is the kinds table's
export const wrongLines = (wrong: OrbitAssumption[]) =>
    wrong.map(
        (x) =>
            `- ${x.id} wrong assumption: ${x.text}` +
            (x.steer ? ` · his steer: «${x.steer.trim()}»` : ''),
    );

// a line for each marked ask: the mark, the ask, its pick, both steers; its head is the kinds table's. crow finds his
// ticks by that head's fixed prefix «orbit: dima marked N asks.», so only the sentence after it is his to reword (herdr's
// settings, FRM-640)
export const tickLines = (asks: OrbitAsk[]) =>
    asks.map(
        (a) =>
            `- ${a.id} ${markWord(a.mark)}${a.isHerdrMark ? ' from herdr' : ''}: ${onOneLine(a.text)} (your pick: ${a.pick})` +
            (a.steer ? ` · his steer: «${a.steer.trim()}»` : '') +
            (a.hiddenNote ? ` · your note: «${a.hiddenNote}»` : ''),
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
                        `link «${link.slice(0, 40)}» is neither an https url, an obsidian://open url nor a file path (/… or ~/…)`,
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
        case 'assume': {
            const texts = (Array.isArray(input.texts) ? input.texts : [])
                .map(oneLine)
                .filter(Boolean);
            if (!texts.length)
                return { deny: 'orbit assume: texts needs one or more' };
            const tooLong = overCap('assume', texts);
            if (tooLong) return tooLong;
            const born = isTurn ? o.turns + 1 : o.turns;
            const kept = o.assumed ?? [];
            const already = kept.filter((x) => x.at === born).length;
            if (already + texts.length > ASSUMED_MAX)
                return {
                    deny: `orbit assume: at most ${ASSUMED_MAX} a turn, ${already} already; keep the ones that would cost a redo`,
                };
            let next = o.next;
            const added: OrbitAssumption[] = texts.map((text) => ({
                at: born,
                id: `a${next++}`,
                text,
            }));
            return {
                orbit: {
                    ...o,
                    assumed: [...kept, ...added].slice(-ASSUMED_MAX),
                    next,
                },
                result: `assumed ${added.map((x) => x.id).join(', ')}; dima sees them under orbit`,
            };
        }
        case 'resolve': {
            const ids = idsOf(input.ids);
            const unknown = ids.filter(
                (id) => !o.asks.some((a) => a.id === id),
            );
            const words =
                input.words && typeof input.words === 'object'
                    ? (input.words as Record<string, unknown>)
                    : {};
            for (const a of o.asks) {
                if (!ids.includes(a.id)) continue;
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
                                  // his steer answered the old question
                                  steer: undefined,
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
                deny: `orbit: op is add, assume, resolve, follow, plan or glide, got «${String(input.op)}»`,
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
                p.mark ? '🛎️ ticked their order' : '',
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

// herdr's band appends dima's presses (🐦‍🔥 🔥 ⏰ 💨) to `~/.claude/shelf/band-presses/band.jsonl` (dima's name, 21:36)
export const PRESS_DIR = 'band-presses';
const BAND_BUTTONS = ['afk', 'hot', 'override', 'waker', 'wind'] as const;
type BandPress = {
    at: number;
    button: (typeof BAND_BUTTONS)[number];
    on: boolean;
    sid?: string;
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
        const { at, button, on, sid } = (p ?? {}) as Record<string, unknown>;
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
            ...(typeof sid === 'string' ? { sid } : {}),
        });
    }
    return out.sort((a, b) => a.at - b.at);
}

// what an ask's steer box mounts with after a write, always read off the stored ask: typing keeps what it showed; any
// other change to the steer shows the new one, under a new key when the box already shows that text, since the surface
// keeps typed text under an unchanged value; a write made from a read older than his last typed save keeps his steer
export function mounted(
    was: OrbitAsk | undefined,
    a: OrbitAsk,
    isTyped: boolean,
): OrbitAsk {
    if (!was) return a;
    const { gen: _gen, rev: _rev, shown: _shown, steer, ...rest } = a;
    const box = (
        shown: string | undefined,
        gen: number | undefined,
        rev = was.rev,
    ) => ({
        ...(shown === undefined ? {} : { shown }),
        ...(gen ? { gen } : {}),
        ...(rev ? { rev } : {}),
    });
    const withSteer = (s: string | undefined) =>
        s === undefined ? {} : { steer: s };
    const drew = was.shown ?? was.steer ?? '';
    if (isTyped)
        return steer === was.steer
            ? { ...rest, ...withSteer(steer), ...box(was.shown, was.gen) }
            : {
                  ...rest,
                  ...withSteer(steer),
                  ...box(drew, was.gen, (was.rev ?? 0) + 1),
              };
    if ((a.rev ?? 0) !== (was.rev ?? 0) || steer === was.steer)
        return { ...rest, ...withSteer(was.steer), ...box(was.shown, was.gen) };
    const shown = steer ?? '';
    return {
        ...rest,
        ...withSteer(steer),
        ...box(shown, shown === drew ? (was.gen ?? 0) + 1 : was.gen),
    };
}
