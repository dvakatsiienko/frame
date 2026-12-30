import { expect, test, vi } from 'vitest';

const { all, element } = await vi.hoisted(
  () => import('../_shared/herdr-fakes.ts'),
);
const made: string[] = [];
vi.mock('gpui-base', () => ({
  Editor:      { new: () => element('editor') },
  EditorState: {
    new: ({ value }: { value: string }) => {
      made.push(value);

      return { release() {}, set_value() {} };
    },
  },
  h_flex: () => element(),
  v_flex: () => element(),
}));
vi.mock('gpui-kit', () => ({ div: () => element() }));
vi.mock('herdr', () => ({ settings: () => ({}) }));

const { createCodeBlocks } = await import('./code-block.js');

const has = (tree: unknown, wanted: unknown) =>
  all(tree).some((d) => d.kids.includes(wanted));
const hasEditor = (tree: unknown) =>
  all(tree).some((d) => d.made[ 0 ] === 'editor');
const t = new Proxy({}, { get: () => '#336699' }) as never;
const cx = { notify() {} } as never;
const block = { lang: 'js', text: 'const a = 1;' };

test('a block find or a note marks draws its words cut at the mark, and asks for no editor', () => {
  const code = createCodeBlocks();
  made.length = 0;
  const drawn = code.view(block, 'r1-0', t, {
    isPlain: true,
    paints:  [{ color: '#ffcc00', end: 11, start: 6 }],
  });
  code.prepare(cx);
  expect([ 'const ', 'a = 1', ';' ].every((w) => has(drawn, w))).toBe(true);
  expect(made).toEqual([]);
});

// the hunt's architect-reading 11
test.each([
  [ 'a folded block', { ...block, full: 'const a = 1;\nconst b = 2;' }],
  [ 'a whole one', block ],
])('copy on %s takes its whole text', (_what, shown) => {
  const drawn = createCodeBlocks().view(shown, 'r1-0', t, {
    isPlain: true,
    paints:  [],
  });
  const written: string[] = [];
  all(drawn)
    .find((d) => d.has('on_click'))
    ?.handler('on_click')?.(
    {},
    { write_to_clipboard: (s: string) => written.push(s) },
  );
  expect(written).toEqual([ 'full' in shown ? shown.full : shown.text ]);
});

test('an unmarked block gets its editor one prepare later, and its row stamp moves', () => {
  const code = createCodeBlocks();
  const drawn = { isPlain: false, paints: [] };
  expect(hasEditor(code.view(block, 'r1-0', t, drawn))).toBe(false);
  code.prepare(cx);
  expect(code.stampOf('r1')).toBe(1);
  expect(hasEditor(code.view(block, 'r1-0', t, drawn))).toBe(true);
});

// his shot of 30 Dec: herdr's editor scrolls over half its height or three rows of nothing, whichever is more
test.each([ 1, 2, 5, 40 ])(
  'a block of %i lines leaves its editor nothing to scroll down to',
  (lines) => {
    const code = createCodeBlocks();
    const many = { lang: 'js', text: Array(lines).fill('a').join('\n') };
    const drawn = { isPlain: false, paints: [] };
    code.view(many, 'r1-0', t, drawn);
    code.prepare(cx);
    const holder = all(code.view(many, 'r1-0', t, drawn)).find((d) =>
      d.children.some((kid) => kid.made[ 0 ] === 'editor'),
    );
    const tall = holder?.value('h') as number;
    expect(lines * 20 + Math.max(tall / 2, 3 * 20)).toBeLessThanOrEqual(tall);
  },
);

// clio, 30 Dec: only the bar at the side goes, a long line keeps the one at the foot
test('a block scrolls sideways alone, as wide as the words it draws unseen', () => {
  const code = createCodeBlocks();
  const long = { lang: 'js', text: `a\n\t${ 'word '.repeat(60) }` };
  const drawn = { isPlain: false, paints: [] };
  code.view(long, 'r1-0', t, drawn);
  code.prepare(cx);
  const parts = all(code.view(long, 'r1-0', t, drawn));
  const box = parts.find((d) => d.has('overflow_x_scrollbar'));
  const unseen = all(box).find((d) => d.has('invisible'));
  expect([
    hasEditor(box),
    unseen?.has('whitespace_nowrap'),
    unseen?.kids,
  ]).toEqual([ true, true, [ long.text.replace('\t', '    ') ]]);
  expect(
    parts.some(
      (d) => d.has('overflow_y_scrollbar') || d.has('overflow_scrollbar'),
    ),
  ).toBe(false);
});
