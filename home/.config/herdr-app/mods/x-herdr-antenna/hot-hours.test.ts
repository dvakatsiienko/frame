import { describe, expect, test, vi } from 'vitest';

import {
    type Drawn,
    byId,
    element,
    parentOf,
} from '../_shared/element-recorder.ts';
import { fixture } from '../_shared/emoji-fixture.ts';
import { holdEmoji } from '../_shared/emoji-names.js';
import { hotHoursRow, hoursStep, hoursWord } from './hot-hours.js';

vi.mock('gpui-base', async () => {
    const { element } = await import('../_shared/element-recorder.ts');
    return { h_flex: element, v_flex: element };
});
vi.mock('gpui-kit', async () => {
    const { element } = await import('../_shared/element-recorder.ts');
    return { PathBuilder: element, div: element };
});
vi.mock('herdr', () => ({ settings: () => ({}), shared: () => null }));

const t = new Proxy({}, { get: (_t, name) => `#${String(name)}` }) as never;
const row = (hours: number | null, isOwn: boolean) =>
    hotHoursRow(
        t,
        { hours, isOwn, sid: 's1' },
        () => {},
        () => {},
    );

// FRM-729 slice H: a thread's own keep-hot cool-off, stepped from its row's menu
describe("the menu steps a thread's cool-off", () => {
    test("a press steps from the hours the thread counts now, a clio seat's 24 included", () => {
        expect([hoursStep(24, 1), hoursStep(24, -1)]).toEqual([48, 12]);
    });

    test('a thread whose stash has not said its hours steps from 5', () => {
        expect([hoursStep(null, 1), hoursStep(null, -1)]).toEqual([8, 3]);
    });

    test('the ends hold at 1 h and a week', () => {
        expect([hoursStep(1, -1), hoursStep(168, 1)]).toEqual([1, 168]);
    });

    test('a value off the steps moves to the next step', () => {
        expect([hoursStep(6, 1), hoursStep(6, -1)]).toEqual([8, 5]);
    });

    test('a seat default says so, an own value reads bare', () => {
        expect([
            hoursWord({ hours: 24, isOwn: false }),
            hoursWord({ hours: 48, isOwn: true }),
            hoursWord({ hours: null, isOwn: false }),
        ]).toEqual(['24 h default', '48 h', '…']);
    });
});

// FRM-753 C: keep hot's row is the ⚙️ popup's choice row, its values read off r5-parts2.dc.html (T11 «rows») and
// r7-parts4.dc.html (T20 bare icon)
describe("keep hot's row draws from the popup's parts", () => {
    test('its label wears the emoji the store holds (FRM-759)', () => {
        holdEmoji({ ...fixture, 'keep-hot': '🍇' });
        const label = byId(row(24, true), 'an-hot-hours').children[0] as Drawn;
        holdEmoji(fixture);
        expect(label.value('child')).toBe('🍇 stops after');
    });

    test("the row takes T11's choice row: 10 px in on the left, 4 on the right, 10 between, radius 7", () => {
        const r = byId(row(24, true), 'an-hot-hours');
        expect(
            ['pl', 'pr', 'py', 'gap', 'rounded', 'h'].map((k) => r.value(k)),
        ).toEqual([10, 4, 2, 10, 7, 44]);
    });

    test("the stepper is T11's switch track: 3 px in, 4 between, radius 9, ink at 6 %", () => {
        const track = parentOf(row(24, true), 'an-hot-less');
        expect(
            ['p', 'gap', 'rounded', 'bg'].map((k) => track.value(k)),
        ).toEqual([3, 4, 9, '#foreground0f']);
    });

    test("− and + are T20's bare icon: 28 px, radius 6, ink at 6 % under the pointer", () => {
        const less = byId(row(24, true), 'an-hot-less');
        const hover = less.handler('hover') as (s: unknown) => unknown;
        const lit = element();
        hover(lit);
        expect([
            less.value('size'),
            less.value('rounded'),
            (lit as { drawn: { value: (n: string) => unknown } }).drawn.value(
                'bg',
            ),
        ]).toEqual([28, 6, '#foreground0f']);
    });

    test("an own value is T11's picked chip: 28 px, 12 px words at weight 500 on the popover", () => {
        const v = byId(row(24, true), 'an-hot-value');
        expect(
            ['h', 'text_size', 'font_weight', 'bg'].map((k) => v.value(k)),
        ).toEqual([28, 12, 500, '#popover']);
    });

    test('the seat default sits unlifted in muted words', () => {
        const v = byId(row(24, false), 'an-hot-value');
        expect([v.has('bg'), v.value('text_color')]).toEqual([false, '#muted']);
    });

    test('at a week, + holds: dim and with no press', () => {
        const more = byId(row(168, true), 'an-hot-more');
        expect([more.value('text_color'), more.has('on_click')]).toEqual([
            '#dim',
            false,
        ]);
    });
});
