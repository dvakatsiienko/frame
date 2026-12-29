import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

// FRM-758 E: the ledge under the quill as the real band draws it
const { element } = await vi.hoisted(() => import('../_shared/herdr-fakes.ts'));
const at = vi.hoisted(() => ({
  facts:  null as object | null,
  status: 'working',
  turn:   'his',
}));
vi.mock('herdr', () => ({
  agents:    () => [{ address: 't1', status: at.status }],
  appHome:   () => '/nowhere',
  hc:        async () => ({ code: 0, stdout: '' }),
  home:      () => '/nowhere',
  layout:    () => null,
  settings:  () => ({ zoom: 2 }),
  shared:    () => at.facts,
  terminals: () => [],
}));
vi.mock('gpui-kit', () => ({
  Background:  { linear_gradient: (...stops: unknown[]) => stops },
  PathBuilder: { fill: element },
  View:        class {},
  div:         element,
  svg:         element,
}));
vi.mock('gpui-base', () => ({
  TextView: { markdown: element },
  h_flex:   element,
  v_flex:   element,
}));
const painted: unknown[] = [];
vi.stubGlobal('window', {
  paint_path: (path: unknown, color: unknown) => {
    painted.push(color);

    return element(path);
  },
});
const { byId } = await import('../_shared/herdr-fakes.ts');
const { createBand } = await import('./band-view.js');

const { PASS_MS, REST_MS } = await import('./step-shimmer.js');

type Later = { notify: () => void; timer: typeof timer };
const timer = {
  after: (ms: number, run: (later: Later) => void) => {
    setTimeout(() => run({ notify: vi.fn(), timer }), ms);
  },
};
type Shimmer = {
  init:   (props: object, cx: object) => void;
  render: () => unknown;
};
/** the nested views the band made, each started as herdr starts one */
const made: Shimmer[] = [];
const cx = {
  new: (View: new () => Shimmer, props: object) => {
    const view = new View();
    view.init(props, { timer });
    made.push(view);

    return (element() as { id: (id: string) => unknown }).id('shimmer');
  },
  notify: vi.fn(),
};
const theme = new Proxy({}, { get: () => '#f1f0f7' }) as never;
const WORKING = {
  clock:     '3 min',
  hasStop:   true,
  isWorking: true,
  line:      'reading the spec',
  mark:      null,
};
const IDLE = { ...WORKING, clock: null, hasStop: false, isWorking: false };

/** the ledge, drawn once so its words have a width, then again */
function ledge(now: typeof WORKING | typeof IDLE, isReduced = false) {
  const band = createBand({
    column:       () => 800,
    isReduced:    () => isReduced,
    pid:          () => null,
    shownAddress: () => 't1',
    turnBy:       () => null,
    turnStart:    () => null,
  });
  const draw = () => band.bar(now as never, [], theme);
  if (now.isWorking)
    byId(draw(), 'chat-bar-words').handler('on_size_change')?.(
      { height: 20, width: 900 },
      cx,
    );
  const row = draw();
  const ids = (d: ReturnType<typeof byId>): (string | null)[] => [
    d.id,
    ...d.children.flatMap(ids),
  ];

  return { band, ids: ids(byId(row, 'chat-bar-row')), row };
}

beforeEach(() => {
  cx.notify.mockClear();
  made.length = 0;
});

describe('the step line', () => {
  describe('shimmers across its words alone while the thread works', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    const at = () => {
      const [ shimmer ] = made as [Shimmer];
      const { drawn } = shimmer.render() as {
        drawn: ReturnType<typeof byId>;
      };

      return [ drawn.id, drawn.value('left') ];
    };

    test('and rests on a screen drawn with no ledge, the opening’s', () => {
      const { band } = ledge(WORKING);
      band.drawn(Date.now());
      vi.advanceTimersByTime(REST_MS + PASS_MS);
      expect(at()).toEqual([ 'chat-bar-shimmer-0', -140 ]);
    });

    test('left to right on every pass, never back', () => {
      expect(ledge(WORKING).ids).toContain('shimmer');
      const seen = [ at() ];

      for (const ms of [ REST_MS, PASS_MS, REST_MS ]) {
        vi.advanceTimersByTime(ms);
        seen.push(at());
      }
      // 900 window px at zoom 2; a new pass is a new element, so herdr draws no way back
      expect(seen).toEqual([
        [ 'chat-bar-shimmer-0', -140 ],
        [ 'chat-bar-shimmer-0', 450 ],
        [ 'chat-bar-shimmer-1', -140 ],
        [ 'chat-bar-shimmer-1', 450 ],
      ]);
    });
  });

  test.each([
    [ 'idle', IDLE, false ],
    [ 'with reduce motion on', WORKING, true ],
  ])('is still %s', (_when, now, isReduced) => {
    expect(ledge(now, isReduced).ids).not.toContain('shimmer');
  });

  test('asks for one draw a width, not one a frame', () => {
    ledge(WORKING);
    expect(cx.notify).toHaveBeenCalledTimes(1);
  });
});

// PK-422:W12
test('Stop is the last thing in the ledge', () => {
  expect(ledge(WORKING).ids.findLast(Boolean)).toBe('chat-stop');
});

// FRM-750 exit 7
test('a hung thread’s ledge says since when it is stuck, with no shimmer', () => {
  const since = new Date(2026, 11, 23, 14, 5).getTime();
  const now = since + 12 * 60_000;
  at.facts = { at: now, threads: { '7': { since, state: 'stuck' } } };
  const { bar } = createBand({
    column:       () => 800,
    isReduced:    () => false,
    pid:          () => 7,
    shownAddress: () => 't1',
    turnBy:       () => 'his',
    turnStart:    () => since - 60_000,
  }).drawn(now);
  at.facts = null;
  expect(bar).toMatchObject({
    clock:     '13 min',
    hasStop:   true,
    isWorking: false,
    line:      '⚠️ stuck since 14:05',
  });
});

// FRM-808 exit 1: his antenna row and its chat's ledge say one thing of a parked thread
test.each([
  [ 'idle', 'moon' ],
  [ 'waiting', 'grey' ],
  [ 'blocked', 'grey' ],
  [ 'working', 'blue' ],
  [ 'stuck', 'red' ],
])('the ledge of a thread that is %s wears a %s strip', (state, color) => {
  at.facts = { at: 1, threads: { '7': { since: 1, state } } };
  // herdr alone tells a block
  at.status = state === 'blocked' ? 'blocked' : 'working';
  const band = createBand({
    column:       () => 800,
    isReduced:    () => false,
    pid:          () => 7,
    shownAddress: () => 't1',
    turnBy:       () => 'his',
    turnStart:    () => null,
  });
  const { bar } = band.drawn(1);
  at.facts = null;
  at.status = 'working';
  painted.length = 0;
  band.bar(bar, [], {
    ansi1:       'red',
    band_ground: '#f1f0f7',
    foreground:  '#000000',
    idle:        'grey',
    blocked:     'orange',
    glide_wait:  'pale',
    idle_strip:  'moon',
    working:     'blue',
  } as never);
  expect(painted).toEqual([ color ]);
});

describe('Stop says «still working» only of the turn it was pressed in', () => {
  /** the line 3 s after a press, `meanwhile` run 1 s after it */
  function lineAfter(meanwhile: (band: ReturnType<typeof createBand>) => void) {
    const band = createBand({
      column:       () => 800,
      isReduced:    () => true,
      pid:          () => null,
      shownAddress: () => 't1',
      turnBy:       () => at.turn,
      turnStart:    () => 1,
    });
    const live = {
      notify: () => {},
      spawn:  (run: (cx: unknown) => unknown) => run(live),
      timer:  {
        after: (ms: number, run: (cx: unknown) => void) =>
          setTimeout(() => run(live), ms),
      },
    };
    const stop = () =>
      byId(band.bar(WORKING as never, [], theme), 'chat-stop').handler(
        'on_click',
      )?.({}, live);
    stop();
    vi.advanceTimersByTime(1000);
    meanwhile(band);
    vi.advanceTimersByTime(2000);

    return {
      isStuck: () =>
        band.drawn(Date.now()).bar.line?.startsWith('still working'),
      stop,
    };
  }
  beforeEach(() => {
    at.status = 'working';
    at.turn = 'his';
    vi.useFakeTimers({ now: 0 });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test('the same turn runs on: said, for 8 s', () => {
    const after = lineAfter(() => {});
    expect(after.isStuck()).toBe(true);
    vi.advanceTimersByTime(8000);
    expect(after.isStuck()).toBe(false);
  });

  test.each<[string, Parameters<typeof lineAfter>[ 0 ]]>([
    [
      'a message started a turn, his or another thread’s',
      () => {
        at.turn = 'next';
      },
    ],
    [
      'the turn ended',
      () => {
        at.status = 'idle';
      },
    ],
    [ 'another thread is shown', (band) => band.clear() ],
  ])('%s: not said', (_what, meanwhile) => {
    expect(lineAfter(meanwhile).isStuck()).toBe(false);
  });

  test('a new turn, or a second press, ends what the first said', () => {
    const after = lineAfter(() => {});
    after.stop();
    expect(after.isStuck()).toBe(false);
    vi.advanceTimersByTime(3000);
    expect(after.isStuck()).toBe(true);
    at.turn = 'next';
    expect(after.isStuck()).toBe(false);
  });
});
