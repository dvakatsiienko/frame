import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

// FRM-758 E: the ledge under the quill as the real band draws it
const { element } = await vi.hoisted(
    () => import('../_shared/element-recorder.ts'),
);
const at = vi.hoisted(() => ({ status: 'working', turn: 'his' }));
vi.mock('herdr', () => ({
    agents: () => [{ address: 't1', status: at.status }],
    appHome: () => '/nowhere',
    hc: async () => ({ code: 0, stdout: '' }),
    home: () => '/nowhere',
    layout: () => null,
    settings: () => ({ zoom: 2 }),
    shared: () => null,
    terminals: () => [],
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
        turnBy: () => null,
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

describe('Stop says «still working» only of the turn it was pressed in', () => {
    /** the line 3 s after a press, `meanwhile` run 1 s after it */
    function lineAfter(
        meanwhile: (band: ReturnType<typeof createBand>) => void,
    ) {
        const band = createBand({
            column: () => 800,
            isReduced: () => true,
            pid: () => null,
            shownAddress: () => 't1',
            turnBy: () => at.turn,
            turnStart: () => 1,
        });
        const live = {
            notify: () => {},
            spawn: (run: (cx: unknown) => unknown) => run(live),
            timer: {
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

    test.each<[string, Parameters<typeof lineAfter>[0]]>([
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
        ['another thread is shown', (band) => band.clear()],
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
