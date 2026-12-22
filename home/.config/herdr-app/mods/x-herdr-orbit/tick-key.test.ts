import { beforeEach, describe, expect, test, vi } from 'vitest';

import { all } from '../_shared/herdr-fakes.ts';

// the whole deck drawn on stub elements, its ⌘⇧K sent the way herdr sends it: the wiring between the pure picks (FRM-620)
const { element, memoryStore } = await vi.hoisted(
    () => import('../_shared/herdr-fakes.ts'),
);
const herdr = vi.hoisted(() => ({
    command: null as null | ((name: string) => void),
    focused: null as string | null,
    shared: new Map<string, unknown>(),
    view: 'chat',
}));

vi.mock('herdr', () => ({
    agents: () =>
        herdr.focused ? [{ address: herdr.focused, focused: true }] : [],
    appHome: () => '/app',
    exec: async () => ({ code: 1, stderr: '', stdout: '' }),
    home: () => '/Users/me',
    keys: () => [],
    layout: () => ({
        root: {
            children: [
                {
                    active: herdr.view,
                    children: [
                        { content: { mod: 'x-herdr-chat' }, id: 'chat' },
                        { content: { tab: 'active' }, id: 'main' },
                    ],
                    id: 'views',
                    type: 'stack',
                },
                { content: { mod: 'x-herdr-orbit' }, id: 'orbit' },
            ],
            id: 'root',
            type: 'row',
        },
    }),
    nextCommand: () =>
        new Promise<string>((done) => {
            herdr.command = done;
        }),
    notify: vi.fn(),
    props: () => null,
    readTextFile: async () => null,
    run: vi.fn(),
    setShared: vi.fn(),
    settings: () => ({}),
    shared: (key: string) => herdr.shared.get(key) ?? null,
    theme: () => new Proxy({}, { get: () => '#101010' }),
    watchFolder: () => new Promise(() => {}),
    writeTextFile: vi.fn(),
}));
vi.mock('fs/promises', () => ({ readdir: async () => [], unlink: vi.fn() }));
vi.mock('gpui-kit', () => ({
    View: class {},
    div: element,
    image: element,
    svg: element,
}));
vi.mock('gpui-base', () => ({
    Button: { new: element },
    Input: { new: element },
    InputState: { new: () => ({ on: vi.fn(), value: () => '' }) },
    TextView: { markdown: element },
    h_flex: element,
    v_flex: element,
}));
vi.stubGlobal('localStorage', memoryStore());

const { CHAT_SHOWN, DECK_TOGGLED } = await import('../_shared/chat-asks.js');
const { PIDS_KEY } = await import('./thread-keys.js');
const { default: Deck } = await import('./main.js');
const { notSent } = await import('./presses.js');

const cx: Record<string, unknown> = {
    bind_keys: () => {},
    notify: () => {},
    on_action: () => {},
    spawn: (run: (c: unknown) => Promise<void>) => void run(cx),
    timer: {
        after: () => ({ cancel() {} }),
        every: () => ({ cancel() {} }),
    },
};

const ask = (text: string) => ({
    id: 'o1',
    isLocked: false,
    kind: /^(look|test): /.exec(text)?.[1] ?? null,
    link: null,
    mark: null,
    pick: 'yes',
    text,
});
const row = (sid: string, pid: number, ...texts: string[]) => ({
    asks: texts.map(ask),
    name: `thread ${sid}`,
    pending: new Map(),
    phases: [],
    pid,
    sid,
    status: 'idle',
    taken: 0,
});

/** a deck in its window: drawn rows, the pointer over a group, the key */
function createDeck() {
    const deck = new Deck() as unknown as {
        init: (props: unknown, cx: unknown) => void;
        presses: { pressAll: (cx: unknown, row: { sid: string }) => void };
        render: (cx: unknown) => unknown;
        rows: unknown[];
    };
    const ticked: string[] = [];
    deck.presses.pressAll = (_cx, s) => ticked.push(s.sid);
    deck.init({}, cx);
    let drawn: unknown = null;
    return {
        draw(...rows: unknown[]) {
            deck.rows = rows;
            drawn = deck.render(cx);
        },
        hover(sid: string, isOn = true) {
            all(drawn)
                .find((el) => el.id === `asker-${sid}`)
                ?.handler('on_hover')?.(isOn);
        },
        async press() {
            herdr.command?.('tickall');
            await new Promise((done) => setTimeout(done, 0));
            return ticked.splice(0);
        },
        words: () =>
            all(drawn).flatMap((el) =>
                el.kids.filter((c) => typeof c === 'string'),
            ),
    };
}

const clio = row('clio', 1, 'plain ask');
const wing = row('wing', 2, 'plain ask');

beforeEach(() => {
    herdr.focused = 't1';
    herdr.view = 'chat';
    herdr.shared.clear();
    herdr.shared.set(PIDS_KEY, { t1: 1, t2: 2 });
});

describe('⌘⇧K, from the key to the thread it ticks', () => {
    test('the group under the pointer, then the open thread once the pointer left', async () => {
        const deck = createDeck();
        deck.draw(clio, wing);
        deck.hover('wing');
        expect(await deck.press()).toEqual(['wing']);
        deck.hover('wing', false);
        expect(await deck.press()).toEqual(['clio']);
    });

    test('a hover from before ⌘E is none', async () => {
        const deck = createDeck();
        deck.draw(clio, wing);
        deck.hover('wing');
        herdr.shared.set(DECK_TOGGLED, Date.now() + 1);
        expect(await deck.press()).toEqual(['clio']);
    });

    test('a group that left while hovered is no hover when its asks come back', async () => {
        const deck = createDeck();
        deck.draw(clio, wing);
        deck.hover('wing');
        deck.draw(clio, row('wing', 2));
        deck.draw(clio, wing);
        expect(await deck.press()).toEqual(['clio']);
    });

    test('a thread antenna has not read yet ticks nobody, whatever the chat says', async () => {
        const deck = createDeck();
        deck.draw(clio, wing);
        herdr.focused = 't9';
        herdr.shared.set(CHAT_SHOWN, { address: 't9' });
        expect(await deck.press()).toEqual([]);
    });

    test('with no thread focused: the one the chat on screen shows, nobody in Terminal view', async () => {
        const deck = createDeck();
        deck.draw(clio, wing);
        herdr.focused = null;
        herdr.shared.set(CHAT_SHOWN, { address: 't2' });
        expect(await deck.press()).toEqual(['wing']);
        herdr.view = 'main';
        expect(await deck.press()).toEqual([]);
    });
});

// FRM-620:W63 (dima, 14:15): «if one sender sends multiple look/test cards, only one sender section header is drawn»
test('look and test cards of one sender draw under its one heading', () => {
    const deck = createDeck();
    deck.draw(row('clio', 1, 'look: one', 'test: two'));
    expect(deck.words().filter((w) => w === 'thread clio')).toEqual([
        'thread clio',
    ]);
});

test.each([
    [
        new Error('`herdr.writeTextFile`: Permission denied (os error 13)'),
        'its tick file is locked',
    ],
    [new Error('No space left on device (os error 28)'), 'the disk is full'],
    ['mkdir exited 1', 'its tick file could not be written'],
])('a press that failed on «%s» says it in plain words', (err, why) => {
    expect(notSent('🔧 herdr codie', err)).toBe(
        `could not reach 🔧 herdr codie: ${why}`,
    );
});
