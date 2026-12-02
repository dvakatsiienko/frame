// an ask's kind (FRM-645): a look is ready and needs only dima's eyes, a test needs his hands; a pure rule

import type { AskKind, KindEmoji, OrbitAsk } from '../types/stash.d.ts';
import { onOneLine, oneLine } from './util.ts';

const KINDS = ['look', 'test'] as const satisfies readonly AskKind[];
// herdr reads the kind off the text (x-herdr-orbit `cardKind`: the colon form past a 👀 or 🧪), so the text a typed ask is
// stored with opens «look: » or «test: » with no emoji, and the two boards never disagree
// its lead is read past the emoji that opens a title, which stays with the words («🔊 test: F4» → «test: 🔊 F4»)
const LEAD =
    /^((?:[0-9#*]\uFE0F?\u20E3|\p{Extended_Pictographic}|\uFE0F|\u200D|\s)*)(look|test):\s*/iu;
const EMOJI = /^(?:(?:👀|🧪)\s*)+/u;

// what stands before a title's first word: emoji, a keycap, punctuation, each [tag]
const OPENING = /^(?:[0-9#*]\uFE0F?\u20E3|\[[^\]]*\]|[^\p{L}\p{N}[])*/u;
export const pastOpening = (text: string) =>
    text
        .replace(OPENING, '')
        .replace(/^(?:look|test):/iu, '')
        .replace(OPENING, '');

export const KIND_EMOJI: Readonly<KindEmoji> = { look: '👀', test: '🧪' };

// the board's order: look asks, then test asks, then the rest, each in the order they came
export function pinned<T extends { kind?: AskKind }>(asks: readonly T[]) {
    const rank = (a: T) => (a.kind ? KINDS.indexOf(a.kind) : KINDS.length);
    return asks.toSorted((a, b) => rank(a) - rank(b));
}

// a look or test ask his heard 🔁 or its poster's «fixing …» follow hid: no surface of his shows it until the poster's next
// follow, never a timer (FRM-645:W13, W52); the orbit itself keeps it, its id with it
export const isShown = (a: Pick<OrbitAsk, 'hidden'>) => !a.hidden;
export const isFixing = (kind: AskKind | undefined, why: string) =>
    kind !== undefined && /^fixing\b/iu.test(why);
// the turn that takes his 🔁 hides it; till then the mark and its steer stay on his board, his to change
export const hiddenAtTake = ({ hidden, kind, mark }: OrbitAsk) =>
    hidden ?? (kind && mark === 'rejected' ? {} : undefined);
// hidden this long with no follow, its coordinator hears it once
const STRANDED_MS = 60 * 60_000;
export const isStranded = (a: OrbitAsk, now: number) =>
    !a.isResolved &&
    !a.hidden?.isTold &&
    now - (a.hidden?.at ?? now) >= STRANDED_MS;
export const strandedLine = (
    a: OrbitAsk,
    poster: string,
    ticket: string | undefined,
) =>
    `[escalate] a ${a.kind} ask stands hidden 60 min with no follow: ${a.id} «${onOneLine(a.text)}» (${a.text.match(/\b(?:FRM|BYT)-\d+\b/u)?.[0] ?? a.from?.ticket ?? ticket ?? 'no ticket'}) from ${poster}; ask whether it is ready, its follow shows it to dima`;

// what leads an ask's line: its kind's emoji, or the mark of one answered this turn, never 👀 on a typed ask (FRM-645)
export const askLead = (
    a: { isResolved?: boolean; kind?: AskKind },
    emoji: KindEmoji = KIND_EMOJI,
) => {
    if (a.kind) return a.isResolved ? '✅ ' : `${emoji[a.kind]} `;
    return a.isResolved ? '👀 ' : '';
};

// the words as drawn: the emoji says the kind, so the text's own lead is left out while it shows
export const askWords = (a: {
    isResolved?: boolean;
    kind?: AskKind;
    text: string;
}) => (a.kind && !a.isResolved ? a.text.slice(`${a.kind}: `.length) : a.text);

// the kind a text and its argument give, and the text as stored; `kept` is the kind a followed ask already has
export function askKind(
    text: string,
    given: unknown,
    kept?: AskKind,
    field: 'text' | 'title' = 'text',
): { kind?: AskKind; text: string } | { deny: string } {
    const word =
        typeof given === 'string'
            ? oneLine(given)
            : (JSON.stringify(given ?? '') ?? '').replace(/^""$/u, '');
    const asked = KINDS.find((k) => k === word);
    if (word && !asked)
        return {
            deny: `kind «${word.slice(0, 40)}» is neither look nor test`,
        };
    const lead = text.match(LEAD);
    const led = lead?.[2]?.toLowerCase() as AskKind | undefined;
    if (asked && led && asked !== led)
        return {
            deny: `its ${field} opens «${led}:» while its kind is ${asked}`,
        };
    const kind = asked ?? led ?? kept;
    if (!kind) return { text };
    const past = text.slice(lead?.[0].length ?? 0);
    const words = `${lead?.[1] ?? ''}${past}`.replace(EMOJI, '').trim();
    return words
        ? { kind, text: `${kind}: ${words}` }
        : { deny: `its ${field} says nothing past «${kind}:»` };
}
