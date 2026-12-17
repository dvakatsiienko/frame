import { describe, expect, test } from 'vitest';

import {
    CARD_WIDTHS,
    nextChange,
    tabSizeIn,
    tabStatusIn,
} from './tab-status.js';

// FRM-664:W6: the top tabs' status tile shows unless he hid it in x-herdr-settings
const file = (rows: Record<string, unknown>) => JSON.stringify({ rows, v: 1 });

describe('tab status from the settings file', () => {
    test('no file, or no row, shows the tile, as before the setting', () => {
        expect(tabStatusIn(null)).toBe('visible');
        expect(tabStatusIn(file({ 'chatter.metalHud': true }))).toBe('visible');
    });

    test('his «hidden» hides it', () => {
        expect(tabStatusIn(file({ 'tabs.status': 'hidden' }))).toBe('hidden');
    });

    test('a file mid-write or a value no choice offers shows the tile', () => {
        expect(tabStatusIn('{"rows": {"tabs.st')).toBe('visible');
        expect(tabStatusIn(file({ 'tabs.status': 'off' }))).toBe('visible');
    });
});

// FRM-753:W3: the cards hug their names unless he picked them wider, toward the pills' 260 px
describe('tab size from the settings file', () => {
    test('no row, a value no choice offers or a file mid-write hugs the name', () => {
        expect([
            tabSizeIn(null),
            tabSizeIn(file({ 'tabs.size': 'huge' })),
            tabSizeIn('{"rows":'),
        ]).toEqual(['hug', 'hug', 'hug']);
    });

    test('his «roomy» and «pill wide» widen a closed card, never past the pills', () => {
        const widths = ['wide', 'pill'].map(
            (size) => CARD_WIDTHS[tabSizeIn(file({ 'tabs.size': size }))],
        );
        expect(widths).toEqual([
            { max: 260, min: 180 },
            { max: 260, min: 260 },
        ]);
    });
});

describe('the read loop never stops on a missing folder', () => {
    test('a watch that fails waits, then the loop reads again', async () => {
        let waits = 0;
        await expect(
            nextChange(
                () => Promise.reject(new Error('no such folder')),
                async () => {
                    waits++;
                },
            ),
        ).resolves.toBeUndefined();
        expect(waits).toBe(1);
    });

    test('a watch that fires reads again at once, with no wait', async () => {
        let waits = 0;
        await nextChange(
            () => Promise.resolve(['settings.json']),
            async () => {
                waits++;
            },
        );
        expect(waits).toBe(0);
    });
});
