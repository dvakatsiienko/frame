import { describe, expect, test } from 'vitest';

import {
    OUR_KEYS,
    type OurKey,
    actionText,
    keysWithOurs,
    rebind,
} from './hotkeys.js';

const ours: [OurKey, OurKey] = [
    { action: 'x-herdr-chat.focus', key: 'cmd-k', title: 'Focus the quill' },
    {
        action: 'x-herdr-orbit.toggle',
        key: 'cmd-e',
        title: 'Show or hide the deck',
    },
];

const keysOf = (result: ReturnType<typeof rebind>) =>
    'keys' in result ? result.keys : undefined;

describe('keysWithOurs', () => {
    test('our keys join his global section, his own keys stay as they were', () => {
        const { keys, refused } = keysWithOurs(
            {
                global: { 'cmd-t': 'tab.new' },
                terminal: { 'ctrl-1': 'terminal' },
            },
            ours,
        );
        expect(keys).toEqual({
            global: {
                'cmd-e': 'x-herdr-orbit.toggle',
                'cmd-k': 'x-herdr-chat.focus',
                'cmd-t': 'tab.new',
            },
            terminal: { 'ctrl-1': 'terminal' },
        });
        expect(refused).toEqual([]);
    });

    test('a key herdr already binds is refused by name and herdr keeps it', () => {
        const { keys, refused } = keysWithOurs(
            { global: { 'cmd-d': 'pane.split:right' } },
            [
                {
                    action: 'x-herdr-orbit.toggle',
                    key: 'cmd-d',
                    title: 'Show or hide the deck',
                },
            ],
        );
        expect(keys.global['cmd-d']).toBe('pane.split:right');
        expect(refused).toEqual([
            {
                action: 'x-herdr-orbit.toggle',
                key: 'cmd-d',
                takenBy: 'pane.split:right',
                title: 'Show or hide the deck',
            },
        ]);
    });

    test('a key of ours no longer registered leaves his file, one he moved stays where he put it', () => {
        const { keys } = keysWithOurs(
            {
                global: {
                    'cmd-j': 'x-herdr-chat.focus',
                    'cmd-t': 'tab.new',
                    'cmd-y': 'x-herdr-chat.probe',
                },
            },
            ours,
        );
        expect(keys.global).toEqual({
            'cmd-e': 'x-herdr-orbit.toggle',
            'cmd-j': 'x-herdr-chat.focus',
            'cmd-t': 'tab.new',
        });
    });

    test('a terminal-only binding of the same key does not block ours', () => {
        const { refused } = keysWithOurs(
            { global: {}, terminal: { 'cmd-k': 'terminal' } },
            ours,
        );
        expect(refused).toEqual([]);
    });

    test('two of ours on one key: the first keeps it, the second is refused naming the first', () => {
        const { keys, refused } = keysWithOurs({ global: {} }, [
            ours[0],
            {
                action: 'x-herdr-orbit.toggle',
                key: 'cmd-k',
                title: 'Show or hide the deck',
            },
        ]);
        expect(keys.global['cmd-k']).toBe('x-herdr-chat.focus');
        expect(refused[0]?.takenBy).toBe('x-herdr-chat.focus');
    });

    test('a file with no global section gets one', () => {
        expect(keysWithOurs({}, ours).keys.global['cmd-k']).toBe(
            'x-herdr-chat.focus',
        );
    });
});

describe('a key the quill reads itself (cmd-enter): listed, never written into his keys.json', () => {
    const local = [
        {
            action: 'x-herdr-chat.join',
            isLocal: true,
            key: 'cmd-enter',
            title: 'Join, held: send',
        },
    ];
    test('a free key stays out of his file', () => {
        expect(keysWithOurs({ global: { 'cmd-t': 'tab.new' } }, local)).toEqual(
            {
                keys: { global: { 'cmd-t': 'tab.new' } },
                refused: [],
            },
        );
    });
    test('a key herdr binds is refused by name', () => {
        expect(
            keysWithOurs({ global: { 'cmd-enter': 'pane.zoom' } }, local)
                .refused,
        ).toEqual([{ ...local[0], takenBy: 'pane.zoom' }]);
    });
});

describe('a rebind kept in his keys.json', () => {
    test('an action of ours already on another key stays there, its default unused', () => {
        const { keys } = keysWithOurs(
            { global: { 'cmd-j': 'x-herdr-orbit.toggle' } },
            ours,
        );
        expect(keys.global).toEqual({
            'cmd-j': 'x-herdr-orbit.toggle',
            'cmd-k': 'x-herdr-chat.focus',
        });
    });
});

describe('rebind', () => {
    const his = {
        global: {
            'cmd-e': 'x-herdr-status.deck',
            'cmd-k': 'x-herdr-chat.focus',
            'cmd-t': 'tab.new',
        },
    };

    const DECK = { action: 'x-herdr-status.deck', key: 'cmd-e' };
    const TAB = { action: 'tab.new', key: 'cmd-t' };

    test('one of ours with no key of its own takes the new one, whatever holds the chord it wanted', () => {
        const keys = { global: { 'cmd-e': 'app.other' } };
        expect(rebind(keys, DECK, 'cmd-j')).toEqual({
            keys: {
                global: {
                    'cmd-e': 'app.other',
                    'cmd-j': 'x-herdr-status.deck',
                },
            },
        });
        expect(rebind(keys, DECK, 'cmd-e')).toEqual({ refused: 'app.other' });
    });

    test('a layout command, an object in his file, moves by its row', () => {
        const chat = { args: { child: 'chat' }, command: 'layout.select' };
        expect(
            rebind(
                { global: { 'cmd-alt-n': chat } },
                { action: actionText(chat), key: 'cmd-alt-n' },
                'cmd-u',
            ),
        ).toEqual({ keys: { global: { 'cmd-u': chat } } });
    });

    test('a key the quill reads itself never enters his file', () => {
        const send = { action: 'x-herdr-chat.send', key: 'cmd-enter' };
        expect(rebind(his, send, 'cmd-j')).toEqual({ refused: null });
    });

    test('our key moves to a free key, the old one leaves', () => {
        expect(rebind(his, DECK, 'cmd-j')).toEqual({
            keys: {
                global: {
                    'cmd-j': 'x-herdr-status.deck',
                    'cmd-k': 'x-herdr-chat.focus',
                    'cmd-t': 'tab.new',
                },
            },
        });
    });

    test('a herdr key moves the same way, in its place', () => {
        // biome sorts the fixture's keys, so its order is cmd-e, cmd-k, cmd-t: the moved key keeps cmd-e's place
        expect(
            Object.entries(keysOf(rebind(his, DECK, 'cmd-j'))?.global ?? {}),
        ).toEqual([
            ['cmd-j', 'x-herdr-status.deck'],
            ['cmd-k', 'x-herdr-chat.focus'],
            ['cmd-t', 'tab.new'],
        ]);
        expect(keysOf(rebind(his, TAB, 'cmd-y'))?.global?.['cmd-y']).toBe(
            'tab.new',
        );
    });

    test('one of ours on two chords: the one he pressed moves', () => {
        const action = 'x-herdr-status.quill';
        const keys = { global: { 'cmd-j': action, 'cmd-k': action } };
        expect(
            Object.keys(
                keysOf(rebind(keys, { action, key: 'cmd-k' }, 'cmd-l'))
                    ?.global ?? {},
            ),
        ).toEqual(['cmd-j', 'cmd-l']);
    });

    test('a key already held is refused by the name of what holds it', () => {
        expect(rebind(his, DECK, 'cmd-t')).toEqual({ refused: 'tab.new' });
    });

    test('a key that is not bound, or the same key, changes nothing', () => {
        expect(
            rebind(his, { action: 'tab.new', key: 'cmd-x' }, 'cmd-y'),
        ).toEqual({ refused: null });
        expect(rebind(his, DECK, 'cmd-e')).toEqual({ keys: his });
    });

    test('a key herdr reads its own way is refused: plain letters and bare ctrl-letters go to the program', () => {
        expect(rebind(his, DECK, 'd')).toEqual({ refused: 'typing' });
        expect(rebind(his, DECK, 'ctrl-c')).toEqual({ refused: 'typing' });
    });
});

describe('the x-herdr keys', () => {
    test('the effort key lands on cmd-shift-e beside cmd-k and cmd-e through the status bar, tick-all on cmd-shift-k straight to the deck', () => {
        const { keys, refused } = keysWithOurs(
            { global: { 'cmd-shift-d': 'pane.split:down' } },
            OUR_KEYS,
        );
        expect(refused).toEqual([]);
        expect(keys.global).toMatchObject({
            'cmd-e': 'x-herdr-status.deck',
            'cmd-k': 'x-herdr-status.quill',
            'cmd-shift-e': 'x-herdr-status.effort',
            'cmd-shift-k': 'x-herdr-orbit.tickall',
        });
    });

    test('⌘F opens the chat’s find from any focus, the deck’s steer boxes too; a terminal keeps its own ⌘F', () => {
        const { keys, refused } = keysWithOurs(
            { global: {}, terminal: { 'cmd-f': 'terminal.search' } },
            OUR_KEYS,
        );
        expect(refused).toEqual([]);
        expect(keys.global['cmd-f']).toBe('x-herdr-status.find');
        expect(keys.terminal).toEqual({ 'cmd-f': 'terminal.search' });
    });
});
