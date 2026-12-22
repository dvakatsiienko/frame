// the message list tests' fake herdr: the state the mocks share, around the shared element

import { type Drawn, element } from '../_shared/herdr-fakes.ts';

/** what an element listens for under this name: a method, an action, or a button's press as `on_mouse_down_left` */
export const handlerOf = (el: Drawn | null | undefined, name: string) => {
    if (!el) return undefined;
    const [, press, button] =
        /^(on_mouse_(?:down|up))_(left|right)$/.exec(name) ?? [];
    if (press)
        return el.calls.findLast(
            ([n, args]) => n === press && args[0] === button,
        )?.[1][1] as ((...args: unknown[]) => unknown) | undefined;
    return el.handler(name) ?? el.action(name);
};

export const gpui = (() => {
    const seen = {
        asks: [] as string[],
        /** the scroll area each scrollbar drawn names */
        bars: [] as string[],
        list: null as null | {
            draw: (range: { end: number; start: number }) => unknown;
            el: unknown;
            id?: string;
            sizes: number[];
        },
        /** the list's scroll as its handle reads it, all zero before the first frame; the world sets it */
        read: () => ({ content: 0, offset: 0, viewport: 0 }),
        seekAt: -1,
        zoom: 1,
    };
    /** herdr's list scroll handle: asks recorded, readings from `seen.read` */
    const handle = () => ({
        content_size: () => ({ height: seen.read().content, width: 0 }),
        offset: () => ({ x: 0, y: seen.read().offset }),
        scroll_to_bottom: () => seen.asks.push('bottom'),
        scroll_to_item: (item: number) => {
            seen.asks.push('item');
            seen.seekAt = item;
        },
        viewport_size: () => ({ height: seen.read().viewport, width: 0 }),
    });
    /** each `open`, and the folders there are */
    const opened: string[][] = [];
    const folders = ['/Users/me/frame'];
    const exec = async (program: string, args: string[]) => {
        if (program === 'open') opened.push(args);
        if (program === '/bin/realpath')
            return args[0] === '/tmp/gone.md'
                ? { code: 1, stdout: '' }
                : { code: 0, stdout: `${args[0]}\n` };
        return { code: folders.includes(args[1] ?? '') ? 0 : 1, stdout: '' };
    };
    /** herdr's placed scrollbar, named for the scroll area it drives */
    const bar = (id: string) => {
        seen.bars.push(id);
        return element();
    };
    return { bar, exec, handle, make: element, opened, seen };
})();
