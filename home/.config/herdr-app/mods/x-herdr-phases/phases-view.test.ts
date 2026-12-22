import { expect, test, vi } from 'vitest';
import '../_shared/emoji-fixture.ts';

const { element } = await vi.hoisted(
    () => import('../_shared/element-recorder.ts'),
);
vi.mock('herdr', () => ({ home: () => '/nowhere' }));
vi.mock('gpui-kit', () => ({ div: element, svg: element }));
vi.mock('gpui-base', () => ({
    Button: {
        new: (id: string) =>
            (element() as { id: (id: string) => unknown }).id(id),
    },
    TextView: { markdown: element },
    h_flex: element,
    v_flex: element,
}));
const said: { label: string; midturn: unknown }[] = [];
vi.mock('./press-button.js', () => ({
    pressButton: (_t: unknown, it: (typeof said)[number]) => {
        said.push({ label: it.label, midturn: it.midturn });
        return element();
    },
}));
const { createPhasesView } = await import('./phases-view.js');

test.each([
    ['at rest', false, undefined, '🛎️'],
    ['its thread in a turn', true, undefined, '💨'],
    ['ticked', true, { phase: 'read', verdict: 'tick' }, '🍕'],
] as const)('a plan’s tick %s', (_what, isMidturn, record, label) => {
    const row = { sid: 's1' };
    const view = createPhasesView({
        isMidturn: () => isMidturn,
        isReduced: () => false,
        recordOf: () => record,
        rows: () => [row],
        steerOf: element,
        tabAt: () => new Map(),
    } as never);
    said.length = 0;
    view.planHead({} as never, element(), 's1:plan');
    expect(said).toEqual([
        { label, midturn: isMidturn ? { isStill: false } : null },
    ]);
});
