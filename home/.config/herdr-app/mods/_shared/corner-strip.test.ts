import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { blend, wcagContrast } from 'culori';
import { describe, expect, test, vi } from 'vitest';

const at = vi.hoisted(() => ({ polygons: [] as [number, number][][] }));
vi.mock('gpui-base', async () => {
  const { element } = await import('./herdr-fakes.ts');

  return { h_flex: element, v_flex: element };
});
vi.mock('gpui-kit', async () => {
  const { element } = await import('./herdr-fakes.ts');

  return {
    PathBuilder: {
      fill: () => ({
        add_polygon: (points: [number, number][]) => {
          at.polygons.push(points);

          return { build: () => points };
        },
      }),
    },
    div: element,
    svg: element,
  };
});
vi.mock('herdr', () => ({ settings: () => ({}), theme: () => ({}) }));
const { drawnOf, element } = await import('./herdr-fakes.ts');
vi.stubGlobal('window', { paint_path: element });
const { cornerStrip, isUnlit, stateColor, stateStrip, stretchedCornerStrip } =
  await import('./parts.js');

// his 22 Dec shot: the strip of a waiting glide card stood out past the card's round corners
test('a strip as tall as its words need never leaves its card at a corner', () => {
  const radius = 9;
  stretchedCornerStrip({ done: '#0a0' }, 'waiting', radius);
  const [ top, bottom ] = at.polygons;
  const isInside = (x: number, fromEnd: number) =>
    fromEnd >= radius ||
    (radius - x) ** 2 + (radius - fromEnd) ** 2 <= radius ** 2 + 1e-6;
  expect([
    top?.every(([ x, y ]) => isInside(x, y)),
    bottom?.every(([ x, y ]) => isInside(x, radius - y)),
  ]).toEqual([ true, true ]);
  // it still reaches its straight part at both ends, so the bar between joins with no gap
  expect([
    Math.max(...(top ?? []).map(([ , y ]) => y)),
    Math.min(...(bottom ?? []).map(([ , y ]) => y)),
  ]).toEqual([ radius, 0 ]);
});

// FRM-808:W1 W3: one parked thread was grey in antenna and green on its tab
describe.each([ 'itrout-dark', 'itrout-light' ])('a strip in %s', (name) => {
  const { background, colors: t } = JSON.parse(
    readFileSync(
      join(import.meta.dirname, `../../themes/${ name }.json`),
      'utf8',
    ),
  ) as { background: string; colors: Record<string, string> };
  /** how both kinds of strip draw a state: colour, width, breath */
  const drawn = (state: string | null) => {
    const plain = drawnOf(stateStrip(t, state));
    const corner = drawnOf(cornerStrip(t, state, 36, 9));

    return {
      breathes: [ plain?.has('loop'), corner?.has('loop') ],
      colors:   [ plain?.value('bg'), stateColor(t, state) ],
      widths:   [ plain?.value('w'), corner?.value('w') ],
    };
  };

  test('a parked thread wears one still colour, seen to finish or not', () => {
    const parked = {
      breathes: [ false, false ],
      colors:   [ t.idle_strip, t.idle_strip ],
      widths:   [ 4, 4 ],
    };
    expect([ drawn('idle'), drawn('done') ]).toEqual([ parked, parked ]);
  });

  test('a tab with no thread keeps its thin grey line, and no dot', () => {
    expect(drawn(null)).toEqual({
      breathes: [ false, false ],
      colors:   [ `${ t.foreground }4d`, t.idle ],
      widths:   [ 2, 2 ],
    });
    expect(isUnlit(t, null)).toBe(true);
  });

  test.each([
    [ 'working', t.working, true ],
    [ 'waiting', t.glide_wait, false ],
    [ 'blocked', t.blocked, false ],
    [ 'stuck', '#f00', false ],
  ])('%s keeps its own colour', (state, color, isBreathing) => {
    t.ansi1 = '#f00';
    expect(drawn(state)).toEqual({
      breathes: [ isBreathing, isBreathing ],
      colors:   [ color, color ],
      widths:   [ 4, 4 ],
    });
  });

  // the light one is dima's pick by eye, honey gold over a 3:1 olive: «too brownish/swampy» (29 Dec)
  const floor = name === 'itrout-dark' ? 3 : 1.75;
  test(`the parked colour reads ${ floor }:1 on every ground it lies on`, () => {
    const glasses = [ 'blue', 'green', 'pink', 'sand' ].map((ground) =>
      blend([ t[ `ground_${ ground }` ] ?? '', t.chrome ?? '' ]),
    );
    const popover = blend([ t.popover ?? '', `${ t.foreground }0f` ]);
    const grounds = [
      background,
      t.hover,
      t.raised,
      t.selected,
      t.band_ground,
      popover,
      blend([ t.ground_blue ?? '', t.chat_glass ?? '' ]),
      blend([ popover, `${ t.foreground }0f` ]),
      ...glasses,
      ...glasses.map((glass) => blend([ glass, t.row_picked ?? '' ])),
    ];
    expect(
      Math.min(
        ...grounds.map((ground) =>
          wcagContrast(t.idle_strip ?? '', ground ?? ''),
        ),
      ),
    ).toBeGreaterThanOrEqual(floor);
  });
});

test('a theme with no colour for a parked thread draws as before', () => {
  const t = { done: '#0a0', foreground: '#fff', idle: '#777' };
  const [ idle, done ] = [ 'idle', 'done' ].map((state) =>
    drawnOf(stateStrip(t, state)),
  );
  expect([ idle?.value('w'), idle?.value('bg') ]).toEqual([ 2, '#fff4d' ]);
  expect([ done?.value('w'), done?.value('bg') ]).toEqual([ 4, '#0a0' ]);
});
