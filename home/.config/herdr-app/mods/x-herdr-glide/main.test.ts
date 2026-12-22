import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';

import { LEGACY_DECK } from '../_shared/legacy.js';

const { all, element, memoryStore } = await vi.hoisted(
    () => import('../_shared/herdr-fakes.ts'),
);

// his app home, as the deck left it: its saved store holds his glide order, the lanes file three cards
const at = vi.hoisted(() => ({ home: '' }));
const ORDER = ['l3', 'l1', 'l2'];
const LANES = { lanes: ['l1', 'l2', 'l3'].map((id) => ({ id, title: id })) };

vi.mock('gpui-kit', () => ({
    View: class {},
    div: element,
    image: element,
    svg: element,
}));
vi.mock('gpui-base', () => ({
    TextView: { markdown: element },
    h_flex: element,
    v_flex: element,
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
test('a first start of x-herdr-glide shows the card order the deck saved', async () => {
    plantDeck();
    vi.stubGlobal('localStorage', memoryStore());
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
