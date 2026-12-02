import { expect, test, vi } from 'vitest';

// a deck copy a layout still names with `view: glide` (or the hidden `view: seat`) draws nothing and reads nothing, so
// a layout not yet moved to x-herdr-glide never runs a second deck in his sidebar
const at = vi.hoisted(() => ({ reads: 0, view: 'glide', watches: 0 }));
const blank = { blank: true };

vi.mock('herdr', () => ({
    agents: () => [],
    appHome: () => '/app',
    exec: async () => ({ code: 0, stderr: '', stdout: '' }),
    home: () => '/Users/me',
    layout: () => null,
    nextCommand: () => new Promise(() => {}),
    notify: vi.fn(),
    props: () => ({ view: at.view }),
    readTextFile: async () => {
        at.reads += 1;
        return null;
    },
    run: vi.fn(),
    setShared: vi.fn(),
    shared: () => null,
    theme: () => ({}),
    watchFolder: () => {
        at.watches += 1;
        return new Promise(() => {});
    },
    writeTextFile: vi.fn(),
}));
vi.mock('fs/promises', () => ({
    readdir: async () => [],
    unlink: async () => {},
}));
vi.mock('gpui-kit', () => ({ View: class {}, div: () => blank }));
vi.mock('gpui-base', () => ({ InputState: { new: vi.fn() }, v_flex: vi.fn() }));
vi.stubGlobal('localStorage', {
    getItem: () => null,
    key: () => null,
    length: 0,
    removeItem: () => {},
    setItem: () => {},
});

const { default: Deck } = await import('./main.js');

const cx = {
    bind_keys: () => {},
    focus_handle: () => ({ focus: () => {} }),
    notify: () => {},
    on_action: () => {},
    spawn: (run: (c: unknown) => Promise<void>) => void run(cx),
    timer: {
        after: (_ms: number, run: (c: unknown) => void) => run(cx),
        every: () => ({ cancel() {} }),
    },
};

test.each(['glide', 'seat'])(
    'a `view: %s` copy of the deck draws nothing and reads nothing',
    async (view) => {
        at.view = view;
        at.reads = 0;
        at.watches = 0;
        const deck = new Deck();
        deck.init(undefined, cx as never);
        await new Promise((done) => setTimeout(done, 0));
        expect({
            drawn: deck.render(cx as never),
            reads: at.reads,
            watches: at.watches,
        }).toEqual({ drawn: blank, reads: 0, watches: 0 });
    },
);
