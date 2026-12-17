// «AFK ends at the first letter» (FRM-755): what in a herdr chat box counts as his typing, and when it writes the one
// press that asks the stash to end AFK. the stash judges the press by its own grace rule, so herdr does no grace math

import { insertOf } from './paste.js';

export const AFK_ENDS = 'stash.afk.ends';

/**
 * whether a change to the box is his typing: text he added with no ⌘, ⌃ or ⌥ held, or a paste (Wispr dictation lands
 * as one, FRM-755:W4); a deletion, an undo under ⌘ or a restored draft is not
 * @param {string} was the box before the change @param {string} now the box after it
 * @param {{ isChord: boolean, clipboard?: string }} keys a modifier held at the change, and the clipboard's text
 */
export function isTyping(was, now, { isChord, clipboard }) {
    const added = insertOf(was, now).text;
    if (!added) return false;
    return !isChord || Boolean(clipboard && added === clipboard);
}

/**
 * whether a typed letter writes the afk-typed press: only at «at the first letter», only while 💨 is on, and once a
 * period: the box's own last press is older than the period's start, so a restart never doubles one
 * @param {unknown} ends his «AFK ends» row @param {{ on: boolean, at: number | null } | null | undefined} afk the fleet state's 💨
 * @param {number | null} lastPressAt
 */
export const needsAfkTypedPress = (ends, afk, lastPressAt) =>
    ends === 'letter' &&
    Boolean(afk?.on) &&
    typeof afk?.at === 'number' &&
    (lastPressAt ?? 0) < afk.at;
