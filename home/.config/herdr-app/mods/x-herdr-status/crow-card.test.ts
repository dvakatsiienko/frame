import { expect, test, vi } from 'vitest';

import { all, byId } from '../_shared/herdr-fakes.ts';

const world = vi.hoisted(() => ({ props: {} as object, zoom: 1 }));

vi.mock('gpui-base', async () => {
  const { element } = await import('../_shared/herdr-fakes.ts');

  return {
    h_flex:   element,
    TextView: { markdown: element },
    v_flex:   element,
  };
});
vi.mock('gpui-kit', async () => {
  const { element } = await import('../_shared/herdr-fakes.ts');

  return {
    Background:  { linear_gradient: () => null },
    div:         element,
    PathBuilder: { fill: element },
  };
});
vi.mock('herdr', () => ({
  closeOverlay: () => null,
  props:        () => world.props,
  settings:     () => ({ zoom: world.zoom }),
  shared:       () => null,
}));

const { crowCard, crowCardSpec } = await import('./crow-card.js');

// the lengths of the three that were cut on 30 Dec, `line.y` as in his window
const TIPS = [ 193, 300, 248 ].map((length, i) => ({
  at:     '2026-12-30T10:59:51.182Z',
  id:     `t${ i }`,
  line:   'one.',
  thread: 'tilde',
  tip:    'word '.repeat(length / 5),
}));
type Spec = { at: { y: number }; height: number; props: { height: number } };
const THEME = { band_ground: '#f1f0f7' } as never;

test.each([
  [ 'his window', 1040, 1, false ],
  [ 'a low window', 380, 1, true ],
  [ 'his window drawn larger', 1040, 1.25, false ],
  [ 'a low window drawn larger', 480, 1.25, true ],
])(
  'in %s the card stands inside it, and only a cut one fades at its foot',
  async (_, y, zoom, isCut) => {
    const { element } = await import('../_shared/herdr-fakes.ts');
    vi.stubGlobal('window', { paint_path: element });
    world.zoom = zoom;
    const spec = crowCardSpec(TIPS, { x: 400, y }) as unknown as Spec;
    expect(spec.at.y).toBeGreaterThanOrEqual(4);
    expect(spec.at.y + spec.height * zoom).toBeCloseTo(y);
    // the old cap cut the third tip at 392
    if (!isCut) expect(spec.props.height).toBeGreaterThan(392);
    world.props = spec.props;
    const drawn = crowCard(THEME);
    const card = byId(drawn, 'crow-card');
    // a cut one has a set height, or herdr would not scroll it
    expect(card.value(isCut ? 'h' : 'max_h')).toBe(spec.props.height);
    const tips = byId(drawn, 'crow-card-tips');
    expect(tips.has('overflow_y_scrollbar')).toBe(isCut);
    expect(tips.has('h_full')).toBe(isCut);
    // an edge or a ground of the scroll box itself would move with the words
    expect(tips.has('border_1') || tips.has('bg')).toBe(false);
    const fade = all(drawn).find((el) => el.id === 'crow-card-more');
    expect(Boolean(fade)).toBe(isCut);
    // at the end of the scroll the fade lies under the last word, never on it
    if (fade)
      expect(tips.children.at(-1)?.value('pb')).toBeGreaterThanOrEqual(
        fade.children.reduce((sum, el) => sum + Number(el.value('h')), 0),
      );
  },
);

test('long words that each take a line of their own are counted so', () => {
  world.zoom = 1;
  const heightOf = (tip: string) =>
    (
      crowCardSpec([{ ...TIPS[ 0 ]!, tip }], {
        x: 400,
        y: 4000,
      }) as unknown as Spec
    ).props.height;
  const word = 'w'.repeat(35);
  expect(heightOf(Array.from({ length: 8 }, () => word).join(' '))).toBe(
    heightOf(Array.from({ length: 8 }, () => word).join('\n')),
  );
});
