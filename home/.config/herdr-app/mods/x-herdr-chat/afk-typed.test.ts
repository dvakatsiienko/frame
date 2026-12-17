import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

vi.mock('herdr', async () => {
    const { mkdirSync } = await import('node:fs');
    return {
        exec: async (_cmd: string, args: string[]) => {
            mkdirSync(args[1], { recursive: true });
            return { code: 0, stderr: '', stdout: '' };
        },
        readTextFile: (path: string) => readFile(path, 'utf8'),
        // herdr's compare-and-swap write: a file changed since its read is refused
        writeTextFile: async (
            path: string,
            text: string,
            was: string | null,
        ) => {
            const now = await readFile(path, 'utf8').catch(() => null);
            if (now !== was) throw new Error('changed since read');
            await writeFile(path, text);
        },
    };
});

const { isTyping, needsAfkTypedPress } = await import('./afk-typed.js');
const { pressLine } = await import('./band-press.js');
const { appendPress } = await import('./press-write.js');

const AFK_AT = 1_000;
const afkOn = { at: AFK_AT, on: true };

let dir: string;
beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'afk-typed-'));
});
afterEach(() => rmSync(dir, { force: true, recursive: true }));

/** one box as band-view's typed() runs it: each change judged, a press written when it is his first letter */
function box(ends: string, start = '') {
    let lastAt: number | null = null;
    let text = start;
    let clock = AFK_AT;
    return async (
        now: string,
        keys: { isChord?: boolean; clipboard?: string } = {},
    ) => {
        const was = text;
        text = now;
        if (
            !isTyping(was, now, {
                clipboard: keys.clipboard,
                isChord: Boolean(keys.isChord),
            })
        )
            return;
        if (!needsAfkTypedPress(ends, afkOn, lastAt)) return;
        clock += 1;
        lastAt = clock;
        await appendPress(dir, pressLine('afk-typed', false, null, clock));
    };
}

const presses = () => {
    const text = (() => {
        try {
            return readFileSync(join(dir, 'band.jsonl'), 'utf8');
        } catch {
            return '';
        }
    })();
    return text
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line));
};

describe('«AFK ends at the first letter» writes one afk-typed press (FRM-755 exits 1–3)', () => {
    test('the first letter writes one press asking afk off, a second letter writes none', async () => {
        const type = box('letter');
        await type('h');
        await type('hi');
        expect(presses()).toEqual([
            expect.objectContaining({ button: 'afk-typed', on: false }),
        ]);
    });

    test('a paste writes one press', async () => {
        await box('letter')('pasted words', {
            clipboard: 'pasted words',
            isChord: true,
        });
        expect(presses()).toHaveLength(1);
    });

    test('a chord that adds text writes none', async () => {
        await box('letter')('z', { clipboard: 'other', isChord: true });
        expect(presses()).toHaveLength(0);
    });

    test('an arrow, Tab or a restored draft changes no text and writes none', async () => {
        await box('letter')('');
        expect(presses()).toHaveLength(0);
    });

    test('Enter clearing the box writes none', async () => {
        await box('letter', 'done')('');
        expect(presses()).toHaveLength(0);
    });

    test('at «on send» a letter writes none', async () => {
        await box('send')('h');
        expect(presses()).toHaveLength(0);
    });
});
