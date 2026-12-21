import { beforeEach, expect, test, vi } from 'vitest';

// the bar takes up a close pressed in one of this mod's popups: it asks about the tab pressed, never the one focused
// now, once, and after its draw (FRM-723)
const at = vi.hoisted(() => ({
    commands: [] as ((command: string) => void)[],
    focused: { pane: 'p-tbB' as string | null, tab: 'tbB' },
    opened: [] as { props: { closeAsk: Record<string, string> } }[],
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
    focused: () => at.focused,
    hc: async () => null,
    home: () => '/Users/me',
    nextCommand: () => new Promise((take) => at.commands.push(take)),
    notify: vi.fn(),
    openOverlay: (spec: (typeof at.opened)[number]) => at.opened.push(spec),
    // clio alone in her tab, codie beside a second agent in a split
    panes: () =>
        [
            ['p-tbA', 'tbA'],
            ['p-tbB', 'tbB'],
            ['p-split', 'tbB'],
        ].map(([pane, tab]) => ({
            focused: pane === 'p-tbB',
            name: null,
            pane,
            program: { agent: true, name: 'Claude Code' },
            tab,
            terminal: `t-${pane}`,
        })),
    props: () => null,
    readTextFile: async () => null,
    run: (...args: unknown[]) => at.ran.push(args),
    setShared: (key: string, value: unknown) => at.shared.set(key, value),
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
    at.commands.length = 0;
    at.focused = { pane: 'p-tbB', tab: 'tbB' };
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
    expect(at.opened[0]?.props.closeAsk.title).toBe('close clio?');
    // the ask answered, a later draw does not ask again
    askEnd();
    view.render(cx as never);
    settle();
    expect(at.opened).toHaveLength(1);
    expect(at.ran).toEqual([]);
});

test('his «close» in the question ends the tab asked about, with no second question', async () => {
    const view = bar();
    at.shared.set(CLOSE_PRESS, { at: 10, isConfirmed: true, tab: 'tbA' });
    view.render(cx as never);
    settle();
    await vi.waitFor(() =>
        expect(at.ran).toEqual([['tab.close', { confirmed: true, id: 'tbA' }]]),
    );
    expect(at.opened).toEqual([]);
});

test('with the other tab still closing, the one left is the last and asks for the space too', () => {
    const view = bar();
    at.shared.set('x-herdr-tab-pills.closing', [{ tab: 'tbB', threads: [] }]);
    at.shared.set(CLOSE_PRESS, { at: 10, tab: 'tbA' });
    view.render(cx as never);
    settle();
    expect(at.opened.map((o) => o.props.closeAsk.detail)).toEqual([
        'closing the tab ends its agent, and the space closes too.',
    ]);
});

test('a close pressed again on a tab still closing asks nothing', () => {
    const view = bar();
    at.shared.set('x-herdr-tab-pills.closing', [{ tab: 'tbA', threads: [] }]);
    at.shared.set(CLOSE_PRESS, { at: 10, tab: 'tbA' });
    view.render(cx as never);
    settle();
    expect(at.opened).toEqual([]);
});

test('a press from before the bar started asks nothing', () => {
    at.shared.set(CLOSE_PRESS, { at: 10, tab: 'tbA' });
    const view = bar();
    view.render(cx as never);
    settle();
    expect(at.opened).toEqual([]);
});

test('one pane of a split asks about that pane alone', () => {
    const view = bar();
    at.shared.set(CLOSE_PRESS, { at: 10, pane: 'p-split' });
    view.render(cx as never);
    settle();
    expect(at.opened.map((o) => o.props.closeAsk)).toEqual([
        {
            detail: 'closing the pane ends its agent.',
            pane: 'p-split',
            title: 'close Claude Code?',
        },
    ]);
    expect(at.ran).toEqual([]);
});

test("a tab's only pane asks about the tab", () => {
    const view = bar();
    at.shared.set(CLOSE_PRESS, { at: 10, pane: 'p-tbA' });
    view.render(cx as never);
    settle();
    expect(at.opened.map((o) => o.props.closeAsk.tab)).toEqual(['tbA']);
});

test('⇧⌘W asks about the focused pane, and does nothing while the tray holds the keyboard', async () => {
    bar();
    at.commands[0]?.('closepane');
    await Promise.resolve();
    expect(at.opened.map((o) => o.props.closeAsk.pane)).toEqual(['p-tbB']);
    askEnd();
    at.focused = { pane: null, tab: 'tbB' };
    await Promise.resolve();
    at.commands[1]?.('closepane');
    await Promise.resolve();
    expect(at.commands.length).toBeGreaterThan(1);
    expect(at.opened).toHaveLength(1);
    expect(at.ran).toEqual([]);
});
