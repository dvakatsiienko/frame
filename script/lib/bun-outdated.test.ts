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

    it('prints no update column and drops a row only the release age holds', () => {
        expect(
            formatOutdated(foldOutdated(parseOutdated(BYTES_TABLE))),
        ).toEqual([
            'lucide-react  1.77.0 → 1.82.0 *  atelier, cv',
            'graphql       16.15.0 → 17.1.0   @space-explorer/api, @space-explorer/ui',
            '',
            '* a newer release exists, younger than the release age',
        ]);
    });

    it('keeps the dev mark in the label and strips it from the name', () => {
        const [row] = parseOutdated(FRAME_TABLE);
        expect(row).toMatchObject({ label: 'vite (dev)', name: 'vite' });
        expect(
            formatOutdated(foldOutdated(parseOutdated(FRAME_TABLE))),
        ).toEqual(['vite (dev)  8.3.8 → 8.4.0  frame']);
    });

    it('colours the changed part of latest by the kind of change', () => {
        const rows = foldOutdated(parseOutdated(BYTES_TABLE));
        expect(formatOutdated(rows, true).slice(0, 2)).toEqual([
            'lucide-react  1.77.0 → 1.\x1b[33m82.0\x1b[0m *  atelier, cv',
            'graphql       16.15.0 → \x1b[31m17.1.0\x1b[0m   @space-explorer/api, @space-explorer/ui',
        ]);
        expect(
            formatOutdated(foldOutdated(parseOutdated(FRAME_TABLE)), true),
        ).toEqual(['vite (dev)  8.3.8 → 8.\x1b[33m4.0\x1b[0m  frame']);
    });

    it('says all current for an empty table or no table', () => {
        expect(formatOutdated(foldOutdated(parseOutdated('')))).toEqual([
            'all current',
        ]);
    });
});
