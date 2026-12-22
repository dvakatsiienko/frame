import { beforeEach, expect, test, vi } from 'vitest';

// the closes made in a popup (a pill's menu, the picker) against a stand-in herdr: each leaves its tab for the bar's
// question, and neither ever ends a tab itself (FRM-723)
type KeyDown = (e: unknown, cx: unknown) => void;
const { did, herdr, make, store } = vi.hoisted(() => {
    const did: unknown[][] = [];
    const store = new Map<string, unknown>();
    const make = (): unknown => {
        const own: { keys: KeyDown | null } = { keys: null };
        const self: unknown = new Proxy(own, {
            get(target, name) {
                if (name === 'keys') return target.keys;
                return (...args: unknown[]) => {
                    if (name === 'on_key_down')
                        target.keys = args[0] as KeyDown;
                    return self;
                };
            },
        });
        return self;
    };
    const tabs = [
        { active: false, id: 'tbA', name: 'clio' },
        { active: true, id: 'tbB', name: 'codie' },
    ];
    const herdr = {
        agents: () => [],
        closeOverlay: (id: string) => did.push(['closeOverlay', id]),
        hc: async () => ({ code: 1, stdout: '' }),
        keys: () => [
            { action: 'tab.rename', keys: 'f2', section: 'global' },
            {
                action: 'pane.zoom',
                keys: 'cmd-shift-enter',
                section: 'global',
            },
            {
                action: 'x-herdr-tab-pills.close',
                keys: 'cmd-w',
                section: 'global',
            },
        ],
        props: () => ({ overlay: 'ov1' }),
        run: (...args: unknown[]) => did.push(['run', ...args]),
        setShared: (key: string, value: unknown) => {
            did.push(['setShared', key]);
            store.set(key, value);
        },
        settings: () => ({ zoom: 1 }),
        shared: (key: string) => store.get(key) ?? null,
        spaces: () => [
            { active: true, id: 'sp1', name: '~', status: 'working', tabs },
        ],
        terminals: () => [],
        theme: () => ({}),
    };
    return { did, herdr, make, store };
});
vi.mock('herdr', () => herdr);
vi.mock('gpui-kit', () => ({ div: make, svg: make }));
vi.mock('gpui-base', () => ({
    Input: { new: make },
    InputState: { new: () => ({ focus: () => {}, on: () => {} }) },
    h_flex: make,
    v_flex: make,
}));

const { CLOSE_PRESS, closePressAfter, closePressedAt } = await import(
    './close-press.js'
);
const { Picker } = await import('./picker.js');
const { itemMenu } = await import('./item-menu.js');
const { keyHint } = await import('./parts.js');
const { tabItems } = await import('./tab-menu.js');

const cx = {
    focus_handle: () => ({}),
    notify: () => {},
    spawn: () => {},
    stop_propagation: () => {},
    timer: { after: () => {} },
};
const keysOf = (view: unknown) => (view as { keys: KeyDown }).keys;
const asked = [
    ['closeOverlay', 'ov1'],
    ['setShared', CLOSE_PRESS],
];

beforeEach(() => {
    did.length = 0;
    store.clear();
});

test("the menu's third row, reached by ↓ ↓ Enter, leaves its tab for the question and ends nothing", () => {
    let at = 0;
    const press = keysOf(
        itemMenu(
            {},
            tabItems({ id: 'tbA', space: 'sp1' }, 'ov1'),
            {} as never,
            () => {},
            {
                get: () => at,
                set: (next) => {
                    at = next;
                },
            },
        ),
    );
    for (const key of ['down', 'down', 'enter']) press({ key }, cx);
    expect(did).toEqual(asked);
    expect(closePressAfter(0)).toMatchObject({ tab: 'tbA' });
});

test('⌃D in the picker leaves the chosen tab for the question and ends nothing', () => {
    const picker = new Picker();
    picker.init(null, cx);
    // it opens on the shown tab; ↑ chooses the one before it
    keysOf(picker.render())({ key: 'up' }, cx);
    keysOf(picker.render())({ key: 'd', modifiers: { control: true } }, cx);
    expect(did.filter(([what]) => what !== 'run')).toEqual(asked);
    expect(did.filter(([what]) => what === 'run')).toEqual([]);
    expect(closePressAfter(0)).toMatchObject({ tab: 'tbA' });
});

test('a press is taken up once, and one from before a reload never', () => {
    store.set(CLOSE_PRESS, { at: 50, tab: 'tbA' });
    expect(closePressAfter(49)).toEqual({ at: 50, tab: 'tbA' });
    expect(closePressAfter(50)).toBeNull();
    expect(closePressedAt()).toBe(50);
});

test('a row shows the key its command is on, or none', () => {
    expect(keyHint('x-herdr-tab-pills.close')).toEqual(['⌘', 'W']);
    expect(keyHint('tab.rename')).toEqual(['F2']);
    expect(keyHint('pane.zoom')).toEqual(['⌘', '⇧', '⏎']);
    expect(keyHint('tab.new')).toEqual([]);
});
