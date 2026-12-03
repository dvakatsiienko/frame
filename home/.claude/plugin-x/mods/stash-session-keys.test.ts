import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// every x-mod-stash store key built from a session's id joins session-end.ts's SESSION_FAMILIES, so a session killed
// with no session.end loses it at a start once it is gone; the shared store is one file for the fleet (FRM-703 A1-3)
const HOOKS = join(import.meta.dirname, 'x-mod-stash/hooks');
// dima's herdr presses a session read: its loss would replay them into a session resumed after it
const NEVER_PRUNED = ['HERDR_READ'];

function hooksCode(dir: string): string[] {
    return readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
        const path = join(dir, d.name);
        if (d.isDirectory()) return hooksCode(path);
        return /\.tsx?$/.test(d.name)
            ? [readFileSync(path, 'utf8').replace(/(^|\s)\/\/.*$/gm, '$1')]
            : [];
    });
}

const code = hooksCode(HOOKS).join('\n');
const sessionKeyed = [
    ...new Set(
        [
            ...code.matchAll(
                /\b([A-Z][A-Z_]+)(?: \+ |\}\$\{)[\w.]*(?:[sS]id|sessionId|compacting)\b/g,
            ),
        ].flatMap(([, name]) => (name ? [name] : [])),
    ),
].sort();
const table =
    /const SESSION_FAMILIES = \[([^\]]*)\]/.exec(
        readFileSync(join(HOOKS, 'session-end.ts'), 'utf8'),
    )?.[1] ?? '';
const listed = [...table.matchAll(/\b[A-Z][A-Z_]+\b/g)].map(([n]) => n).sort();

describe('x-mod-stash: every per-session key family is pruned once its session is gone', () => {
    it('reads the keys built from a session id', () => {
        expect(sessionKeyed).toContain('WIND');
    });
    it('a family built from a session id is in the table', () => {
        expect(
            sessionKeyed.filter(
                (n) => !listed.includes(n) && !NEVER_PRUNED.includes(n),
            ),
        ).toEqual([]);
    });
    it('a family in the table is built from a session id', () => {
        expect(listed.filter((n) => !sessionKeyed.includes(n))).toEqual([]);
    });
});
