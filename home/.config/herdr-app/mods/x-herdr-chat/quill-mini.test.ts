import { beforeEach, describe, expect, test, vi } from 'vitest';

const { at, make } = await vi.hoisted(() => import('./quill-mini-fakes.ts'));

vi.mock('herdr', () => ({
    // reduce motion is off: macOS has no key for it
    exec: vi.fn(async () => ({ code: 1, stdout: '' })),
    settings: () => ({ zoom: at.zoom }),
    shared: () => null,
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
const { JOIN_TAKE_MS } = await import('./joins.js');
const herdr = await import('herdr');
const { CMD_ENTER, ENTER, pressable, selected, settle, world } = await import(
    './quill-mini-world.ts'
);

beforeEach(() => {
    at.box.focused = 0;
    at.box.text = '';
    at.keys.length = 0;
    at.timers.length = 0;
});

describe('the box comes and goes (FRM-585 C2)', () => {
    /** reduce motion read as off: still until then */
    const moving = async () => {
        const w = world();
        w.run();
        await settle();
        return w;
    };

    test('it fades in from a little below its place', async () => {
        const w = await moving();
        w.f6({ ...selected('some words'), at: { x: 40, y: 100 } });
        const first = w.root();
        expect([first?.opacity, first?.top]).toEqual([0, 118]);
        w.run();
        expect([w.root()?.opacity, w.root()?.top]).toEqual([1, 112]);
    });

    test('a second F6 sooner than a held key’s first repeat shuts it, leaving no box', async () => {
        const w = await moving();
        w.f6();
        w.run();
        w.f6(selected('some words'), 80);
        expect([w.mini.isOpen(), w.root(), at.timers]).toEqual([
            false,
            null,
            [],
        ]);
    });

    test('a held F6 whose first repeat comes early keeps it open', async () => {
        const w = await moving();
        w.f6();
        for (const later of [30, 15, 15]) w.f6(selected('some words'), later);
        expect(w.mini.isOpen()).toBe(true);
    });

    test('standing, a new place lands at once: only its lift moves', async () => {
        const w = await moving();
        w.f6();
        expect(w.root()?.moved).toEqual(['opacity', 'top']);
        w.run();
        w.run();
        expect(w.root()?.moved).toEqual(['opacity']);
    });

    test('a held F6 keeps it open', async () => {
        const w = await moving();
        w.f6();
        // a slower key repeat setting: once a stream, a gap past a hand's still counts
        for (const later of [150, 15, 15, 15, 60, 60, 60])
            w.f6(selected('some words'), later);
        w.run();
        expect(w.mini.isOpen()).toBe(true);
    });

    // dima, 26 Nov 16:10: «make it work even if i press f6 very very fast»
    test.each([100, 150, 180])(
        'his own presses %i ms apart toggle it every time',
        async (ms) => {
            const w = await moving();
            const states: boolean[] = [];
            for (let i = 0; i < 4; i++) {
                w.f6(selected('some words'), i === 0 ? 1000 : ms);
                w.run();
                states.push(w.mini.isOpen());
            }
            expect(states).toEqual([true, false, true, false]);
        },
    );

    test('shut once shown, it fades out where it stood, nothing on it pressable, then is gone', async () => {
        const w = await moving();
        w.f6();
        // its frame, then its way in
        w.run();
        w.run();
        // words typed: its buttons were live as it stood
        w.type('why here?');
        w.f6();
        expect(w.mini.isOpen()).toBe(false);
        expect(w.root()?.opacity).toBe(0);
        expect(pressable(w.root())).toEqual([]);
        w.run();
        expect(w.root()).toBeNull();
    });

    test('with reduce motion on in macOS, it neither fades nor slides', async () => {
        vi.mocked(herdr.exec).mockResolvedValueOnce({
            code: 0,
            stdout: '1\n',
        } as never);
        const w = await moving();
        w.f6();
        expect([w.root()?.opacity, w.root()?.moved]).toEqual([1, undefined]);
    });
});

describe('F6 (FRM-585 A4)', () => {
    test('with words selected, the box opens on them with the cursor in it', () => {
        const w = world();
        w.f6();
        expect(w.mini.isOpen()).toBe(true);
        expect(w.words()).toEqual(
            expect.arrayContaining(['"some words"', 'clio', 'the box']),
        );
        w.run();
        expect(at.box.focused).toBe(1);
    });

    test('with none, nothing', () => {
        const w = world();
        w.f6(null);
        expect([w.mini.isOpen(), w.root(), w.note()]).toEqual([
            false,
            null,
            null,
        ]);
        // one he shut never comes back (dima, 26 Nov 15:00, FRM-585:W68)
        w.f6();
        w.f6();
        w.f6(null);
        expect(w.mini.isOpen()).toBe(false);
    });

    test('with the box open it shuts, the keyboard to the quill, the draft kept and back at the next', () => {
        const w = world();
        w.f6();
        w.type('mine');
        w.f6(selected('other words', 'r2'));
        expect([w.mini.isOpen(), w.said.quill, w.note()?.text]).toEqual([
            false,
            1,
            'mine',
        ]);
        w.f6();
        expect(at.box.text).toBe('mine');
    });

    test('shut before the cursor came, it takes no keyboard', () => {
        const w = world();
        w.f6();
        w.f6();
        w.run();
        expect(at.box.focused).toBe(0);
    });

    test('an emptied draft leaves no record', () => {
        const w = world();
        w.f6();
        w.type('mine');
        w.type('');
        w.f6();
        expect(w.note()).toBeNull();
    });

    test('a thread not yet read opens none', () => {
        const w = world();
        w.now.thread = null;
        w.f6();
        expect(w.mini.isOpen()).toBe(false);
    });
});

test('a switch of thread shuts it and keeps the draft under its own thread, the keyboard left alone', () => {
    const w = world();
    w.f6();
    w.type('mine');
    w.now.thread = '/t/b.jsonl';
    w.mini.reset();
    expect([w.mini.isOpen(), w.said.quill]).toEqual([false, 0]);
    expect([w.note()?.text, w.note('/t/b.jsonl')]).toEqual(['mine', null]);
});

test('a press outside shuts it, one on it stays on it', () => {
    const w = world();
    w.f6();
    w.type('mine');
    const stopped = vi.fn();
    w.root()?.handlers.get('on_mouse_down_left')?.(
        {} as never,
        { stop_propagation: stopped } as never,
    );
    expect([stopped.mock.calls.length, w.mini.isOpen()]).toEqual([1, true]);
    w.act('on_mouse_down_out');
    expect([w.mini.isOpen(), w.note()?.text]).toEqual([false, 'mine']);
});

// dima, 26 Nov 15:51, FRM-585:W74: a click inside left the field unfocused, a second gave it none
test('a click inside gives its field the keyboard back, and leaves one that has it alone', () => {
    const w = world();
    w.f6();
    w.run();
    const press = (name: string) =>
        w.root()?.handlers.get(name)?.(
            {} as never,
            { stop_propagation: () => {} } as never,
        );
    at.box.on.get('blur')?.(
        {},
        { notify: () => {}, timer: { after: () => ({}) } },
    );
    const before = at.box.focused;
    press('on_mouse_down_left');
    press('on_mouse_up_left');
    expect(at.box.focused).toBe(before + 2);
    at.box.on.get('focus')?.({}, { notify: () => {} });
    press('on_mouse_down_left');
    expect(at.box.focused).toBe(before + 2);
});

describe('its keys (A5)', () => {
    test('each is bound on the box itself, before the box’s own; Shift+Enter is the box’s', () => {
        world();
        const keysIn = (context: string) =>
            at.keys
                .filter((k) => k.context === context)
                .map((k) => k.keystroke)
                .sort();
        expect(keysIn('XChatQuillMini > Input')).toEqual([
            'cmd-enter',
            'enter',
            'escape',
            'shift-tab',
            'tab',
        ]);
        // the row's parts (FRM-630): Enter and space press the one Tab is on; left and right move a 👎🏼's level (FRM-722)
        expect(keysIn('XChatQuillMiniPart')).toEqual([
            'cmd-enter',
            'enter',
            'escape',
            'left',
            'right',
            'shift-tab',
            'space',
            'tab',
        ]);
        expect(new Set(at.keys.map((k) => k.context)).size).toBe(2);
    });

    test('Esc asks the chat what is on top; Shift-Tab from the text walks the loop from its stop', () => {
        const w = world();
        w.f6();
        w.act('x_herdr_chat_mini_escape');
        w.act('x_herdr_chat_mini_back');
        expect([w.said.escapes, w.said.tabs]).toEqual([
            1,
            [['quill-mini', true]],
        ]);
    });

    test('its cursor is the Tab loop’s while it has it', () => {
        const w = world();
        w.f6();
        at.box.on.get('focus')?.({}, w.cx);
        expect(w.said.tab).toEqual(['held quill-mini']);
        at.box.on.get('blur')?.({}, w.cx);
        expect(w.said.tab).toEqual(['held quill-mini', 'left quill-mini']);
        w.run();
        expect(w.said.tab.at(-1)).toBe('after');
    });

    test('Enter held as the cursor left acts at its next press', async () => {
        const w = world();
        w.f6();
        w.type('mine');
        w.act(ENTER);
        at.box.on.get('blur')?.({}, w.cx);
        w.act(ENTER);
        await settle();
        expect(w.note()?.state).toBe('draft');
    });

    test('⌘ let go elsewhere is no send’s as the box shuts', () => {
        const w = world();
        w.f6();
        w.act(CMD_ENTER);
        at.box.on.get('blur')?.({}, w.cx);
        w.mini.close(w.cx as never);
        expect(w.said.isSending).toBe(false);
    });

    test('Enter joins, again takes it back', async () => {
        const w = world();
        w.now.isIdle = true;
        w.f6();
        w.type('mine');
        w.press(ENTER);
        await settle();
        expect(w.note()?.state).toBe('waiting');
        expect(w.rows()).toContain('2 back): mine');
        // as orbit's tick: 🍕 while it waits
        expect(w.words()).toContain('🍕');
        expect(w.words()).not.toContain('waiting');
        w.press(ENTER);
        await settle();
        expect([w.note()?.state, w.rows().trim()]).toEqual(['draft', '']);
        expect(w.words()).toContain('🛎️');
    });

    // FRM-758:W23: the bell tells the thread's turn, and the press goes the same way whatever it told
    test.each([
        ['idle', 'starts', true, '🛎️', '💨'],
        ['mid-turn', 'ends', false, '💨', '🛎️'],
    ] as const)(
        'its thread %s as drawn, a turn that %s before the press: joined once',
        async (_was, _then, isIdle, drawn, after) => {
            const w = world();
            w.now.isIdle = isIdle;
            w.f6();
            w.type('mine');
            expect(w.words()).toContain(drawn);
            expect(w.words()).not.toContain(after);
            w.now.isIdle = !isIdle;
            w.press(ENTER);
            await settle();
            expect(w.words()).toContain('🍕');
            expect(w.rows().trim().split('\n')).toHaveLength(1);
            w.press(ENTER);
            await settle();
            expect(w.words()).toContain(after);
        },
    );

    test('its button wears the quill’s strip while the thread is in a turn, waiting or not', async () => {
        const w = world();
        w.run();
        await settle();
        w.f6();
        w.type('mine');
        const draft = w.words();
        w.press(ENTER);
        await settle();
        const waiting = w.words();
        w.now.isIdle = true;
        expect(
            [draft, waiting, w.words()].map((words) =>
                words.includes('a breathing strip'),
            ),
        ).toEqual([true, true, false]);
    });

    test('a held Enter acts once', async () => {
        const w = world();
        w.f6();
        w.type('mine');
        w.act(ENTER);
        w.act(ENTER);
        await settle();
        expect(w.note()?.state).toBe('waiting');
    });

    test('an empty note neither joins nor goes', async () => {
        const w = world();
        w.f6();
        w.type('  ');
        w.press(ENTER);
        w.act(CMD_ENTER);
        await settle();
        expect([w.note()?.state, w.said.sent, w.rows()]).toEqual([
            'draft',
            [],
            '',
        ]);
        expect(w.byId('chat-mini-join')?.handlers.has('on_click')).toBe(false);
    });

    test('with joins off Enter says so and sends nothing', async () => {
        const w = world();
        w.now.joins = null;
        w.f6();
        w.type('mine');
        w.press(ENTER);
        await settle();
        // ⌘ and ⏎ draw as caps between the words
        expect(w.words()).toContain('joins are off for this thread:');
        expect(w.words()).toContain('sends it now');
        expect([w.said.sent, w.rows()]).toEqual([[], '']);
    });

    test('⌘Enter sends it and the box goes', async () => {
        const w = world();
        w.f6();
        w.type('mine');
        w.act(CMD_ENTER);
        await settle();
        expect([w.said.sent.length, w.note()?.state]).toEqual([1, 'sent']);
        expect([w.mini.isOpen(), w.said.quill]).toEqual([false, 1]);
    });

    test('a send that did not go says why, his words still his', async () => {
        const w = world();
        w.said.sentAnswer = 'Not sent: herdr refused it';
        w.f6();
        w.type('mine');
        w.act(CMD_ENTER);
        // a held key's repeat, the send under way
        w.act(CMD_ENTER);
        expect(w.said.sent).toHaveLength(1);
        await settle();
        expect([w.mini.isOpen(), w.note()?.state, w.note()?.text]).toEqual([
            true,
            'draft',
            'mine',
        ]);
        expect(w.words()).toContain('Not sent: herdr refused it');
        // and his next key lets the line go
        w.type('mine too');
        expect(w.words()).not.toContain('Not sent: herdr refused it');
    });

    test('the buttons are the keys', async () => {
        const w = world();
        w.f6();
        w.type('mine');
        // no tooltip on either (dima, 26 Nov 17:37)
        expect(w.byId('chat-mini-join')?.tooltip).toBeNull();
        expect(w.byId('chat-mini-send')?.tooltip).toBeNull();
        w.button('chat-mini-join');
        await settle();
        expect(w.note()?.state).toBe('waiting');
        w.button('chat-mini-send');
        await settle();
        expect(w.note()?.state).toBe('sent');
    });
});

describe('a waiting note typed on (A2)', () => {
    test('its row carries the words once his keys rest, the last of them alone', async () => {
        const w = world();
        w.f6();
        w.type('mine');
        w.press(ENTER);
        await settle();
        at.timers.length = 0;
        w.type('mine t');
        w.type('mine too');
        expect(at.timers.map((t) => t.ms)).toEqual([400, 400]);
        w.run();
        await settle();
        expect(w.rows()).toContain('): mine too');
        expect(w.writes.some((text) => text.includes('): mine t"'))).toBe(
            false,
        );
        expect(w.note()?.text).toBe('mine too');
    });

    test('a turn that took it locks the box, its word still waiting', async () => {
        const w = world();
        w.f6();
        w.type('mine');
        w.press(ENTER);
        await settle();
        w.now.joins = { joined: [], taken: [w.note()?.joinId ?? ''] };
        await w.notes.settle('/t/a.jsonl');
        expect(w.words()).toEqual(expect.arrayContaining(['mine', '😋']));
        expect(w.words()).not.toContain('the box');
        w.press(ENTER);
        w.act(CMD_ENTER);
        await settle();
        expect([w.note()?.state, w.said.sent]).toEqual(['taken', []]);
    });
});

describe('words typed and not yet told (wisphunter, 25 Nov)', () => {
    const waiting = async () => {
        const w = world();
        w.f6();
        w.type('mine');
        w.press(ENTER);
        await settle();
        w.type('mine too');
        return w;
    };

    test.each([
        ['F6', (w: ReturnType<typeof world>) => w.f6()],
        ['a thread switch', (w: ReturnType<typeof world>) => w.mini.reset()],
    ])('%s shuts the box and the row has them', async (_how, shut) => {
        const w = await waiting();
        shut(w);
        await settle();
        expect(w.mini.isOpen()).toBe(false);
        expect(w.rows()).toContain('): mine too');
        expect(w.note()?.text).toBe('mine too');
    });

    test('⌘Enter sends them', async () => {
        const w = await waiting();
        w.act(CMD_ENTER);
        await settle();
        expect(w.said.lines).toEqual([expect.stringMatching(/: mine too$/)]);
    });

    test('Enter takes them back with the note', async () => {
        const w = await waiting();
        w.press(ENTER);
        await settle();
        expect(w.note()).toMatchObject({ state: 'draft', text: 'mine too' });
        expect(w.words()).not.toContain('not in its row yet');
    });

    test.each([
        ['before its row was written', false, 'mine'],
        ['while it was', true, 'mine'],
    ])(
        'an edit undone %s leaves the row as it was',
        async (_how, isWritten, text) => {
            const w = await waiting();
            if (isWritten) w.run();
            w.type('mine');
            w.run();
            await settle();
            expect([w.note()?.text, w.rows().includes('mine too')]).toEqual([
                text,
                false,
            ]);
        },
    );
});

describe('a send under way', () => {
    const slow = async () => {
        const w = world();
        let answer = () => {};
        w.now.sending = new Promise((done) => {
            answer = done;
        });
        w.f6();
        w.type('mine');
        w.act(CMD_ENTER);
        await settle();
        return { answer, w };
    };

    test('keeps the keyboard in the box and goes once', async () => {
        const { answer, w } = await slow();
        expect(w.words()).toContain('the box');
        w.button('chat-mini-send');
        await settle();
        expect([w.mini.isOpen(), w.said.sent.length]).toEqual([true, 1]);
        answer();
        await settle();
        expect(w.mini.isOpen()).toBe(false);
    });

    test.each([
        ['still down', null, true],
        ['let go', { modifiers: { platform: false } }, false],
    ])(
        '⌘ %s as it goes: the quill is told',
        async (_how, change, isSending) => {
            const { answer, w } = await slow();
            if (change)
                w.root()?.handlers.get('on_modifiers_changed')?.(
                    change as never,
                );
            answer();
            await settle();
            expect(w.said.isSending).toBe(isSending);
        },
    );

    test('takes no word that would go nowhere; refused, it says why and is his again', async () => {
        const { answer, w } = await slow();
        w.said.sentAnswer = 'Not sent: refused';
        w.type('mine and more');
        expect(at.box.text).toBe('mine');
        answer();
        await settle();
        expect(w.note()).toMatchObject({ state: 'draft', text: 'mine' });
        expect(w.words()).toContain('Not sent: refused');
        w.type('mine and more');
        expect(w.note()?.text).toBe('mine and more');
    });

    test('one that broke says so and can go again', async () => {
        const w = world();
        w.now.broken = new Error('no sleep');
        w.f6();
        w.type('mine');
        w.act(CMD_ENTER);
        await settle();
        expect(w.words()).toContain('Error: no sleep');
        w.now.broken = null;
        w.button('chat-mini-send');
        await settle();
        expect(w.said.sent).toHaveLength(2);
    });

    test('another note’s answer leaves this one’s box alone', async () => {
        const { answer, w } = await slow();
        const second = new Promise<void>(() => {});
        w.f6();
        w.now.sending = second;
        w.f6(selected('other words', 'r2'));
        w.type('theirs');
        w.button('chat-mini-send');
        await settle();
        answer();
        await settle();
        expect([w.mini.isOpen(), w.words().includes('the box')]).toEqual([
            true,
            true,
        ]);
    });

    test.each([
        ['shut', '/t/a.jsonl', ['Not sent: refused']],
        ['shut, another thread on screen', '/t/b.jsonl', []],
    ])('refused with the box %s', async (_how, thread, chat) => {
        const { answer, w } = await slow();
        w.said.sentAnswer = 'Not sent: refused';
        w.mini.close(w.cx as never);
        w.now.thread = thread;
        answer();
        await settle();
        expect(w.said.chat).toEqual(chat);
    });

    test('taken by a turn as it went: the box keeps the keyboard', async () => {
        const w = world();
        w.f6();
        w.type('mine');
        w.press(ENTER);
        await settle();
        at.box.on.get('focus')?.({}, w.cx);
        w.now.joins = { joined: [], taken: [w.note()?.joinId ?? ''] };
        w.act(CMD_ENTER);
        await w.notes.settle('/t/a.jsonl');
        w.mini.noteChanged(w.cx as never);
        await settle();
        expect([w.note()?.state, w.said.quill]).toEqual(['taken', 0]);
        expect(w.words()).toEqual(
            expect.arrayContaining(['the box', 'it joined the turn first']),
        );
    });
});

test('words typed and shut while a write of them waits are there as it opens again', async () => {
    const w = world();
    w.f6();
    w.type('mine');
    w.press(ENTER);
    await settle();
    w.now.isHeld = true;
    w.type('mine too');
    w.f6();
    w.f6();
    expect(at.box.text).toBe('mine too');
});

test('a waiting note pressed to go twice goes once, its refusal on screen', async () => {
    const w = world();
    w.f6();
    w.type('mine');
    w.press(ENTER);
    await settle();
    w.said.sentAnswer = 'Not sent: refused';
    w.act(CMD_ENTER);
    w.button('chat-mini-send');
    await settle();
    expect([w.said.sent.length, w.mini.isOpen()]).toEqual([1, true]);
    expect(w.words()).toContain('Not sent: refused');
});

test('a row an older page joined opens the note its words had', () => {
    const w = world();
    w.f6();
    w.type('mine');
    w.f6();
    w.now.rowOf = () => 'page-row';
    w.f6(selected('some words', 'page-row'));
    expect(w.notes.of('/t/a.jsonl')).toHaveLength(1);
});

test('its height is read in the px its place is in', () => {
    const w = world();
    at.zoom = 2;
    w.f6({ ...selected('some words'), at: { x: 40, y: 400 } });
    w.run();
    const drawnAt = () => {
        w.root()?.handlers.get('on_size_change')?.(
            { height: 240 } as never,
            w.cx as never,
        );
        return w.top();
    };
    // 120 px of its own fit under the words, 240 would not
    expect(drawnAt()).toBe(412);
    at.zoom = 1;
});

describe('a press on a note’s row (FRM-585 B2)', () => {
    const made = async (isJoined: boolean) => {
        const w = world();
        w.f6();
        w.type('mine');
        w.press(ENTER);
        await settle();
        const id = w.note()?.id ?? '';
        if (isJoined)
            w.now.joins = { joined: [w.note()?.joinId ?? ''], taken: [] };
        await w.notes.settle('/t/a.jsonl');
        w.f6();
        at.timers.length = 0;
        at.box.focused = 0;
        w.mini.openNote(id, { x: 10, y: 20 }, w.cx as never);
        w.run();
        return w;
    };

    test('opens it to edit while it waits', async () => {
        const w = await made(false);
        expect(at.box.text).toBe('mine');
        expect(w.words()).toEqual(expect.arrayContaining(['the box', '🍕']));
        expect([at.box.focused, w.top()]).toEqual([1, 32]);
    });

    test('opens it to read once the thread has it, the keyboard where it was', async () => {
        const w = await made(true);
        expect(w.words()).toEqual(expect.arrayContaining(['mine', '😋']));
        expect(w.words()).not.toContain('the box');
        expect(at.box.focused).toBe(0);
    });

    test('a waiting one emptied and shut at once leaves no record, and the list is asked to draw it so', async () => {
        const w = await made(false);
        w.type('');
        const drawn = w.drawn();
        w.f6();
        await settle();
        expect(w.notes.of('/t/a.jsonl')).toEqual([]);
        expect(w.rows().trim()).toBe('');
        expect(w.drawn()).toBeGreaterThan(drawn + 1);
    });

    test('one whose send is refused with the box shut asks for a draw', async () => {
        const w = world();
        let answer = () => {};
        w.now.sending = new Promise((done) => {
            answer = done;
        });
        w.said.sentAnswer = 'Not sent: refused';
        w.f6();
        w.type('mine');
        w.act(CMD_ENTER);
        await settle();
        w.f6();
        await settle();
        const drawn = w.drawn();
        answer();
        await settle();
        expect(w.note()?.state).toBe('draft');
        expect(w.drawn()).toBeGreaterThan(drawn);
    });

    test('that went meanwhile opens nothing', () => {
        const w = world();
        w.mini.openNote('gone', null, w.cx as never);
        expect(w.mini.isOpen()).toBe(false);
    });
});

test('a held F6 opens it once', () => {
    const w = world();
    w.f6();
    for (const later of [150, 15, 15, 15, 15])
        w.f6(selected('some words'), later);
    expect(w.mini.isOpen()).toBe(true);
    w.f6(selected('some words'), 250);
    expect(w.mini.isOpen()).toBe(false);
});

test('a press on it follows no link under it', () => {
    const w = world();
    w.f6();
    const stopped = vi.fn();
    for (const button of ['left', 'right'])
        w.root()?.handlers.get(`on_mouse_up_${button}`)?.(
            {} as never,
            { stop_propagation: stopped } as never,
        );
    expect(stopped).toHaveBeenCalledTimes(2);
});

describe('a note that moved by itself (A2)', () => {
    const waiting = async () => {
        const w = world();
        w.f6();
        w.type('mine');
        w.press(ENTER);
        await settle();
        return w;
    };

    test('one no turn took is looked at again a minute after it joined, never for a take back', async () => {
        const w = await waiting();
        const minute = () => at.timers.filter((t) => t.ms > JOIN_TAKE_MS);
        expect(minute()).toHaveLength(1);
        minute()[0]?.run();
        expect(w.said.settles).toBe(1);
        w.press(ENTER);
        await settle();
        expect(minute()).toHaveLength(1);
    });

    /** a turn took it under his cursor */
    const taken = async (typed: string) => {
        const w = await waiting();
        at.box.on.get('focus')?.({}, w.cx);
        if (typed !== 'mine') w.type(typed);
        at.box.range = { end: typed.length - 1, start: typed.length - 2 };
        w.now.joins = { joined: [], taken: [w.note()?.joinId ?? ''] };
        await w.notes.settle('/t/a.jsonl');
        w.mini.noteChanged(w.cx as never);
        return w;
    };
    const texts = (w: Awaited<ReturnType<typeof waiting>>) =>
        w.notes.of('/t/a.jsonl').map((n) => [n.state, n.text]);

    test('taken under his cursor, the box keeps the keyboard and the next word is a new note', async () => {
        const w = await taken('mine');
        expect([w.said.quill, w.words().includes('the box')]).toEqual([
            0,
            true,
        ]);
        w.press(ENTER);
        w.act(CMD_ENTER);
        await settle();
        expect(texts(w)).toEqual([['taken', 'mine']]);
        w.type('mine ');
        w.mini.noteChanged(w.cx as never);
        expect(at.box.text).toBe('mine ');
        w.type('mine t');
        expect(at.box.text).toBe('t');
        w.type('too');
        expect(texts(w)).toEqual([
            ['taken', 'mine'],
            ['draft', 'too'],
        ]);
        expect(w.words()).toContain('it joined first, this is a new note');
        w.press(ENTER);
        await settle();
        expect(w.words()).toContain('🍕');
        expect(texts(w).at(-1)).toEqual(['waiting', 'too']);
    });

    test('its words alone cut, they are back', async () => {
        const w = await taken('mine');
        w.type('min');
        expect([at.box.text, texts(w)]).toEqual(['mine', [['taken', 'mine']]]);
    });

    test('words its row never got are a new note in the box, the cursor where it was in them', async () => {
        const w = await taken('mine too');
        expect([at.box.text, at.box.range]).toEqual([
            'too',
            { end: 2, start: 1 },
        ]);
        expect(texts(w)).toEqual([
            ['taken', 'mine'],
            ['draft', 'too'],
        ]);
        expect(w.said.quill).toBe(0);
        w.type('too far');
        w.f6();
        w.f6();
        expect(at.box.text).toBe('too far');
    });

    test('another note in the box stays there', async () => {
        const w = await waiting();
        w.type('mine too');
        const id = w.note()?.id ?? '';
        w.now.isHeld = true;
        w.f6();
        w.f6(selected('other words', 'r2'));
        w.type('other');
        w.now.joins = { joined: [], taken: [w.note()?.joinId ?? ''] };
        await w.notes.settle('/t/a.jsonl');
        w.mini.noteChanged(w.cx as never);
        expect(at.box.text).toBe('other');
        expect(w.notes.of('/t/a.jsonl').find((n) => n.id === id)?.text).toBe(
            'mine',
        );
    });

    test('its row would not take his words: said while so, never over «joined»', async () => {
        const w = await waiting();
        w.now.isHeld = true;
        w.type('mine too');
        w.run();
        await settle();
        expect(w.words()).toContain('not in its row yet');
        w.now.isHeld = false;
        await w.notes.settle('/t/a.jsonl');
        expect(w.words()).toContain('🍕');
        w.now.joins = { joined: [w.note()?.joinId ?? ''], taken: [] };
        await w.notes.settle('/t/a.jsonl');
        expect(w.words()).toContain('😋');
    });

    test('why a press did nothing goes as the note moves on', async () => {
        const w = await waiting();
        w.now.isHeld = true;
        w.press(ENTER);
        await settle();
        expect(w.words()).toContain('its file was held, try again');
        w.now.joins = { joined: [w.note()?.joinId ?? ''], taken: [] };
        await w.notes.settle('/t/a.jsonl');
        expect(w.words()).toContain('😋');
    });

    test('a join refused with the box shut says so in the chat', async () => {
        const w = world();
        w.f6();
        w.type('mine');
        w.now.isHeld = true;
        w.press(ENTER);
        w.f6();
        await settle();
        expect(w.said.chat).toEqual([expect.stringMatching(/^not joined/)]);
    });

    test('with the cursor elsewhere, or the box shut, no keyboard moves', async () => {
        const w = await waiting();
        at.box.on.get('focus')?.({}, w.cx);
        at.box.on.get('blur')?.({}, w.cx);
        w.now.joins = { joined: [w.note()?.joinId ?? ''], taken: [] };
        await w.notes.settle('/t/a.jsonl');
        w.mini.noteChanged(w.cx as never);
        expect(w.words()).toContain('😋');
        w.mini.reset();
        w.mini.noteChanged(w.cx as never);
        expect(w.said.quill).toBe(0);
    });
});

// FRM-755 exit 6: «any herdr chat box»; the press itself is the band's (afk-typed.test.ts)
describe('his typing in the note box may end 💨, as the quill’s does', () => {
    const held = (w: ReturnType<typeof world>, key: string | null) => {
        const all = (el: unknown): { handlers: Map<string, unknown> }[] => {
            const own = (el as { raw?: { handlers: never; kids: unknown[] } })
                ?.raw;
            return own ? [own, ...own.kids.flatMap(all)] : [];
        };
        const hear = all(w.mini.view({} as never))
            .find((e) => e.handlers.has('on_modifiers_changed'))
            ?.handlers.get('on_modifiers_changed') as (e: unknown) => void;
        const off = { alt: false, control: false, platform: false };
        hear({ modifiers: key ? { ...off, [key]: true } : off });
    };
    test('each letter is told', () => {
        const w = world();
        w.f6();
        w.type('h');
        w.type('hi');
        expect(w.said.afk).toBe(2);
    });
    test('a paste under ⌘ is told, into words already there too', () => {
        const w = world();
        w.f6();
        w.type('hello world');
        w.said.afk = 0;
        held(w, 'platform');
        w.now.clipboard = 'wow ';
        w.type('hello wow world');
        expect(w.said.afk).toBe(1);
    });
    test.each(['platform', 'control', 'alt'])(
        'text a %s chord adds, and a deletion, are not',
        (key) => {
            const w = world();
            w.f6();
            w.type('ab');
            w.said.afk = 0;
            w.type('a');
            held(w, key);
            w.type('az');
            expect(w.said.afk).toBe(0);
        },
    );
    test('a ⌘ let go in another app does not hold back his next letter', () => {
        const w = world();
        w.f6();
        held(w, 'platform');
        at.box.on.get('focus')?.({}, w.cx);
        w.type('h');
        expect(w.said.afk).toBe(1);
    });
    test('a kept draft shown again is not', () => {
        const w = world();
        w.f6();
        w.type('why?');
        w.f6();
        w.said.afk = 0;
        w.f6();
        expect([at.box.text, w.said.afk]).toEqual(['why?', 0]);
    });
});
