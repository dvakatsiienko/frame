import { describe, expect, test } from 'vitest';

import {
    claudeQueueAfter,
    clearKeys,
    commandKeys,
    isHisQueued,
    isVimNormal,
    poppedIn,
    promptLeft,
    sendArgs,
    unwrapPastes,
} from './queued.js';

const SENT = Date.parse('2026-11-11T15:01:50.84Z');
// dima's 17:01:54 paste to wing 1, as cc wrote it once the turn took it: a queued_command whose stamp is 0.3 s before
// the enqueue, its text inside a pasted_content wrapper
const JOINED = {
    at: Date.parse('2026-11-11T15:01:50.55Z'),
    text: '<pasted_content id="36e3">\n⚡ 🔧 codie: tests-cheaper ← who does cli lane? your test-cheaper lane was supposed to solve perf problems, boring ci and rest of perf-related tails.\nwhat i wanted from you: two lanes:\n1. tails, boring ci, perf leftovers\n2. cli lane\nis it what i wanted or you re-routed tests-cheaper lane to cli?\n\norbit w1-o17 — propose top7\n</pasted_content>',
};
const HIS = {
    at: SENT,
    text: '⚡ 🔧 codie: tests-cheaper ← who does cli lane? your test-cheaper lane was supposed to solve perf problems, boring ci and rest of perf-related tails.\nwhat i wanted from you: two lanes:\n1. tails, boring ci, perf leftovers\n2. cli lane\nis it what i wanted or you re-routed tests-cheaper lane to cli?\n\norbit w1-o17 — propose top7',
};

// the records cc writes for its queue, as the probe thread wrote them (2026-11-12 00:58) and wing 1's transcript shows
const op = (operation: string, content?: string) => ({
    content,
    operation,
    timestamp: '2026-11-12T22:58:05.000Z',
    type: 'queue-operation',
});
const replay = (...ops: ReturnType<typeof op>[]) =>
    ops.reduce(claudeQueueAfter, [] as { at: number; text: string }[]);

describe("Claude Code's queue, read from its transcript", () => {
    test('a message he sent mid-turn waits in it', () => {
        expect(replay(op('enqueue', 'banana')).map((q) => q.text)).toEqual([
            'banana',
        ]);
    });
    test('one the turn took at a tool round leaves it by its text', () => {
        expect(
            replay(
                op('enqueue', 'a'),
                op('enqueue', 'b'),
                op('remove', 'b'),
            ).map((q) => q.text),
        ).toEqual(['a']);
    });
    test('a dequeue at the turn end takes his message before a task notice', () => {
        const notice = '<task-notification>done</task-notification>';
        expect(
            replay(
                op('enqueue', notice),
                op('enqueue', 'kiwi'),
                op('dequeue'),
            ).map((q) => q.text),
        ).toEqual([notice]);
    });
    test('↑ in the empty prompt pulls his messages out, one record each', () => {
        const notice = '<task-notification>done</task-notification>';
        expect(
            replay(
                op('enqueue', 'a'),
                op('enqueue', notice),
                op('enqueue', 'b'),
                op('popAll', 'a'),
                op('popAll', 'b'),
            ).map((q) => q.text),
        ).toEqual([notice]);
    });
    test('a dequeue or remove on an empty queue changes nothing', () => {
        expect(replay(op('dequeue'), op('remove', 'x'))).toEqual([]);
    });
    test('an enqueue with no text still holds its place', () => {
        expect(
            replay(op('enqueue'), op('enqueue', 'a'), op('dequeue')),
        ).toEqual([{ at: Date.parse('2026-11-12T22:58:05.000Z'), text: '' }]);
    });
});

describe('which queued messages are his', () => {
    test.each([
        ['plain words', 'fix the crow emoji', true],
        ['a paste', '<pasted_content id="1">x</pasted_content>', true],
        ['a ! command', '<bash-input>ls</bash-input>', true],
        ['a task notice', '<task-notification>x</task-notification>', false],
        ['another thread', '<cross-session-message from="a">x', false],
        ['a wake', '<wake>x</wake>', false],
        ['nothing', '', false],
    ])('%s', (_name, text, isHis) => {
        expect(isHisQueued(text)).toBe(isHis);
    });
});

describe('the words of a queued message', () => {
    test('a paste shows its text, not its wrapper', () => {
        expect(
            unwrapPastes(
                '<pasted_content id="36e3">\nhi there\n</pasted_content>',
            ),
        ).toBe('hi there');
    });
    test('plain words stay as they are', () => {
        expect(unwrapPastes('fix the crow emoji')).toBe('fix the crow emoji');
    });
});

// the foot of Claude Code's screen, read off a throwaway thread (2026-11-12): vim's insert mode names itself, its normal
// mode shows nothing, the same as vim off
const INSERT_FOOT =
    '❯\n────\n  🦉 haiku 5.5\n  -- INSERT -- ⏵⏵ bypass permissions on (shift+tab to cycle)';
const NORMAL_FOOT =
    '❯\n────\n  🦉 haiku 5.5\n  ⏵⏵ bypass permissions on (shift+tab to cycle)';

describe("emptying Claude Code's prompt", () => {
    test('vim with no insert marker is normal mode', () => {
        expect(isVimNormal(NORMAL_FOOT, 'vim')).toBe(true);
    });

    test('vim inserting is not', () => {
        expect(isVimNormal(INSERT_FOOT, 'vim')).toBe(false);
    });

    test('vim off is never normal mode', () => {
        expect(isVimNormal(NORMAL_FOOT, 'normal')).toBe(false);
        expect(isVimNormal(NORMAL_FOOT, undefined)).toBe(false);
    });

    test('inserting: ctrl+u twice for each line the text can take', () => {
        expect(clearKeys(['plum'], false)).toEqual(Array(8).fill('ctrl+u'));
        expect(clearKeys(['test', 'test'], false)).toHaveLength(16);
        expect(clearKeys(['a\nb'], false)).toHaveLength(10);
    });

    test('normal mode: its cursor sits on the last character, so the whole text goes at once, then back to insert', () => {
        expect(clearKeys(['plum'], true)).toEqual([
            'g',
            'g',
            'd',
            'shift+g',
            'i',
        ]);
    });
});

describe("what Claude Code's prompt still holds after a clear", () => {
    const screenWith = (prompt: string) =>
        `⏺ done\n${'─'.repeat(20)} 🧪 probe ─\n${prompt}\n${'─'.repeat(40)}\n  -- INSERT --`;

    test('an emptied prompt holds nothing', () => {
        expect(promptLeft(screenWith('❯ '))).toBe('');
    });

    test('its dim suggestion counts as empty', () => {
        expect(promptLeft(screenWith('❯ Try "fix lint errors"'))).toBe('');
    });

    test('a clear that left a character shows it, so nothing is sent glued onto it', () => {
        expect(promptLeft(screenWith('❯ plumm'))).toBe('plumm');
    });

    test('a screen with no prompt cannot be read', () => {
        expect(promptLeft('⏺ working…')).toBeNull();
    });
});

describe('sendArgs', () => {
    test('a message that opens with a dash still reaches hc as its text, not a flag', () => {
        expect(sendArgs('t1', '- a list item')).toEqual([
            'send',
            't1',
            '--',
            '- a list item',
        ]);
    });

    test('flags go before the address, the text stays last', () => {
        expect(sendArgs('t1', '--help', ['--force'])).toEqual([
            'send',
            '--force',
            't1',
            '--',
            '--help',
        ]);
    });
});

describe('a slash command typed into Claude Code for a picker', () => {
    test('vim normal mode gets an i first, or the words sit in the box and Enter opens nothing (dima, 21:37)', () => {
        expect(commandKeys('/effort', true)).toEqual([
            'i',
            '/',
            'e',
            'f',
            'f',
            'o',
            'r',
            't',
        ]);
    });
    test('insert mode, or vim off, types it as is', () => {
        expect(commandKeys('/model', false)).toEqual([
            '/',
            'm',
            'o',
            'd',
            'e',
            'l',
        ]);
    });
});

test('the messages ↑ pulled are the popAll records, in order, whatever else was written', () => {
    const op = (operation: string, content: unknown) =>
        JSON.stringify({ content, operation, type: 'queue-operation' });
    expect(
        poppedIn([
            op('enqueue', 'later'),
            op('popAll', 'first'),
            '{"type":"queue-op',
            '',
            'null',
            op('popAll', null),
            JSON.stringify({ message: { content: 'popAll' }, type: 'user' }),
            op('popAll', 'second'),
        ]),
    ).toEqual(['first', 'second']);
});
