import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';

import { LEGACY_DECK } from '../_shared/legacy.js';

type El = { id: string | null; kids: unknown[] };
const { make } = vi.hoisted(() => ({
    make: (): unknown => {
        const el: El = { id: null, kids: [] };
        const self: unknown = new Proxy(el, {
            get(target, name) {
                if (name === 'raw') return target;
                return (...args: unknown[]) => {
                    if (name === 'id') target.id = String(args[0]);
                    else if (name === 'child') target.kids.push(args[0]);
                    else if (name === 'children')
                        target.kids.push(...(args[0] as unknown[]));
                    else if (name === 'when' && args[0])
                        (args[1] as (el: unknown) => void)(self);
                    return self;
                };
            },
        });
        return self;
    },
}));

// his app home, as the deck left it: its saved store holds his glide order, the lanes file three cards
const at = vi.hoisted(() => ({ home: '' }));
const ORDER = ['l3', 'l1', 'l2'];
const LANES = { lanes: ['l1', 'l2', 'l3'].map((id) => ({ id, title: id })) };

vi.mock('gpui-kit', () => ({
    View: class {},
    div: make,
    image: make,
    svg: make,
}));
vi.mock('gpui-base', () => ({
    TextView: { markdown: make },
    h_flex: make,
    v_flex: make,
}));
vi.mock('herdr', () => ({
    appHome: () => at.home,
    exec: vi.fn(),
    focused: () => null,
    home: () => '/Users/me',
    props: () => ({ block: 'glide' }),
    readTextFile: async (path: string) =>
        path.endsWith('lanes.json')
            ? JSON.stringify(LANES)
            : readFileSync(path, 'utf8'),
    run: vi.fn(),
    settings: () => ({}),
    shared: () => null,
    theme: () => new Proxy({}, { get: () => '#336699' }),
    watchFolder: () => new Promise(() => {}),
}));

function plantDeck() {
    at.home = mkdtempSync(join(process.env.TMPDIR ?? '/tmp', 'glide-main-'));
    const deck = join(at.home, 'data', LEGACY_DECK);
    mkdirSync(deck, { recursive: true });
    const order = ORDER.map((id) => ({ id, lane: id, plan: null }));
    writeFileSync(
        join(deck, 'store-c2ffde1dde6fe160.json'),
        JSON.stringify({ 'glide:order': JSON.stringify(order) }),
    );
}

const cx = (): unknown => ({
    focus_handle: () => ({ focus: vi.fn() }),
    notify: vi.fn(),
    spawn: (run: (cx: unknown) => unknown) => void run(cx()),
    timer: { after: (_ms: number, fire: (cx: unknown) => void) => fire(cx()) },
});
const all = (el: unknown): El[] => {
    const own =
        el && typeof el === 'object' ? (el as { raw?: El }).raw : undefined;
    return own ? [own, ...own.kids.flatMap(all)] : [];
};

test('a first start of x-herdr-glide shows the card order the deck saved', async () => {
    plantDeck();
    const kept = new Map<string, string>();
    vi.stubGlobal('localStorage', {
        getItem: (key: string) => kept.get(key) ?? null,
        setItem: (key: string, value: string) => void kept.set(key, value),
    });
    const { default: Glide } = await import('./main.js');
    const view = new Glide();
    view.init(undefined, cx() as never);
    const drawn = () =>
        all(view.render())
            .map((e) => e.id)
            .filter((id) => id?.startsWith('lane-'))
            .map((id) => id?.slice('lane-'.length));
    await vi.waitFor(() => expect(drawn()).toEqual(ORDER));
});
