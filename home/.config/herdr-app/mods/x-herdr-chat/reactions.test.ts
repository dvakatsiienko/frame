import { expect, test } from 'vitest';

import { myReactionsText } from '../../../../.claude/plugin-x/mods/x-mod-stash/hooks/reactions.ts';
import { emojisOn, reactionsOf } from './reactions.js';

test('the stash’s own record reads back whole', () => {
    const mine = [
        { at: 1, emoji: '✅', messageId: 'm1' },
        { at: 2, emoji: '🎉', messageId: 'm2' },
    ];
    expect(reactionsOf(myReactionsText(mine))).toEqual(mine);
});

test.each([
    ['no file', null],
    ['a line that is no json', '{\n'],
    ['a row missing its time', '{"emoji":"✅","messageId":"m1"}\n'],
])('%s reads as no reaction', (_case, text) => {
    expect(reactionsOf(text)).toEqual([]);
});

test('a bubble shows the reactions on any of its lines, oldest first, each once', () => {
    const reactions = reactionsOf(
        myReactionsText([
            { at: 5, emoji: '🎉', messageId: 'part-2' },
            { at: 1, emoji: '✅', messageId: 'part-1' },
            { at: 9, emoji: '✅', messageId: 'part-2' },
            { at: 3, emoji: '🤔', messageId: 'other' },
        ]),
    );
    const isOn = (id: string) => id.startsWith('part-');
    expect(emojisOn(reactions, isOn)).toEqual(['✅', '🎉']);
});
