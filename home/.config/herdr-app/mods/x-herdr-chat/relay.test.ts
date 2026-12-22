import { describe, expect, test } from 'vitest';

import { clockOf, firstWords, relayIn } from './relay.js';

const origin = {
    body: '  [ask] land now?\nsecond line  ',
    from: 'uds:/tmp/cc-socks/1.sock',
    kind: 'peer',
    msg_id: 'm1',
    name: '🦉 clio',
};

describe('a message from another thread is read from its transcript entry', () => {
    test('a meta user entry at a turn start', () => {
        expect(
            relayIn({
                isMeta: true,
                origin,
                timestamp: '2026-11-11T19:37:19.962Z',
                type: 'user',
            }),
        ).toEqual({
            at: '2026-11-11T19:37:19.962Z',
            dir: 'in',
            from: '🦉 clio',
            kind: 'relay',
            msgId: 'm1',
            text: '[ask] land now?\nsecond line',
        });
    });

    test('a queued command mid-turn', () => {
        expect(
            relayIn({
                attachment: { origin, prompt: '<x/>', type: 'queued_command' },
                type: 'attachment',
            })?.msgId,
        ).toBe('m1');
    });

    test('his own prompt, a plugin line or a task notice is not a relay', () => {
        expect(relayIn({ origin: { kind: 'human' }, type: 'user' })).toBeNull();
        expect(
            relayIn({ origin: { kind: 'plugin' }, type: 'user' }),
        ).toBeNull();
        expect(
            relayIn({
                attachment: {
                    origin: { kind: 'task-notification' },
                    type: 'queued_command',
                },
                type: 'attachment',
            }),
        ).toBeNull();
        expect(relayIn({ type: 'assistant' })).toBeNull();
        expect(relayIn(null)).toBeNull();
    });

    test('a peer origin without a body, or with no name, is guarded', () => {
        expect(relayIn({ origin: { kind: 'peer' }, type: 'user' })).toBeNull();
        expect(
            relayIn({ origin: { body: 'hi', kind: 'peer' }, type: 'user' })
                ?.from,
        ).toBe('another thread');
    });
});

describe('a folded message', () => {
    test('says its first non-empty line, a long one cut at a word', () => {
        expect(firstWords('\n[done] landed\nmore')).toBe('[done] landed');
        const cut = firstWords('word '.repeat(30));
        expect(cut.endsWith('word…')).toBe(true);
        expect(cut.length).toBeLessThan(80);
    });

    test('and the local time, none for no date', () => {
        const at = new Date(2026, 10, 11, 21, 7).toISOString();
        expect([at, null, 'not a date'].map(clockOf)).toEqual([
            '21:07',
            '',
            '',
        ]);
    });
});
