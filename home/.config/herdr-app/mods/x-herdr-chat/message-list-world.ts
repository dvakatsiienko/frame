// the real message list in a fake window, for the message list tests; import it after the mocks

import { vi } from 'vitest';

import { type Drawn, drawnOf } from '../_shared/herdr-fakes.ts';
import { createHeights } from './heights.js';
import { createMessageList } from './message-list.js';
import { gpui, handlerOf } from './message-list-fakes.ts';

type Handler = (...args: never[]) => unknown;

export const QUIET_CX = { notify: () => {}, timer: { after: () => {} } };
export const kept = new Map<string, string>();
vi.stubGlobal('localStorage', {
    getItem: (key: string) => kept.get(key) ?? null,
    removeItem: (key: string) => kept.delete(key),
    setItem: (key: string, value: string) => kept.set(key, value),
});

const raw = (el: unknown) => drawnOf(el) as Drawn;
export const VIEW = 600;
export const FRAME_MS = 16;

/**
 * the real list in a window: a frame draws it, herdr's list scrolls as it was probed to, and each newly mounted
 * measuring row reports `first` px in its first `shortFrames` frames and `real` px from the next one, as rich text does
 */
export function createWindow(
    real: number[],
    first: (px: number, age: number) => number,
    shortFrames = 1,
    frameMs = FRAME_MS,
    doors: Record<string, unknown> = {},
) {
    let rows = real.map((_, i) => ({
        id: `r${i}`,
        kind: i === 3 ? 'mine' : 'reply',
        links: [
            '~/frame',
            '~/a.md',
            '/tmp/x.command',
            '/tmp/a.png',
            '/tmp/gone.md',
        ],
        text: 'x',
        version: 1,
    }));
    /** each row of the last frame, and whether its own view drew its words */
    const frame = new Map<string, boolean>();
    const bodies = {
        /** a text view's linked markdown back to the written one */
        back: (range: { start: number; end: number }) => range,
        /** the place and markdown of the text view every row draws */
        block: 0,
        isViewerOpen: false,
        /** a drawn body's link click, by row */
        links: new Map<string, Handler>(),
        live: 0,
        /** what every row's text views draw from */
        look: 'first',
        /** notes whose words he clicked */
        noted: [] as unknown[],
        /** a body told to draw again */
        notified: new Set<unknown>(),
        /** the square each click on a row opens */
        opened: [] as (string | null)[],
        /** a drawn body's selection handler, by row */
        reports: new Map<string, Handler>(),
        /** the note whose row under a message is `r4` */
        rowNote: 'n1',
        source: 'the written source',
        /** selections told to the popup */
        /** a drawn square's press, by row */
        squares: new Map<string, Handler>(),
        /** how many text views each message draws */
        texts: 1,
        /** a drawn body's text view as the body wraps it, by row */
        wrapped: new Map<string, unknown>(),
    };
    const written: string[] = [];
    const earlier: number[] = [];
    const annotated: unknown[] = [];
    const list = createMessageList({
        annotate: (selected: unknown) => annotated.push(selected),
        audioApp: () => null,
        file: () => '/t.jsonl',
        heights: createHeights(),
        loadEarlier: () => earlier.push(1),
        noteClicked: (id: string, at: unknown) => bodies.noted.push([id, at]),
        noteShutBy: () => null,
        openNote: (id: string, at: unknown) => annotated.push([id, at]),
        pictures: {
            isOpen: () => bodies.isViewerOpen,
            show: (files: string[]) => bodies.opened.push(files.join()),
        },
        quillMini: () => null,
        reader: () => null,
        rows: {
            bodyLook: (_row: unknown, _t: unknown, pre: string) =>
                `${pre}${bodies.look}`,
            booked: (r: unknown) => r,
            drawBody: (
                row: { id: string },
                _t: unknown,
                _pre: string,
                { pressing, reporting }: Record<string, Handler>,
            ) => {
                (pressing as Handler)(
                    {
                        on_mouse_down: (_button: string, press: Handler) =>
                            bodies.squares.set(row.id, press),
                    } as never,
                    `${row.id}-second` as never,
                );
                const text = (reporting as Handler)(
                    {
                        on_link_click(follow: Handler) {
                            bodies.links.set(row.id, follow);
                            return this;
                        },
                        on_selection_change: (report: Handler) =>
                            bodies.reports.set(
                                row.id,
                                (s: unknown, c?: unknown) =>
                                    report(s, c ?? QUIET_CX),
                            ),
                    } as never,
                    bodies.block as never,
                    bodies.source as never,
                    ((range: { start: number; end: number }) =>
                        bodies.back(range)) as never,
                );
                bodies.wrapped.set(row.id, text);
                return text;
            },
            hasBody: () => true,
            hasLine: () => false,
            lineLook: () => '',
            markTurn: () => {},
            press: (_rows: unknown, key: string, picture: string | null) => {
                bodies.opened.push(picture);
                if (key === 'r4') return { id: bodies.rowNote, kind: 'note' };
                return key === 'r2'
                    ? { kind: 'file', path: '/tmp/x.command' }
                    : null;
            },
            row: (
                row: { id: string },
                _t: unknown,
                _pre: string,
                isShown: boolean,
                body: unknown,
            ) => {
                if (isShown) frame.set(row.id, body !== null);
                return gpui.make();
            },
            stampOf: (row: { id: string; version: number }, pre: string) =>
                `${pre}${row.id}@${row.version}`,
            textsCount: () => bodies.texts,
        },
        say: (note: string) => gpui.opened.push([note]),
        threadName: () => '🦉 clio',
        unsend: () => {},
        ...doors,
    } as never);
    let isDirty = true;
    const timers: { at: number; run: () => void }[] = [];
    const cx = {
        new: (View: new () => unknown, props: unknown) => {
            bodies.live += 1;
            const view = new View() as {
                init: Handler;
                render: () => unknown;
            };
            view.init(props as never);
            view.render();
            return {
                release: () => (bodies.live -= 1),
                render: () => view.render(),
            };
        },
        notify: (entity?: { render: () => unknown }) => {
            if (!entity) {
                isDirty = true;
                return;
            }
            bodies.notified.add(entity);
            entity.render();
        },
        open_url: (url: string) => gpui.opened.push([url]),
        spawn: (task: (c: unknown) => unknown) => task(cx),
        stop_propagation: () => {},
        timer: {
            after: (ms: number, run: (cx: unknown) => void) => {
                const timer = { at: Date.now() + ms, run: () => run(cx) };
                timers.push(timer);
                return {
                    cancel: () => {
                        timer.run = () => {};
                    },
                };
            },
        },
        write_to_clipboard: (text: string) => written.push(text),
    };
    /** the frames each mounted measuring row has been drawn in */
    const ages = new Map<string, number>();
    /** each mounted measuring row and the height it last reported */
    let mounted = new Map<string, number>();
    /** each mounted measuring row's own size handler */
    const sizeOf = new Map<string, Handler>();
    let scrollTop = 0;
    let viewH = VIEW;
    gpui.seen.read = () => ({
        content: (gpui.seen.list?.sizes ?? []).reduce((sum, px) => sum + px, 0),
        offset: gpui.seen.list ? scrollTop : 0,
        viewport: gpui.seen.list ? viewH : 0,
    });
    /** the opacity of each frame drawn */
    const opacities: number[] = [];

    const ranged = (sizes: number[]) => {
        const past = (edge: number) => {
            let bottom = 0;
            for (const [i, size] of sizes.entries()) {
                bottom += size;
                if (bottom > edge) return i;
            }
            return sizes.length;
        };
        const start = past(scrollTop);
        return {
            end: Math.min(past(scrollTop + viewH) + 2, sizes.length),
            start,
        };
    };
    let root = raw(gpui.make());
    /** the boxes herdr drew last */
    let boxes: Drawn[] = [];
    /** the list draws the rows on screen: each frame, and each scrolled px with no other redraw */
    function drawRows() {
        const list = gpui.seen.list as NonNullable<typeof gpui.seen.list>;
        const total = list.sizes.reduce((sum, px) => sum + px, 0);
        scrollTop = Math.min(
            Math.max(0, total - viewH),
            Math.max(0, scrollTop),
        );
        frame.clear();
        boxes = (list.draw(ranged(list.sizes)) as unknown[]).map(raw);
    }
    function draw() {
        isDirty = false;
        gpui.seen.asks = [];
        list.take(rows as never, {} as never);
        root = raw(list.view(rows as never, {} as never, cx as never));
        opacities.push((root.value('opacity') ?? 1) as number);
        const drawn = gpui.seen.list as NonNullable<typeof gpui.seen.list>;
        const total = drawn.sizes.reduce((sum, px) => sum + px, 0);
        const max = Math.max(0, total - viewH);
        for (const ask of gpui.seen.asks) {
            if (ask === 'bottom') scrollTop = max;
            else {
                const top = drawn.sizes
                    .slice(0, gpui.seen.seekAt)
                    .reduce((sum, px) => sum + px, 0);
                const bottom = top + (drawn.sizes[gpui.seen.seekAt] ?? 0);
                if (top < scrollTop) scrollTop = top;
                else if (bottom > scrollTop + viewH) scrollTop = bottom - viewH;
            }
        }
        scrollTop = Math.min(max, Math.max(0, scrollTop));
        drawn.draw({ end: 1, start: 0 });
        drawRows();
        if (opacities.length === 1)
            (root.handler('on_size_change') as Handler)(
                { height: viewH, width: 900 } as never,
                cx as never,
            );
        const measurer = raw(raw(root.kids[1]).kids[0]);
        const next = new Map<string, number>();
        for (const child of measurer.kids.map(raw)) {
            const index = Number(/r(\d+)@/.exec(child.id ?? '')?.[1]);
            const px = real[index] ?? 1;
            const id = child.id ?? '';
            const age = mounted.has(id) ? (ages.get(id) ?? 0) + 1 : 0;
            ages.set(id, age);
            const now = age >= shortFrames ? px : first(px, age);
            next.set(id, now);
            sizeOf.set(
                child.id ?? '',
                child.handler('on_size_change') as Handler,
            );
            if (mounted.get(child.id ?? '') !== now)
                (child.handler('on_size_change') as Handler)(
                    { height: now, width: 900 } as never,
                    cx as never,
                );
        }
        mounted = next;
    }
    /** rich text lays out a frame after it mounts: its size arrives then, and the list itself redraws nothing for it */
    function settleText() {
        for (const [id, px] of mounted) {
            const whole = real[Number(/r(\d+)@/.exec(id)?.[1])] ?? 1;
            if (px === whole) continue;
            const age = (ages.get(id) ?? 0) + 1;
            ages.set(id, age);
            const now = age < shortFrames ? first(whole, age) : whole;
            if (px === now) continue;
            mounted.set(id, now);
            (sizeOf.get(id) as Handler)(
                { height: now, width: 900 } as never,
                cx as never,
            );
        }
    }
    const fire = (el: Drawn, name: string, ...args: unknown[]) =>
        (handlerOf(el, name) as Handler)(...(args as never[]));
    /** what the disk's answers opened */
    const answered = async () => {
        for (let i = 0; i < 30; i++) await Promise.resolve();
        return gpui.opened;
    };
    /** every element under one, with its words */
    const under = (el: Drawn): (Drawn | string)[] => [
        el,
        ...el.kids.flatMap((child) =>
            typeof child === 'string'
                ? [child]
                : drawnOf(child)
                  ? under(raw(child))
                  : [],
        ),
    ];
    return {
        /** the px of a row above the view */
        above: (row: number) =>
            scrollTop -
            (gpui.seen.list?.sizes ?? [])
                .slice(0, row)
                .reduce((sum, px) => sum + px, 0),
        annotated,
        /** his tab left the screen and came back: every row is drawn anew, the list is told its size again */
        away() {
            mounted = new Map();
            ages.clear();
            fire(root, 'on_size_change', { height: viewH, width: 900 }, cx);
        },
        bodies,
        /** his left press and release on a row, on its second square or beside the squares */
        click(id: string, isOnSquare: boolean) {
            if (isOnSquare) (bodies.squares.get(id) as Handler)();
            fire(root, 'on_mouse_down_left', { position: { x: 1, y: 2 } }, cx);
            gpui.opened.length = 0;
            fire(raw(gpui.seen.list?.el), 'on_item_click', id, cx);
            return answered();
        },
        /** the rows drawn anew now, whatever asked: whether each is clipped */
        clipped() {
            draw();
            return boxes
                .filter((box) => box.kids.length)
                .map((box) => box.has('overflow_hidden'));
        },
        cx,
        earlier,
        /** his click on a link in a message */
        async follow(id: string, url: string) {
            gpui.opened.length = 0;
            (bodies.links.get(id) as Handler)(url as never, cx as never);
            return answered();
        },
        frame,
        /** the list moved on with no wheel step: a flick's glide */
        glide(px: number) {
            scrollTop += px;
            drawRows();
        },
        /** a reply's real height grows to `px` (a streaming reply), drawn in the next frame */
        grow(index: number, px: number) {
            real[index] = px;
            rows = rows.map((row, i) =>
                i === index ? { ...row, version: row.version + 1 } : row,
            );
            draw();
        },
        heldIn: (id: string) => list.heldIn(id),
        isDirty: () => isDirty,
        /** the ↓ that brings him to the newest is on screen */
        isNewestShown: () =>
            under(root).some(
                (el) => typeof el !== 'string' && el.id === 'chat-newest',
            ),
        /** the release of his left press on a row */
        itemClick: (id: string) =>
            fire(raw(gpui.seen.list?.el), 'on_item_click', id, cx),
        /** somewhere else in the list at once, in one redraw */
        jump(px: number) {
            scrollTop = px;
            isDirty = true;
        },
        land(id: string, offset: number) {
            list.land(id, offset);
            isDirty = true;
        },
        /** his left press at a place in the window, the list's corner at (453, 82) */
        leftDown(x: number, y: number, clicks = 1) {
            fire(
                root,
                'on_mouse_down_left',
                {
                    click_count: clicks,
                    local_position: { x: x - 453, y: y - 82 },
                    position: { x, y },
                },
                cx,
            );
        },
        /** his left press ends anywhere in the window */
        leftUp() {
            fire(root, 'on_window_mouse_up', {}, cx);
        },
        /** the right-click menu's items after his right press on a message, and a press on one */
        menu(id: string, y = id.length + Number(id.slice(1))) {
            const position = { x: 1, y };
            const press = {
                local_position: { x: 1 - 453, y: y - 82 },
                position,
            };
            const at = raw(gpui.seen.list?.el);
            fire(at, 'on_item_secondary_click', id, { position }, cx);
            fire(root, 'on_mouse_down_right', press, cx);
            draw();
            const items = under(root).filter(
                (el): el is Drawn =>
                    typeof el !== 'string' &&
                    Boolean(el.id?.startsWith('chat-message-menu-')),
            );
            return {
                items: items.map((el) => el.kids[0]),
                press: (label: string) =>
                    fire(
                        items.find((el) => el.kids[0] === label) as Drawn,
                        'on_click',
                        {},
                        cx,
                    ),
                top: under(root)
                    .find(
                        (el): el is Drawn =>
                            typeof el !== 'string' &&
                            el.id === 'chat-message-menu',
                    )
                    ?.value('top'),
            };
        },
        /** a note row of 28 px comes after a row, or goes */
        noteAfter(row: number | null) {
            rows = rows.filter((r) => r.kind !== 'note');
            if (row !== null) {
                real[90] = 28;
                rows.splice(row + 1, 0, {
                    ...(rows[0] as (typeof rows)[number]),
                    id: 'r90',
                    kind: 'note',
                });
            }
            isDirty = true;
        },
        /** his press outside the list, with a button */
        outsideDown(button: 'left' | 'right') {
            fire(root, 'on_mouse_down_out', { button }, cx);
        },
        reset: () => list.reset(),
        resumeFollow: () => list.resumeFollow(cx as never),
        /** his right press on a message, the menu left open */
        rightDown(id: string) {
            const position = { x: 1, y: 2 };
            const at = raw(gpui.seen.list?.el);
            fire(at, 'on_item_secondary_click', id, { position }, cx);
            fire(root, 'on_mouse_down_right', { position }, cx);
        },
        /** his right press on a message, then the menu's one item */
        rightPress(id: string) {
            const position = { x: 1, y: 2 };
            const at = raw(gpui.seen.list?.el);
            fire(at, 'on_item_secondary_click', id, { position }, cx);
            fire(root, 'on_mouse_down_right', { position }, cx);
            draw();
            const item = under(root).find(
                (el): el is Drawn =>
                    typeof el !== 'string' &&
                    el.id === 'chat-message-menu-copy',
            ) as Drawn;
            fire(item, 'on_click', {}, cx);
            return {
                label: item.kids[0],
                written: written.at(-1),
            };
        },
        /** frames until `ms` pass; whether the list still redraws at the end */
        run(ms: number) {
            const until = Date.now() + ms;
            while (Date.now() < until) {
                for (const t of timers.splice(0))
                    if (t.at <= Date.now()) t.run();
                    else timers.push(t);
                if (isDirty) draw();
                else settleText();
                vi.setSystemTime(Date.now() + frameMs);
            }
            return { drawn: opacities.length, opacities };
        },
        /** his wheel over many rows: herdr scrolls the list and draws its rows, the chat is asked for nothing */
        scroll(dy: number, isDrawnBetween = false) {
            fire(root, 'on_scroll_wheel', { delta: { y: -dy } }, cx);
            if (isDrawnBetween) list.take([...rows] as never, {} as never);
            scrollTop += dy;
            drawRows();
        },
        selectedAt: (time: number) => list.selectedAt(time),
        /** the list's own height grows by `px`: the cards under it shrank */
        tall(px: number) {
            viewH += px;
            fire(root, 'on_size_change', { height: viewH, width: 900 }, cx);
        },
        /** herdr tells the list its size: at a change, and once it is back on the screen */
        told: (height: number) =>
            fire(root, 'on_size_change', { height, width: 900 }, cx),
        /** his triple click in a row's text view, as its own press hears it */
        triple(id: string) {
            fire(
                raw(bodies.wrapped.get(id)),
                'on_mouse_down_left',
                { click_count: 3 },
                cx,
            );
        },
        /** a row's next version, its words as given, drawn as `look` says */
        version(id: string, text: string, look?: 'fold') {
            rows = rows.map((r) =>
                r.id === id ? { ...r, look, text, version: r.version + 1 } : r,
            );
            isDirty = true;
        },
        /** the list's width changes: every row is laid out anew */
        wide: (width: number) =>
            fire(root, 'on_size_change', { height: viewH, width }, cx),
    };
}
