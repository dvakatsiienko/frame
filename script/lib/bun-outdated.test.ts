import { describe, expect, it } from 'vitest';

import { foldOutdated, formatOutdated, parseOutdated } from './bun-outdated.ts';

// copied from `bun outdated -r` in bytes and frame, bun 1.4.5, 2026-11-30
const BYTES_TABLE = [
    'bun outdated v1.4.5 (a7733435c)',
    '|--------------------------------------------------------------------------------|',
    '| Package                | Current | Update  | Latest      | Workspace           |',
    '|------------------------|---------|---------|-------------|---------------------|',
    '| lucide-react           | 1.77.0  | 1.77.0  | 1.82.0 *    | atelier             |',
    '|------------------------|---------|---------|-------------|---------------------|',
    '| lucide-react           | 1.77.0  | 1.77.0  | 1.82.0 *    | cv                  |',
    '|------------------------|---------|---------|-------------|---------------------|',
    '| @hookform/resolvers    | 7.0.9   | 7.0.9   | 7.0.9 *     | financial           |',
    '|------------------------|---------|---------|-------------|---------------------|',
    '| graphql                | 16.15.0 | 16.15.0 | 17.1.0      | @space-explorer/api |',
    '|------------------------|---------|---------|-------------|---------------------|',
    '| graphql                | 16.15.0 | 16.15.0 | 17.1.0      | @space-explorer/ui  |',
    '|--------------------------------------------------------------------------------|',
].join('\n');

const FRAME_TABLE = [
    'bun outdated v1.4.5 (a7733435c)',
    '|--------------------------------------------------------|',
    '| Package      | Current | Update | Latest   | Workspace |',
    '|--------------|---------|--------|----------|-----------|',
    '| vite (dev)   | 8.3.8   | 8.3.8  | 8.4.0    | frame     |',
    '|--------------------------------------------------------|',
    "Note: The * indicates that version isn't true latest due to minimum release age",
].join('\n');

const ROOT_TABLE = [
    'bun outdated v1.4.5 (a7733435c)',
    '|-----------------------------------------------|',
    '| Package         | Current | Update | Latest   |',
    '|-----------------|---------|--------|----------|',
    '| knip (dev)      | 6.47.0  | 6.47.0 | 6.48.0 * |',
    '|-----------------|---------|--------|----------|',
    '| postcss (dev)   | 8.5.33  | 8.5.33 | 8.5.34   |',
    '|-----------------|---------|--------|----------|',
    '| ultracite (dev) | 8.3.1   | 8.3.1  | 8.3.1 *  |',
    '|-----------------------------------------------|',
].join('\n');

describe('bun-outdated', () => {
    it('folds a package repeated per workspace into one row', () => {
        expect(foldOutdated(parseOutdated(BYTES_TABLE))).toEqual([
            {
                current: '1.77.0',
                isAgeHeld: true,
                label: 'lucide-react',
                latest: '1.82.0',
                workspaces: ['atelier', 'cv'],
            },
            {
                current: '16.15.0',
                isAgeHeld: false,
                label: 'graphql',
                latest: '17.1.0',
                workspaces: ['@space-explorer/api', '@space-explorer/ui'],
            },
        ]);
    });

    it('folds a dev and a plain dependency of one version under the bare name', () => {
        const mixed = [
            '| Package    | Current | Update | Latest | Workspace |',
            '| vite (dev) | 8.3.8   | 8.3.8  | 8.4.0  | atelier   |',
            '| vite       | 8.3.8   | 8.3.8  | 8.4.0  | speak     |',
        ].join('\n');
        expect(foldOutdated(parseOutdated(mixed))).toMatchObject([
            { label: 'vite', workspaces: ['atelier', 'speak'] },
        ]);
    });

    it('prints a header and no update column', () => {
        expect(
            formatOutdated(foldOutdated(parseOutdated(BYTES_TABLE))),
        ).toEqual([
            'Package       Current → Latest     Workspaces',
            'lucide-react  1.77.0  → 1.82.0 ⭐  atelier, cv',
            'graphql       16.15.0 → 17.1.0     @space-explorer/api, @space-explorer/ui',
            '',
            '⭐ waits: under 3 days since its release',
        ]);
    });

    it('drops a row only the release age holds', () => {
        expect(
            foldOutdated(parseOutdated(ROOT_TABLE)).map((row) => row.label),
        ).toEqual(['knip (dev)', 'postcss (dev)']);
    });

    it('prints a table with no workspace column without one', () => {
        expect(formatOutdated(foldOutdated(parseOutdated(ROOT_TABLE)))).toEqual(
            [
                'Package        Current → Latest',
                'knip (dev)     6.47.0  → 6.48.0 ⭐',
                'postcss (dev)  8.5.33  → 8.5.34',
                '',
                '⭐ waits: under 3 days since its release',
            ],
        );
    });

    it('keeps the dev mark in the label and strips it from the name', () => {
        const [row] = parseOutdated(FRAME_TABLE);
        expect(row).toMatchObject({ label: 'vite (dev)', name: 'vite' });
    });

    it('colours the changed part of latest by the kind of change', () => {
        const rows = foldOutdated(parseOutdated(BYTES_TABLE));
        expect(formatOutdated(rows, true).slice(1, 3)).toEqual([
            'lucide-react  1.77.0  → 1.\x1b[33m82.0\x1b[0m ⭐  atelier, cv',
            'graphql       16.15.0 → \x1b[31m17.1.0\x1b[0m     @space-explorer/api, @space-explorer/ui',
        ]);
        expect(
            formatOutdated(foldOutdated(parseOutdated(ROOT_TABLE)), true)[2],
        ).toBe('postcss (dev)  8.5.33  → 8.5.\x1b[32m34\x1b[0m');
    });

    it('colours a minor bump under 1.0 as breaking', () => {
        const zero = [
            '| Package | Current | Update | Latest |',
            '| cva     | 0.3.0   | 0.3.0  | 0.4.0  |',
        ].join('\n');
        expect(formatOutdated(foldOutdated(parseOutdated(zero)), true)[1]).toBe(
            'cva      0.3.0   → 0.\x1b[31m4.0\x1b[0m',
        );
    });

    it('colours any bump under 0.1 as breaking, a patch under 1.0 as a minor', () => {
        const zero = [
            '| Package | Current | Update | Latest |',
            '| tiny    | 0.0.3   | 0.0.3  | 0.0.4  |',
            '| cva     | 0.3.0   | 0.3.0  | 0.3.1  |',
        ].join('\n');
        expect(
            formatOutdated(foldOutdated(parseOutdated(zero)), true).slice(1, 3),
        ).toEqual([
            'tiny     0.0.3   → 0.0.\x1b[31m4\x1b[0m',
            'cva      0.3.0   → 0.3.\x1b[33m1\x1b[0m',
        ]);
    });

    it('lines every arrow, the header one too, in one column', () => {
        const ragged = [
            '| Package  | Current  | Update   | Latest   |',
            '| vite     | 8.3.8    | 8.3.8    | 8.4.0    |',
            '| raycast  | 2.13.1   | 2.13.1   | 2.14.0   |',
            '| graphql  | 16.15.0  | 16.15.0  | 17.1.0   |',
            '| prisma   | 7.10.1   | 7.10.1   | 8.0.0-rc.36 |',
        ].join('\n');
        for (const isColor of [false, true]) {
            const arrows = formatOutdated(
                foldOutdated(parseOutdated(ragged)),
                isColor,
            ).map((text) =>
                // biome-ignore lint/suspicious/noControlCharactersInRegex: strips the colour codes
                text.replace(/\x1b\[\d+m/g, '').indexOf('→'),
            );
            expect(new Set(arrows).size).toBe(1);
        }
    });

    it('names how many waiting rows it hid and the flag that shows them', () => {
        const ready = foldOutdated(parseOutdated(BYTES_TABLE)).filter(
            (row) => !row.isAgeHeld,
        );
        expect(formatOutdated(ready, false, 1)).toEqual([
            'Package  Current → Latest  Workspaces',
            'graphql  16.15.0 → 17.1.0  @space-explorer/api, @space-explorer/ui',
            '',
            '1 more wait out the release age: bno --all',
        ]);
        expect(formatOutdated([], false, 2)).toEqual([
            'all current',
            '',
            '2 more wait out the release age: bno --all',
        ]);
    });

    it('says all current for an empty table or no table', () => {
        expect(formatOutdated(foldOutdated(parseOutdated('')))).toEqual([
            'all current',
        ]);
    });
});
