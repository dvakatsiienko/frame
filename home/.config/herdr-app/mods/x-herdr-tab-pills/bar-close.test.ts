import { beforeEach, expect, test, vi } from 'vitest';

// the bar takes up a close pressed in one of this mod's popups: it asks about the tab pressed, never the one focused
// now, once, and after its draw (FRM-723)
const at = vi.hoisted(() => ({
    opened: [] as { props: { closeAsk: { tab: string; title: string } } }[],
    ran: [] as unknown[][],
    shared: new Map<string, unknown>(),
    waiting: [] as ((cx: unknown) => void)[],
}));
vi.mock('gpui-kit', () => {
    const make = (): unknown => {
        const self: unknown = new Proxy({}, { get: () => () => self });
        return self;
    };
    return { View: class {}, div: make, image: make, svg: make };
});
vi.mock('gpui-base', () => ({}));
vi.mock('herdr', () => ({
    closeOverlay: vi.fn(),
    focused: () => ({ tab: 'tbB' }),
    hc: async () => null,
    home: () => '/Users/me',
    nextCommand: () => new Promise(() => {}),
    openOverlay: (spec: (typeof at.opened)[number]) => at.opened.push(spec),
    panes: () =>
        ['tbA', 'tbB'].map((tab) => ({
            focused: tab === 'tbB',
            pane: `p-${tab}`,
            program: { agent: true },
            tab,
            terminal: `t-${tab}`,
        })),
    props: () => null,
    readTextFile: async () => null,
    run: (...args: unknown[]) => at.ran.push(args),
    settings: () => ({}),
    shared: (key: string) => at.shared.get(key) ?? null,
    // no shown space: the bar draws nothing, only its take-up runs
    spaces: () => [
        {
            active: false,
            id: 'sp1',
            tabs: [
                { id: 'tbA', name: 'clio' },
                { id: 'tbB', name: 'codie' },
            ],
        },
    ],
    theme: () => ({}),
    watchFolder: () => new Promise(() => {}),
}));
const { default: TabPills } = await import('./main.js');
const { CLOSE_PRESS } = await import('./close-press.js');
const { askEnd } = await import('./pills.js');

const cx = {
    bind_keys: vi.fn(),
    focus_handle: () => ({ focus: vi.fn() }),
    notify: vi.fn(),
    spawn: (body: (cx: unknown) => unknown) => body(cx),
    timer: {
        after: (_ms: number, then: (cx: unknown) => void) =>
            at.waiting.push(then),
    },
};

function bar() {
    const view = new TabPills();
    view.init(null, cx as never);
    at.waiting.length = 0;
    return view;
}
const settle = () => {
    for (const then of at.waiting.splice(0)) then(cx);
};

beforeEach(() => {
    at.opened.length = 0;
    at.ran.length = 0;
    at.shared.clear();
    askEnd();
});

test('a popup’s close asks about the tab pressed, not the focused one, and only once', () => {
    const view = bar();
    at.shared.set(CLOSE_PRESS, { at: 10, tab: 'tbA' });
    view.render(cx as never);
    // nothing opens inside the draw
    expect(at.opened).toEqual([]);
    settle();
    expect(at.opened.map((o) => o.props.closeAsk.tab)).toEqual(['tbA']);
    expect(at.opened[0]?.props.closeAsk.title).toBe('Close clio?');
    // the ask answered, a later draw does not ask again
    askEnd();
    view.render(cx as never);
    settle();
    expect(at.opened).toHaveLength(1);
    expect(at.ran).toEqual([]);
});

test('a press from before the bar started asks nothing', () => {
    at.shared.set(CLOSE_PRESS, { at: 10, tab: 'tbA' });
    const view = bar();
    view.render(cx as never);
    settle();
    expect(at.opened).toEqual([]);
});
