import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { paragraphText } from './triple-copy.js';
import { typedMarkdown } from './typed.js';

type Handler = (...args: never[]) => unknown;

const { gpui } = await vi.hoisted(() => import('./message-list-fakes.ts'));

vi.mock('herdr', () => ({
    exec: gpui.exec,
    home: () => '/Users/me',
    settings: () => ({ zoom: gpui.seen.zoom }),
}));
vi.mock('gpui-kit', () => ({ View: class {}, div: gpui.make }));
vi.mock('gpui-base', () => ({
    VirtualListScrollHandle: {
        new: () => ({
            scroll_to_bottom: () => gpui.seen.asks.push('bottom'),
            scroll_to_item: (item: number) => {
                gpui.seen.asks.push('item');
                gpui.seen.seekAt = item;
            },
        }),
    },
    h_flex: gpui.make,
    v_flex: gpui.make,
    v_virtual_list: (
        _id: string,
        _n: number,
        sizes: number[],
        _key: Handler,
        draw: (range: { end: number; start: number }) => unknown,
    ) => {
        const el = gpui.make();
        gpui.seen.list = { draw, el, sizes };
        return el;
    },
}));
const { QUIET_CX, createWindow, kept, raw } = await import(
    './message-list-world.ts'
);

beforeEach(() => {
    kept.clear();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(1_000_000);
});
afterEach(() => vi.useRealTimers());

/** a thread of five short replies, his own message at r3, and his presses on a row's text view as herdr tells them */
function thread() {
    const w = createWindow(Array(5).fill(60), (px) => px);
    w.run(500);
    /** @param {string} id @param {number} clicks */
    const press = (id: string, clicks: number) => {
        const text = raw(w.bodies.wrapped.get(id));
        (text.handlers.get('on_mouse_down_left') as Handler)(
            { click_count: clicks } as never,
            QUIET_CX as never,
        );
        w.leftDown(600, 200, clicks);
        w.leftUp();
    };
    const triple = (id: string) => {
        press(id, 1);
        press(id, 2);
        press(id, 3);
    };
    return { ...w, press, triple };
}

// herdr-app#1640: in a window of ten panes herdr tells no triple click's words, so the text view's own press holds them
test('a triple click with no report from herdr copies its text view’s words', () => {
    const w = thread();
    w.triple('r1');
    expect(w.rightPress('r1')).toEqual({
        label: 'Copy text',
        written: 'the written source',
    });
});

test('a press after the triple click lets its words go', () => {
    const w = thread();
    w.triple('r1');
    w.press('r2', 1);
    expect(w.rightPress('r1').label).toBe('Copy message');
});

test.each([
    ['left', 'Copy message'],
    ['right', 'Copy text'],
] as const)(
    'a %s press outside the list leaves «%s» on the triple-clicked message',
    (button, label) => {
        const w = thread();
        w.triple('r1');
        w.outsideDown(button);
        expect(w.rightPress('r1').label).toBe(label);
    },
);

test('a double click keeps «Copy message»', () => {
    const w = thread();
    w.press('r1', 1);
    w.press('r1', 2);
    expect(w.rightPress('r1').label).toBe('Copy message');
});

test('a triple click in one message leaves another’s menu as it was', () => {
    const w = thread();
    w.triple('r1');
    expect(w.rightPress('r2').label).toBe('Copy message');
});

test('herdr’s report after the triple click wins over its words', () => {
    const w = thread();
    w.triple('r1');
    vi.setSystemTime(Date.now() + 10);
    (w.bodies.reports.get('r1') as Handler)({
        text: 'the written source, as herdr drew it',
    } as never);
    expect(w.rightPress('r1')).toEqual({
        label: 'Copy text',
        written: 'the written source, as herdr drew it',
    });
});

test('herdr’s report from before the triple click is ignored', () => {
    const w = thread();
    // longer than the held paragraph, so only its time rules it out
    (w.bodies.reports.get('r1') as Handler)({
        text: 'older words, a drag over more than the written source',
    } as never);
    vi.setSystemTime(Date.now() + 500);
    w.triple('r1');
    expect(w.rightPress('r1').written).toBe('the written source');
});

test.each([
    [
        'prose without its marks',
        '**Bold** and `code` and [a link](https://x.dev)',
        'Bold and code and a link',
    ],
    [
        'a paragraph wrapped over two lines',
        'one line\nand the next',
        'one line and the next',
    ],
    ['a heading underlined', 'Title\n===', null],
    ['a rule', 'words\n---', null],
    ['a tilde fence', '~~~\ncode\n~~~', null],
    ['two paragraphs', 'one\n\ntwo', null],
    ['a list', '- first\n- second', null],
    ['a quote', '> said', null],
    ['a heading', '## Title', null],
    ['a table', '| a | b |\n|---|---|', null],
    ['code', '```ts\nconst a = 1;\n```', null],
])(
    'a text view of %s copies on a triple click as %j',
    (_what, source, words) => {
        expect(paragraphText(source)).toBe(words);
    },
);

test.each([
    [
        'marks he typed',
        'fix foo.ts (now) - *really*',
        'fix foo.ts (now) - *really*',
    ],
    ['his line breaks', 'first line\nsecond line', 'first line\nsecond line'],
])('his own message with %s copies as he typed it', (_what, typed, words) => {
    expect(paragraphText(typedMarkdown(typed))).toBe(words);
});

test.each([
    ['of the paragraph', 'written'],
    ['of another paragraph', 'elsewhere'],
])('a word %s told after the triple click is a stray', (_where, word) => {
    const w = thread();
    w.triple('r1');
    vi.setSystemTime(Date.now() + 10);
    (w.bodies.reports.get('r1') as Handler)({ text: word } as never);
    expect(w.rightPress('r1').written).toBe('the written source');
});

test.each([
    [
        'code spans as written',
        'use `__init__.py` and `**kwargs`',
        'use __init__.py and **kwargs',
    ],
    ['a two-space line break', 'a  \nb', 'a\nb'],
    ['digits of its own', 'the 160k site', 'the 160k site'],
    ['entities', 'a &amp; b &lt;c&gt; &quot;d&quot;', 'a & b <c> "d"'],
    ['an autolink', 'see <https://x.dev/a_b> now', 'see https://x.dev/a_b now'],
    ['an entity in a code span', 'run `a &amp; b`', 'run a &amp; b'],
])('a text view with %s copies as drawn', (_what, source, words) => {
    expect(paragraphText(source)).toBe(words);
});
