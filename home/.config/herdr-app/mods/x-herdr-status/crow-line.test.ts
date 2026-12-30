import { beforeEach, expect, test, vi } from 'vitest';

import { all, memoryStore } from '../_shared/herdr-fakes.ts';

// the line in the bar with herdr made up: its file, its folder's changes, its timers and each redraw it asks for
const world = vi.hoisted(() => ({
  changed:   (_paths: string[]) => {},
  isReduced: false,
  opened:    [] as string[],
  starts:    0,
  text:      null as string | null,
}));

vi.mock('gpui-base', async () => {
  const { element } = await import('../_shared/herdr-fakes.ts');

  return { h_flex: element, TextView: {}, v_flex: element };
});
vi.mock('gpui-kit', async () => {
  const { element } = await import('../_shared/herdr-fakes.ts');

  return { div: element, svg: element };
});
vi.mock('herdr', () => ({
  closeOverlay: () => null,
  exec:         async () => {
    world.starts += 1;

    return { code: 0, stderr: '', stdout: world.isReduced ? '1' : '0' };
  },
  home:        () => '/made-up',
  openOverlay: (spec: { props: { crowTips: { id: string }[] } }) => {
    world.opened = spec.props.crowTips.map((tip) => tip.id);

    return 'o1';
  },
  readTextFile: async () => {
    if (world.text === 'no text') throw new Error('not utf-8');

    return world.text;
  },
  setShared:   () => null,
  settings:    () => ({}),
  shared:      () => null,
  watchFolder: () =>
    new Promise<string[]>((done) => {
      world.changed = done;
    }),
}));

const { createCrowLine } = await import('./crow-line.js');

const NOW = new Date(2026, 11, 29, 12).getTime();
const THEME = {
  dim:        'dim',
  foreground: 'ink',
  note_waits: 'violet',
} as never;
const fileOf = (...ids: string[]) =>
  JSON.stringify({
    tips: ids.map((id) => ({
      at:     new Date(NOW).toISOString(),
      id,
      line:   `${ id } says so.`,
      thread: 'tilde',
      tip:    `${ id } says so.`,
    })),
  });

async function bar(width: number) {
  const later: ((cx: unknown) => void)[] = [];
  let minute = (_cx: unknown) => {};
  let redraws = 0;
  const cx = {
    notify: () => {
      redraws += 1;
    },
    spawn: (run: (cx: unknown) => unknown) => run(cx),
    timer: {
      after: (_ms: number, run: (cx: unknown) => void) => later.push(run),
      every: (_ms: number, run: (cx: unknown) => void) => {
        minute = run;
      },
    },
  };
  const settle = async () => {
    for (let i = 0; i < 20; i += 1) await Promise.resolve();
  };
  const frame = async () => {
    for (const run of later.splice(0)) run(cx);
    await settle();
  };
  const crow = createCrowLine();
  const stretch = () => all(crow.draw(THEME))[ 0 ]!;
  crow.start(cx as never);
  const resize = (px: number) =>
    stretch().handler('on_size_change')?.({ height: 32, width: px }, cx);
  resize(width);
  await frame();
  await frame();

  return {
    frame,
    line:    () => stretch().children[ 0 ],
    minutes: (n: number) => {
      for (let i = 0; i < n; i += 1) minute(cx);
    },
    redraws: () => redraws,
    resize,
    write:   async (text: string) => {
      world.text = text;
      world.changed([ '/made-up/tips.json' ]);
      await settle();
    },
  };
}

beforeEach(() => {
  Object.assign(world, {
    isReduced: false,
    starts:    0,
    text:      fileOf('a'),
  });
  vi.useFakeTimers({ now: NOW, toFake: [ 'Date' ] });
  vi.stubGlobal('localStorage', memoryStore());
});

test.each([
  [ 252, false ],
  [ 253, true ],
])('with %i px free the line is drawn: %s', async (width, isDrawn) => {
  expect(Boolean((await bar(width)).line())).toBe(isDrawn);
});

test('each new tip comes in from unseen as an element of its own, the one that stood at the start does not', async () => {
  const { frame, line, write } = await bar(600);
  expect(line()?.value('opacity')).toBe(1);
  const first = line()?.id;
  await write(fileOf('b', 'a'));
  expect(line()?.id).not.toBe(first);
  expect(line()?.value('opacity')).toBe(0);
  expect(line()?.has('transition')).toBe(true);
  await frame();
  expect(line()?.value('opacity')).toBe(1);
});

test('with reduce motion on a new tip stands with no fade', async () => {
  world.isReduced = true;
  const { frame, line, write } = await bar(600);
  await write(fileOf('b', 'a'));
  await frame();
  expect(line()?.has('transition')).toBe(false);
  expect(line()?.value('opacity')).toBe(1);
});

test('a read or a minute that changes nothing asks for no redraw and starts no program', async () => {
  const { minutes, redraws, write } = await bar(600);
  const before = redraws();
  await write(fileOf('a'));
  minutes(5);
  expect(redraws()).toBe(before);
  expect(world.starts).toBe(0);
});

const dotOf = (line: ReturnType<typeof all>[ number ] | undefined) =>
  line && all(line as never).find((el) => el.id === 'crow-tip-unopened');

test('an unopened tip keeps its dot however long it stands, a press takes it, a newer tip brings it back', async () => {
  const { frame, line, minutes, write } = await bar(600);
  const notify = vi.fn();
  minutes(600);
  expect(dotOf(line())?.value('bg')).toBe('violet');
  // it takes no room, or the words would move as it goes
  expect(dotOf(line())?.has('absolute')).toBe(true);
  expect(line()?.value('text_color')).toBe('ink');
  line()?.handler('on_mouse_down')?.(
    { bounds: { x: 400, y: 900 } },
    { notify },
  );
  expect(notify).toHaveBeenCalledTimes(1);
  expect(dotOf(line())).toBeUndefined();
  await write(fileOf('b', 'a'));
  await frame();
  expect(dotOf(line())).toBeDefined();
});

test('yesterday’s tip leaves an idle bar at its next minute', async () => {
  const { line, minutes, redraws } = await bar(600);
  const before = redraws();
  vi.setSystemTime(NOW + 12 * 3600 * 1000);
  minutes(1);
  expect(redraws()).toBe(before + 1);
  expect(line()).toBeUndefined();
});

test('a tip that comes while the bar is narrow waits undrawn, and stands once the bar is wide', async () => {
  world.text = null;
  const { line, redraws, resize, write } = await bar(100);
  const before = redraws();
  await write(fileOf('a'));
  expect(redraws()).toBe(before);
  resize(600);
  expect(redraws()).toBe(before + 1);
  expect(line()).toBeDefined();
});

test('a file that does not read as text takes the tip off and is logged, as a broken one', async () => {
  const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
  const { line, write } = await bar(600);
  await write('no text');
  expect(line()).toBeUndefined();
  expect(logged).toHaveBeenCalledTimes(1);
  logged.mockRestore();
});

test('a press opens every tip as the file holds it now, and the newest counts as opened', async () => {
  const { line, redraws, write } = await bar(600);
  const drawn = line();
  const before = redraws();
  await write(fileOf('a', 'older'));
  expect(redraws()).toBe(before);
  drawn?.handler('on_mouse_down')?.(
    { bounds: { x: 400, y: 900 } },
    { notify: () => {} },
  );
  expect(world.opened).toEqual([ 'a', 'older' ]);
  expect(line()?.value('text_color')).toBe('dim');
});
