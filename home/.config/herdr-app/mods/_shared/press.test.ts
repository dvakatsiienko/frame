import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

import {
    type PressRecord,
    canTakeBack,
    next,
    pressLabel,
    pressState,
    untickDoor,
} from './press.js';
import './emoji-fixture.ts';

// FRM-648 step 113: an ask's press is one record, moved only by named events; the board draws from it alone
const read = (
    over: Partial<{
        pending: 'tick' | 'replay' | 'untick' | null;
        mark: string | null;
        isLocked: boolean;
        isGone: boolean;
    }> = {},
) =>
    ({
        isGone: false,
        isLocked: false,
        mark: null,
        pending: null,
        type: 'shelfRead',
        ...over,
    }) as const;

const run = (
    record: PressRecord | null,
    ...events: Parameters<typeof next>[1][]
) => events.reduce<PressRecord | null>((r, e) => next(r, e), record);

/** his press as drawn: which one waits, else where it stands */
const shown = (record: PressRecord | null) =>
    pressState(record) === 'pitch' ? record?.verdict : pressState(record);

// FRM-620 W13: a follow-up drops the ask's mark in the store, so his old tick must not stay drawn
test('a ticked ask its thread updates reads open again once the store drops the mark', () => {
    expect(
        shown(run(null, read({ mark: 'accepted' }), read({ mark: null }))),
    ).toBe('ready');
});

describe('a read of the shelf makes and moves the record', () => {
    test('an ask first read is drawn as the shelf has it', () => {
        expect(shown(run(null, read()))).toBe('ready');
        expect(shown(run(null, read({ pending: 'tick' })))).toBe('tick');
        expect(shown(run(null, read({ mark: 'accepted' })))).toBe('tick');
        expect(shown(run(null, read({ mark: 'rejected' })))).toBe('replay');
    });

    test('an untick line in the file outranks the mark it answers', () => {
        expect(
            shown(run(null, read({ mark: 'accepted', pending: 'untick' }))),
        ).toBe('ready');
    });

    test('a locked ask is locked whatever the file still holds', () => {
        expect(
            shown(run(null, read({ isLocked: true, pending: 'untick' }))),
        ).toBe('catch');
    });

    test('an ask that left has no record', () => {
        expect(run(null, read(), read({ isGone: true }))).toBeNull();
    });
});

describe('his press: local, then written, then read', () => {
    test('a press draws at once, before its write', () => {
        const r = run(null, read(), {
            at: 1,
            type: 'pressed',
            verdict: 'tick',
        });
        expect(r?.phase).toBe('local');
        expect(shown(r)).toBe('tick');
    });

    test('a read while the write is in flight never flips the press back', () => {
        const r = run(
            null,
            read(),
            { at: 1, type: 'pressed', verdict: 'tick' },
            read(),
        );
        expect(r?.phase).toBe('local');
        expect(shown(r)).toBe('tick');
    });

    test('a written press waits for the shelf to show it, then is read', () => {
        const written = run(
            null,
            read(),
            { at: 1, type: 'pressed', verdict: 'tick' },
            { at: 1, type: 'writeOk' },
            read(),
        );
        expect(written?.phase).toBe('written');
        expect(shown(written)).toBe('tick');
        expect(run(written, read({ pending: 'tick' }))?.phase).toBe('read');
    });

    test('a take-back whose file read still holds the press stays drawn open', () => {
        const r = run(
            null,
            read({ mark: 'accepted' }),
            { at: 2, type: 'pressed', verdict: 'untick' },
            { at: 2, type: 'writeOk' },
            read({ mark: 'accepted', pending: 'tick' }),
        );
        expect(r?.phase).toBe('written');
        expect(shown(r)).toBe('ready');
    });

    // sixth sense round 1 (FRM-648 a1): a failed write is its own phase with its reason, never a revert to read
    test('a failed write is failed, with its reason, and draws the shelf’s press', () => {
        const r = run(
            null,
            read(),
            { at: 1, type: 'pressed', verdict: 'tick' },
            { at: 1, reason: 'disk full', type: 'writeFailed' },
        );
        expect(r?.phase).toBe('failed');
        expect(r?.reason).toBe('disk full');
        expect(shown(r)).toBe('ready');
    });

    test('a failure stays through the reads after it, so he sees it', () => {
        const r = run(
            null,
            read(),
            { at: 1, type: 'pressed', verdict: 'tick' },
            { at: 1, reason: 'disk full', type: 'writeFailed' },
            read({ mark: 'accepted' }),
        );
        expect(r?.phase).toBe('failed');
        expect(shown(r)).toBe('tick');
    });

    test('failed, then pressed again, is local', () => {
        const r = run(
            null,
            read(),
            { at: 1, type: 'pressed', verdict: 'tick' },
            { at: 1, reason: 'disk full', type: 'writeFailed' },
            { at: 2, type: 'pressed', verdict: 'tick' },
        );
        expect(r?.phase).toBe('local');
        expect(r?.reason).toBeUndefined();
    });

    test('an older write’s answer never moves a newer press', () => {
        const r = run(
            null,
            read(),
            { at: 1, type: 'pressed', verdict: 'tick' },
            { at: 2, type: 'pressed', verdict: 'untick' },
            { at: 1, reason: 'late', type: 'writeFailed' },
            { at: 1, type: 'writeOk' },
        );
        expect(r?.phase).toBe('local');
        expect(r?.verdict).toBe('untick');
    });

    test('a turn that takes the press locks it, even mid-write', () => {
        const r = run(
            null,
            read(),
            { at: 1, type: 'pressed', verdict: 'tick' },
            read({ isLocked: true, mark: 'accepted' }),
        );
        expect(shown(r)).toBe('catch');
    });

    test('a locked ask takes no press', () => {
        const locked = run(null, read({ isLocked: true }));
        expect(
            run(locked, { at: 1, type: 'pressed', verdict: 'untick' }),
        ).toEqual(locked);
    });
});

describe('a press the session never takes is given up, never silently', () => {
    test('its timer gives the shelf’s press back and names the phase', () => {
        const r = run(
            null,
            read(),
            { at: 1, type: 'pressed', verdict: 'tick' },
            { at: 1, type: 'writeOk' },
            { at: 1, type: 'timedOut' },
        );
        expect(r?.phase).toBe('given-up');
        expect(shown(r)).toBe('ready');
        expect(run(r, read())?.phase).toBe('read');
    });

    test('a timer outliving its press does nothing', () => {
        const settled = run(
            null,
            read(),
            { at: 1, type: 'pressed', verdict: 'tick' },
            { at: 1, type: 'writeOk' },
            read({ pending: 'tick' }),
        );
        expect(run(settled, { at: 1, type: 'timedOut' })).toEqual(settled);
        const newer = run(settled, {
            at: 2,
            type: 'pressed',
            verdict: 'untick',
        });
        expect(run(newer, { at: 1, type: 'timedOut' })).toEqual(newer);
    });
});

// the old rules, each a row on the record
describe('the rules the press kept through FRM-628, now on the record', () => {
    test('1290ff4a: a tick the stash read shows ticked, so ⌘Enter on it replays', () => {
        expect(shown(run(null, read({ mark: 'accepted' })))).toBe('tick');
    });

    test('Enter, ⌘Enter, ⌘Enter with no read between: ticked, replayed, open', () => {
        let r = run(null, read());
        const states = (['tick', 'replay', 'untick'] as const).map(
            (verdict, i) => {
                r = run(r, { at: i + 1, type: 'pressed', verdict });
                return shown(r);
            },
        );
        expect(states).toEqual(['tick', 'replay', 'ready']);
    });

    // both wait for a turn: told apart by the verdict alone
    test.each([
        ['tick', 'replay'],
        ['replay', 'tick'],
    ] as const)(
        'a %s the shelf still shows never takes the %s pressed over it',
        (was, now) => {
            const pressed = run(
                null,
                read({ pending: was }),
                { at: 1, type: 'pressed', verdict: now },
                { at: 1, type: 'writeOk' },
                read({ pending: was }),
            );
            expect([pressed?.phase, shown(pressed)]).toEqual(['written', now]);
            const after = run(pressed, read({ pending: now }));
            expect([after?.phase, shown(after)]).toEqual(['read', now]);
        },
    );

    test('a press over a replay mark draws ticked', () => {
        expect(
            shown(
                run(null, read({ mark: 'rejected' }), {
                    at: 1,
                    type: 'pressed',
                    verdict: 'tick',
                }),
            ),
        ).toBe('tick');
    });
});

describe('his second press picks the door that still reaches the thread', () => {
    test('a press the stash has not read leaves the file, even one still being written', () => {
        expect(
            untickDoor(
                run(null, read(), { at: 1, type: 'pressed', verdict: 'tick' }),
                null,
            ),
        ).toBe('drop');
        expect(untickDoor(run(null, read({ pending: 'tick' })), null)).toBe(
            'drop',
        );
    });

    test('a press the stash has read gets an untick line', () => {
        expect(
            untickDoor(run(null, read({ mark: 'accepted' })), 'accepted'),
        ).toBe('untick');
        expect(
            untickDoor(
                run(null, read({ mark: 'accepted', pending: 'tick' })),
                'accepted',
            ),
        ).toBe('untick');
    });
});

test.each([
    ['main.js', 'x-herdr-orbit'],
    ['orbit-view.js', 'x-herdr-orbit'],
    ['phases-view.js', 'x-herdr-phases'],
])('the deck draws a press only through the record, in %s', (file, mod) => {
    const text = readFileSync(
        new URL(`../${mod}/${file}`, import.meta.url),
        'utf8',
    );
    expect(text).not.toMatch(
        /\btickState\b|\bisPressSettled\b|presses(\(\))?\.of\(/,
    );
});

describe('a replay can be taken back until a turn takes it (PK-386, dima 14:54)', () => {
    const on = (
        verdict: 'tick' | 'replay',
        phase: PressRecord['phase'] = 'read',
    ) => ({ phase, verdict });

    test('a replay, sent or read by the stash, takes the second click', () => {
        expect(canTakeBack(pressState(on('replay')))).toBe(true);
    });

    test('a tick still does, an open or a locked ask does not', () => {
        expect(canTakeBack(pressState(on('tick')))).toBe(true);
        expect(canTakeBack('ready')).toBe(false);
        expect(canTakeBack('catch')).toBe(false);
    });

    test('the pressed button reads 🍕, the other keeps its emoji', () => {
        expect(pressLabel(null)).toEqual({ replay: '🔁', tick: '🛎️' });
        expect(pressLabel(on('tick'))).toEqual({ replay: '🔁', tick: '🍕' });
        expect(pressLabel(on('replay'))).toEqual({ replay: '🍕', tick: '🛎️' });
    });

    // FRM-758:W20: a set of asks from several threads tells the busy ones
    test('a thread in a turn shows 💨 on the tick he has not pressed, and on nothing else', () => {
        const midturn = { isMidturn: true };
        expect(pressLabel(null, midturn)).toEqual({ replay: '🔁', tick: '💨' });
        expect(
            pressLabel({ phase: 'local', verdict: 'untick' }, midturn),
        ).toEqual({ replay: '🔁', tick: '💨' });
        expect(pressLabel(on('tick'), midturn).tick).toBe('🍕');
        expect(pressLabel(on('replay'), midturn)).toEqual({
            replay: '🍕',
            tick: '🛎️',
        });
        expect(
            pressLabel(on('tick', 'catch'), { ...midturn, mark: 'accepted' }),
        ).toEqual({ replay: '🔁', tick: '😋' });
        expect(
            pressLabel(on('replay', 'catch'), { ...midturn, mark: 'rejected' })
                .tick,
        ).toBe('🛎️');
    });

    test('once delivered, the pressed button reads 😋 and both stay (dima, 21:03)', () => {
        expect(pressLabel(on('tick', 'catch'), { mark: 'accepted' })).toEqual({
            replay: '🔁',
            tick: '😋',
        });
        expect(pressLabel(on('replay', 'catch'), { mark: 'rejected' })).toEqual(
            {
                replay: '😋',
                tick: '🛎️',
            },
        );
    });
});
