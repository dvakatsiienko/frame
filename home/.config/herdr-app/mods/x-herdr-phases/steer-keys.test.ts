import { expect, test, vi } from 'vitest';

import { type Drawn, drawnOf } from '../_shared/herdr-fakes.ts';

// a key in the plan's steer box, from the kit's own key list to the press it makes: orbit's steer-keys.test.ts holds the
// whole table, this the phases' wiring of it
const { element, memoryStore } = await vi.hoisted(
    () => import('../_shared/herdr-fakes.ts'),
);
vi.mock('herdr', () => ({
    agents: () => [],
    exec: vi.fn(),
    home: () => '/Users/me',
    layout: () => null,
    props: () => ({}),
    readTextFile: vi.fn(),
    setShared: vi.fn(),
    shared: () => null,
    writeTextFile: vi.fn(),
}));
vi.mock('fs/promises', () => ({ readdir: async () => [] }));
vi.mock('gpui-kit', () => ({ View: class {}, div: element }));
vi.mock('gpui-base', () => ({
    Input: { new: element },
    InputState: { new: () => ({ on: () => {} }) },
}));
vi.stubGlobal('localStorage', memoryStore());

const { default: Phases } = await import('./main.js');

test.each([
    ['Enter ticks the plan', ['enter'], 1],
    ['a held Enter ticks it once', ['enter', 'enter', 'enter'], 1],
    ['⌘Enter does nothing', ['cmd-enter'], 0],
    [
        'nor does the Enter a held ⌘Enter goes on as, ⌘ let go first',
        ['cmd-enter', 'enter', 'enter'],
        0,
    ],
])('%s', (_what, strokes, presses) => {
    const phases = new Phases();
    const bound = new Map<string, string>();
    const cx = {
        bind_keys: (keys: { action: string; keystroke: string }[]) => {
            for (const k of keys) bound.set(k.keystroke, k.action);
        },
        spawn: (run: (cx: unknown) => void) => run(cx),
        timer: { after: () => {}, every: () => {} },
    };
    phases.init(undefined, cx as never);
    phases.steers.make('a:plan');
    const press = vi.spyOn(phases.view, 'pressPlan').mockResolvedValue();
    const drawn = phases.steers.draw({} as never, 'a:plan', {
        isLocked: false,
        tabIndex: 1,
    });
    const { action, handler } = drawnOf(drawn) as Drawn;
    for (const stroke of strokes) {
        handler('on_modifiers_changed')?.(
            { modifiers: { platform: stroke.startsWith('cmd') } },
            cx,
        );
        action(bound.get(stroke) ?? '')?.({}, cx);
    }
    expect(press).toHaveBeenCalledTimes(presses);
});
