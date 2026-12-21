// the read of the fleet's emoji store (FRM-753:W17, W18), the one json herdr's mods read too: a tweak there shows on the
// board and the band. emoji-names.ts keeps what it read and answers each name

import type { EngineInterface } from 'claude-code';

import { holdEmoji, isEmojiRead } from './emoji-names.ts';
import { homeDir } from './session-identity.ts';

/** the live store: frame's source, where this mod runs from @param {string} home */
export const emojiStore = (home: string) =>
    `${home}/frame/home/.claude/plugin-x/mods/emoji.json`;

/** reads the store, true once it did; one that fails to read keeps the last */
export async function loadEmoji($: EngineInterface) {
    const raw = await $.fs
        .read(emojiStore((await homeDir($)) ?? ''))
        .catch(() => undefined);
    let read: Record<string, string> | null = null;
    try {
        read = JSON.parse(raw ?? '');
    } catch {}
    holdEmoji(read, (line) => $.ui.log(line, { to: 'debug' }));
    return read !== null;
}

/** the store read before a hook sends its first text: a blank drawn heals at the next draw, one sent never does */
export async function needEmoji($: EngineInterface) {
    if (!isEmojiRead()) await loadEmoji($).catch(() => undefined);
}
