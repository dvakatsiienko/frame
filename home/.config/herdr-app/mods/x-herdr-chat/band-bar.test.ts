import { beforeEach, describe, expect, test, vi } from 'vitest';

// FRM-758 E: the ledge under the quill as the real band draws it
const { element } = await vi.hoisted(
    () => import('../_shared/element-recorder.ts'),
);
vi.mock('herdr', () => ({
    appHome: () => '/nowhere',
    home: () => '/nowhere',
    settings: () => ({ zoom: 2 }),
    shared: () => null,
}));
vi.mock('gpui-kit', () => ({
    Background: { linear_gradient: (...stops: unknown[]) => stops },
    PathBuilder: { fill: element },
    div: element,
    svg: element,
}));
vi.mock('gpui-base', () => ({
    TextView: { markdown: element },
    h_flex: element,
    v_flex: element,
}));
vi.stubGlobal('window', { paint_path: element });
const { byId } = await import('../_shared/element-recorder.ts');
const { createBand } = await import('./band-view.js');

const cx = { notify: vi.fn() };
const theme = new Proxy({}, { get: () => '#f1f0f7' }) as never;
const WORKING = {
    clock: '3 min',
    hasStop: true,
    isWorking: true,
    line: 'reading the spec',
    mark: null,
};
const IDLE = { ...WORKING, clock: null, hasStop: false, isWorking: false };

/** the ledge, drawn once so its words have a width, then again */
function ledge(now: typeof WORKING | typeof IDLE, isReduced = false) {
    const band = createBand({
        column: () => 800,
        isReduced: () => isReduced,
        pid: () => null,
        shownAddress: () => 't1',
        turnStart: () => null,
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
    return { ids: ids(byId(row, 'chat-bar-row')), row };
}

beforeEach(() => {
    cx.notify.mockClear();
});

describe('the step line', () => {
    test('shimmers across its words alone while the thread works', () => {
        const { row } = ledge(WORKING);
        expect(byId(row, 'chat-bar-shimmer').calls).toContainEqual([
            'loop',
            // 900 window px at zoom 2
            ['left', expect.objectContaining({ from: -140, to: 450 })],
        ]);
    });

    test.each([
        ['idle', IDLE, false],
        ['with reduce motion on', WORKING, true],
    ])('is still %s', (_when, now, isReduced) => {
        expect(ledge(now, isReduced).ids).not.toContain('chat-bar-shimmer');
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
