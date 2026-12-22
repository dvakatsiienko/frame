import { afterEach, beforeEach, expect, test, vi } from 'vitest';

// a key in an ask's steer box, from the deck's own key list through the box's action to the press it makes (FRM-757:W5,
// W6, W9)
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
    appHome: () => '/app',
    exec: vi.fn(),
    home: () => '/Users/me',
    layout: () => null,
    nextCommand: () => new Promise(() => {}),
    props: () => ({}),
    readTextFile: async () => null,
    run: vi.fn(),
    setShared: vi.fn(),
    shared: () => null,
    watchFolder: () => new Promise(() => {}),
    writeTextFile: vi.fn(),
}));
vi.mock('fs/promises', () => ({ readdir: async () => [], unlink: vi.fn() }));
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

const { default: Deck } = await import('./main.js');

const TICK = { isPush: false, verdict: 'tick' };
const REPLAY = { isPush: false, verdict: 'replay' };
const PUSH = { isPush: true, verdict: 'tick' };
const PUSH_REPLAY = { isPush: true, verdict: 'replay' };

function box() {
    const deck = new Deck();
    const bound = new Map<string, string>();
    const cx = {
        bind_keys: (keys: { action: string; keystroke: string }[]) => {
            for (const k of keys) bound.set(k.keystroke, k.action);
        },
        spawn: () => {},
        timer: { after: () => {}, every: () => {} },
    };
    deck.init(undefined, cx as never);
    deck.rows = [
        { asks: [{ id: 'o3', pick: 'yes', text: 'go?' }], sid: 's1' },
    ] as never;
    deck.steers.make('s1:o3');
    const did = vi.spyOn(deck.presses, 'act').mockReturnValue(undefined);
    const drawn = deck.steerOf({} as never, 's1:o3', 0, false);
    const { on } = drawn as unknown as { on: Map<string, Handler> };
    const hold = (platform: boolean) =>
        on.get('on_modifiers_changed')?.({ modifiers: { platform } }, cx);
    return {
        did: () => did.mock.calls.map((c) => c[3]),
        /** a chord's keystroke, `after` the one before */
        key(keystroke: string, after = 0) {
            vi.advanceTimersByTime(after);
            hold(keystroke.startsWith('cmd'));
            on.get(bound.get(keystroke) ?? '')?.({}, cx);
        },
        keyUp: () => on.get('on_key_up')?.({ key: 'enter' }, cx),
    };
}
beforeEach(() => {
    vi.useFakeTimers();
});
afterEach(() => {
    vi.useRealTimers();
});

test.each([
    ['enter', TICK],
    ['cmd-enter', PUSH],
    ['alt-enter', REPLAY],
    ['cmd-alt-enter', PUSH_REPLAY],
])('%s makes its own press', (keystroke, press) => {
    const b = box();
    b.key(keystroke);
    expect(b.did()).toEqual([press]);
});

test.each([
    ['⌘⌥ Enter, ⌥ then ⌘', ['cmd-alt-enter', 'cmd-enter', 'enter', 'enter']],
    ['⌘⌥ Enter, ⌘', ['cmd-alt-enter', 'alt-enter', 'alt-enter']],
    ['⌘ Enter, ⌘', ['cmd-enter', 'enter', 'enter']],
])(
    'a held %s let go first: what Enter repeats presses nothing',
    (_keys, [first = '', ...repeats]) => {
        const b = box();
        b.key(first);
        // the first repeat comes 150 ms in, or 15 ms after the one before
        for (const [i, k] of repeats.entries())
            b.key(k, i === 0 && !k.startsWith('cmd') ? 150 : 15);
        for (let i = 0; i < 30; i++) b.key(repeats.at(-1) ?? '', 15);
        expect(b.did()).toHaveLength(1);
        b.keyUp();
        b.key('enter', 300);
        expect(b.did()).toHaveLength(2);
    },
);

test('an Enter a while after a ⌘ Enter is a press of its own', () => {
    const b = box();
    b.key('cmd-enter');
    b.key('enter', 400);
    expect(b.did()).toEqual([PUSH, TICK]);
});
