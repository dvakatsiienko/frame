// «AFK ends at the first letter» (FRM-755): what in a herdr chat box counts as his typing, and when it writes the one
// press that asks the stash to end AFK. the stash judges the press by its own grace rule, so herdr does no grace math

import { insertOf } from './paste.js';

/** @typedef {import('./chat-types.js').Context} Context */

export const AFK_ENDS = 'stash.afk.ends';

/**
 * whether a change is a paste of `text`: it stands whole in the box, and what lies before and after it was there before.
 * the letters that changed are often another stretch: «wow » before «world» reads as «ow w» added
 * @param {string} was @param {string} now @param {string} text
 */
function isPasteOf(was, now, text) {
    for (let at = now.indexOf(text); at >= 0; at = now.indexOf(text, at + 1)) {
        const rest = now.slice(at + text.length);
        if (
            at + rest.length <= was.length &&
            was.startsWith(now.slice(0, at)) &&
            was.endsWith(rest)
        )
            return true;
    }
    return false;
}

/**
 * whether a change to the box is his typing: text he added with no ⌘, ⌃ or ⌥ held, or a paste (Wispr dictation lands
 * as one, FRM-755:W4); a deletion, an undo under ⌘ or a restored draft is not
 * @param {string} was the box before the change @param {string} now the box after it
 * @param {{ isChord: boolean, clipboard?: string }} keys a modifier held at the change, and the clipboard's text
 */
export function isTyping(was, now, { isChord, clipboard }) {
    if (!insertOf(was, now).text) return false;
    // a box breaks its lines with \n alone
    const pasted = clipboard?.replace(/\r\n?/g, '\n');
    return !isChord || Boolean(pasted && isPasteOf(was, now, pasted));
}

/** one chat box's typing told as it happens @param {(cx: Context) => void} typed */
export function createTypingWatch(typed) {
    /** ⌘, ⌃ or ⌥ held now: a change made under one is a command, never his typing */
    let isChord = false;
    return {
        /** @param {string} was @param {string} now @param {Context} cx */
        changed(was, now, cx) {
            const clipboard = cx.read_from_clipboard();
            if (isTyping(was, now, { clipboard, isChord })) typed(cx);
        },
        /** a ⌘ let go while another app or box held the keyboard was never told here */
        focused() {
            isChord = false;
        },
        /** @param {{ platform: boolean, control: boolean, alt: boolean }} held */
        modifiers({ alt, control, platform }) {
            isChord = platform || control || alt;
        },
    };
}

// a letter this long after his last one, 💨 still on, is him coming back: the one before fell inside his grace. counted
// from his last letter, so typing on through the grace never asks twice; the stash's slowest poll is as long
const PAUSE_MS = 30 * 1000;

/**
 * whether a typed letter writes the afk-typed press: only at «at the first letter», only while 💨 is on, and only his
 * first letter in the period or after a pause
 * @param {unknown} ends his «AFK ends» row @param {{ on: boolean, at: number | null } | null | undefined} afk the fleet state's 💨
 * @param {number | null} lastLetterAt @param {number} now
 */
export const needsAfkTypedPress = (ends, afk, lastLetterAt, now) =>
    ends === 'letter' &&
    Boolean(afk?.on) &&
    typeof afk?.at === 'number' &&
    ((lastLetterAt ?? 0) < afk.at || now - (lastLetterAt ?? 0) >= PAUSE_MS);
