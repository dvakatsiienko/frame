import { expect, test, vi } from 'vitest';

const at = vi.hoisted(() => ({ status: 'done' }));
const { all, element } = await vi.hoisted(
  () => import('../_shared/herdr-fakes.ts'),
);
vi.mock('gpui-base', () => ({ h_flex: element, v_flex: element }));
vi.mock('gpui-kit', () => ({
  PathBuilder: { fill: element },
  View:        class {},
  div:         element,
  svg:         element,
}));
vi.mock('herdr', () => ({
  home:      () => '/Users/me',
  layout:    () => null,
  panes:     () => [{ pane: 'p1', status: at.status, tab: 't1' }],
  props:     () => ({ pane: 'p1' }),
  run:       vi.fn(),
  setShared: vi.fn(),
  settings:  () => ({}),
  shared:    () => null,
  theme:     () => ({ done: 'green', idle: 'grey', idle_strip: 'moon' }),
}));
const { default: ChatHeader } = await import('./main.js');

// FRM-808 exit 1: a finished thread's dot was green while its tab wore the moonlight
test('a thread that finished unseen has a dot in its tab’s colour, gone once he looks', () => {
  const view = new ChatHeader();
  view.init();
  const dots = (status: string) => {
    at.status = status;

    return all(view.render())
      .filter((drawn) => drawn.value('size') === 7)
      .map((drawn) => drawn.value('bg'));
  };
  expect([ dots('done'), dots('idle') ]).toEqual([[ 'moon' ], []]);
});
