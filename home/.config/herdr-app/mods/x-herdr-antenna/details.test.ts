import { describe, expect, test } from 'vitest';

import { threadFacts } from '../_shared/thread-facts.js';
import {
    activityShown,
    isHotDrawn,
    rowDetails,
    rowFacts,
    waitRuns,
    waitShown,
} from './details.js';

// FRM-618 slice A exit 2: each row detail off in turn, that detail alone leaves the row
const facts = { wait: 'waiting on 🦉 clio' };
const allOn = {
    'antenna.details.idle': true,
    'antenna.details.wait': true,
};

describe('a row details', () => {
    test('every detail on: idle time and the wait line', () => {
        expect(rowDetails(allOn, facts, 'idle 3m')).toEqual({
            idle: 'idle 3m',
            wait: 'waiting on 🦉 clio',
        });
    });

    test.each([
        ['antenna.details.idle', 'idle'],
        ['antenna.details.wait', 'wait'],
    ])('%s off: only %s leaves', (knob, detail) => {
        const shown = rowDetails({ ...allOn, [knob]: false }, facts, 'idle 3m');
        expect(shown).toEqual({
            ...rowDetails(allOn, facts, 'idle 3m'),
            [detail]: null,
        });
    });

    test('a fact never read draws nothing', () => {
        expect(rowDetails(allOn, { wait: null }, null)).toEqual({
            idle: null,
            wait: null,
        });
    });
});

// FRM-620:W57, the whole way: the state file's label, the deck's facts, antenna's row
describe('the effort from the deck to the row', () => {
    const shownOf = (label: string | null) => {
        const published = threadFacts(
            [
                {
                    activity: null,
                    context: null,
                    hot: null,
                    model: label,
                    pid: 7,
                    sid: 's7',
                    status: 'idle',
                    wait: null,
                },
            ],
            null,
        )['7'];
        const row = rowFacts(published);
        return row && { effort: row.effort, model: row.model };
    };

    test.each([
        ['opus 5.5 · medium', { effort: 'medium', model: 'opus 5.5' }],
        ['haiku 5.5 · xhigh', { effort: 'xhigh', model: 'haiku 5.5' }],
        ['opus 5.5', { effort: null, model: 'opus 5.5' }],
        [null, { effort: null, model: null }],
    ])('%j draws %j', (label, shown) => {
        expect(shownOf(label)).toEqual(shown);
    });

    test('a thread the deck publishes nothing for draws no detail', () => {
        expect(rowFacts(undefined)).toBeNull();
        expect(rowDetails(allOn, null, null)).toEqual({
            idle: null,
            wait: null,
        });
    });
});

// FRM-618 slice D exit 2: a row's dot and its time come from the thread's state file, never herdr's own status
describe("a row's activity from the state file", () => {
    const at = 100 * 60_000;
    test('working breathes and carries no time', () => {
        expect(
            activityShown('idle', { since: at - 60_000, state: 'working' }, at),
        ).toEqual({ dot: 'working', time: null });
    });

    test('waiting 3 min shows its own still dot and «waiting 3m»', () => {
        expect(
            activityShown(
                'working',
                { since: at - 3 * 60_000, state: 'waiting' },
                at,
            ),
        ).toEqual({ dot: 'waiting', time: 'waiting 3m' });
    });

    test('idle 54 min shows the idle dot and «idle 54m»', () => {
        expect(
            activityShown(
                'working',
                { since: at - 54 * 60_000, state: 'idle' },
                at,
            ),
        ).toEqual({ dot: 'idle', time: 'idle 54m' });
    });

    // the chat's rule since FRM-620, one for every panel now (FRM-768): a dot beside a chat that says «working» was idle
    test.each([
        ['working', 'working'],
        ['done', 'idle'],
        ['idle', 'idle'],
    ])(
        "a thread with no live state file: herdr's «%s» draws %s, no time",
        (status, dot) => {
            expect(activityShown(status, null, at)).toEqual({
                dot,
                time: null,
            });
        },
    );

    test('a permission prompt still asks for him', () => {
        expect(
            activityShown('blocked', { since: at, state: 'working' }, at),
        ).toEqual({ dot: 'blocked', time: null });
    });
});

// a wait line is plain text in bold and regular runs, so a row's wait is never selectable (dima, 18:51)
describe('a wait line', () => {
    test('splits into bold and regular runs', () => {
        expect(waitRuns('waiting on **🔧 codie**, **🙋‍♂️ dima**')).toEqual([
            { isBold: false, text: '🔭 waiting on ' },
            { isBold: true, text: '🔧 codie' },
            { isBold: false, text: ', ' },
            { isBold: true, text: '🙋‍♂️ dima' },
        ]);
    });

    test('with no bold is one regular run', () => {
        expect(waitRuns('waiting on the push')).toEqual([
            { isBold: false, text: '🔭 waiting on the push' },
        ]);
    });

    test('leads with one 🔭, never two', () => {
        expect(waitRuns('🔭 waiting on the push')[0]?.text).toBe(
            '🔭 waiting on the push',
        );
    });
});

// FRM-618 rider E2: a 🔭 line never shows a raw shell command; a wait with a fleet name passes as it is
describe('a wait on a background command', () => {
    test('a raw command is cut at its first «=» or «/», keeping its first words', () => {
        expect(waitShown('waiting on npm run build --watch=1')).toBe(
            'waiting on npm run build --watch',
        );
        expect(waitShown('waiting on pnpm -C ~/frame test')).toBe(
            'waiting on pnpm -C ~',
        );
    });

    test('a cut that leaves almost nothing reads as a background task', () => {
        expect(
            waitShown('waiting on S=/private/tmp/claude-501/x; until [ +2'),
        ).toBe('waiting on a background task');
    });

    test("a row's wait line draws the cut, never the raw command", () => {
        expect(
            rowDetails(
                { 'antenna.details.wait': true },
                {
                    context: null,
                    effort: null,
                    model: null,
                    wait: 'waiting on S=/private/tmp/x',
                },
                null,
            ).wait,
        ).toBe('waiting on a background task');
    });

    test('a wait naming a member or a plain task stays whole', () => {
        expect(waitShown('waiting on **⚡ 🔧 herdr | FRM-673**')).toBe(
            'waiting on **⚡ 🔧 herdr | FRM-673**',
        );
        expect(waitShown('Run the go done')).toBe('Run the go done');
    });

    test('a slash in plain words is no command', () => {
        expect(waitShown('waiting on 2/3 checks')).toBe(
            'waiting on 2/3 checks',
        );
        expect(waitShown('waiting on CI/CD')).toBe('waiting on CI/CD');
    });

    test('a capital «Waiting on» cuts the same', () => {
        expect(waitShown('Waiting on S=/tmp/x')).toBe(
            'waiting on a background task',
        );
    });
});

describe('a row’s 🔥 shows his press until its thread answered it', () => {
    test.each([
        ['nothing pressed', undefined, 0, true],
        ['pressed off, not read yet', { at: 5, on: false }, 4, false],
        [
            'read, and turned on again on the band since',
            { at: 5, on: false },
            5,
            true,
        ],
        [
            'never read: past the wait the thread speaks',
            { at: 5, on: false },
            0,
            true,
            90_000,
        ],
    ])('%s', (_what, pressed, bandTaken, isOn, now = 10) => {
        expect(isHotDrawn(pressed, { bandTaken, isHot: true }, now)).toBe(isOn);
    });
});
