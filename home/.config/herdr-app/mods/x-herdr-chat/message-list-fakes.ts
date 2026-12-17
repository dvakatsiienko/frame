// the message list tests' fake herdr: an element that records what was built on it, and the state the mocks share

type Handler = (...args: never[]) => unknown;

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
    const make = () => {
        const el = {
            children: [] as unknown[],
            handlers: new Map<string, unknown>(),
            id: null as string | null,
            isClipped: false,
            opacity: 1,
            top: 0,
        };
        const self: unknown = new Proxy(el, {
            get(target, name) {
                if (name === 'raw') return target;
                return (...args: unknown[]) => {
                    if (name === 'overflow_hidden') target.isClipped = true;
                    else if (name === 'id') target.id = args[0] as string;
                    else if (name === 'top') target.top = args[0] as number;
                    else if (name === 'opacity')
                        target.opacity = args[0] as number;
                    else if (name === 'child') target.children.push(args[0]);
                    else if (name === 'children')
                        target.children.push(...(args[0] as unknown[]));
                    else if (name === 'when') {
                        if (args[0]) (args[1] as Handler)(self as never);
                    } else if (String(name).startsWith('on_'))
                        target.handlers.set(
                            name === 'on_mouse_down'
                                ? `${name}_${args[0]}`
                                : String(name),
                            args.at(-1),
                        );
                    return self;
                };
            },
        });
        return self;
    };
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
        return make();
    };
    return { bar, exec, handle, make, opened, seen };
})();
