import { expect, test, vi } from 'vitest';

import type { Drawn } from './herdr-fakes.ts';

const { element } = await vi.hoisted(() => import('./herdr-fakes.ts'));
vi.mock('gpui-base', () => ({
    Button: { new: () => (element() as { native: () => unknown }).native() },
}));
vi.mock('gpui-kit', () => ({ div: element }));
vi.mock('./midturn-strip.js', () => ({
    midturnStrip: (_t: unknown, at: object) =>
        (element() as { strip: (at: object) => unknown }).strip(at),
}));
const { pressButton } = await import('./press-button.js');

const T = { solid: '#111111', working: '#0000ff' } as never;
function drawn(more: object) {
    const onClick = vi.fn();
    const button = pressButton(T, { id: 'b', label: '🛎️', onClick, ...more });
    return {
        button: (
            button as unknown as {
                drawn: Drawn;
            }
        ).drawn,
        onClick,
    };
}
const door = () => ({
    color: '#0000ff' as const,
    fill: 0.4,
    press: vi.fn(),
    step: vi.fn(),
});

test('a button that can be held runs its hold and no click, its fill under the label', () => {
    const hold = door();
    const { button } = drawn({ hold });
    button.handler('on_mouse_down')?.({}, 'cx');
    button.handler('on_mouse_up')?.({}, 'cx');
    button.handler('on_hover')?.(true, 'cx');
    button.handler('on_hover')?.(false, 'cx');
    expect([hold.press.mock.calls, hold.step.mock.calls]).toEqual([
        [['cx']],
        [
            ['release', 'cx'],
            ['cancel', 'cx'],
        ],
    ]);
    expect(button.has('on_click')).toBe(false);
    expect(
        button.children.map((c) => c.value('w') ?? c.value('child')),
    ).toEqual(['40%', '🛎️']);
});

test('a locked one takes no hold', () => {
    const { button } = drawn({ hold: door(), isLocked: true });
    expect([button.has('on_mouse_down'), button.children.length]).toEqual([
        false,
        1,
    ]);
});

test('with no hold it is pressed by a click', () => {
    const { button, onClick } = drawn({});
    button.handler('on_click')?.({}, 'cx');
    expect([onClick.mock.calls, button.has('on_mouse_down')]).toEqual([
        [['cx']],
        false,
    ]);
});

// dima, 21 Dec 10:46: orbit's 💨 button pulses as the quill's does
test('while its thread is in a turn it wears the strip, none under a hold’s fill', () => {
    const strips = (more: object) =>
        drawn({ size: 'ask', ...more })
            .button.children.map((c) => c.value('strip'))
            .filter(Boolean);
    const midturn = { isStill: false };
    const rest = { ...door(), fill: 0 };
    expect([
        strips({ hold: rest, midturn }),
        strips({ midturn }).length,
        strips({ hold: door(), midturn }),
        strips({ hold: rest }),
    ]).toEqual([[{ height: 28, isStill: false, radius: 8 }], 1, [], []]);
});

test('it holds an icon and key caps in its label’s place', () => {
    const part = (name: string) =>
        (element() as { id: (name: string) => unknown }).id(name);
    const { button } = drawn({
        children: [part('icon'), 'stop', part('caps')],
        label: 'stop',
    });
    expect(button.children.map((c) => c.id)).toEqual(['icon', 'caps']);
    expect((button.value('children') as unknown[])[1]).toBe('stop');
});

test('one beside a box he types in is a plain element: a press moves no keyboard', () => {
    const { button, onClick } = drawn({ leavesFocus: true });
    button.handler('on_click')?.({}, 'cx');
    expect([button.id, button.has('native'), onClick.mock.calls]).toEqual([
        'b',
        false,
        [['cx']],
    ]);
    expect(drawn({}).button.has('native')).toBe(true);
});

test('an answer already given fades, the one he pressed does not', () => {
    const faded = (more: object) =>
        drawn({ isLocked: true, size: 'answer', ...more }).button.value(
            'opacity',
        );
    expect([faded({}), faded({ fadesLocked: false })]).toEqual([
        0.4,
        undefined,
    ]);
});
