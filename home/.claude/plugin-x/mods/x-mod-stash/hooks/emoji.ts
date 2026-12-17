// the fleet's emoji store (FRM-753:W17, W18), the one json herdr's mods read too: a tweak there shows on the board and
// the band. a name the store lacks, or a store that never read, draws «?»; a name the read store lacks logs once to
// the debug log

import type { EngineInterface } from 'claude-code';

import { homeDir } from './session-identity.ts';

/** the live store: frame's source, where this mod runs from @param {string} home */
export const emojiStore = (home: string) =>
    `${home}/frame/home/.claude/plugin-x/mods/emoji.json`;

let store: Readonly<Record<string, string>> | null = null;
// a store that never read draws «?» for every name and logs none of them
let isRead = false;
const logged = new Set<string>();

/** reads the store, the live one unless a path is given; one that fails to read keeps the last */
export async function loadEmoji($: EngineInterface, path?: string) {
    const raw = await $.fs
        .read(path ?? emojiStore((await homeDir($)) ?? ''))
        .catch(() => undefined);
    try {
        store = JSON.parse(raw ?? '');
    } catch {
        store ??= {};
        return;
    }
    isRead = true;
}

/** the emoji the store holds for a name; nothing before the first read */
export function emoji($: EngineInterface, name: string) {
    if (!store) return '';
    const found = store[name];
    if (typeof found === 'string') return found;
    if (isRead && !logged.has(name)) {
        logged.add(name);
        $.ui.log(`emoji: «${name}» is not in the store`, { to: 'debug' });
    }
    return '?';
}

/** a fleet member's badge, `badge-<name>` in the store (FRM-753 exit 8); nothing before the first read, «?» for a
 * name the read store lacks */
export function badge(name: string) {
    if (!store) return '';
    const found = store[`badge-${name.replaceAll(' ', '-')}`];
    return typeof found === 'string' ? found : isRead ? '?' : '';
}

export function resetEmoji() {
    store = null;
    isRead = false;
    logged.clear();
}
