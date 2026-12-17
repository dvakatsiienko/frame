import { describe, expect, test, vi } from 'vitest';

vi.mock('gpui-base', () => ({ h_flex: () => null, v_flex: () => null }));
vi.mock('gpui-kit', () => ({
    div: () => null,
    image: () => null,
    svg: () => null,
}));
vi.mock('herdr', () => ({}));

const { mainClioOf, pictureSize } = await import('./opening-view.js');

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
    const agent = (tab_name: string) => ({ pane: `p:${tab_name}`, tab_name });

    test('is the tab clio-start names', () => {
        expect(mainClioOf([agent('🪼 tilde'), agent('🦉 clio')])?.pane).toBe(
            'p:🦉 clio',
        );
    });

    test('is never a wing', () => {
        expect(mainClioOf([agent('🦉🪽 clio: wing 2')])).toBeNull();
    });
});
