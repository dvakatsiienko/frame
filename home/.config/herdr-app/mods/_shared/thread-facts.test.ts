import { describe, expect, test } from 'vitest';

import {
    THREADS_BEAT_MS,
    nextThreads,
    threadFacts,
    waitOf,
} from './thread-facts.js';

describe('the deck publishes each thread its three facts', () => {
    const row = (pid: number, status: string, wait: string | null) => ({
        activity: { since: 9, state: 'waiting' as const },
        context: 40,
        hot: { since: 5 },
        model: 'opus 5.5 · medium',
        pid,
        sid: `sid-${pid}`,
        status,
        wait,
    });

    test('a waiting thread keeps its waiting-on line', () => {
        expect(waitOf('waiting', 'waiting on 🦉 clio')).toBe(
            'waiting on 🦉 clio',
        );
    });

    test('each live thread gets its context, its waiting-on line and the week, keyed by pid', () => {
        expect(threadFacts([row(7, 'idle', 'waiting on 🦉 clio')], 57)).toEqual(
            {
                '7': {
                    context: 40,
                    effort: 'medium',
                    hotHours: null,
                    isHot: true,
                    isHotOwn: false,
                    model: 'opus 5.5',
                    sid: 'sid-7',
                    since: 9,
                    state: 'waiting',
                    wait: 'waiting on 🦉 clio',
                    week: 57,
                },
            },
        );
    });

    test('an effort changed mid-session reaches the facts; a label with none carries none (FRM-620:W57)', () => {
        const effortOf = (model: string) =>
            threadFacts([{ ...row(7, 'idle', null), model }], null)['7'];
        expect(
            ['opus 5.5 · medium', 'opus 5.5 · high', 'opus 5.5'].map(
                (label) => [effortOf(label)?.model, effortOf(label)?.effort],
            ),
        ).toEqual([
            ['opus 5.5', 'medium'],
            ['opus 5.5', 'high'],
            ['opus 5.5', null],
        ]);
    });

    test('a bold fleet name in the waiting-on line arrives bold, for every view to draw (FRM-618:W41)', () => {
        expect(
            threadFacts([row(7, 'idle', 'waiting on **🦉 clio**')], 57)['7']
                ?.wait,
        ).toBe('waiting on **🦉 clio**');
    });

    test('an idle thread, or one with no state file, shows no waiting-on line', () => {
        expect(waitOf('idle', 'waiting on 🦉 clio')).toBeNull();
        expect(waitOf(null, 'waiting on 🦉 clio')).toBeNull();
    });

    test('a thread mid-turn shows no waiting-on line, its last one is old', () => {
        expect(waitOf('working', 'waiting on 🦉 clio')).toBeNull();
    });

    test('a thread with no context read yet carries none, never a guess', () => {
        expect(
            threadFacts(
                [
                    {
                        ...row(7, 'idle', null),
                        activity: null,
                        context: null,
                        hot: null,
                        model: null,
                    },
                ],
                null,
            )['7'],
        ).toEqual({
            context: null,
            effort: null,
            hotHours: null,
            isHot: false,
            isHotOwn: false,
            model: null,
            sid: 'sid-7',
            since: null,
            state: null,
            wait: null,
            week: null,
        });
    });

    test('unchanged facts are not written again before the beat', () => {
        const threads = threadFacts([row(7, 'idle', null)], 57);
        expect(
            nextThreads(
                { at: 1000, threads },
                threads,
                1000 + THREADS_BEAT_MS - 1,
            ),
        ).toBeNull();
    });

    test('unchanged facts are written again at the beat, with a new time', () => {
        const threads = threadFacts([row(7, 'idle', null)], 57);
        expect(
            nextThreads({ at: 1000, threads }, threads, 1000 + THREADS_BEAT_MS),
        ).toEqual({
            at: 1000 + THREADS_BEAT_MS,
            threads,
        });
    });

    test('a changed fact is written at once', () => {
        const before = threadFacts([row(7, 'idle', null)], 57);
        const after = threadFacts([row(7, 'idle', 'waiting on 🙋‍♂️ dima')], 57);
        expect(nextThreads({ at: 1000, threads: before }, after, 1001)).toEqual(
            {
                at: 1001,
                threads: after,
            },
        );
    });

    test('the first read is always written', () => {
        expect(nextThreads(null, {}, 5)).toEqual({ at: 5, threads: {} });
    });
});
