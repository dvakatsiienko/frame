// the quill-mini tests' fake herdr: the state the mocks share, around the shared element

import { type Drawn, drawnOf, element } from '../_shared/herdr-fakes.ts';

export const at = {
    box: {
        focused: 0,
        on: new Map<string, (event: unknown, cx: unknown) => void>(),
        range: { end: 0, start: 0 },
        text: '',
    },
    handles: [] as { focus: () => unknown }[],
    held: null as unknown,
    keys: [] as { action: string; context: string; keystroke: string }[],
    timers: [] as { ms: number; run: () => void }[],
    zoom: 1,
};

/** an element; a Button is made with its id */
export function make(id?: unknown): unknown {
    const el = element(id);
    if (id !== undefined) (drawnOf(el) as Drawn).id = String(id);
    return el;
}

/** the box's text field, over `at.box` */
export const TextareaState = {
    new: () => ({
        focus: () => {
            at.box.focused += 1;
        },
        on: (event: string, run: (e: unknown, cx: unknown) => void) =>
            at.box.on.set(event, run),
        selected_range: () => at.box.range,
        set_auto_grow: () => {},
        set_selected_range: (range: typeof at.box.range) => {
            at.box.range = range;
        },
        set_value: (text: string) => {
            at.box.text = text;
        },
        value: () => at.box.text,
    }),
};

/** the properties its transitions move, in order; `undefined` with none */
export const movedOf = (el: Drawn | null) =>
    el?.has('transition')
        ? el.calls
              .filter(([name]) => name === 'transition')
              .map(([, args]) => String(args[0]))
        : undefined;
