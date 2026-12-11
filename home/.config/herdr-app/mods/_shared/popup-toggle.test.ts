import { expect, test, vi } from 'vitest';

vi.mock('herdr', () => ({
    closeOverlay: () => null,
    openOverlay: () => 'o1',
    setShared: () => null,
    shared: () => null,
}));

const { popupPress } = await import('./popup-toggle.js');

// a button opens its popup and closes it on the next press: the ⛽ pill first (dima, 8 Dec 16:18), every button since
// (11 Dec)
test.each([
    ['none open: it opens', null, 0, 1000, 'open'],
    [
        'open, never said it closed: it closes',
        { openedAt: 1000 },
        0,
        5000,
        'close',
    ],
    [
        'open, its last close was an older one: it closes',
        { openedAt: 1000 },
        900,
        5000,
        'close',
    ],
    [
        "this press's own click-outside closed it first: it stays closed",
        { openedAt: 1000 },
        4900,
        5000,
        'forget',
    ],
    [
        'closed earlier by Esc or a click elsewhere: it opens',
        { openedAt: 1000 },
        2000,
        5000,
        'open',
    ],
] as const)('%s', (_name, popup, closedAt, now, act) => {
    expect(popupPress(popup, closedAt, now)).toBe(act);
});
