import { describe, expect, test, vi } from 'vitest';

import { byId, parentOf } from '../_shared/element-recorder.ts';

vi.mock('gpui-base', async () => {
    const { element } = await import('../_shared/element-recorder.ts');
    return {
        Input: { new: element },
        InputState: { new: element },
        Textarea: { new: element },
        TextareaState: { new: element },
        h_flex: element,
        v_flex: element,
    };
});
vi.mock('gpui-kit', async () => {
    const { element } = await import('../_shared/element-recorder.ts');
    return { PathBuilder: element, div: element, svg: element };
});
vi.mock(
    'herdr',
    () =>
        new Proxy(
            { settings: () => ({}), shared: () => null },
            {
                // no `then`: a thenable module would be awaited into nothing
                get: (target, name) =>
                    name === 'then'
                        ? undefined
                        : ((target as Record<string | symbol, unknown>)[name] ??
                          (() => undefined)),
            },
        ),
);

const { control } = await import('./settings-window.js');
const { settingRows } = await import('./settings-model.js');

const t = new Proxy({}, { get: (_t, name) => `#${String(name)}` }) as never;

// FRM-753 C: settings' keep-hot row steps with the antenna's part, its values read off r5-parts2.dc.html (T11's
// switch) and r7-parts4.dc.html (T20's bare icon)
describe("settings' keep-hot row draws from the popup's parts", () => {
    const row = settingRows.find((r) => r.key === 'stash.hot.hours');
    const drawn = (hours: number) =>
        control(
            t,
            {
                change: () => {},
                values: { 'stash.hot.hours': hours },
                wordBoxes: new Map(),
            } as never,
            row as never,
        );

    test("its stepper is T11's switch track: 3 px in, 4 between, radius 9, ink at 6 %", () => {
        const track = parentOf(drawn(5), 'chat-settings-stash.hot.hours-less');
        expect(
            ['p', 'gap', 'rounded', 'bg'].map((k) => track.value(k)),
        ).toEqual([3, 4, 9, '#foreground0f']);
    });

    test("− and + are T20's 28 px squares, radius 6; the value T11's picked chip in 12 px", () => {
        const root = drawn(5);
        const less = byId(root, 'chat-settings-stash.hot.hours-less');
        const value = byId(root, 'chat-settings-stash.hot.hours-value');
        expect([
            less.value('size'),
            less.value('rounded'),
            value.value('h'),
            value.value('text_size'),
            value.value('bg'),
        ]).toEqual([28, 6, 28, 12, '#popover']);
    });

    test('at a week, + holds: dim and with no press', () => {
        const more = byId(drawn(168), 'chat-settings-stash.hot.hours-more');
        expect([more.value('text_color'), more.has('on_click')]).toEqual([
            '#dim',
            false,
        ]);
    });
});
