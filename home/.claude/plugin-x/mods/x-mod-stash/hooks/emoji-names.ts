// the fleet's emoji by name, as the store read last (emoji.ts reads it): no `$`, so the pure rules ask it too (FRM-759). a
// table built at import asks inside a getter: asked at the import it would hold a blank for good

let store: Readonly<Record<string, string>> | null = null;
// a store that never read draws «?» for every name and logs none of them
let isRead = false;
let log: ((line: string) => void) | null = null;
const logged = new Set<string>();

/** what emoji.ts read, and the debug log a missing name goes to; `null` is a read that failed: it keeps the last */
export function holdEmoji(
    read: Readonly<Record<string, string>> | null,
    logTo: (line: string) => void,
) {
    log = logTo;
    if (read) {
        store = read;
        isRead = true;
    } else store ??= {};
}

export const isEmojiRead = () => isRead;

/** the emoji the store holds for a name; nothing before the first read */
export function emoji(name: string) {
    if (!store) return '';
    const found = store[name];
    if (typeof found === 'string') return found;
    if (isRead && !logged.has(name)) {
        logged.add(name);
        log?.(`emoji: «${name}» is not in the store`);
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
    log = null;
    logged.clear();
}
