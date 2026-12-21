// the read of the fleet's emoji store (FRM-753:W17, W18): one json both mod families read, so a tweak there shows
// everywhere; emoji-names.js keeps what it read and answers each name

import { readFile } from 'fs/promises';
import { home } from 'herdr';

import { holdEmoji, isEmojiRead } from './emoji-names.js';

/** the live store: frame's source, where the cc mods run from too; a test passes its own fixture */
export const emojiStore = () =>
    `${home()}/frame/home/.claude/plugin-x/mods/emoji.json`;

/** reads the store, the live one unless a path is given; one that fails to read keeps the last @param {string} [path] */
export async function loadEmoji(path = emojiStore()) {
    try {
        holdEmoji(JSON.parse(await readFile(path, 'utf8')));
    } catch (/** @type {any} */ e) {
        console.log(`emoji: the store did not read: ${e?.message ?? e}`);
        holdEmoji(null);
    }
}

/** the store read before a line is sent: a blank drawn heals at the next draw, one sent never does */
export async function needEmoji() {
    if (!isEmojiRead()) await loadEmoji();
}
