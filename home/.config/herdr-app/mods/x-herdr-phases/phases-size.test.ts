import { expect, test } from 'vitest';

import { PHASES_MAX_PX, phasesResize } from './phases-size.js';

// FRM-709 slice C: the phases block under orbit is as tall as what it draws, up to its tallest, and a 1 px seam when empty
test('a plan takes exactly its height, a fractional measure rounded up', () => {
    expect(phasesResize({ blockPx: 1, contentPx: 96.2, isEmpty: false })).toBe(
        97,
    );
});

test('a long plan stops at the tallest phases gets, the rest scrolls', () => {
    expect(phasesResize({ blockPx: 1, contentPx: 900, isEmpty: false })).toBe(
        PHASES_MAX_PX,
    );
});

test('no plan shown leaves a 1 px seam, so the block still draws to hear one arrive', () => {
    expect(phasesResize({ blockPx: 120, contentPx: 0, isEmpty: true })).toBe(1);
    expect(phasesResize({ blockPx: 1, contentPx: 0, isEmpty: true })).toBe(
        null,
    );
});
