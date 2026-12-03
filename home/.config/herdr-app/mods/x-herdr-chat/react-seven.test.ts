import { expect, test, vi } from 'vitest';

const sent: { key: string; value: unknown }[] = [];
const closed: string[] = [];
vi.mock('herdr', () => ({
    closeOverlay: (id: string) => closed.push(id),
    setShared: (key: string, value: unknown) => sent.push({ key, value }),
}));
vi.mock('gpui-base', () => ({ h_flex: () => null }));
vi.mock('gpui-kit', () => ({ div: () => null }));

const { pickSeven } = await import('./react-seven.js');

test('a pick in his seven answers as herdr’s own picker does, and shuts the popup', () => {
    pickSeven(
        { mine: [], pane: 'p1', target: 'm1', text: 'go on', words: [] },
        '🎉',
        'o1',
    );
    expect([sent[0]?.key, sent[0]?.value, closed]).toEqual([
        'chat.reactreq',
        {
            at: expect.any(Number),
            emoji: '🎉',
            pane: 'p1',
            target: 'm1',
            text: 'go on',
        },
        ['o1'],
    ]);
});
