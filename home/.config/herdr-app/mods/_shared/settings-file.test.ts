import { describe, expect, test } from 'vitest';

import {
    isSettingsBroken,
    saveSettingsFile,
    settingRowsIn,
} from './settings-file.js';

const PATH = '/Users/me/.claude/shelf/herdr-settings/settings.json';

/** herdr's file doors over one file, `meanwhile` a write by another as the first read answers */
function disk(text: string | null, meanwhile?: string) {
    const at = { reads: 0, text };
    const herdr = {
        exec: async () => ({ code: 0, stderr: '', stdout: '' }),
        home: () => '/Users/me',
        readTextFile: async (path: string) => {
            expect(path).toBe(PATH);
            const now = at.text;
            at.reads += 1;
            if (at.reads === 1 && meanwhile !== undefined) at.text = meanwhile;
            return now;
        },
        writeTextFile: async (
            _path: string,
            next: string,
            expected: string | null,
        ) => {
            if (at.text !== expected) throw new Error('stale');
            at.text = next;
            return null;
        },
    };
    const save = (key: string) =>
        saveSettingsFile(herdr, (text) =>
            JSON.stringify({ rows: { ...settingRowsIn(text), [key]: true } }),
        );
    return { at, herdr, save };
}

describe('his settings file', () => {
    // the hunt's bugs-herdr 54: one typo by hand, and the next save wrote the defaults over all his rows
    test.each([
        ['cut short', '{"rows":{"a":1'],
        ['a comma too many', '{"rows":{"a":1,}}'],
        ['two files in one', '{"rows":{}}{"rows":{}}'],
        ['a list', '[1]'],
        ['a bare word', '"rows"'],
        ['nothing but null', 'null'],
        ['rows as a list', '{"rows":["a"]}'],
        ['rows as null', '{"rows":null}'],
    ])(
        'broken, %s: no save writes over it, and he is told where it lies',
        async (_what, text) => {
            const { at, save } = disk(text);
            await expect(save('b')).rejects.toThrow(
                /broken.*herdr-settings\/settings\.json/,
            );
            expect(at.text).toBe(text);
            expect([isSettingsBroken(text), settingRowsIn(text)]).toEqual([
                true,
                null,
            ]);
        },
    );

    test.each([
        ['missing', null, {}],
        ['blank', ' \n', {}],
        ['with no rows yet', '{"v":1}', {}],
        ['with rows', '{"rows":{"a":1}}', { a: 1 }],
    ])('%s: a save keeps what it holds', async (_what, text, was) => {
        const { at, save } = disk(text);
        await save('b');
        expect(settingRowsIn(at.text)).toEqual({ ...was, b: true });
    });

    // the hunt's architect-quill 15: a held → wrote side by side, and a refused older value landed over a newer one
    test('saves asked for at once land in the order he pressed them, the last one kept', async () => {
        const { at, herdr } = disk('{"rows":{}}');
        // each write slower than the one after it
        const waits = [4, 3, 2, 1];
        const slow = {
            ...herdr,
            writeTextFile: async (
                path: string,
                next: string,
                was: string | null,
            ) => {
                await new Promise((done) => setTimeout(done, waits.shift()));
                return herdr.writeTextFile(path, next, was);
            },
        };
        await Promise.all(
            [1, 2, 3, 4].map((n) =>
                saveSettingsFile(slow, (text) =>
                    JSON.stringify({
                        rows: { ...settingRowsIn(text), n, [`n${n}`]: n },
                    }),
                ),
            ),
        );
        expect(settingRowsIn(at.text)).toEqual({
            n: 4,
            n1: 1,
            n2: 2,
            n3: 3,
            n4: 4,
        });
    });

    test('a save that fails holds up none after it', async () => {
        const { at, save } = disk('{"rows":{}}');
        const failed = saveSettingsFile(
            {
                exec: async () => ({ code: 1, stderr: 'full', stdout: '' }),
                home: () => '/Users/me',
            } as never,
            () => '',
        );
        const next = save('b');
        await expect(failed).rejects.toThrow('full');
        await next;
        expect(settingRowsIn(at.text)).toEqual({ b: true });
    });

    test('a save a reload cut off goes with the next one, and holds up none', async () => {
        const { at, herdr, save } = disk('{"rows":{}}');
        const dropped = {
            ...herdr,
            writeTextFile: () => new Promise<null>(() => {}),
        };
        void saveSettingsFile(dropped, (text) =>
            JSON.stringify({ rows: { ...settingRowsIn(text), a: 1, b: 1 } }),
        );
        await save('b');
        expect(settingRowsIn(at.text)).toEqual({ a: 1, b: true });
    });

    test('changed while it was read: the save reads it again and keeps the other change', async () => {
        const { at, save } = disk('{"rows":{}}', '{"rows":{"theirs":true}}');
        await save('mine');
        expect(settingRowsIn(at.text)).toEqual({ mine: true, theirs: true });
    });

    test('broken while it was read: the second look refuses', async () => {
        const { at, save } = disk('{"rows":{}}', '{oops');
        await expect(save('mine')).rejects.toThrow(/broken/);
        expect(at.text).toBe('{oops');
    });
});
