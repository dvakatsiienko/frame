// marks a mods:live child's conversation archived as it ends: cc keeps an ended terminal thread in the desktop app's list
// for two days (PK-506)
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { markArchived } from '../skills/herdr/scripts/thread-stop.ts';

/** the conversation the child was born with, and the one a `/clear` in it left it on */
export function archiveLive(pid: number, bornAs: string, home: string) {
    const projects = join(home, '.claude/projects');
    for (const id of new Set([bornAs, sessionNow(pid, home) ?? bornAs]))
        markArchived(id, projects);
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
