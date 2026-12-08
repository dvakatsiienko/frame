import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import {
    afterAll,
    afterEach,
    beforeAll,
    beforeEach,
    describe,
    expect,
    test,
    vi,
} from 'vitest';

// a fixture HOME: the shelf's usage file sits where x-mod-stash writes it
const HOME = vi.hoisted(
    () => `${process.env.TMPDIR ?? '/tmp'}/usage-home-${process.pid}`,
);
vi.mock('herdr', () => ({
    appHome: () => `${HOME}/.config/herdr-app`,
    exec: vi.fn(),
    home: () => HOME,
    openOverlay: vi.fn(),
    readTextFile: (path: string) => readFile(path, 'utf8').catch(() => null),
    watchFolder: () => new Promise(() => {}),
}));
vi.mock('gpui-base', () => ({}));
vi.mock('gpui-kit', () => ({}));

const { ago, createUsageView, resetText, usageWindows } = await import(
    './usage.js'
);

const NOW = new Date(2026, 10, 25, 14, 0).getTime();
const HOUR = 3600 * 1000;
const usage = (rate_limits: object) => ({ at: NOW, rate_limits }) as never;
const SHELF_FILE = `${HOME}/.claude/shelf/cc-usage-window.json`;

beforeAll(() => mkdir(`${HOME}/.claude/shelf`, { recursive: true }));
afterAll(() => rm(HOME, { force: true, recursive: true }));

// what the bar (watching the shelf) or the popup (`isBar` false) draws from the shelf file, as written
async function readFromShelf(rateLimits: object, isBar = false) {
    await writeFile(
        SHELF_FILE,
        JSON.stringify({ rate_limits: rateLimits, written_at: NOW / 1000 }),
    );
    let saved: unknown = null;
    const cx = {
        notify: () => {},
        spawn: (run: (cx: unknown) => Promise<unknown>) => run(cx),
        timer: { after: () => {}, every: () => {} },
    };
    createUsageView({
        setUsage: (u: unknown) => {
            saved = u;
        },
        usage: () => saved as never,
    }).initUsage(cx as never, isBar);
    await vi.waitFor(() => expect(saved).not.toBeNull());
    return saved as never;
}

const LIVE = {
    five_hour: { resets_at: (NOW + HOUR) / 1000, used_percentage: 37 },
    seven_day: { resets_at: (NOW + 99 * HOUR) / 1000, used_percentage: 2 },
};

describe('the windows read from the shelf usage file', () => {
    test.each([
        ['popup', false],
        ['bar', true],
    ])(
        'the %s lists the 5-hour window first, then the weekly one',
        async (_, isBar) => {
            const read = await readFromShelf(LIVE, isBar);
            expect(usageWindows(read).map((w) => [w.short, w.pct])).toEqual([
                ['5h', 37],
                ['wk', 2],
            ]);
        },
    );

    test('the popup says when the file was written', async () => {
        expect(await readFromShelf(LIVE)).toMatchObject({ at: NOW });
    });

    test('a 5-hour window whose reset passed shows 0, marked reset', async () => {
        const read = await readFromShelf({
            five_hour: { resets_at: (NOW - HOUR) / 1000, used_percentage: 64 },
            seven_day: { used_percentage: 2 },
        });
        expect(usageWindows(read)[0]).toMatchObject({
            pct: 0,
            reset: true,
            short: '5h',
        });
    });

    test.each([
        ['absent', {}],
        ['null', { five_hour: null }],
    ])('a 5-hour window %s draws none, never a 0', async (_, five) => {
        const read = await readFromShelf({
            ...five,
            seven_day: { used_percentage: 2 },
        });
        expect(usageWindows(read).map((w) => w.short)).toEqual(['wk']);
    });
});

beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
});
afterEach(() => {
    vi.useRealTimers();
});

describe('the usage windows', () => {
    test('the 5-hour one first, each named, its percent whole', () => {
        expect(
            usageWindows(
                usage({
                    five_hour: { used_percentage: 12.2 },
                    seven_day: { used_percentage: 48.6 },
                    seven_day_opus_4: { used_percentage: 3 },
                }),
            ).map((w) => [w.key, w.name, w.short, w.pct]),
        ).toEqual([
            ['five_hour', '5-hour limit', '5h', 12],
            ['seven_day', 'Weekly limit', 'wk', 49],
            ['seven_day_opus_4', 'Weekly limit · Opus 4', null, 3],
        ]);
    });

    test('a percent past its ends stays on the bar', () => {
        expect(
            usageWindows(
                usage({
                    a: { used_percentage: 140 },
                    b: { used_percentage: -2 },
                }),
            ).map((w) => w.pct),
        ).toEqual([100, 0]);
    });

    test('a reset time reads in seconds, milliseconds or a date; one that passed shows 0', () => {
        const at = (resets_at: unknown) =>
            usageWindows(
                usage({ five_hour: { resets_at, used_percentage: 70 } }),
            )[0];
        expect(at((NOW + HOUR) / 1000)).toMatchObject({
            pct: 70,
            reset: false,
            resets: NOW + HOUR,
        });
        expect(at(NOW + HOUR)?.resets).toBe(NOW + HOUR);
        expect(at(new Date(NOW + HOUR).toISOString())?.resets).toBe(NOW + HOUR);
        expect(at('soon')?.resets).toBeNull();
        expect(at((NOW - HOUR) / 1000)).toMatchObject({ pct: 0, reset: true });
    });

    test('a spend limit says its money; a window with no percent is left out, no file has none', () => {
        expect(
            usageWindows(
                usage({
                    spend_limit: {
                        limit_usd: 20,
                        period: 'month',
                        used_percentage: 5,
                        used_usd: 1.5,
                    },
                    unread: {},
                }),
            ).map((w) => [w.name, w.spend]),
        ).toEqual([['Spend limit', '$1.50 / $20.00 this month']]);
        expect(usageWindows(null)).toEqual([]);
    });
});

test('a reset’s time today, with its weekday on another day, and one that passed', () => {
    const text = (resets: number | null, reset = false) =>
        resetText({ reset, resets } as never);
    expect(text(NOW + HOUR)).toBe('Resets at 3:00 PM');
    expect(text(NOW + 24 * HOUR)).toBe('Resets at Thu 2:00 PM');
    expect(text(NOW - 14 * HOUR, true)).toBe('Reset at 12:00 AM');
    expect(text(null)).toBe('');
});

test('how long ago, in the nearest unit', () => {
    expect(
        [0, 59, 60, 3600 * 5, 86400 * 3].map((s) => ago(NOW - s * 1000)),
    ).toEqual(['just now', 'just now', '1 min ago', '5 h ago', '3 days ago']);
});
