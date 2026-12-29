import { beforeEach, expect, test, vi } from 'vitest';

// the bar takes up a close pressed in one of this mod's popups: it asks about the tab pressed, never the one focused
// now, once, and after its draw (FRM-723)
const at = vi.hoisted(() => ({
  active:   false,
  appHome:  '/nowhere',
  commands: [] as ((command: string) => void)[],
  focused:  { pane: 'p-tbB' as string | null, tab: 'tbB' },
  /** what herdr tells of any terminal */
  hc:       null as { code: number; stdout: string } | null,
  opened:   [] as { props: { closeAsk: Record<string, string> } }[],
  /** the pictures drawn, in order */
  images:   [] as string[],
  /** the colours painted, a card's strip each, in order */
  painted:  [] as unknown[],
  /** the tabs drawn, by their pill's id, in order */
  pills:    [] as string[],
  ran:      [] as unknown[][],
  settings: null as string | null,
  theme:    {} as Record<string, string>,
  shared:   new Map<string, unknown>(),
  /** herdr's status by pane; one left out is a plain shell */
  status:   {} as Record<string, string>,
  waiting:  [] as ((cx: unknown) => void)[],
}));
const { element } = await vi.hoisted(async () => {
  const { elements } = await import('../_shared/herdr-fakes.ts');

  return {
    element: elements((name, args) => {
      const id =
        typeof args[ 0 ] === 'string' && /^pill-(tb.*)/.exec(args[ 0 ])?.[ 1 ];
      if (name === 'id' && id) at.pills.push(id);
    }),
  };
});
vi.mock('gpui-kit', () => ({
  PathBuilder: { fill: element },
  View:        class {},
  div:         element,
  image:       (path: string) => {
    at.images.push(path);

    return element(path);
  },
  svg: element,
}));
vi.mock('gpui-base', () => ({
  HoverCard: { new: element },
  TextView:  { markdown: element },
  h_flex:    element,
  v_flex:    element,
}));
vi.stubGlobal('window', {
  paint_path: (path: unknown, color: unknown) => {
    at.painted.push(color);

    return element(path);
  },
});
vi.mock('herdr', () => ({
  appHome:      () => at.appHome,
  closeOverlay: vi.fn(),
  focused:      () => at.focused,
  hc:           async () => at.hc,
  home:         () => '/Users/me',
  nextCommand:  () => new Promise((take) => at.commands.push(take)),
  notify:       vi.fn(),
  openOverlay:  (spec: (typeof at.opened)[ number ]) => at.opened.push(spec),
  // clio alone in her tab, codie beside a second agent in a split
  panes:        () =>
    [
      [ 'p-tbA', 'tbA' ],
      [ 'p-tbB', 'tbB' ],
      [ 'p-split', 'tbB' ],
    ].map(([ pane, tab ]) => ({
      focused:  pane === 'p-tbB',
      name:     null,
      pane,
      program:  { agent: true, name: 'Claude Code' },
      status:   at.status[ pane as string ] ?? null,
      tab,
      terminal: `t-${ pane }`,
    })),
  props:        () => null,
  readTextFile: async () => at.settings,
  run:          (...args: unknown[]) => at.ran.push(args),
  setShared:    (key: string, value: unknown) => at.shared.set(key, value),
  settings:     () => ({}),
  shared:       (key: string) => at.shared.get(key) ?? null,
  // no shown space: the bar draws nothing, only its take-up runs
  spaces:       () => [
    {
      active: at.active,
      id:     'sp1',
      tabs:   [
        { id: 'tbA', name: 'clio' },
        { id: 'tbB', name: 'codie' },
      ],
    },
  ],
  theme:       () => at.theme,
  watchFolder: () => new Promise(() => {}),
}));
const { all } = await import('../_shared/herdr-fakes.ts');
const { default: TabPills } = await import('./main.js');
const { CLOSE_PRESS } = await import('./close-press.js');
const { THREADS_KEY } = await import('./thread-facts.js');
const { NAMES_KEY, PIDS_KEY } = await import('./thread-keys.js');
const { hasBlender } = await import('./banner.js');
const { askEnd } = await import('./pills.js');

const cx = {
  bind_keys:    vi.fn(),
  focus_handle: () => ({ focus: vi.fn() }),
  notify:       vi.fn(),
  spawn:        (body: (cx: unknown) => unknown) => body(cx),
  timer:        {
    after: (_ms: number, then: (cx: unknown) => void) => at.waiting.push(then),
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
  at.active = false;
  at.appHome = '/nowhere';
  at.settings = null;
  at.theme = {};
  at.hc = null;
  at.opened.length = 0;
  at.ran.length = 0;
  at.commands.length = 0;
  at.focused = { pane: 'p-tbB', tab: 'tbB' };
  at.shared.clear();
  at.status = {};
  at.theme = {};
  askEnd();
});

test('a popup’s close asks about the tab pressed, not the focused one, and only once', () => {
  const view = bar();
  at.shared.set(CLOSE_PRESS, { at: 10, tab: 'tbA' });
  view.render(cx as never);
  // nothing opens inside the draw
  expect(at.opened).toEqual([]);
  settle();
  expect(at.opened.map((o) => o.props.closeAsk.tab)).toEqual([ 'tbA' ]);
  expect(at.opened[ 0 ]?.props.closeAsk.title).toBe('close clio?');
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
    expect(at.ran).toEqual([[ 'tab.close', { confirmed: true, id: 'tbA' }]]),
  );
  expect(at.opened).toEqual([]);
});

test('with the other tab still closing, the one left is the last and asks for the space too', () => {
  const view = bar();
  at.shared.set('x-herdr-tab-pills.closing', [
    { at: 0, pids: [], tab: 'tbB', terminals: [], threads: [] },
  ]);
  at.shared.set(CLOSE_PRESS, { at: 10, tab: 'tbA' });
  view.render(cx as never);
  settle();
  expect(at.opened.map((o) => o.props.closeAsk.detail)).toEqual([
    'closing the tab ends its agent, and the space closes too.',
  ]);
});

test('a close pressed again on a tab still closing asks nothing', () => {
  const view = bar();
  at.shared.set('x-herdr-tab-pills.closing', [
    { at: 0, pids: [], tab: 'tbA', terminals: [], threads: [] },
  ]);
  at.shared.set(CLOSE_PRESS, { at: 10, tab: 'tbA' });
  view.render(cx as never);
  settle();
  expect(at.opened).toEqual([]);
});

test.each([
  [ 'the pane itself', { pane: 'p-split' }],
  [ 'its tab', { tab: 'tbB' }],
])('⇧⌘W on a pane asks nothing while %s still closes', (_what, target) => {
  const view = bar();
  at.shared.set('x-herdr-tab-pills.closing', [
    { ...target, at: 0, pids: [], terminals: [], threads: [] },
  ]);
  at.shared.set(CLOSE_PRESS, { at: 10, pane: 'p-split' });
  view.render(cx as never);
  settle();
  expect(at.opened).toEqual([]);
});

test('a bar that starts finishes the close an earlier one left', async () => {
  at.hc = { code: 0, stdout: '{"pid":5}' };
  at.shared.set('x-herdr-tab-pills.closing', [
    {
      at:        Date.now(),
      pids:      [ 5 ],
      tab:       'tbA',
      terminals: [ 't-p-tbA' ],
      threads:   [],
    },
  ]);
  new TabPills().init(null, cx as never);
  settle();
  await vi.waitFor(() =>
    expect(at.ran).toEqual([[ 'tab.close', { confirmed: true, id: 'tbA' }]]),
  );
});

test('a tab still closing is out of the strip', () => {
  at.active = true;
  const view = bar();
  at.pills.length = 0;
  view.render(cx as never);
  expect(at.pills).toEqual([ 'tbA', 'tbB' ]);
  at.shared.set('x-herdr-tab-pills.closing', [
    { at: 0, pids: [], tab: 'tbA', terminals: [], threads: [] },
  ]);
  at.pills.length = 0;
  view.render(cx as never);
  expect(at.pills).toEqual([ 'tbB' ]);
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
      pane:   'p-split',
      title:  'close Claude Code?',
    },
  ]);
  expect(at.ran).toEqual([]);
});

test("a tab's only pane asks about the tab", () => {
  const view = bar();
  at.shared.set(CLOSE_PRESS, { at: 10, pane: 'p-tbA' });
  view.render(cx as never);
  settle();
  expect(at.opened.map((o) => o.props.closeAsk.tab)).toEqual([ 'tbA' ]);
});

test('⇧⌘W asks about the focused pane, and does nothing while the tray holds the keyboard', async () => {
  bar();
  at.commands[ 0 ]?.('closepane');
  await Promise.resolve();
  expect(at.opened.map((o) => o.props.closeAsk.pane)).toEqual([ 'p-tbB' ]);
  askEnd();
  at.focused = { pane: null, tab: 'tbB' };
  await Promise.resolve();
  at.commands[ 1 ]?.('closepane');
  await Promise.resolve();
  expect(at.commands.length).toBeGreaterThan(1);
  expect(at.opened).toHaveLength(1);
  expect(at.ran).toEqual([]);
});

// FRM-807: the real pictures beside this file, so a renamed one reds too
test.each([
  [ 'nothing stored', null, true, 'banner-blender-day.png' ],
  [
    '«today» stored',
    '{"rows":{"tabs.banner":"today"},"v":1}',
    true,
    'banner-day.svg',
  ],
  [ 'the pictures missing', null, false, 'banner-day.svg' ],
])(
  'the bar opens with the right logo: %s',
  async (_what, stored, isShipped, name) => {
    at.active = true;
    at.settings = stored;
    if (isShipped) at.appHome = `${ import.meta.dirname }/../..`;
    const view = bar();
    await vi.waitFor(() => {
      at.images.length = 0;
      view.render(cx as never);
      expect(at.images[ 0 ]).toBe(`mods/x-herdr-tab-pills/${ name }`);
    });
  },
);

test('one picture alone is no logo: the drawing would change with the theme', () => {
  expect(hasBlender([ 'banner-blender-day.png', 'banner-day.svg' ])).toBe(false);
});

test('by night the bar opens with the night picture', () => {
  at.active = true;
  at.theme = { background: '#101418' };
  const view = bar();
  at.images.length = 0;
  view.render(cx as never);
  expect(at.images[ 0 ]).toBe('mods/x-herdr-tab-pills/banner-blender-night.png');
});

// FRM-808 exits 1 and 2
test.each([
  [ 'a parked thread, unseen', { 'p-tbA': 'done' }, [ 'moon', 'grey' ]],
  [ 'a plain shell', {}, [ 'grey', 'grey' ]],
  [
    'a split, the focused thread parked, the other at work',
    { 'p-split': 'working', 'p-tbB': 'idle' },
    [ 'grey', 'blue' ],
  ],
])(
  'a card’s strip tells its tab’s loudest thread: %s',
  (_what, status, says) => {
    at.active = true;
    at.status = status;
    at.theme = {
      done:       'green',
      idle:       'grey',
      idle_strip: 'moon',
      working:    'blue',
    };
    const view = bar();
    at.painted.length = 0;
    view.render(cx as never);
    expect(at.painted).toEqual(says);
  },
);

// FRM-806
test('a cold thread’s card wears snow, never as a pill or with tab status hidden', () => {
  at.active = true;
  at.status = { 'p-tbA': 'idle', 'p-tbB': 'idle' };
  at.shared.set(NAMES_KEY, { 't-p-tbA': 'clio', 't-p-tbB': 'codie' });
  at.shared.set(PIDS_KEY, { 't-p-tbA': 1, 't-p-tbB': 2 });
  at.shared.set(THREADS_KEY, {
    at:      Date.now(),
    threads: {
      1: { coldAt: Date.now() - 1, state: 'idle' },
      2: { coldAt: Date.now() + 60_000, state: 'idle' },
    },
  });
  const view = bar();
  const snowIn = () => {
    at.images.length = 0;
    view.render(cx as never);

    return at.images.filter((path) => path.includes('/snow-tab-')).length;
  };
  expect(snowIn()).toBe(1);
  // under its name: herdr draws a card's children in order
  const card = all(view.render(cx as never)).find((d) => d.id === 'pill-tbA');
  const holds = (what: string) =>
    card?.children.findIndex((child) =>
      all(child).some((d) => d.made[ 0 ] === what || d.kids.includes(what)),
    );
  expect([
    holds('mods/x-herdr-tab-pills/snow-tab-day.png'),
    holds('clio'),
  ]).toEqual([ 1, 3 ]);
  view.tabStatus = 'hidden';
  expect(snowIn()).toBe(0);
  view.tabStatus = 'visible';
  view.tabLook = 'pills';
  expect(snowIn()).toBe(0);
});

test('a pill’s dot wears its thread’s colour, a plain shell none', () => {
  at.active = true;
  at.theme = { idle: 'grey', idle_strip: 'moon' };
  const view = bar();
  view.tabLook = 'pills';
  const dots = (status: string) => {
    at.status = { 'p-tbA': status };

    return all(view.render(cx as never))
      .filter((drawn) => drawn.value('w') === 11)
      .map((drawn) => drawn.value('bg'));
  };
  expect([ dots('idle'), dots('done') ]).toEqual([[ 'moon' ], [ 'moon' ]]);
});
