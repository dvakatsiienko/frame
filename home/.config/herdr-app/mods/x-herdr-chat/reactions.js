// an agent's reactions on his messages (FRM-582 A): x-mod-stash keeps each thread's as `<REACTIONS_DIR>/<sid>.jsonl`,
// rewritten whole, one `{at, emoji, messageId}` a line, an unreact the line gone (its hooks/reactions.ts
// `myReactionsText`); the chat draws them and writes nothing there

export const REACTIONS_DIR = '.claude/shelf/reactions';

/** @typedef {{ at: number, emoji: string, messageId: string }} Reaction */

/**
 * the record's rows, as the stash's `myReactionsOf` reads them: a row missing a field, or a line that is no json, is dropped
 * @param {string | null} text
 * @returns {Reaction[]}
 */
export function reactionsOf(text) {
    return (text ?? '').split('\n').flatMap((line) => {
        try {
            const r = JSON.parse(line);
            return typeof r?.messageId === 'string' &&
                typeof r.emoji === 'string' &&
                typeof r.at === 'number'
                ? [{ at: r.at, emoji: r.emoji, messageId: r.messageId }]
                : [];
        } catch {
            return [];
        }
    });
}

/**
 * the emojis a bubble shows, oldest first and each once: a reaction names any transcript line of the message, so the
 * caller says which lines fold into this bubble
 * @param {readonly Reaction[]} reactions
 * @param {(messageId: string) => boolean} isOn
 */
export function emojisOn(reactions, isOn) {
    return [
        ...new Set(
            reactions
                .filter((r) => isOn(r.messageId))
                .sort((a, b) => a.at - b.at)
                .map((r) => r.emoji),
        ),
    ];
}
