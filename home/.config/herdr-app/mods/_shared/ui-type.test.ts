import { beforeEach, expect, test, vi } from 'vitest';

const herdr = vi.hoisted(() => ({
    layoutFont: undefined as string | undefined,
    pick: undefined as string | undefined,
}));
vi.mock('herdr', () => ({
    settings: () => ({ ui_font_family: herdr.layoutFont }),
    shared: (key: string) => (key === 'ui.font' ? herdr.pick : undefined),
}));

import { sans } from './ui-type.js';

beforeEach(() => {
    herdr.layoutFont = 'Barlow';
    herdr.pick = undefined;
});

test('every panel draws in his pick, and in the layout’s font before one is read', () => {
    expect(sans()).toBe('Barlow');
    herdr.pick = 'Work Sans';
    expect(sans()).toBe('Work Sans');
});
