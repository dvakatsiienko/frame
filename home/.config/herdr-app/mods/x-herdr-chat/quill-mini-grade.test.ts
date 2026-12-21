import { beforeEach, describe, expect, test, vi } from 'vitest';

const { at, make } = await vi.hoisted(() => import('./quill-mini-fakes.ts'));

vi.mock('herdr', () => ({
    // reduce motion is off: macOS has no key for it
    exec: vi.fn(async () => ({ code: 1, stdout: '' })),
    settings: () => ({ zoom: at.zoom }),
}));
vi.mock('./midturn-strip.js', () => ({
    midturnStrip: (_t: unknown, { isStill }: { isStill: boolean }) =>
        isStill ? 'a still strip' : 'a breathing strip',
}));
vi.mock('gpui-kit', () => ({ div: make }));
vi.mock('gpui-base', () => ({
    Button: { new: make },
    Checkbox: { new: make },
    Textarea: { new: () => 'the box' },
    TextareaState: {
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
    },
    h_flex: make,
    v_flex: make,
}));
const { ENTER, selected, settle, world } = await import(
    './quill-mini-world.ts'
);

beforeEach(() => {
    at.box.text = '';
    at.handles.length = 0;
    at.held = null;
    at.keys.length = 0;
    at.timers.length = 0;
});

const TAB = 'x_herdr_chat_mini_tab';
const PART_TAB = 'x_herdr_chat_mini_part_tab';
const PART_BACK = 'x_herdr_chat_mini_part_back';
const PART_PRESS = 'x_herdr_chat_mini_part_press';

const { thumbVariant } = await import('./quill-mini-grade.js');

// FRM-630 exit 2
test('the lit thumb is filled, the other plain', () => {
    expect([
        thumbVariant({ grade: 'bad' }, 'bad'),
        thumbVariant({ grade: 'bad' }, 'good'),
        thumbVariant({}, 'good'),
    ]).toEqual(['primary', 'outline', 'outline']);
});

// FRM-630 exit 5
describe('the grade row', () => {
    test('Tab walks text, 👍🏼, 👎🏼, cite | full, join, send, then the loop', () => {
        const w = world();
        w.f6();
        w.type('why');
        const order: number[] = [];
        w.act(TAB);
        for (let i = 0; i < 5; i++) {
            order.push(at.handles.indexOf(at.held as never));
            w.act(PART_TAB);
        }
        // the level's handle, 2, is no stop without 👎🏼
        expect(order).toEqual([0, 1, 3, 4, 5]);
        expect(w.said.tabs).toEqual([['quill-mini', false]]);
    });

    test('shift-Tab from the first part gives the text the keyboard', () => {
        const w = world();
        w.f6();
        w.act(TAB);
        const before = at.box.focused;
        w.act(PART_BACK);
        expect(at.box.focused).toBe(before + 1);
        expect(w.said.tabs).toEqual([]);
    });

    test('a thumb pressed lights it, never sends, and leaves the keyboard in the text', async () => {
        const w = world();
        w.f6();
        w.type('why');
        const before = at.box.focused;
        w.button('chat-mini-bad');
        await settle();
        expect(w.note()).toMatchObject({ grade: 'bad', state: 'draft' });
        expect([w.said.sent, w.rows()]).toEqual([[], '']);
        expect(at.box.focused).toBe(before + 1);
    });

    test('Enter on a part presses it: the thumb, then «cite | full» flips to full', () => {
        const w = world();
        w.f6();
        w.act(TAB);
        w.act(PART_PRESS);
        expect(w.note()?.grade).toBe('good');
        w.act(PART_TAB);
        w.act(PART_TAB);
        w.act(PART_PRESS);
        expect(w.note()?.isWhole).toBe(true);
    });

    // FRM-753 A: «cite | full» in place of the «whole message» checkbox, «cite» lit by default
    test('the grade row shows «cite | full» with «cite» lit and no checkbox; «full» lights on a press', () => {
        const w = world();
        w.f6();
        const lit = () =>
            ['cite', 'full'].filter((id) => w.byId(`chat-mini-${id}`)?.isBold);
        const before = [lit(), Boolean(w.byId('chat-mini-whole'))];
        w.button('chat-mini-full');
        expect([before, w.note()?.isWhole, lit()]).toEqual([
            [['cite'], false],
            true,
            ['full'],
        ]);
    });

    test('a held Enter on a part presses it once', () => {
        const w = world();
        w.f6();
        w.act(TAB);
        w.act(PART_PRESS);
        w.act(PART_PRESS);
        expect(w.note()?.grade).toBe('good');
    });

    test('shift-Tab into the box lands on send, the row’s last part', () => {
        const w = world();
        w.f6();
        w.mini.focus(true);
        expect(at.held).toBe(at.handles.at(-1));
        const before = at.box.focused;
        w.mini.focus(false);
        expect(at.box.focused).toBe(before + 1);
    });

    test('a thumb alone joins, as «no why»', async () => {
        const w = world();
        w.f6();
        w.button('chat-mini-good');
        w.press(ENTER);
        await settle();
        expect(w.rows()).toContain('): no why (a case for the comms log');
    });

    test('once the thread has it, no part of the row changes it, and Tab from the text walks the loop', async () => {
        const w = world();
        w.f6();
        w.type('why');
        w.press(ENTER);
        await settle();
        w.now.joins = { joined: [w.note()?.joinId ?? ''], taken: [] };
        await w.notes.settle('/t/a.jsonl');
        expect(w.byId('chat-mini-good')?.handlers.has('on_click')).toBe(false);
        w.act(TAB);
        expect(w.said.tabs).toEqual([['quill-mini', false]]);
    });
});

// FRM-722 exits 1 and 6
describe('the level under 👎🏼', () => {
    const LEVEL_BACK = 'x_herdr_chat_mini_level_back';
    const LEVEL_ON = 'x_herdr_chat_mini_level_on';
    const stops = ['halt', 'siesta', 'hot'];
    const drawn = (w: ReturnType<typeof world>) =>
        stops.filter((l) => w.byId(`chat-mini-level-${l}`));
    const lit = (w: ReturnType<typeof world>) =>
        stops.filter((l) => w.byId(`chat-mini-level-${l}`)?.isBold);

    test('no thumb or 👍🏼 hides it; 👎🏼 shows three stops, halt lit', () => {
        const w = world();
        w.f6();
        expect(drawn(w)).toEqual([]);
        w.button('chat-mini-good');
        expect(drawn(w)).toEqual([]);
        w.button('chat-mini-bad');
        expect([drawn(w), lit(w)]).toEqual([stops, ['halt']]);
    });

    test('a stop pressed lights it; 👍🏼 or the thumb cleared puts it back to halt', () => {
        const w = world();
        w.f6();
        w.button('chat-mini-bad');
        w.button('chat-mini-level-hot');
        expect(lit(w)).toEqual(['hot']);
        w.button('chat-mini-good');
        w.button('chat-mini-bad');
        expect(lit(w)).toEqual(['halt']);
        w.button('chat-mini-level-siesta');
        w.button('chat-mini-bad');
        w.button('chat-mini-bad');
        expect(lit(w)).toEqual(['halt']);
    });

    test('halt picked keeps the note as a plain 👎🏼 holds it', () => {
        const w = world();
        w.f6();
        w.button('chat-mini-bad');
        const plain = { ...w.note() };
        w.button('chat-mini-level-hot');
        w.button('chat-mini-level-halt');
        expect(w.note()).toEqual(plain);
    });

    test('a hot 👎🏼 joined hides the row, and 👎🏼 on the next reply starts at halt', async () => {
        const w = world();
        w.f6();
        w.button('chat-mini-bad');
        w.button('chat-mini-level-hot');
        w.type('why');
        w.press(ENTER);
        await settle();
        expect([w.note()?.state, w.note()?.level, drawn(w)]).toEqual([
            'waiting',
            'hot',
            [],
        ]);
        // the first F6 shuts the box, the next opens it on the next reply
        w.f6(null);
        w.f6(selected('other words', 'r2'));
        w.button('chat-mini-bad');
        expect([w.mini.isOpen(), lit(w)]).toEqual([true, ['halt']]);
    });

    test('Tab gives the row one stop after 👎🏼, its arrows move the lit stop round the three', () => {
        const w = world();
        w.f6();
        w.button('chat-mini-bad');
        w.act(TAB);
        w.act(PART_TAB);
        w.act(PART_TAB);
        expect(at.held).toBe(at.handles[2]);
        w.act(LEVEL_ON);
        expect(lit(w)).toEqual(['siesta']);
        w.act(LEVEL_ON);
        w.act(LEVEL_ON);
        expect(lit(w)).toEqual(['halt']);
        w.act(LEVEL_BACK);
        expect(lit(w)).toEqual(['hot']);
        w.act(PART_TAB);
        expect(at.held).toBe(at.handles[3]);
        w.act(LEVEL_ON);
        expect(lit(w)).toEqual(['hot']);
    });

    test('Enter on the level steps it, never joins', () => {
        const w = world();
        w.f6();
        w.button('chat-mini-bad');
        w.act(TAB);
        w.act(PART_TAB);
        w.act(PART_TAB);
        w.act(PART_PRESS);
        expect([lit(w), w.note()?.state]).toEqual([['siesta'], 'draft']);
    });

    test('the arrows are the part keys’ left and right', () => {
        world();
        expect(
            at.keys
                .filter((k) => k.context === 'XChatQuillMiniPart')
                .filter(
                    (k) => k.keystroke === 'left' || k.keystroke === 'right',
                )
                .map((k) => [k.keystroke, k.action]),
        ).toEqual([
            ['left', LEVEL_BACK],
            ['right', LEVEL_ON],
        ]);
    });

    test('each stop says when it is fixed', () => {
        const w = world();
        w.f6();
        w.button('chat-mini-bad');
        expect(
            stops.map((l) => w.byId(`chat-mini-level-${l}`)?.tooltip),
        ).toEqual([
            'halt: fixed at the halt, the default',
            'siesta: fixed at the next pause',
            'now: wakes the thread, fixed the turn it lands',
        ]);
    });
});

// FRM-722 exit 4
describe('a hot 👎🏼 joined', () => {
    const joinHot = async (isIdle: boolean, level = 'hot') => {
        const w = world();
        w.now.isIdle = isIdle;
        w.f6();
        w.button('chat-mini-bad');
        w.button(`chat-mini-level-${level}`);
        w.type('it broke again');
        w.press(ENTER);
        await settle();
        return w;
    };

    test('wakes an idle thread once: it goes as a send, its line naming hot, no row left to join', async () => {
        const w = await joinHot(true);
        expect([w.said.sent.length, w.said.lines.length, w.rows()]).toEqual([
            1,
            1,
            '',
        ]);
        expect(w.said.lines[0]).toContain('), hot: it broke again');
    });

    test('on a busy thread joins its running turn from the row, no send', async () => {
        const w = await joinHot(false);
        expect([w.said.sent, JSON.parse(w.rows().trim()).level]).toEqual([
            [],
            'hot',
        ]);
    });

    test('a siesta 👎🏼 on an idle thread joins as a grade does', async () => {
        const w = await joinHot(true, 'siesta');
        expect([w.said.sent, JSON.parse(w.rows().trim()).level]).toEqual([
            [],
            'siesta',
        ]);
    });
});
