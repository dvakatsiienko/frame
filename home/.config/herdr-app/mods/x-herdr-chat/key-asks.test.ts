import { describe, expect, test } from 'vitest';

import { createAsks } from './key-asks.js';

const NOW = 10_000;
const FRESH = 9_500;
const here = { isHere: true, now: NOW };
const away = { isHere: false, now: NOW };

// ⌘K, ⌘⇧E, ⌘F, Esc, an orbit preview (FRM-676) and a drop on the header (FRM-620:W79) all go by this one rule
describe('a press another mod heard for the chat', () => {
    test('is acted on once by the chat on screen', () => {
        const asks = createAsks();
        expect([
            asks.heard('effort', FRESH, here),
            asks.heard('effort', FRESH, here),
        ]).toEqual([true, false]);
    });

    test('a second press is a new one', () => {
        const asks = createAsks();
        asks.heard('find', FRESH, here);
        expect(asks.heard('find', FRESH + 100, here)).toBe(true);
    });

    test('each press is its own: one heard leaves the others', () => {
        const asks = createAsks();
        asks.heard('find', FRESH, here);
        expect(asks.heard('escape', FRESH, here)).toBe(true);
    });

    test.each([
        ['one the chat slept through', 7_000],
        ['one exactly two seconds old', 8_000],
        ['none', undefined],
        ['none, as another mod clears it', null],
        ['one that is no time', '9500'],
    ])('%s is dropped', (_what, ask) => {
        expect(createAsks().heard('quill', ask, here)).toBe(false);
    });

    test('a hidden chat leaves it for the draw that shows it: the status bar writes both in one tick', () => {
        const asks = createAsks();
        expect([
            asks.heard('effort', FRESH, away),
            asks.heard('effort', FRESH, here),
        ]).toEqual([false, true]);
    });

    test('a drop over another thread waits for that thread, and no longer than it is fresh', () => {
        const asks = createAsks();
        asks.heard('drop', FRESH, away);
        expect(asks.heard('drop', FRESH, { ...here, now: 20_000 })).toBe(false);
    });

    test('a viewer from before this load never opens again', () => {
        const asks = createAsks({ view: FRESH });
        expect(asks.heard('view', FRESH, here)).toBe(false);
    });
});

describe('F6 is for the words he sees', () => {
    test('one under Terminal view is over, back on screen too', () => {
        const asks = createAsks();
        expect([
            asks.heard('annotate', FRESH, { ...away, isOverElsewhere: true }),
            asks.heard('annotate', FRESH, { ...here, isOverElsewhere: true }),
        ]).toEqual([false, false]);
    });

    test('a fresh one on the chat on screen is acted on', () => {
        expect(
            createAsks().heard('annotate', FRESH, {
                ...here,
                isOverElsewhere: true,
            }),
        ).toBe(true);
    });
});
