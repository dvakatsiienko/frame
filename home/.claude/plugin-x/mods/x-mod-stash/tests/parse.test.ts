import { expect, test } from 'claude-code/testing';

import {
    backgroundWait,
    capOf,
    capReset,
    parseWait,
    waitSpans,
} from '../hooks/parse.ts';
import { holdStore } from './emoji-store.ts';

test('a reply without a 🔭 line waits on nothing', () => {
    expect(parseWait('done.\n\n➡️ next')).toBe(undefined);
});

test('several 🔭 lines read as one wait', () => {
    expect(
        parseWait(
            'x\n🔭 [🔎 ci](https://a) — the watcher\n🔭 **🦉 clio** — a ping',
        ),
    ).toBe('🔎 ci — the watcher; **🦉 clio** — a ping');
});

test('a 🔭 line quoted before the end is not a wait', () => {
    expect(
        parseWait('the shape:\n```\n🔭 waiting on ci — a ping\n```\ndone.'),
    ).toBe(undefined);
});

test('no background work waits on nothing', () => {
    expect(backgroundWait([])).toBe(undefined);
});

test('one background task reads as waiting on it, three words at most', () => {
    expect(
        backgroundWait([{ description: 'critic reads the plan file' }]),
    ).toBe('waiting on critic reads the');
});

test('a fleet subagent reads as its badge and type, never its description', () => {
    holdStore();
    expect(
        backgroundWait([
            {
                agent_type: 'wishkeeper',
                description: 'wishkeeper siesta on batch 3',
            },
        ]),
    ).toBe('waiting on 🐬 wishkeeper');
});

test('a scout reads as 🦅 scout', () => {
    holdStore();
    expect(
        backgroundWait([
            { agent_type: 'scout', description: 'find the band code' },
        ]),
    ).toBe('waiting on 🦅 scout');
});

test('a subagent type with no badge keeps the three-word description', () => {
    expect(
        backgroundWait([
            { agent_type: 'general-purpose', description: 'scan the logs now' },
        ]),
    ).toBe('waiting on scan the logs');
});

// FRM-729 D: dima saw «⏳ waiting on Wait for idle», a shell step's own words
test('a running shell task reads as a background run', () => {
    expect(
        backgroundWait([{ description: 'Wait for idle', type: 'shell' }]),
    ).toBe('waiting on a background run');
});

test('two shell tasks read as a background run and a count', () => {
    expect(
        backgroundWait([
            { description: 'Wait for idle', type: 'shell' },
            { description: 'Run the stash suite', type: 'shell' },
        ]),
    ).toBe('waiting on a background run +1');
});

test('a shell task beside a finished one keeps the tally', () => {
    expect(
        backgroundWait([
            { description: 'Wait for idle', type: 'shell' },
            { description: 'Build sline', state: 'done', type: 'shell' },
        ]),
    ).toBe('waiting on a background run (1 done)');
});

test('a running wishkeeper beside a shell task keeps its badge', () => {
    holdStore();
    expect(
        backgroundWait([
            { agent_type: 'wishkeeper', description: 'siesta', type: 'agent' },
            { description: 'Wait for idle', type: 'shell' },
        ]),
    ).toBe('waiting on 🐬 wishkeeper +1');
});

test('more background tasks add a count', () => {
    expect(
        backgroundWait([
            { description: 'critic', name: undefined },
            { description: 'tests' },
            { description: 'build' },
        ]),
    ).toBe('waiting on critic +2');
});

// FRM-426 (PK-160, PK-164): one «waiting on», holders split by commas, the names a reply marked kept bold
const HOLDERS = 'waiting on **🐬 wishkeeper**, **🐝 researcher**, **🙋‍♂️ dima**';

test('one 🔭 line of bold holders reads as it was written', () => {
    expect(parseWait(`done.\n\n🔭 ${HOLDERS}`)).toBe(HOLDERS);
});

test('the same holders on separate waiting-on lines merge into one, comma-joined', () => {
    expect(
        parseWait(
            'done.\n🔭 waiting on **🐬 wishkeeper**\n🔭 waiting on **🐝 researcher**\n🔭 waiting on **🙋‍♂️ dima**',
        ),
    ).toBe(HOLDERS);
});

test('a waiting-on line with a how tail stays its own part', () => {
    expect(
        parseWait(
            'x\n🔭 waiting on **ci** — the watcher\n🔭 waiting on **dima**',
        ),
    ).toBe('waiting on **ci** — the watcher; waiting on **dima**');
});

test('an unpaired bold mark is dropped, never shown as asterisks', () => {
    expect(parseWait('x\n🔭 waiting on **ci')).toBe('waiting on ci');
});

test('the marked names are the bold spans, the head and the commas plain', () => {
    expect(waitSpans(HOLDERS)).toEqual([
        { isBold: false, text: 'waiting on ' },
        { isBold: true, text: '🐬 wishkeeper' },
        { isBold: false, text: ', ' },
        { isBold: true, text: '🐝 researcher' },
        { isBold: false, text: ', ' },
        { isBold: true, text: '🙋‍♂️ dima' },
    ]);
});

test('an unmarked waiting-on keeps its whole <who> bold, as a background task reads', () => {
    expect(waitSpans('waiting on 🦅 scout +1')).toEqual([
        { isBold: false, text: 'waiting on ' },
        { isBold: true, text: '🦅 scout +1' },
    ]);
});

const entry = (
    error: string | undefined,
    text: string,
    at = '2026-11-02T19:00:40.955Z',
) =>
    JSON.stringify({
        ...(error ? { error } : {}),
        message: { content: [{ text, type: 'text' }] },
        timestamp: at,
        type: 'assistant',
    });

test('a rate_limit entry naming the weekly limit is no 5h cap', () => {
    expect(
        capOf(
            entry(
                'rate_limit',
                "You've hit your weekly limit · resets Nov 5, 9am",
            ),
        ),
    ).toBe(undefined);
});

test('a rate_limit entry about spent credits is no 5h cap', () => {
    expect(capOf(entry('rate_limit', 'Credit balance too low'))).toBe(
        undefined,
    );
});

test('a «session limit» quote in an answer with no error field is no cap', () => {
    expect(
        capOf(
            entry(
                undefined,
                'the waker reads «hit your session limit» from the transcript',
            ),
        ),
    ).toBe(undefined);
});

test('the reset lands on its wall clock across a DST fall-back', () => {
    // Kyiv leaves EEST at 04:00 local on 2026-10-25: 01:30 EEST is 22:30Z, 6:30am EET is 04:30Z
    expect(
        capReset(
            'resets 6:30am (Europe/Kiev)',
            Date.parse('2026-10-24T22:30:00.000Z'),
        ),
    ).toBe(Date.parse('2026-10-25T04:30:00.000Z'));
});
