// dima's emoji reactions on herdr's bubbles (FRM-582), pure: the kind each emoji weighs, and the lines a take of his
// reaction rows joins into a turn. herdr writes them as join rows (`kind: "reaction"`); the store side is joins.ts
import type { HisMessage } from './his-messages.ts';
import { type JoinRow, type Reaction, onlyQuoted } from './orbit.ts';

// the pinned seven, in the picker's order, each kind fixed here: a word he gives an emoji in herdr's settings never
// changes what it allows (FRM-582, 25 Nov); any other emoji is mood with no meaning. `word` is herdr's draft for the
// emoji, his until he saves his own (x-herdr-chat settings-model.js `REACT_WORDS`)
export const reactionKinds = [
    { emoji: '🚄', kind: 'yes', word: 'go' },
    { emoji: '👍', kind: 'yes', word: 'good, go on' },
    { emoji: '👎', kind: 'replay', word: 'no, ask me why' },
    { emoji: '✅', kind: 'yes', word: 'agreed, nothing to answer' },
    { emoji: '👀', kind: 'mood', word: 'seen and moving' },
    { emoji: '🤔', kind: 'mood', word: 'unsure' },
    { emoji: '🎉', kind: 'mood', word: 'good news' },
] as const satisfies readonly {
    emoji: string;
    kind: ReactionKind;
    word: string;
}[];

// strongest first: a line names a message's yes before its replay before its mood
const KIND_ORDER = ['yes', 'replay', 'mood'] as const;
// the limit rides the line itself, never only the tool's text (W94)
const KIND_WORDS = {
    mood: 'mood',
    replay: 'replay: ask him why if he gave none',
    yes: 'yes: that proposal only; a push, delete, merge, post or payment still needs its orbit ask',
} as const satisfies Record<ReactionKind, string>;

// his yes on an agent's message that asks one command (FRM-742): the command, or nothing when the message quotes several,
// a fence or none; the words come from the transcript entry the row names, never from the row's first words
export const grantOf = (messageText: string) => onlyQuoted(messageText);

// the messages whose fresh yes may tick (FRM-742), by message id with the press time herdr wrote: a yes added in this take,
// on the newest bubble, with no 👎 beside it on that message; never one a landed turn delivered
export function yesPresses(rows: readonly JoinRow[], book: ReactionBook) {
    const last = new Map<string, Reaction>();
    for (const { reaction } of rows)
        if (reaction && !book.delivered.includes(reactionKey(reaction)))
            last.set(reactionKey(reaction), reaction);
    const adds = [...last.values()].filter(
        (r) => r.op === 'add' && !book.on.includes(reactionKey(r)),
    );
    const replayed = new Set(
        adds
            .filter((r) => kindOf(r.emoji) === 'replay')
            .map((r) => r.messageId),
    );
    const presses = new Map<string, { at: number; firstWords: string }>();
    for (const r of adds) {
        if (
            kindOf(r.emoji) !== 'yes' ||
            r.isOlder ||
            r.at === undefined ||
            replayed.has(r.messageId)
        )
            continue;
        const kept = presses.get(r.messageId);
        if (!kept || r.at > kept.at)
            presses.set(r.messageId, { at: r.at, firstWords: r.firstWords });
    }
    return presses;
}

// the messages whose yes this take withdraws, delivered or not: his newest row on a yes is a removal, or a 👎 is added; the
// tick goes
export function yesWithdrawn(rows: readonly JoinRow[]) {
    const last = new Map<string, Reaction>();
    for (const { reaction } of rows)
        if (reaction) last.set(reactionKey(reaction), reaction);
    return [...last.values()]
        .filter((r) =>
            r.op === 'remove'
                ? kindOf(r.emoji) === 'yes'
                : kindOf(r.emoji) === 'replay',
        )
        .map((r) => r.messageId);
}

export const OLDER_YES =
    'on an older message, not your latest: ask him before acting';

// text from another app's file, on one line and capped, so it never reads as a head of its own in a turn
export const flat = (text: string, max: number) =>
    text.replace(/\s+/g, ' ').trim().slice(0, max);

// one key per emoji, so a toggle-off matches its add: no variation selector, no skin tone
export const emojiKey = (emoji: string) =>
    emoji.replace(/️|[\u{1F3FB}-\u{1F3FF}]/gu, '');
export const kindOf = (emoji: string): ReactionKind =>
    reactionKinds.find((r) => r.emoji === emojiKey(emoji))?.kind ?? 'mood';
const reactionKey = (r: Pick<Reaction, 'emoji' | 'messageId'>) =>
    `${r.messageId} ${emojiKey(r.emoji)}`;

// one take of fresh join rows, in the order herdr wrote them, folded for the door: every other row as it came, each
// message's reactions one row of `kind: "reaction"` whose text is its whole line. a reaction written before a typed row
// in the take says so. a key a landed turn delivered stays delivered: its later rows are dropped (his 26 Nov steer:
// «un-removable once reached you»); an add and its removal in one take cancel; a removal of an add a turn read but never
// landed (`seen`), or one this turn already joined (`on`), is said as taken back, never silence; an add this turn already
// joined joins no second time
export function reactionTake(
    rows: readonly JoinRow[],
    book: ReactionBook,
    words: Record<string, unknown>,
    grants: ReadonlyMap<string, string> = new Map(),
) {
    const last = new Map<string, { at: number; row: Reaction }>();
    let typed = -1;
    rows.forEach((row, at) => {
        if (!row.reaction) typed = at;
        else if (!book.delivered.includes(reactionKey(row.reaction)))
            last.set(reactionKey(row.reaction), { at, row: row.reaction });
    });
    const groups = new Map<string, { at: number; row: Reaction }[]>();
    const tookBack: Reaction[] = [];
    const on: string[] = [];
    const off: string[] = [];
    for (const [key, hit] of last) {
        const isRead = book.seen.includes(key) || book.on.includes(key);
        if (hit.row.op === 'add') {
            if (book.on.includes(key)) continue;
            on.push(key);
            groups.set(hit.row.messageId, [
                ...(groups.get(hit.row.messageId) ?? []),
                hit,
            ]);
            continue;
        }
        off.push(key);
        if (isRead) tookBack.push(hit.row);
    }
    const lines = [...groups].map(([messageId, hits]) => {
        const firstWords =
            hits.find((h) => h.row.firstWords)?.row.firstWords ?? '';
        const isBefore = hits.some((h) => h.at < typed);
        // a yes on a bubble that was not the newest reply at his press is no go: the proposal there may be gone
        const isOlderYes = hits.some(
            (h) => h.row.isOlder && kindOf(h.row.emoji) === 'yes',
        );
        const command = grants.get(messageId);
        return `🫟 dima reacted ${itemsOf(
            hits.map((h) => h.row.emoji),
            words,
        )} to: «${firstWords}»${isOlderYes ? ` · ${OLDER_YES}` : ''}${command ? ` · his yes ticks \`${command}\` once, for 2 h: no orbit ask for that one` : ''}${isBefore ? ' · reacted before your message' : ''}`;
    });
    for (const r of tookBack)
        lines.push(`🫟 dima took back ${r.emoji} on: «${r.firstWords}»`);
    const folded = lines.map((text, i) => ({
        id: `reaction:${i}`,
        kind: 'reaction',
        line: '',
        text,
    }));
    return { off, on, rows: [...rows.filter((r) => !r.reaction), ...folded] };
}

// a message's emoji, strongest kind first; a 👍 beside a 👎 counts for neither and asks him (his tick, 26 Nov)
function itemsOf(emoji: string[], words: Record<string, unknown>) {
    const keys = emoji.map(emojiKey);
    const isSplit = keys.includes('👍') && keys.includes('👎');
    const rank = (e: string) => KIND_ORDER.indexOf(kindOf(e));
    const items = emoji
        .filter((e) => !isSplit || !['👍', '👎'].includes(emojiKey(e)))
        .sort((a, b) => rank(a) - rank(b))
        .map((e) => {
            const word = wordOf(words, e);
            return `${e}${word ? ` «${word}»` : ''} (${KIND_WORDS[kindOf(e)]})`;
        });
    return [
        ...(isSplit ? ['both 👍 and 👎: neither counts, ask him'] : []),
        ...items,
    ].join(', ');
}

// his word for an emoji: herdr's settings row (`react.<emoji>.label`), herdr's draft while the row is empty; an emoji
// outside the seven has none
function wordOf(rows: Record<string, unknown>, emoji: string) {
    const key = emojiKey(emoji);
    const said = rows[`react.${key}.label`];
    const own = typeof said === 'string' ? flat(said, 24) : '';
    return own || (reactionKinds.find((r) => r.emoji === key)?.word ?? '');
}

// the pinned seven as the `react` tool names them: each emoji, his word, and its kind, which no word of his changes
export const reactionLegend = (rows: Record<string, unknown>) =>
    reactionKinds
        .map((r) => `${r.emoji} ${wordOf(rows, r.emoji)} · ${r.kind}`)
        .join(', ');

// an agent's own reactions, `react` and `unreact` (FRM-582): the pinned seven only, on his messages only, one a message
// (a second is a swap), his latest unless the call names a `messageId` or the first words of one
const opening = (text: string) => text.trim().replace(/\s+/g, ' ').slice(0, 40);
export function reactCall(
    mine: readonly MyReaction[],
    his: readonly HisMessage[],
    input: Record<string, unknown>,
    isOff: boolean,
    at: number,
): { deny: string } | { mine: MyReaction[]; target: HisMessage } {
    const tool = isOff ? 'unreact' : 'react';
    const emoji = typeof input.emoji === 'string' ? emojiKey(input.emoji) : '';
    if (!reactionKinds.some((r) => r.emoji === emoji))
        return {
            deny: `${tool} takes the pinned seven: ${reactionKinds.map((r) => r.emoji).join(' ')}`,
        };
    const target = targetOf(his, input);
    if ('deny' in target) return target;
    const own = mine.filter((r) => r.messageId === target.id);
    if (isOff) {
        if (!own.some((r) => r.emoji === emoji))
            return {
                deny: `unreact: you have no ${emoji} on «${opening(target.text)}»`,
            };
        return {
            mine: mine.filter(
                (r) => !(r.messageId === target.id && r.emoji === emoji),
            ),
            target,
        };
    }
    return {
        mine: [
            ...mine.filter((r) => r.messageId !== target.id),
            { at, emoji, messageId: target.id },
        ],
        target,
    };
}
function targetOf(
    his: readonly HisMessage[],
    input: Record<string, unknown>,
): HisMessage | { deny: string } {
    if (typeof input.messageId === 'string' && input.messageId) {
        const m = his.find((h) => h.id === input.messageId);
        return m ?? { deny: 'react takes his messages only' };
    }
    if (typeof input.firstWords === 'string' && input.firstWords.trim()) {
        const words = opening(input.firstWords);
        const hits = his.filter((h) => opening(h.text).startsWith(words));
        const [hit] = hits;
        if (hit && hits.length === 1) return hit;
        return {
            deny: hits.length
                ? `«${words}» opens ${hits.length} of his messages: name one by messageId: ${hits.map((h) => `${h.id} «${opening(h.text)}»`).join(', ')}`
                : `no message of his opens «${words}»`,
        };
    }
    return his.at(-1) ?? { deny: 'no message of his to react to yet' };
}
// one message's reactions now: his from herdr's join rows (the last op of each emoji wins), the caller's from its record
export function reactionsOn(
    rows: readonly JoinRow[],
    mine: readonly MyReaction[],
    messageId: string,
) {
    const his = new Map<string, boolean>();
    for (const r of rows)
        if (r.reaction?.messageId === messageId)
            his.set(emojiKey(r.reaction.emoji), r.reaction.op === 'add');
    const list = (xs: string[]) => (xs.length ? xs.join(' ') : 'none');
    return `his ${list([...his].filter(([, on]) => on).map(([e]) => e))}; yours ${list(mine.filter((r) => r.messageId === messageId).map((r) => r.emoji))}`;
}
// the record's rows as stored: one per reaction, `{messageId, emoji, at}`; a row missing a field is dropped
export const myReactionsOf = (text: string): MyReaction[] =>
    text.split('\n').flatMap((line) => {
        try {
            const r = JSON.parse(line) as Partial<MyReaction>;
            return typeof r.messageId === 'string' &&
                typeof r.emoji === 'string' &&
                typeof r.at === 'number'
                ? [{ at: r.at, emoji: r.emoji, messageId: r.messageId }]
                : [];
        } catch {
            return [];
        }
    });
export const myReactionsText = (mine: readonly MyReaction[]) =>
    mine.map((r) => `${JSON.stringify(r)}\n`).join('');

// the book `join-reactions:<sid>` keeps: what landed turns delivered, what a failed turn's model may have read, and the
// running turn's own take, settled at its end; anything else stored reads as empty
export const bookOf = (v: unknown): ReactionBook => {
    const o = (typeof v === 'object' && v ? v : {}) as Record<string, unknown>;
    const keys = (x: unknown) =>
        Array.isArray(x)
            ? x.filter((k): k is string => typeof k === 'string')
            : [];
    return {
        delivered: keys(o.delivered),
        off: keys(o.off),
        on: keys(o.on),
        seen: keys(o.seen),
    };
};
// a take joins the running turn's own: a prompt and a tool step may both take in one turn
export const tookInto = (
    book: ReactionBook,
    take: { off: readonly string[]; on: readonly string[] },
): ReactionBook => ({
    ...book,
    off: [...new Set([...book.off, ...take.off])].filter(
        (k) => !take.on.includes(k),
    ),
    on: [...new Set([...book.on, ...take.on])].filter(
        (k) => !take.off.includes(k),
    ),
});

// a turn's take moves the book at its end: a landed turn delivers what it joined and forgets what it took back; one
// that failed or was stopped leaves its joined keys `seen`, since its model may have read them
export function settleReactions(
    book: ReactionBook,
    isLanded: boolean,
): ReactionBook {
    const touched = [...book.on, ...book.off];
    if (!isLanded)
        return {
            delivered: book.delivered,
            off: [],
            on: [],
            seen: [...new Set([...book.seen, ...book.on])],
        };
    return {
        delivered: [...new Set([...book.delivered, ...book.on])],
        off: [],
        on: [],
        seen: book.seen.filter((k) => !touched.includes(k)),
    };
}

/* Types */

export type ReactionKind = (typeof KIND_ORDER)[number];
export type MyReaction = { at: number; emoji: string; messageId: string };
export type ReactionBook = {
    delivered: string[];
    off: string[];
    on: string[];
    seen: string[];
};
