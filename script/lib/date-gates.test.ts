import { expect, test } from 'vitest';

import { findIdleDays, moveLine } from './date-gates.ts';

const span = (from: number, to: number) =>
    Array.from(
        { length: to - from + 1 },
        (_, i) => `2026-12-${String(from + i).padStart(2, '0')}`,
    );

test('a rest day is a past day with no prompt, back to the newest closed one', () => {
    expect(
        findIdleDays({
            closed: ['2026-12-18'],
            prompted: ['2026-12-16', '2026-12-17', '2026-12-19'],
            today: '2026-12-21',
        }),
    ).toEqual(['2026-12-20']);
});

test('a long rest is seen whole, and older gaps past five worked days are not', () => {
    expect(
        findIdleDays({
            closed: [],
            prompted: ['2026-12-05', ...span(8, 12)],
            today: '2026-12-24',
        }),
    ).toEqual(span(13, 23));
});

const idle = ['2026-12-18', '2026-12-20'];
const move = (
    kind: Parameters<typeof moveLine>[0]['kind'],
    line: string,
    setDay = '2026-12-10',
) => moveLine({ idle, kind, line, setDay })?.line ?? null;

test('each home moves its own date, by the rest days after it was set', () => {
    expect(move('trial', 'until: 2026-12-26')).toBe('until: 2026-12-28');
    expect(move('trial', 'until: 2026-12-26', '2026-12-19')).toBe(
        'until: 2026-12-27',
    );
    expect(move('trial', 'kill-read: 2026-12-24')).toBe(
        'kill-read: 2026-12-26',
    );
    expect(
        move('trial', 'kill-read: 2026-12-16 fine, next read 2026-12-23'),
    ).toBe('kill-read: 2026-12-16 fine, next read 2026-12-25');
    expect(move('reminder', '⏰ 🦉 look — due: 2026-12-30')).toBe(
        '⏰ 🦉 look — due: 2027-01-01',
    );
    expect(move('flyway', '- [ ] f2 📅 look — on: 2026-12-22')).toBe(
        '- [ ] f2 📅 look — on: 2026-12-24',
    );
    expect(
        move('ticket', '⏰ due: rides a lane; next read by 2026-12-24'),
    ).toBe('⏰ due: rides a lane; next read by 2026-12-26');
    expect(
        move(
            'ticket',
            '⏰ due: read on 2026-12-24 and its verdict by 2026-12-31',
        ),
    ).toBe('⏰ due: read on 2026-12-26 and its verdict by 2027-01-02');
    expect(move('ticket', '⏰ due: 2026-12-24 — his word')).toBe(
        '⏰ due: 2026-12-26 — his word',
    );
});

test('a date that is not ours to move stays', () => {
    expect(move('trial', 'kill-read: 2026-12-24 read, it holds')).toBeNull();
    expect(move('trial', 'until: 2026-12-17')).toBeNull();
    expect(move('trial', 'until: 2026-12-26', '2026-12-20')).toBeNull();
    expect(
        move('reminder', '⏰ 🦉 look — set 2026-12-21 · due: 2026-12-24'),
    ).toBeNull();
    expect(move('reminder', '⏰ 🧾 tax — due: 2027-01-26')).toBeNull();
    expect(
        move('reminder', '⏰ release — due: 2026-12-29 · calendar'),
    ).toBeNull();
    expect(move('flyway', '- [x] f2 look — on: 2026-12-22')).toBeNull();
});
