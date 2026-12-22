// marks a mods:live child's conversation archived as it ends: cc keeps an ended terminal thread in the desktop app's list
// for two days (PK-506)
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { markArchived } from '../skills/herdr/scripts/thread-stop.ts';

/**
 * every conversation the child is on while it runs, its born one first: cc drops its session file as it leaves, so a
 * `/clear`'s new id is noted before the end
 */
export function watchLive(pid: number, bornAs: string, home: string) {
    const ids = new Set([bornAs]);
    const note = () => {
        const now = sessionNow(pid, home);
        if (now) ids.add(now);
    };
    return {
        archive() {
            note();
            for (const id of ids)
                markArchived(id, join(home, '.claude/projects'));
        },
        note,
    };
}

function sessionNow(pid: number, home: string) {
    try {
        const file = join(home, `.claude/sessions/${pid}.json`);
        const { sessionId } = JSON.parse(readFileSync(file, 'utf8')) as {
            sessionId?: unknown;
        };
        return typeof sessionId === 'string' ? sessionId : undefined;
    } catch {
        return undefined;
    }
}
