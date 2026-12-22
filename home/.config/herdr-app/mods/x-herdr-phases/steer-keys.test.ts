import { expect, test, vi } from 'vitest';

// a key in the plan's steer box, from the kit's own key list to the press it makes: orbit's steer-keys.test.ts holds the
// whole table, this the phases' wiring of it
type Handler = (event: unknown, cx: unknown) => void;
/** an element that keeps its action and key handlers and draws nothing */
const { element } = vi.hoisted(() => ({
    element: () => {
        const on = new Map<string, unknown>();
        const self: unknown = new Proxy(
            {},
            {
                get: (_t, name: string) =>
                    name === 'on'
                        ? on
                        : (...args: unknown[]) => {
                              if (name === 'on_action')
                                  on.set(args[0] as string, args[1]);
                              else if (name.startsWith('on_'))
                                  on.set(name, args[0]);
                              return self;
                          },
            },
        );
        return self;
    },
}));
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
vi.stubGlobal('localStorage', {
    getItem: () => null,
    key: () => null,
    length: 0,
    removeItem: () => {},
    setItem: () => {},
});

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
    const { on } = drawn as unknown as { on: Map<string, Handler> };
    for (const stroke of strokes) {
        on.get('on_modifiers_changed')?.(
            { modifiers: { platform: stroke.startsWith('cmd') } },
            cx,
        );
        on.get(bound.get(stroke) ?? '')?.({}, cx);
    }
    expect(press).toHaveBeenCalledTimes(presses);
});
