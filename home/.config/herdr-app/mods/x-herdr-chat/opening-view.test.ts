import { describe, expect, test, vi } from 'vitest';

vi.mock('gpui-base', () => ({ h_flex: () => null, v_flex: () => null }));
vi.mock('gpui-kit', () => ({
    div: () => null,
    image: () => null,
    svg: () => null,
}));
const run = vi.fn();
vi.mock('herdr', () => ({ run }));

const { focusThread, liveClioOf, mainClioOf, pictureSize } = await import(
    './opening-view.js'
);

describe('the opening picture', () => {
    test('keeps T10s 760 × 430 in a roomy area', () => {
        expect(pictureSize({ height: 900, width: 1200 })).toEqual({
            height: 430,
            width: 760,
        });
    });

    test('shrinks by its ratio in a narrow area, 24 px of air each side', () => {
        expect(pictureSize({ height: 900, width: 428 })).toEqual({
            height: 215,
            width: 380,
        });
    });
});

describe('main clio', () => {
    const agent = (tab_name: string) => ({
        address: `t:${tab_name}`,
        tab_name,
    });

    test('is the tab clio-start names', () => {
        expect(mainClioOf([agent('🪼 tilde'), agent('🦉 clio')])?.address).toBe(
            't:🦉 clio',
        );
    });

    test('is never a wing', () => {
        expect(mainClioOf([agent('🦉🪽 clio: wing 2')])).toBeNull();
    });
});

describe('a clio already running', () => {
    // two rows of `hc ls --json` as it printed them on 17 Dec
    const listed = (name: string, state = 'live') =>
        JSON.stringify({
            hidden_finished: 8,
            terminals: [
                { address: 't1n7', name: 'tilde', state: 'live' },
                { address: 't1n5', name, state },
            ],
        });

    test('is found by her hc name, with a tab or none', () => {
        expect(liveClioOf(listed('clio'))).toBe('t1n5');
    });

    test('is not a wing', () => {
        expect(liveClioOf(listed('wing-2'))).toBeNull();
    });

    test('is not a clio that ended', () => {
        expect(liveClioOf(listed('clio', 'exited'))).toBeNull();
    });
});

describe('going to clio', () => {
    test('focuses the pane showing her terminal, by the argument herdr reads', () => {
        focusThread('t1n5');
        expect(run).toHaveBeenCalledWith('pane.focus', { terminal: 't1n5' });
    });
});
