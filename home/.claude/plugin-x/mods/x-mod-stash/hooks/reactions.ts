// dima's emoji reactions on herdr's bubbles (FRM-582), pure: the kind each emoji weighs, and the lines a take of his
// reaction rows joins into a turn. herdr writes them as join rows (`kind: "reaction"`); the store side is joins.ts
import type { JoinRow, Reaction } from './orbit.ts';

// the pinned seven, in the picker's order, each kind fixed here: a word he gives an emoji in herdr's settings never
// changes what it allows (FRM-582, 25 Nov); any other emoji is mood with no meaning
export const reactionKinds = [
    { emoji: '🚄', kind: 'yes' },
    { emoji: '👍', kind: 'yes' },
    { emoji: '👎', kind: 'replay' },
    { emoji: '✅', kind: 'yes' },
    { emoji: '👀', kind: 'mood' },
    { emoji: '🤔', kind: 'mood' },
    { emoji: '🎉', kind: 'mood' },
] as const satisfies readonly { emoji: string; kind: ReactionKind }[];

// strongest first: a line names a message's yes before its replay before its mood
const KIND_ORDER = ['yes', 'replay', 'mood'] as const;
// the limit rides the line itself, never only the tool's text (W94)
const KIND_WORDS = {
    mood: 'mood',
    replay: 'replay: ask him why if he gave none',
    yes: 'yes: that proposal only; a push, delete, merge, post or payment still needs its orbit ask',
} as const satisfies Record<ReactionKind, string>;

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
// landed (`seen`) is said as taken back, never silence
export function reactionTake(rows: readonly JoinRow[], book: ReactionBook) {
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
        if (hit.row.op === 'add') {
            on.push(key);
            groups.set(hit.row.messageId, [
                ...(groups.get(hit.row.messageId) ?? []),
                hit,
            ]);
            continue;
        }
        off.push(key);
        if (book.seen.includes(key)) tookBack.push(hit.row);
    }
    const lines = [...groups.values()].map((hits) => {
        const firstWords =
            hits.find((h) => h.row.firstWords)?.row.firstWords ?? '';
        const isBefore = hits.some((h) => h.at < typed);
        return `🫟 dima reacted ${itemsOf(hits.map((h) => h.row.emoji))} to: «${firstWords}»${isBefore ? ' · reacted before your message' : ''}`;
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
function itemsOf(emoji: string[]) {
    const keys = emoji.map(emojiKey);
    const isSplit = keys.includes('👍') && keys.includes('👎');
    const rank = (e: string) => KIND_ORDER.indexOf(kindOf(e));
    const items = emoji
        .filter((e) => !isSplit || !['👍', '👎'].includes(emojiKey(e)))
        .sort((a, b) => rank(a) - rank(b))
        .map((e) => `${e} (${KIND_WORDS[kindOf(e)]})`);
    return [
        ...(isSplit ? ['both 👍 and 👎: neither counts, ask him'] : []),
        ...items,
    ].join(', ');
}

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
    off: [...new Set([...book.off, ...take.off])],
    on: [...new Set([...book.on, ...take.on])],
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
export type ReactionBook = {
    delivered: string[];
    off: string[];
    on: string[];
    seen: string[];
};
