import { beforeEach, describe, expect, test, vi } from 'vitest';

type Handler = (...args: unknown[]) => unknown;
type El = {
    calls: string[];
    id: string | null;
    kids: unknown[];
    on: Map<string, Handler>;
};
const { make } = vi.hoisted(() => ({
    make: (): unknown => {
        const el: El = { calls: [], id: null, kids: [], on: new Map() };
        const self: unknown = new Proxy(el, {
            get(target, name) {
                if (name === 'raw') return target;
                return (...args: unknown[]) => {
                    target.calls.push(String(name));
                    if (name === 'id') target.id = String(args[0]);
                    else if (name === 'child') target.kids.push(args[0]);
                    else if (name === 'children')
                        target.kids.push(...(args[0] as unknown[]));
                    else if (name === 'when' && args[0])
                        (args[1] as (el: unknown) => void)(self);
                    else if (typeof name === 'string' && name.startsWith('on_'))
                        target.on.set(name, args.at(-1) as Handler);
                    return self;
                };
            },
        });
        return self;
    },
}));
const at = vi.hoisted(() => ({
    lanes: [] as unknown[],
    opened: [] as string[][],
    /** what orbit publishes of each thread's facts */
    shared: null as unknown,
    /** a write of lanes.json, as herdr's watch reports it */
    wake: () => {},
}));
vi.mock('gpui-kit', () => ({
    Background: { linear_gradient: make },
    PathBuilder: { fill: make },
    div: make,
    image: make,
    svg: make,
}));
// herdr's paint door is a global of its runtime
(globalThis as unknown as { window: unknown }).window = { paint_path: make };
vi.mock('gpui-base', () => ({
    TextView: { markdown: make },
    h_flex: make,
    v_flex: make,
}));
vi.mock('herdr', () => ({
    exec: async (program: string, args: string[]) => {
        if (program === 'open') at.opened.push(args);
        return { code: 0, stdout: '' };
    },
    focused: () => null,
    home: () => '/Users/me',
    readTextFile: async () => JSON.stringify({ lanes: at.lanes }),
    run: vi.fn(),
    settings: () => ({}),
    shared: () => at.shared,
    theme: () => new Proxy({}, { get: () => '#336699' }),
    watchFolder: () =>
        new Promise((done) => {
            at.wake = () => done(['/Users/me/.claude/shelf/lanes.json']);
        }),
}));
const { createGlide } = await import('./glide-view.js');

const all = (el: unknown): El[] => {
    const own =
        el && typeof el === 'object' ? (el as { raw?: El }).raw : undefined;
    return own ? [own, ...own.kids.flatMap(all)] : [];
};
const lane = (id: string, plan?: string) => ({
    current: 0,
    id,
    items: [
        { isDone: false, text: `${id} one`, ticket: 'FRM-639' },
        { isDone: false, text: `${id} two` },
    ],
    title: `herdr — ${id}`,
    ...(plan ? { plan } : {}),
});
const memory = () => {
    const kept = new Map<string, string>();
    return {
        getItem: (key: string) => kept.get(key) ?? null,
        setItem: (key: string, value: string) => void kept.set(key, value),
    };
};
const cx = () => ({
    focus_handle: () => ({ focus: vi.fn() }),
    notify: vi.fn(),
    spawn: (run: (cx: unknown) => unknown) => void run(cx()),
    stop_propagation: vi.fn(),
    // a drop's settle ends at once: his next press is a fresh one
    timer: { after: (_ms: number, fire: (cx: unknown) => void) => fire(cx()) },
});
/** a glide copy started over the store, its first read drawn */
const started = async (store = memory()) => {
    const glide = createGlide('glide', store);
    glide.init(cx() as never);
    await new Promise((done) => setTimeout(done, 0));
    return { glide, store };
};
const drawn = (glide: { render: () => unknown }) => all(glide.render());
const byId = (glide: { render: () => unknown }, id: string) => {
    const hit = drawn(glide).find((e) => e.id === id);
    if (!hit) throw new Error(`${id} is not drawn`);
    return hit;
};
const order = (glide: { render: () => unknown }) =>
    drawn(glide)
        .map((e) => e.id)
        .filter((id) => id?.startsWith('lane-l'))
        .map((id) => id?.slice('lane-'.length));
const steps = (glide: { render: () => unknown }, id: string) =>
    new Set(
        byId(glide, `lane-${id}`)
            .kids.flatMap(all)
            .flatMap((e) => e.kids)
            .filter((k) => typeof k === 'string' && k.startsWith(`${id} `)),
    ).size;

// each card 40 px tall, 8 apart: one slot is 48 px
const press = (glide: { render: () => unknown }, id: string, y: number) =>
    byId(glide, `lane-${id}`).on.get('on_mouse_down')?.(
        {
            bounds: { height: 40, width: 200 },
            local_position: { x: 10, y: 10 },
            position: { x: 10, y },
        },
        cx(),
    );
const move = (glide: { render: () => unknown }, y: number) =>
    byId(glide, 'x-herdr-glide-zone').on.get('on_mouse_move')?.(
        { local_position: { x: 10, y }, position: { x: 10, y } },
        cx(),
    );
const release = (glide: { render: () => unknown }) =>
    byId(glide, 'x-herdr-glide-zone').on.get('on_mouse_up')?.({}, cx());
/** he drags a card by `slots` places, up when negative */
const dragBy = (
    glide: { render: () => unknown },
    id: string,
    slots: number,
) => {
    press(glide, id, 200);
    move(glide, 200 + slots * 24);
    move(glide, 200 + slots * 48);
    release(glide);
};

beforeEach(() => {
    at.lanes = [lane('l1'), lane('l2'), lane('l3')];
    at.opened.length = 0;
    at.shared = null;
});

// FRM-591 H, exit 9
test('a lane whose codie waits says on whom in place of its step', async () => {
    at.lanes = [{ ...lane('l1'), linkedIds: { codie: 's-codie' } }];
    at.shared = {
        at: Date.now(),
        threads: {
            '7': {
                sid: 's-codie',
                since: Date.now(),
                state: 'waiting',
                wait: 'waiting on **🦉 clio**',
            },
        },
    };
    const { glide } = await started();
    expect(byId(glide, 'lane-wait-l1')).toBeTruthy();
    expect(steps(glide, 'l1')).toBe(0);
    at.shared = null;
    expect(drawn(glide).some((e) => e.id === 'lane-wait-l1')).toBe(false);
    expect(steps(glide, 'l1')).toBe(1);
});

test("a card named by hand has its step's ticket as its pill (FRM-527:W137)", async () => {
    at.lanes = [
        {
            current: 1,
            id: 'l121',
            items: [
                { isDone: true, text: 'a', ticket: 'FRM-689' },
                { isDone: false, text: 'b', ticket: 'FRM-639' },
            ],
            title: 'mods — a card named by hand',
        },
    ];
    const { glide } = await started();
    expect(byId(glide, 'lane-ticket-l121').kids).toEqual(['FRM-639']);
});

// FRM-527 step 161, exits 1–4
test('an order carried into the store after the first read shows at reorder', async () => {
    const { glide, store } = await started();
    store.setItem(
        'glide:order',
        JSON.stringify(
            ['l3', 'l1', 'l2'].map((id) => ({ id, lane: 'herdr', plan: null })),
        ),
    );
    glide.reorder();
    expect(order(glide)).toEqual(['l3', 'l1', 'l2']);
});

describe('he drags a card to change the order', () => {
    test('past an open card the drag waits for half its height', async () => {
        const { glide } = await started();
        for (const [id, height] of [
            ['l1', 40],
            ['l2', 200],
            ['l3', 40],
        ] as const)
            byId(glide, `lane-${id}`).on.get('on_size_change')?.({ height });
        press(glide, 'l1', 200);
        move(glide, 230);
        move(glide, 260);
        release(glide);
        expect(order(glide)).toEqual(['l1', 'l2', 'l3']);
    });

    test('a lanes.json write during the drag moves the card he holds', async () => {
        const { glide } = await started();
        press(glide, 'l3', 200);
        move(glide, 176);
        move(glide, 104);
        at.lanes = [lane('l0'), ...at.lanes];
        at.wake();
        await new Promise((done) => setTimeout(done, 0));
        release(glide);
        expect(order(glide)).toEqual(['l3', 'l0', 'l1', 'l2']);
    });

    test('two cards of one plan keep the drag’s places', async () => {
        const plan = '~/.local/state/x/lanes/a/lane-plan.md';
        at.lanes = [lane('l1', plan), lane('l2', plan), lane('l3')];
        const { glide } = await started();
        dragBy(glide, 'l3', -2);
        expect(order(glide)).toEqual(['l3', 'l1', 'l2']);
    });

    test('a drop between two cards of one plan lands between them, through a reload', async () => {
        const plan = '~/.local/state/x/lanes/a/lane-plan.md';
        at.lanes = [lane('l1', plan), lane('l2', plan), lane('l3')];
        const { glide, store } = await started();
        dragBy(glide, 'l3', -1);
        expect(order(glide)).toEqual(['l1', 'l3', 'l2']);
        // the file lists them in another order now: each card still finds its own place
        at.lanes = [lane('l2', plan), lane('l1', plan), lane('l3')];
        expect(order((await started(store)).glide)).toEqual(['l1', 'l3', 'l2']);
    });

    test('a lane that gets a new card with a plan keeps its place by its codie', async () => {
        const codie = { linkedIds: { codie: 's-codie' } };
        at.lanes = [lane('l1'), lane('l2'), { ...lane('l3'), ...codie }];
        const { glide, store } = await started();
        dragBy(glide, 'l3', -2);
        at.lanes = [
            lane('l1'),
            lane('l2'),
            {
                ...lane('l7', '~/.local/state/x/lanes/h/lane-plan.md'),
                ...codie,
            },
        ];
        expect(order((await started(store)).glide)).toEqual(['l7', 'l1', 'l2']);
    });

    test('a new card of a plan whose own card still shows lands last, never in that card’s place', async () => {
        const plan = '~/.local/state/x/lanes/a/lane-plan.md';
        at.lanes = [lane('l1', plan), lane('l2'), lane('l3')];
        const { glide, store } = await started();
        dragBy(glide, 'l1', 1);
        expect(order(glide)).toEqual(['l2', 'l1', 'l3']);
        at.lanes = [lane('l9', plan), lane('l2'), lane('l1', plan)];
        expect(order((await started(store)).glide)).toEqual(['l2', 'l1', 'l9']);
    });

    test('a kept order that is no list reads as none', async () => {
        const store = memory();
        store.setItem('glide:order', '{"l3": 0}');
        expect(order((await started(store)).glide)).toEqual(['l1', 'l2', 'l3']);
    });

    test('the third dragged above the first holds through a reload, and a fourth card lands last', async () => {
        const { glide, store } = await started();
        dragBy(glide, 'l3', -2);
        expect(order(glide)).toEqual(['l3', 'l1', 'l2']);
        at.lanes = [...at.lanes, lane('l4')];
        const again = await started(store);
        expect(order(again.glide)).toEqual(['l3', 'l1', 'l2', 'l4']);
    });

    test('a lane that ends leaves, the others keep their places', async () => {
        const { glide, store } = await started();
        dragBy(glide, 'l3', -2);
        at.lanes = [lane('l2'), lane('l3')];
        expect(order((await started(store)).glide)).toEqual(['l3', 'l2']);
    });

    test('a lane that comes back as a new card of its plan keeps its place', async () => {
        at.lanes = [
            lane('l1', '~/.local/state/x/lanes/a/lane-plan.md'),
            lane('l2'),
            lane('l3'),
        ];
        const { glide, store } = await started();
        dragBy(glide, 'l3', -2);
        expect(order(glide)).toEqual(['l3', 'l1', 'l2']);
        at.lanes = [
            lane('l2'),
            lane('l3'),
            lane('l9', '/Users/me/.local/state/x/lanes/a/lane-plan.md'),
        ];
        expect(order((await started(store)).glide)).toEqual(['l3', 'l9', 'l2']);
    });

    test('a click opens a card to every step and folds it again; a drag does neither', async () => {
        const { glide } = await started();
        expect(steps(glide, 'l1')).toBe(1);
        press(glide, 'l1', 200);
        release(glide);
        expect(steps(glide, 'l1')).toBe(2);
        dragBy(glide, 'l1', 1);
        expect(steps(glide, 'l1')).toBe(2);
        press(glide, 'l1', 200);
        release(glide);
        expect(steps(glide, 'l1')).toBe(1);
    });

    test('a press on the ticket pill lifts no card, and its click opens the ticket', async () => {
        const { glide } = await started();
        const c = cx();
        byId(glide, 'lane-ticket-l1').on.get('on_mouse_down')?.({}, c);
        expect(c.stop_propagation).toHaveBeenCalled();
        byId(glide, 'lane-ticket-l1').on.get('on_click')?.({}, cx());
        await new Promise((done) => setTimeout(done, 0));
        expect(at.opened).toEqual([['https://linear.app/x-com/issue/FRM-639']]);
    });

    test('a drag past the glide’s edge springs home and moves nothing', async () => {
        const { glide, store } = await started();
        press(glide, 'l3', 200);
        move(glide, 104);
        byId(glide, 'x-herdr-glide-zone').on.get('on_hover')?.(false, cx());
        release(glide);
        expect(order(glide)).toEqual(['l1', 'l2', 'l3']);
        expect(order((await started(store)).glide)).toEqual(['l1', 'l2', 'l3']);
    });
});

test('dragged taller than its cards, glide scrolls in the whole block, no strip left under it', async () => {
    const { glide } = await started();
    const scroll = byId(glide, 'x-herdr-glide-scroll');
    expect(scroll.calls).toContain('size_full');
    expect(scroll.calls).not.toContain('max_h');
});

// dima, 21 Dec 12:36
test('a title or a step cut with «…» shows its full words on hover, one that fits shows none', async () => {
    const { glide } = await started();
    const widths = (id: string, box: number, full: number) => {
        byId(glide, id).on.get('on_size_change')?.({ width: box }, cx());
        byId(glide, `${id}-full`).on.get('on_size_change')?.(
            { width: full },
            cx(),
        );
    };
    const hasTip = (id: string) =>
        drawn(glide).some((e) => e.id === id && e.calls.includes('tooltip'));
    widths('glide-title-l1', 200, 320);
    widths('glide-step-l1-0', 200, 320);
    widths('glide-title-l2', 200, 120);
    expect(hasTip('glide-title-l1')).toBe(true);
    expect(hasTip('glide-step-l1-0')).toBe(true);
    expect(hasTip('glide-title-l2')).toBe(false);
    widths('glide-title-l1', 400, 320);
    expect(hasTip('glide-title-l1')).toBe(false);

    press(glide, 'l3', 200);
    move(glide, 176);
    move(glide, 152);
    expect(hasTip('glide-step-l1-0')).toBe(false);
    release(glide);
});
