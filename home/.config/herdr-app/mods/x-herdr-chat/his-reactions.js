// his reactions on a thread's bubbles (FRM-582 B): on an agent's message one reaction row in the thread's join file,
// in the shape x-mod-stash reads (its tests/fixtures/reaction-join-row.ts), the last row of an emoji deciding; on his
// own message, kept in the chat's own data folder, never reaching a thread

/** the press on a bubble's react icon, told the list as a picture square's press is */
export const REACT_PRESS = 'react:icon';

/** his pinned seven, first in the picker, in his order */
export const REACT_SEVEN = ['🚄', '👍', '👎', '✅', '👀', '🤔', '🎉'];

/** @typedef {{ id: string, op: 'add' | 'remove', emoji: string, messageId: string, firstWords: string, at: number, isLatest?: boolean }} ReactionRow */

/**
 * one reaction row, keys as the stash's golden row has them
 * @param {Omit<ReactionRow, 'id'>} it @param {string} id
 */
export const reactionRow = (it, id) => ({
    at: it.at,
    emoji: it.emoji,
    firstWords: it.firstWords,
    id,
    // the bubble was the thread's newest reply at his press: a yes on an older one asks back (FRM-729 wisp, 8 Dec)
    ...(it.isLatest === undefined ? {} : { isLatest: it.isLatest }),
    kind: 'reaction',
    messageId: it.messageId,
    op: it.op,
});

/**
 * the reaction rows of a join file's text, in order; any other row or a line that is no json is left out
 * @param {string | null} text
 * @returns {ReactionRow[]}
 */
export function reactionRowsOf(text) {
    return (text ?? '').split('\n').flatMap((line) => {
        try {
            const r = JSON.parse(line);
            return r?.kind === 'reaction' &&
                typeof r.id === 'string' &&
                (r.op === 'add' || r.op === 'remove') &&
                typeof r.emoji === 'string' &&
                typeof r.messageId === 'string'
                ? [
                      {
                          at: typeof r.at === 'number' ? r.at : 0,
                          emoji: r.emoji,
                          firstWords:
                              typeof r.firstWords === 'string'
                                  ? r.firstWords
                                  : '',
                          id: r.id,
                          messageId: r.messageId,
                          op: r.op,
                      },
                  ]
                : [];
        } catch {
            return [];
        }
    });
}

/** an emoji as x-mod-stash keys it (its reactions.ts `emojiKey`): its skin tone and variation mark left out @param {string} emoji */
const emojiKey = (emoji) => emoji.replace(/\uFE0F|[\u{1F3FB}-\u{1F3FF}]/gu, '');

/**
 * each emoji's last row on a message, a toned one under its plain emoji
 * @param {readonly ReactionRow[]} rows @param {string} messageId
 */
function lastOf(rows, messageId) {
    /** @type {Map<string, ReactionRow>} */
    const last = new Map();
    for (const r of rows)
        if (r.messageId === messageId) last.set(emojiKey(r.emoji), r);
    return last;
}

/**
 * the join ids a turn has: the ones a running turn is taking, and the ones a finished turn joined
 * @param {{ taken?: readonly string[], joined?: readonly string[] } | null | undefined} joins the thread's state
 */
export const takenIds = (joins) => [
    ...(joins?.taken ?? []),
    ...(joins?.joined ?? []),
];

/**
 * his emojis on an agent's message, in the order he first gave them
 * @param {readonly ReactionRow[]} rows @param {string} messageId
 */
export const hisOn = (rows, messageId) =>
    [...lastOf(rows, messageId).values()]
        .filter((r) => r.op === 'add')
        .map((r) => r.emoji);

/**
 * what his pick of an emoji on an agent's message writes: an add, a remove of one no turn took yet, or nothing once a
 * turn joined it (his 26 Nov: «un-removable once reached you»)
 * @param {readonly ReactionRow[]} rows
 * @param {readonly string[]} joined the join ids a turn took
 * @param {string} messageId @param {string} emoji
 * @returns {'add' | 'remove' | null}
 */
export function pickOp(rows, joined, messageId, emoji) {
    const last = lastOf(rows, messageId).get(emojiKey(emoji));
    if (!last || last.op === 'remove') return 'add';
    return joined.includes(last.id) ? null : 'remove';
}

/** @typedef {{ messageId: string, emoji: string }} OwnReaction */

/**
 * his reactions on his own messages, read from the chat's data file; anything else reads as none
 * @param {string | null} text
 * @returns {OwnReaction[]}
 */
export function ownReactionsOf(text) {
    try {
        const list = JSON.parse(text ?? '[]');
        return Array.isArray(list)
            ? list.filter(
                  (r) =>
                      typeof r?.messageId === 'string' &&
                      typeof r.emoji === 'string',
              )
            : [];
    } catch {
        return [];
    }
}

/**
 * his pick on his own message: on when it was off, off when it was on
 * @param {readonly OwnReaction[]} own @param {string} messageId @param {string} emoji
 */
export function toggleOwn(own, messageId, emoji) {
    const isOn = own.some(
        (r) => r.messageId === messageId && r.emoji === emoji,
    );
    return isOn
        ? own.filter((r) => !(r.messageId === messageId && r.emoji === emoji))
        : [...own, { emoji, messageId }];
}

/**
 * the picker's first row: his seven, then the ones he picks most
 * @param {Record<string, number>} uses how often he picked each
 */
export const frequentOf = (uses) => [
    ...REACT_SEVEN,
    ...Object.entries(uses)
        .filter(([e]) => !REACT_SEVEN.includes(e))
        .sort((a, b) => b[1] - a[1])
        .map(([e]) => e),
];
