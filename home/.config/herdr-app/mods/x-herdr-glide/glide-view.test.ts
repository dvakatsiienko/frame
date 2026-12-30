import { beforeEach, describe, expect, test, vi } from 'vitest';

const { all, byId, element, memoryStore } = await vi.hoisted(
  () => import('../_shared/herdr-fakes.ts'),
);
const at = vi.hoisted(() => ({
  /** the glide's ten-second beat */
  beat:    () => {},
  lanes:   [] as unknown[],
  /** what `lsof` prints of the listeners it was asked for */
  listen:  '' as string | null,
  opened:  [] as string[][],
  /** what glide asks of herdr's window */
  run:     vi.fn(),
  /** what orbit publishes of each thread's facts */
  shared:  null as unknown,
  /** x's thread records */
  threads: [] as unknown[],
  /** a write of lanes.json, as herdr's watch reports it */
  wake:    () => {},
}));
vi.mock('gpui-kit', () => ({
  Background:  { linear_gradient: element },
  PathBuilder: { fill: element },
  div:         element,
  image:       element,
  svg:         element,
}));
// herdr's paint door is a global of its runtime
(globalThis as unknown as { window: unknown }).window = { paint_path: element };
vi.mock('gpui-base', () => ({
  TextView: { markdown: element },
  h_flex:   element,
  v_flex:   element,
}));
vi.mock('herdr', () => ({
  agents: () => [{}],
  exec:   async (program: string, args: string[]) => {
    if (program === 'open') at.opened.push(args);

    if (!program.endsWith('lsof')) return { code: 0, stdout: '' };
    if (at.listen === null) throw new Error('no answer in time');

    return { code: 1, stdout: at.listen };
  },
  focused:      () => null,
  home:         () => '/Users/me',
  readTextFile: async (path: string) =>
    JSON.stringify(
      path.endsWith('threads.json')
        ? { threads: at.threads }
        : { lanes: at.lanes },
    ),
  run:         at.run,
  settings:    () => ({}),
  shared:      () => at.shared,
  theme:       () => new Proxy({}, { get: () => '#336699' }),
  watchFolder: () =>
    new Promise((done) => {
      at.wake = () => done([ '/Users/me/.claude/shelf/fleet/lanes.json' ]);
    }),
}));
const { createGlide } = await import('./glide-view.js');

const lane = (id: string, plan?: string) => ({
  current: 0,
  id,
  items:   [
    { isDone: false, text: `${ id } one`, ticket: 'FRM-639' },
    { isDone: false, text: `${ id } two` },
  ],
  title: `herdr — ${ id }`,
  ...(plan ? { plan } : {}),
});
const cx = () => ({
  focus_handle:     () => ({ focus: vi.fn() }),
  notify:           vi.fn(),
  spawn:            (run: (cx: unknown) => unknown) => void run(cx()),
  stop_propagation: vi.fn(),
  // a drop's settle ends at once: his next press is a fresh one
  timer:            {
    after: (_ms: number, fire: (cx: unknown) => void) => fire(cx()),
    every: (_ms: number, fire: (cx: unknown) => void) => {
      at.beat = () => fire(cx());
    },
  },
});
/** a glide copy started over the store, its first read drawn */
const started = async (store = memoryStore()) => {
  const glide = createGlide('glide', store);
  glide.init(cx() as never);
  await new Promise((done) => setTimeout(done, 0));

  return { glide, store };
};
const drawn = (glide: { render: () => unknown }) => all(glide.render());
const order = (glide: { render: () => unknown }) =>
  drawn(glide)
    .map((e) => e.id)
    .filter((id) => id?.startsWith('lane-l'))
    .map((id) => id?.slice('lane-'.length));
const steps = (glide: { render: () => unknown }, id: string) =>
  new Set(
    byId(glide.render(), `lane-${ id }`)
      .kids.flatMap(all)
      .flatMap((e) => e.kids)
      .filter((k) => typeof k === 'string' && k.startsWith(`${ id } `)),
  ).size;

// each card 40 px tall, 8 apart: one slot is 48 px
const press = (glide: { render: () => unknown }, id: string, y: number) =>
  byId(glide.render(), `lane-${ id }`).handler('on_mouse_down')?.(
    {
      bounds:         { height: 40, width: 200 },
      local_position: { x: 10, y: 10 },
      position:       { x: 10, y },
    },
    cx(),
  );
const move = (glide: { render: () => unknown }, y: number) =>
  byId(glide.render(), 'x-herdr-glide-zone').handler('on_mouse_move')?.(
    { local_position: { x: 10, y }, position: { x: 10, y } },
    cx(),
  );
const release = (glide: { render: () => unknown }) =>
  byId(glide.render(), 'x-herdr-glide-zone').handler('on_mouse_up')?.({}, cx());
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
  at.lanes = [ lane('l1'), lane('l2'), lane('l3') ];
  at.listen = '';
  at.opened.length = 0;
  at.shared = null;
});

// FRM-591 H, exit 9
test('a lane whose codie waits says on whom in place of its step', async () => {
  at.lanes = [{ ...lane('l1'), linkedIds: { codie: 's-codie' } }];
  at.shared = {
    at:      Date.now(),
    threads: {
      '7': {
        sid:   's-codie',
        since: Date.now(),
        state: 'waiting',
        wait:  'waiting on **🦉 clio**',
      },
    },
  };
  const { glide } = await started();
  expect(byId(glide.render(), 'lane-wait-l1')).toBeTruthy();
  expect(steps(glide, 'l1')).toBe(0);
  at.shared = null;
  expect(drawn(glide).some((e) => e.id === 'lane-wait-l1')).toBe(false);
  expect(steps(glide, 'l1')).toBe(1);
});

// FRM-784, exit 5: records as x keeps them, `lsof -Fpn` as it prints a server on one address and another on every address
describe("a card links the app its lane's member serves", () => {
  const ATELIER = 'p74529\nf25\nn*:5180\n';
  const VELLUM = 'p71906\nf14\nn[::1]:5181\n';
  const app = (name: string, pid: number, port: number) => ({
    name,
    pid,
    port,
    url: `http://localhost:${ port }`,
  });
  const planOf = (name: string) =>
    `~/.local/state/x/lanes/${ name }/lane-plan.md`;
  beforeEach(() => {
    at.lanes = [
      { ...lane('l1', planOf('atelier-1')), linkedIds: { codie: 's-before' } },
      { ...lane('l2'), linkedIds: { 'sixth-sense': 's-sense' } },
      { ...lane('l3', planOf('cli-9')), linkedIds: { codie: 's-codie' } },
    ];
    at.threads = [
      {
        app:       app('atelier', 74_529, 5180),
        lane:      'atelier-1',
        role:      'codie',
        sessionId: 's-codie',
      },
      {
        app:       app('vellum', 71_906, 5181),
        lane:      'vellum',
        role:      'sixth-sense',
        sessionId: 's-sense',
      },
    ];
  });
  /** the cards that wear a link once the beat read this; null is a check that gave no answer */
  const links = async (
    glide: { render: () => unknown },
    listen: string | null,
  ) => {
    at.listen = listen;
    at.beat();
    await new Promise((done) => setTimeout(done, 0));

    return drawn(glide)
      .map((e) => e.id)
      .filter((id) => id?.startsWith('lane-app-'));
  };

  test("by the lane, so a /clear keeps it and the member's other card wears none", async () => {
    const { glide } = await started();
    expect(await links(glide, VELLUM + ATELIER)).toEqual([
      'lane-app-l1',
      'lane-app-l2',
    ]);
  });

  test('only while the linked pid holds the port', async () => {
    const { glide } = await started();
    await links(glide, VELLUM + ATELIER);
    // the first app stopped, and the second took its port as well
    expect(await links(glide, `${ VELLUM }f15\nn[::1]:5180\n`)).toEqual([
      'lane-app-l2',
    ]);
    expect(await links(glide, '')).toEqual([]);
  });

  test('through one check with no answer, never through two', async () => {
    const { glide } = await started();
    await links(glide, ATELIER);
    expect(await links(glide, null)).toEqual([ 'lane-app-l1' ]);
    expect(await links(glide, null)).toEqual([]);
  });

  test('and a click opens it only when it still runs at the click', async () => {
    const { glide } = await started();
    await links(glide, ATELIER);
    const click = async () => {
      byId(glide.render(), 'lane-app-l1').handler('on_click')?.({}, cx());
      await new Promise((done) => setTimeout(done, 0));
    };
    await click();
    at.listen = 'p999\nf3\nn*:5180\n';
    await click();
    expect(at.opened).toEqual([[ 'http://localhost:5180' ]]);
  });

  test('and a click on one that stopped takes it off, a beat after its draw too', async () => {
    const { glide } = await started();
    await links(glide, ATELIER);
    const row = byId(glide.render(), 'lane-app-l1');
    await links(glide, ATELIER);
    at.listen = '';
    row.handler('on_click')?.({}, cx());
    await new Promise((done) => setTimeout(done, 0));
    expect(drawn(glide).some((e) => e.id === 'lane-app-l1')).toBe(false);
  });

  test('from its load on, before the first beat', async () => {
    at.listen = ATELIER;
    const { glide } = await started();
    await new Promise((done) => setTimeout(done, 0));
    expect(drawn(glide).some((e) => e.id === 'lane-app-l1')).toBe(true);
  });

  test('and a click whose check gives no answer opens nothing and keeps the link', async () => {
    const { glide } = await started();
    await links(glide, ATELIER);
    at.listen = null;
    byId(glide.render(), 'lane-app-l1').handler('on_click')?.({}, cx());
    await new Promise((done) => setTimeout(done, 0));
    expect(drawn(glide).some((e) => e.id === 'lane-app-l1')).toBe(true);
    expect(at.opened).toEqual([]);
  });

  test('and a new card draws none that stopped while no card was shown', async () => {
    const { glide } = await started();
    await links(glide, ATELIER);
    const cards = at.lanes;
    at.lanes = [];
    at.wake();
    await new Promise((done) => setTimeout(done, 0));
    await links(glide, ATELIER);
    at.lanes = cards;
    at.wake();
    await new Promise((done) => setTimeout(done, 0));
    expect(drawn(glide).some((e) => e.id === 'lane-app-l1')).toBe(false);
  });
});

test("a card named by hand has its step's ticket as its pill (FRM-527:W137)", async () => {
  at.lanes = [
    {
      current: 1,
      id:      'l121',
      items:   [
        { isDone: true, text: 'a', ticket: 'FRM-689' },
        { isDone: false, text: 'b', ticket: 'FRM-639' },
      ],
      title: 'mods — a card named by hand',
    },
  ];
  const { glide } = await started();
  expect(byId(glide.render(), 'lane-ticket-l121').kids).toEqual([ 'FRM-639' ]);
});

// FRM-527 step 161, exits 1–4
test('an order carried into the store after the first read shows at reorder', async () => {
  const { glide, store } = await started();
  store.setItem(
    'glide:order',
    JSON.stringify(
      [ 'l3', 'l1', 'l2' ].map((id) => ({ id, lane: 'herdr', plan: null })),
    ),
  );
  glide.reorder();
  expect(order(glide)).toEqual([ 'l3', 'l1', 'l2' ]);
});

describe('he drags a card to change the order', () => {
  test('past an open card the drag waits for half its height', async () => {
    const { glide } = await started();

    for (const [ id, height ] of [
      [ 'l1', 40 ],
      [ 'l2', 200 ],
      [ 'l3', 40 ],
    ] as const)
      byId(glide.render(), `lane-${ id }`).handler('on_size_change')?.({
        height,
      });
    press(glide, 'l1', 200);
    move(glide, 230);
    move(glide, 260);
    release(glide);
    expect(order(glide)).toEqual([ 'l1', 'l2', 'l3' ]);
  });

  test('a lanes.json write during the drag moves the card he holds', async () => {
    const { glide } = await started();
    press(glide, 'l3', 200);
    move(glide, 176);
    move(glide, 104);
    at.lanes = [ lane('l0'), ...at.lanes ];
    at.wake();
    await new Promise((done) => setTimeout(done, 0));
    release(glide);
    expect(order(glide)).toEqual([ 'l3', 'l0', 'l1', 'l2' ]);
  });

  test('two cards of one plan keep the drag’s places', async () => {
    const plan = '~/.local/state/x/lanes/a/lane-plan.md';
    at.lanes = [ lane('l1', plan), lane('l2', plan), lane('l3') ];
    const { glide } = await started();
    dragBy(glide, 'l3', -2);
    expect(order(glide)).toEqual([ 'l3', 'l1', 'l2' ]);
  });

  test('a drop between two cards of one plan lands between them, through a reload', async () => {
    const plan = '~/.local/state/x/lanes/a/lane-plan.md';
    at.lanes = [ lane('l1', plan), lane('l2', plan), lane('l3') ];
    const { glide, store } = await started();
    dragBy(glide, 'l3', -1);
    expect(order(glide)).toEqual([ 'l1', 'l3', 'l2' ]);
    // the file lists them in another order now: each card still finds its own place
    at.lanes = [ lane('l2', plan), lane('l1', plan), lane('l3') ];
    expect(order((await started(store)).glide)).toEqual([ 'l1', 'l3', 'l2' ]);
  });

  test('a lane that gets a new card with a plan keeps its place by its codie', async () => {
    const codie = { linkedIds: { codie: 's-codie' } };
    at.lanes = [ lane('l1'), lane('l2'), { ...lane('l3'), ...codie }];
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
    expect(order((await started(store)).glide)).toEqual([ 'l7', 'l1', 'l2' ]);
    // sent on to another area's ticket
    at.lanes = [
      lane('l1'),
      lane('l2'),
      { ...lane('l8'), ...codie, title: 'cli — l8' },
    ];
    expect(order((await started(store)).glide)).toEqual([ 'l8', 'l1', 'l2' ]);
  });

  test('a new card of a plan whose own card still shows lands last, never in that card’s place', async () => {
    const plan = '~/.local/state/x/lanes/a/lane-plan.md';
    at.lanes = [ lane('l1', plan), lane('l2'), lane('l3') ];
    const { glide, store } = await started();
    dragBy(glide, 'l1', 1);
    expect(order(glide)).toEqual([ 'l2', 'l1', 'l3' ]);
    at.lanes = [ lane('l9', plan), lane('l2'), lane('l1', plan) ];
    expect(order((await started(store)).glide)).toEqual([ 'l2', 'l1', 'l9' ]);
  });

  test('a kept order that is no list reads as none', async () => {
    const store = memoryStore();
    store.setItem('glide:order', '{"l3": 0}');
    expect(order((await started(store)).glide)).toEqual([ 'l1', 'l2', 'l3' ]);
  });

  test('the third dragged above the first holds through a reload, and a fourth card lands last', async () => {
    const { glide, store } = await started();
    dragBy(glide, 'l3', -2);
    expect(order(glide)).toEqual([ 'l3', 'l1', 'l2' ]);
    at.lanes = [ ...at.lanes, lane('l4') ];
    const again = await started(store);
    expect(order(again.glide)).toEqual([ 'l3', 'l1', 'l2', 'l4' ]);
  });

  test('a lane that ends leaves, the others keep their places', async () => {
    const { glide, store } = await started();
    dragBy(glide, 'l3', -2);
    at.lanes = [ lane('l2'), lane('l3') ];
    expect(order((await started(store)).glide)).toEqual([ 'l3', 'l2' ]);
  });

  test('a lane that comes back as a new card of its plan keeps its place', async () => {
    at.lanes = [
      lane('l1', '~/.local/state/x/lanes/a/lane-plan.md'),
      lane('l2'),
      lane('l3'),
    ];
    const { glide, store } = await started();
    dragBy(glide, 'l3', -2);
    expect(order(glide)).toEqual([ 'l3', 'l1', 'l2' ]);
    at.lanes = [
      lane('l2'),
      lane('l3'),
      lane('l9', '/Users/me/.local/state/x/lanes/a/lane-plan.md'),
    ];
    expect(order((await started(store)).glide)).toEqual([ 'l3', 'l9', 'l2' ]);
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
    byId(glide.render(), 'lane-ticket-l1').handler('on_mouse_down')?.({}, c);
    expect(c.stop_propagation).toHaveBeenCalled();
    byId(glide.render(), 'lane-ticket-l1').handler('on_click')?.({}, cx());
    await new Promise((done) => setTimeout(done, 0));
    expect(at.opened).toEqual([[ 'https://linear.app/x-com/issue/FRM-639' ]]);
  });

  test('a drag past the glide’s edge springs home and moves nothing', async () => {
    const { glide, store } = await started();
    press(glide, 'l3', 200);
    move(glide, 104);
    byId(glide.render(), 'x-herdr-glide-zone').handler('on_hover')?.(
      false,
      cx(),
    );
    release(glide);
    expect(order(glide)).toEqual([ 'l1', 'l2', 'l3' ]);
    expect(order((await started(store)).glide)).toEqual([ 'l1', 'l2', 'l3' ]);
  });
});

test('dragged taller than its cards, glide scrolls in the whole block, no strip left under it', async () => {
  const { glide } = await started();
  const scroll = byId(glide.render(), 'x-herdr-glide-scroll');
  expect(scroll.has('size_full')).toBe(true);
  expect(scroll.has('max_h')).toBe(false);
});

// dima, 21 Dec 12:36
test('a title or a step cut with «…» shows its full words on hover, one that fits shows none', async () => {
  const { glide } = await started();
  const widths = (id: string, box: number, full: number) => {
    byId(glide.render(), id).handler('on_size_change')?.({ width: box }, cx());
    byId(glide.render(), `${ id }-full`).handler('on_size_change')?.(
      { width: full },
      cx(),
    );
  };
  const hasTip = (id: string) =>
    drawn(glide).some((e) => e.id === id && e.has('tooltip'));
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

test('its cards measured, the block asks herdr for their height once, and for none it already has', async () => {
  const { glide } = await started();
  const measured = (id: string, height: number) =>
    byId(glide.render(), id).handler('on_size_change')?.(
      { height, width: 300 },
      cx(),
    );
  measured('x-herdr-glide', 100);
  measured('x-herdr-glide-cards', 212.4);
  expect(at.run.mock.calls.at(-1)).toEqual([
    'layout.resize',
    { id: 'glide', px: 213 },
  ]);
  at.run.mockClear();
  measured('x-herdr-glide', 213);
  expect(at.run).not.toHaveBeenCalled();
});
