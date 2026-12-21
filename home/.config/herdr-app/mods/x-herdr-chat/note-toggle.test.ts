import { beforeEach, expect, test, vi } from 'vitest';

type Handler = (...args: never[]) => unknown;

const { at } = await vi.hoisted(() => import('./quill-mini-fakes.ts'));
const { gpui } = await vi.hoisted(() => import('./message-list-fakes.ts'));

/** one fake element both worlds read: the list's calls its children `children`, the box's `kids` */
const make = vi.hoisted(() => (id?: unknown) => {
    const el = gpui.make() as { raw: Record<string, unknown> };
    el.raw.kids = el.raw.children;
    if (id !== undefined) el.raw.id = String(id);
    return el;
});
vi.mock('herdr', () => ({
    exec: gpui.exec,
    home: () => '/Users/me',
    settings: () => ({ zoom: 1 }),
}));
vi.mock('./midturn-strip.js', () => ({ midturnStrip: () => 'a strip' }));
vi.mock('gpui-kit', () => ({ View: class {}, div: () => make() }));
vi.mock('gpui-base', () => ({
    Button: { new: make },
    Checkbox: { new: make },
    Scrollbar: { vertical: make },
    Textarea: { new: () => 'the box' },
    TextareaState: {
        new: () => ({
            focus: () => {},
            on: (event: string, run: (e: unknown, cx: unknown) => void) =>
                at.box.on.set(event, run),
            selected_range: () => at.box.range,
            set_auto_grow: () => {},
            set_selected_range: () => {},
            set_value: (text: string) => {
                at.box.text = text;
            },
            value: () => at.box.text,
        }),
    },
    VirtualListScrollHandle: { new: gpui.handle },
    h_flex: () => make(),
    v_flex: () => make(),
    v_virtual_list: (
        _id: string,
        _n: number,
        sizes: number[],
        _key: Handler,
        draw: (range: { end: number; start: number }) => unknown,
    ) => {
        const el = make();
        gpui.seen.list = { draw, el, sizes };
        return el;
    },
}));
const { createWindow } = await import('./message-list-world.ts');
const { selected, world } = await import('./quill-mini-world.ts');

/** the real list and the real box on two annotated passages, pressed as herdr does: a press outside the box is heard
 * before the list's own, a link is followed at the release */
function chat() {
    const box = world();
    const open = (id: string, place: { x: number; y: number } | null) =>
        box.mini.openNote(id, place, box.cx as never);
    const list = createWindow(Array(5).fill(60), (px) => px, 1, 16, {
        noteClicked: open,
        noteShutBy: box.mini.shutBy,
        openNote: open,
    });
    list.run(500);
    const made = ['first', 'second'].map((words, i) => {
        box.f6(selected(words, `r${i}`));
        box.type(`on ${words}`);
        box.f6();
        box.run();
        return box.notes.of('/t/a.jsonl')[i]?.id ?? '';
    });
    const down = (x: number, y: number, isOnList = true) => {
        const press = { button: 'left', position: { x, y } };
        box.root()?.handlers.get('on_mouse_down_out')?.(
            press as never,
            box.cx as never,
        );
        if (isOnList) list.leftDown(x, y);
    };
    const shown = () => (box.mini.isOpen() ? at.box.text : null);
    return {
        clickRow(id: string) {
            list.bodies.rowNote = id;
            down(553, 182);
            list.itemClick('r4');
            return shown();
        },
        async clickWords(id: string, y = 182) {
            down(553, y);
            await list.follow('r1', `note:${id}`);
            return shown();
        },
        down,
        made: made as [string, string],
        shown,
        type: box.type,
    };
}

beforeEach(() => {
    at.box.text = '';
    at.timers.length = 0;
});

// FRM-723:W15
test('clicks on an annotation open its box, close it and open it again, the unsent words kept', async () => {
    const w = chat();
    const [first] = w.made;
    expect(await w.clickWords(first)).toBe('on first');
    w.type('on first, and more');
    expect(await w.clickWords(first)).toBeNull();
    expect(await w.clickWords(first)).toBe('on first, and more');
});

test('clicks on an annotation’s row under its message do the same', () => {
    const w = chat();
    const [first] = w.made;
    expect([1, 2, 3].map(() => w.clickRow(first))).toEqual([
        'on first',
        null,
        'on first',
    ]);
});

test('a click on another annotation moves the box to it', async () => {
    const w = chat();
    const [first, second] = w.made;
    await w.clickWords(first);
    expect(await w.clickWords(second, 240)).toBe('on second');
});

test('a box shut by a press elsewhere opens at the next click on its words', async () => {
    const w = chat();
    const [first] = w.made;
    await w.clickWords(first);
    w.down(553, 400);
    expect(w.shown()).toBeNull();
    expect(await w.clickWords(first)).toBe('on first');
    w.down(1500, 300, false);
    expect(await w.clickWords(first)).toBe('on first');
});
