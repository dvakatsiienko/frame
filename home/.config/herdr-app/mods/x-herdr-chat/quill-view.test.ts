import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import '../_shared/emoji-fixture.ts';

// the bell as the real quill draws it, its presses run by the real hold (FRM-758 B)
type Run = (...args: unknown[]) => unknown;
const { at, element } = await vi.hoisted(async () => {
    const { element } = await import('../_shared/herdr-fakes.ts');
    return {
        at: {
            box: {} as Record<string, Run>,
            hint: [] as unknown[],
            strip: null as unknown,
            text: 'hello',
            /** what our own code wrote into the box */
            written: [] as string[],
        },
        element,
    };
});
vi.mock('herdr', () => ({
    appHome: () => '/nowhere',
    exec: async () => ({ code: 0, stderr: '', stdout: '' }),
    home: () => '/nowhere',
    readTextFile: async () => null,
    writeTextFile: async () => null,
}));
vi.mock('gpui-kit', () => ({ div: element, image: element, svg: element }));
vi.mock('gpui-base', () => ({
    Button: { new: (id: string) => (element() as { id: Run }).id(id) },
    HoverCard: { new: element },
    Textarea: { new: element },
    TextareaState: {
        new: () => ({
            focus: () => {},
            on: (event: string, run: Run) => {
                at.box[event] = run;
            },
            selected_range: () => ({ end: 0, start: 0 }),
            set_auto_grow: () => {},
            set_selected_range: () => {},
            set_value: (text: string) => {
                at.written.push(text);
                at.text = text;
            },
            value: () => at.text,
        }),
    },
    h_flex: element,
    v_flex: element,
}));
vi.mock('./hint.js', () => ({
    hinted: (_t: unknown, _id: string, trigger: unknown, parts: unknown[]) => {
        at.hint = parts;
        return trigger;
    },
}));
vi.mock('./parts.js', () => ({
    cornerStrip: (...args: unknown[]) => {
        at.strip = args[4];
        return (element() as { id: Run }).id('strip');
    },
    keyCaps: element,
}));
vi.stubGlobal('localStorage', {
    getItem: () => null,
    removeItem: () => {},
    setItem: () => {},
});
const { byId } = await import('../_shared/herdr-fakes.ts');
const { HOLD_DELAY_MS, HOLD_PUSH_MS, createHold } = await import(
    './pitcher.js'
);
const { QUILL_ENTER, createQuill } = await import('./quill-view.js');

const END = HOLD_DELAY_MS + HOLD_PUSH_MS;
const cx = {
    bind_keys: () => {},
    notify: () => {},
    spawn: (run: Run) => void run(cx),
    timer: {
        after: () => {},
        every: (ms: number, run: Run) => {
            const id = setInterval(() => run(cx), ms);
            return { cancel: () => clearInterval(id) };
        },
    },
};
const noop: unknown = new Proxy(() => undefined, { get: () => () => null });

beforeEach(() => {
    at.text = 'hello';
    at.strip = null;
    vi.stubGlobal('window', { is_window_active: () => true });
    vi.useFakeTimers({ now: 0 });
});
afterEach(() => {
    vi.useRealTimers();
});

function bell({
    isReduced = false,
    isPushing = false,
    isTurn = false,
    mark = null as null | 'pending' | 'joined',
    shownFile = () => null as string | null,
} = {}) {
    const acts: string[] = [];
    const hold = createHold();
    const sendPath = {
        click: () => acts.push('pitch'),
        hold,
        isPushing: () => isPushing,
        magic: { markOf: () => (mark ? { state: mark } : null) },
        press: (_box: unknown, cx: never, by?: 'pointer' | 'enter') =>
            hold.press(
                {
                    join: () => acts.push('pitch'),
                    push: () => acts.push('push'),
                },
                cx,
                by,
            ),
        push: () => acts.push('push'),
        waitingPaths: () => [],
    };
    const quill = createQuill({
        column: () => 800,
        flash: noop,
        isReduced: () => isReduced,
        isTurnRunning: () => isTurn,
        leave: noop,
        messages: () => [],
        pickersView: element,
        pressEscape: noop,
        say: noop,
        sendPath: () => sendPath,
        showPictures: noop,
        shownFile,
        tab: noop,
        threadName: () => 'clio',
    } as never);
    quill.start(cx as never);
    const draw = () => {
        const root = quill.view({
            foreground: '#000000',
            working: '#0000ff',
        } as never);
        return {
            card: () => (root as unknown as { drawn: never }).drawn,
            send: byId(root, 'chat-send'),
        };
    };
    /** the card that hears the quill's keys: the one node with a key-up handler */
    const keys = () => {
        const walk = (d: ReturnType<typeof byId>): typeof d | undefined =>
            d.has('on_key_up') ? d : d.children.map(walk).find(Boolean);
        const card = walk(draw().card());
        if (!card) throw new Error('no card hears a key');
        return card;
    };
    return {
        acts,
        draw,
        enter: () =>
            keys()
                .calls.find(
                    ([name, args]) =>
                        name === 'on_action' && args[0] === QUILL_ENTER,
                )?.[1]
                .at(-1) as Run,
        face: () => draw().send.children.at(-1)?.value('child'),
        fill: () =>
            draw().send.children.find((c) => c.value('bg') === '#0000ff'),
        keyUp: () => keys().handler('on_key_up')?.({ key: 'enter' }, cx),
        quill,
    };
}

describe('the bell in each state: its emoji and its tip', () => {
    const REST = [['⏎'], '· hold to send now', ['⌘', '⏎']];
    test.each([
        ['at rest', {}, '🛎️', ['join the turn', ...REST]],
        [
            'while a turn runs',
            { isTurn: true },
            '💨',
            ['your words join the running turn', ...REST],
        ],
        [
            'marked',
            { mark: 'pending' },
            '🍕',
            ['take it back', ['⏎'], '· hold to send now'],
        ],
        [
            'marked, a turn running',
            { isTurn: true, mark: 'pending' },
            '🍕',
            ['take it back', ['⏎'], '· hold to send now'],
        ],
        [
            'on its way',
            { isPushing: true, isTurn: true },
            '💥',
            ['your words are on their way'],
        ],
        ['taken', { mark: 'joined' }, '😋', ['join the turn', ...REST]],
        [
            'taken, the turn running',
            { isTurn: true, mark: 'joined' },
            '😋',
            ['join the turn', ...REST],
        ],
    ] as const)('%s', (_what, state, emoji, tip) => {
        const b = bell(state as never);
        expect([b.face(), at.hint]).toEqual([emoji, tip]);
    });

    test('the strip breathes while a turn runs, still with reduce motion on, none at rest', () => {
        bell({ isTurn: true }).face();
        expect(at.strip).toMatchObject({ breath: { period: 1800 } });
        bell({ isReduced: true, isTurn: true }).face();
        expect(at.strip).toMatchObject({ breath: null });
        at.strip = null;
        bell().face();
        expect(at.strip).toBeNull();
    });
});

describe('a press on the bell', () => {
    test('a tap pitches', () => {
        const b = bell();
        b.draw().send.handler('on_mouse_down')?.({}, cx);
        vi.advanceTimersByTime(40);
        b.draw().send.handler('on_mouse_up')?.({}, cx);
        expect(b.acts).toEqual(['pitch']);
    });
    test('a full hold pushes, its fill over the bell and the strip gone while it fills', () => {
        const b = bell({ isTurn: true });
        b.draw().send.handler('on_mouse_down')?.({}, cx);
        vi.advanceTimersByTime(HOLD_DELAY_MS + HOLD_PUSH_MS / 2);
        expect(b.fill()?.value('w')).toMatch(/^(49|5\d)%$/);
        at.strip = null;
        b.draw();
        expect(at.strip).toBeNull();
        vi.advanceTimersByTime(END);
        expect([b.acts, b.fill()]).toEqual([['push'], undefined]);
    });
    test('let go early, or the pointer gone, it does nothing', () => {
        const b = bell();
        for (const [name, args] of [
            ['on_mouse_up', [{}, cx]],
            ['on_hover', [false, cx]],
        ] as const) {
            b.draw().send.handler('on_mouse_down')?.({}, cx);
            vi.advanceTimersByTime(600);
            b.draw().send.handler(name)?.(...args);
        }
        vi.advanceTimersByTime(END);
        expect(b.acts).toEqual([]);
    });
});

describe('Enter in the quill runs the same hold', () => {
    test('a tap pitches on its key-up', () => {
        const b = bell();
        b.enter()({}, cx);
        vi.advanceTimersByTime(40);
        b.keyUp();
        expect(b.acts).toEqual(['pitch']);
    });
    test('held, its repeats one press, it pushes once', () => {
        const b = bell();
        b.enter()({}, cx);
        vi.advanceTimersByTime(150);
        b.enter()({}, cx);
        vi.advanceTimersByTime(END);
        b.enter()({}, cx);
        b.keyUp();
        expect(b.acts).toEqual(['push']);
    });
    test('⌘Enter pushes at once, a held one once', () => {
        const b = bell();
        at.box.submit?.({ secondary: true }, cx);
        at.box.submit?.({ secondary: true }, cx);
        expect([b.acts, vi.getTimerCount()]).toEqual([['push'], 0]);
    });
    test('the quill losing the keyboard cuts it', () => {
        const b = bell();
        b.enter()({}, cx);
        at.box.blur?.({}, cx);
        vi.advanceTimersByTime(END * 2);
        expect(b.acts).toEqual([]);
    });
    test('its key-up or a blur never ends a hold on the bell', () => {
        const b = bell();
        b.draw().send.handler('on_mouse_down')?.({}, cx);
        vi.advanceTimersByTime(300);
        b.keyUp();
        at.box.blur?.({}, cx);
        vi.advanceTimersByTime(END);
        expect(b.acts).toEqual(['push']);
    });
});

describe('his Claude moves to another conversation', () => {
    const MARK = {
        at: 0,
        id: 'j',
        said: 'hello',
        sid: 'a',
        state: 'pending' as const,
    };
    /** what each quill and its files hold after the move, his words «hello» and one file on /a */
    function moved(before: (quill: ReturnType<typeof bell>['quill']) => void) {
        let file = '/a';
        const { quill } = bell({ shownFile: () => file });
        quill.quills.apply('/a', { text: 'hello', type: 'typed' });
        quill.attachments.add('/a', ['/f.txt']);
        quill.showDraft();
        before(quill);
        at.written = [];
        quill.follow('/a', '/b');
        file = '/b';
        quill.showDraft();
        return ['/a', '/b'].map((f) => [
            quill.quills.get(f).text,
            quill.attachments.of(f).length,
        ]);
    }

    test('what he was writing goes along, and the box is never written', () => {
        expect(moved(() => {})).toEqual([
            ['', 0],
            ['hello', 1],
        ]);
        expect(at.written).toEqual([]);
    });

    test('files alone go along', () => {
        expect(
            moved((q) => q.quills.apply('/a', { text: '', type: 'typed' })),
        ).toEqual([
            ['', 0],
            ['', 1],
        ]);
    });

    test.each<[string, Parameters<typeof moved>[0], unknown]>([
        [
            'words marked to join stay with their mark',
            (q) =>
                q.quills.apply('/a', {
                    mark: { ...MARK, thread: '/a' },
                    type: 'marked',
                }),
            ['', 0],
        ],
        [
            'a quill with words of its own keeps them',
            (q) => q.quills.apply('/b', { text: 'mine', type: 'typed' }),
            ['mine', 0],
        ],
        [
            'a quill with a file of its own keeps it',
            (q) => void q.attachments.add('/b', ['/g.txt']),
            ['', 1],
        ],
    ])('%s', (_what, before, there) => {
        expect(moved(before)).toEqual([['hello', 1], there]);
    });
});
