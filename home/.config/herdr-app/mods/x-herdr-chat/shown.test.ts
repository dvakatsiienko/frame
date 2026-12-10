import { describe, expect, test } from 'vitest';

import {
    asksActedOn,
    isDropAsked,
    isFreshAsk,
    isShownIn,
    isThreadSession,
    isViewAsked,
    openingKeys,
    pidFor,
    shownThread,
} from './shown.js';

const claude = (address: string, tab: string) => ({
    address,
    app: 'claude-code',
    tab,
});

describe('the thread the chat shows: the focused tab’s Claude', () => {
    const all = [
        claude('t1', 'tabA'),
        claude('t2', 'tabA'),
        claude('t3', 'tabB'),
        { address: 't4', app: null, tab: 'tabA' },
    ];

    test('the focused pane’s Claude, when it is one', () => {
        expect(
            shownThread(
                all,
                { agent: 't2', tab: 'tabA', terminal: 't2' },
                null,
            ),
        ).toBe('t2');
    });

    test('a focused shell in the tab keeps the Claude shown before', () => {
        expect(
            shownThread(
                all,
                { agent: null, tab: 'tabA', terminal: 't4' },
                't2',
            ),
        ).toBe('t2');
    });

    test('a tab first reached shows its first Claude', () => {
        expect(
            shownThread(
                all,
                { agent: null, tab: 'tabB', terminal: 'tx' },
                't1',
            ),
        ).toBe('t3');
    });

    test('a tab with no Claude shows none', () => {
        expect(
            shownThread(
                all,
                { agent: null, tab: 'tabC', terminal: 'ty' },
                't1',
            ),
        ).toBeNull();
    });

    test('no focus at all shows none', () => {
        expect(shownThread(all, null, 't1')).toBeNull();
    });
});

describe('a terminal’s Claude, by the terminal id in its environment', () => {
    const ps = [
        '  412    01:02:03 /bin/zsh HC_TERMINAL_ID=t1 TERM=xterm',
        ' 9001       20:01 claude --model opus HC_TERMINAL_ID=t2 HOME=/Users/x',
        ' 9002 1-00:00:10 claude HC_TERMINAL_ID=t3',
    ].join('\n');

    test('the session pid whose process carries the terminal id', () => {
        expect(pidFor('t2', ps, [9001, 9002])).toBe(9001);
    });

    // clio's hook runs crow's plan critique as a `claude -p` that inherits her terminal id and writes its own session
    // file; ps lists it first (19 Nov 13:40, his shot: crow's prompt drawn as his message in clio's chat)
    test('a Claude started later under the same terminal never takes it over', () => {
        const both = [
            ' 2210       00:04 claude -p --model opus HC_TERMINAL_ID=t93',
            '83284       23:13 claude -n clio HC_TERMINAL_ID=t93',
        ].join('\n');
        expect(pidFor('t93', both, [2210, 83284])).toBe(83284);
    });

    // FRM-659 round 1: the thread restarted while the hook's child still ran, so the child had been up longer
    test('a print-mode Claude never takes the terminal, even up longer than a restarted thread', () => {
        const both = [
            ' 2210       03:10 claude -p --model opus HC_TERMINAL_ID=t93',
            ' 5100       00:20 claude -n clio HC_TERMINAL_ID=t93',
            ' 5200       09:00 claude --print hi HC_TERMINAL_ID=t93',
        ].join('\n');
        const files = {
            2210: '{"entrypoint":"sdk-cli","pid":2210}',
            5100: '{"entrypoint":"cli","pid":5100}',
            5200: '{"entrypoint":"sdk-cli","pid":5200}',
        };
        const threads = Object.entries(files)
            .filter(([, text]) => isThreadSession(text))
            .map(([pid]) => Number(pid));
        expect(pidFor('t93', both, threads)).toBe(5100);
    });

    // 10 Dec 11:32, his shot: crow's chat said «No thread is shown here yet»
    test('a thread whose start text holds the words «claude -p» is still its terminal’s', () => {
        const crow =
            '36413 03:00:46 claude -n crow --append-system-prompt run `claude -p --json-schema` or --print here HC_TERMINAL_ID=t1gf';
        expect(isThreadSession('{"entrypoint":"cli"}')).toBe(true);
        expect(pidFor('t1gf', crow, [36413])).toBe(36413);
    });

    test('a session file caught mid-write, or one that names no start, counts as a thread’s', () => {
        expect(isThreadSession('{"entry')).toBe(true);
        expect(isThreadSession(null)).toBe(true);
        expect(isThreadSession('{"pid":1}')).toBe(true);
    });

    test('a thread up for days outranks one up for hours', () => {
        const both = [
            ' 2210    23:59:59 claude HC_TERMINAL_ID=t5',
            ' 7000  2-00:00:01 claude HC_TERMINAL_ID=t5',
        ].join('\n');
        expect(pidFor('t5', both, [2210, 7000])).toBe(7000);
    });

    test('a process with no session file is never the thread', () => {
        expect(pidFor('t1', ps, [9001, 9002])).toBeNull();
    });

    test('a terminal no Claude runs in reads none', () => {
        expect(pidFor('t9', ps, [9001, 9002])).toBeNull();
    });
});

describe('whether the chat is on screen: its child is the stack’s shown one', () => {
    const tree = {
        children: [
            {
                active: 'main',
                children: [{ id: 'chat' }, { id: 'old-chat' }, { id: 'main' }],
                id: 'views',
            },
        ],
        id: 'root',
    };

    test('the stack shows another child: the chat is hidden', () => {
        expect(isShownIn(tree, 'views', 'chat')).toBe(false);
    });

    test('the stack shows the chat', () => {
        expect(isShownIn(tree, 'views', 'main')).toBe(true);
    });

    test('a stack with no shown child yet shows its first', () => {
        const fresh = {
            children: [
                { children: [{ id: 'chat' }, { id: 'main' }], id: 'views' },
            ],
            id: 'root',
        };
        expect(isShownIn(fresh, 'views', 'chat')).toBe(true);
    });

    test('a chat in no stack is always on screen', () => {
        expect(isShownIn(tree, undefined, 'chat')).toBe(true);
    });
});

describe('a ⌘K or ⌘⇧E press is acted on only while fresh', () => {
    test('a press from the last two seconds is acted on', () => {
        expect(isFreshAsk(9_000, 10_000)).toBe(true);
    });

    test('a press the chat slept through is dropped', () => {
        expect(isFreshAsk(7_000, 10_000)).toBe(false);
    });

    test('no press at all is nothing', () => {
        expect(isFreshAsk(null, 10_000)).toBe(false);
    });
});

describe('what ⌘K and ⌘⇧E do, and when the quill takes the keyboard', () => {
    const at = {
        annotateAsk: null,
        effortAsk: null,
        escapeAsk: null,
        findAsk: null,
        isKept: false,
        isShown: true,
        isSwitched: false,
        lastAnnotate: null,
        lastEffort: null,
        lastEscape: null,
        lastFind: null,
        lastQuill: null,
        now: 10_000,
        quillAsk: null,
        wasShown: true,
    };

    test('a hidden chat answers no ⌘⇧E: the chat on screen opens its own picker', () => {
        expect(
            asksActedOn({ ...at, effortAsk: 9_500, isShown: false }).isEffort,
        ).toBe(false);
    });

    test('a chat on screen opens its picker on a fresh ⌘⇧E', () => {
        expect(asksActedOn({ ...at, effortAsk: 9_500 }).isEffort).toBe(true);
    });

    test('the same ⌘⇧E is acted on once', () => {
        expect(
            asksActedOn({ ...at, effortAsk: 9_500, lastEffort: 9_500 })
                .isEffort,
        ).toBe(false);
    });

    test.each([
        ['the chat coming on screen', { wasShown: false }, true],
        ['a thread switch', { isSwitched: true }, true],
        ['nothing', {}, false],
        [
            'a switch under Terminal view',
            { isShown: false, isSwitched: true },
            false,
        ],
        [
            'a reload while a steer box holds the keyboard',
            { isKept: true, isSwitched: true, wasShown: false },
            false,
        ],
    ])('a thread opens by %s', (_how, over, isOpened) => {
        expect(asksActedOn({ ...at, ...over }).isOpened).toBe(isOpened);
    });

    test('a fresh ⌘K brings the keyboard to the quill', () => {
        expect(asksActedOn({ ...at, quillAsk: 9_500 }).isFocus).toBe(true);
    });

    test('a hidden chat never takes the keyboard, ⌘K or not', () => {
        expect(
            asksActedOn({ ...at, isShown: false, quillAsk: 9_500 }).isFocus,
        ).toBe(false);
    });

    test('a ⌘⇧E seen first by a hidden draw still opens the picker once the chat is on screen', () => {
        const hidden = asksActedOn({ ...at, effortAsk: 9_500, isShown: false });
        const shown = asksActedOn({
            ...at,
            effortAsk: 9_500,
            lastEffort: hidden.lastEffort,
            wasShown: false,
        });
        expect(shown.isEffort).toBe(true);
    });

    test('two draws on screen see the same ⌘⇧E: the picker opens once', () => {
        const first = asksActedOn({ ...at, effortAsk: 9_500 });
        const second = asksActedOn({
            ...at,
            effortAsk: 9_500,
            lastEffort: first.lastEffort,
        });
        expect([first.isEffort, second.isEffort]).toEqual([true, false]);
    });

    test.each([
        ['a fresh F6 on the chat on screen', {}, true],
        ['one acted on', { lastAnnotate: 9_500 }, false],
        ['one 3 s old', { annotateAsk: 7_000 }, false],
        ['one under Terminal view', { isShown: false }, false],
        ['one as the chat comes back on screen', { wasShown: false }, false],
    ])('%s', (_what, over, isAnnotate) => {
        expect(
            asksActedOn({ ...at, annotateAsk: 9_500, ...over }).isAnnotate,
        ).toBe(isAnnotate);
    });

    test('a F6 under Terminal view is over', () => {
        const hidden = { ...at, annotateAsk: 9_500, isShown: false };
        expect(asksActedOn(hidden).lastAnnotate).toBe(9_500);
    });

    test('a quiet draw takes nothing', () => {
        expect(asksActedOn(at)).toEqual({
            isAnnotate: false,
            isEffort: false,
            isEscape: false,
            isFind: false,
            isFocus: false,
            isOpened: false,
            lastAnnotate: null,
            lastEffort: null,
            lastEscape: null,
            lastFind: null,
            lastQuill: null,
        });
    });
});

describe('⌘F from anywhere in the window opens the chat on screen’s find (dima, 17:58)', () => {
    const at = {
        annotateAsk: null,
        effortAsk: null,
        escapeAsk: null,
        findAsk: 9_500,
        isKept: false,
        isShown: true,
        isSwitched: false,
        lastAnnotate: null,
        lastEffort: null,
        lastEscape: null,
        lastFind: null,
        lastQuill: null,
        now: 10_000,
        quillAsk: null,
        wasShown: true,
    };

    test('a fresh ⌘F opens find, and the quill keeps no claim on the keyboard', () => {
        expect(asksActedOn(at)).toMatchObject({ isFind: true, isFocus: false });
    });

    test('a hidden chat opens no find', () => {
        expect(asksActedOn({ ...at, isShown: false }).isFind).toBe(false);
    });

    test('the same ⌘F is acted on once', () => {
        expect(asksActedOn({ ...at, lastFind: 9_500 }).isFind).toBe(false);
    });

    test('a ⌘F the chat slept through is dropped', () => {
        expect(asksActedOn({ ...at, now: 20_000 }).isFind).toBe(false);
    });
});

describe('Esc from anywhere in the window closes the chat’s viewer or find (dima, 18:18)', () => {
    const at = {
        annotateAsk: null,
        effortAsk: null,
        escapeAsk: 9_500,
        findAsk: null,
        isKept: false,
        isShown: true,
        isSwitched: false,
        lastAnnotate: null,
        lastEffort: null,
        lastEscape: null,
        lastFind: null,
        lastQuill: null,
        now: 10_000,
        quillAsk: null,
        wasShown: true,
    };

    test('a fresh Esc is acted on by the chat on screen', () => {
        expect(asksActedOn(at).isEscape).toBe(true);
    });

    test('a hidden chat closes nothing', () => {
        expect(asksActedOn({ ...at, isShown: false }).isEscape).toBe(false);
    });

    test('the same Esc is acted on once', () => {
        expect(asksActedOn({ ...at, lastEscape: 9_500 }).isEscape).toBe(false);
    });
});

describe("orbit's preview opens the viewer once, on the chat in view (FRM-676)", () => {
    const ask = { at: 0, files: ['/a.png'], isDesktop: false, time: 9_000 };

    test('a fresh ask the chat on screen has not opened yet is opened', () => {
        expect(isViewAsked(ask, null, true, 10_000)).toBe(true);
    });

    test('the same ask again is not opened twice', () => {
        expect(isViewAsked(ask, 9_000, true, 10_000)).toBe(false);
    });

    test('a hidden chat, or a stale ask, opens nothing', () => {
        expect(isViewAsked(ask, null, false, 10_000)).toBe(false);
        expect(isViewAsked(ask, null, true, 20_000)).toBe(false);
    });
});

describe('a drop on the header joins the quill once (FRM-620:W79)', () => {
    const ask = { address: 't1', paths: ['/a.png'], time: 9_000 };
    const here = { address: 't1', isShown: true, now: 10_000 };

    test('a fresh drop over the thread on screen is taken', () => {
        expect(isDropAsked(ask, null, here)).toBe(true);
    });

    test('the same drop again is not', () => {
        expect(isDropAsked(ask, 9_000, here)).toBe(false);
    });

    test('a hidden chat, another thread or a stale drop takes none', () => {
        expect(isDropAsked(ask, null, { ...here, isShown: false })).toBe(false);
        expect(isDropAsked(ask, null, { ...here, address: 't2' })).toBe(false);
        expect(isDropAsked(ask, null, { ...here, now: 20_000 })).toBe(false);
    });
});

// FRM-620:W84, dima 2026-11-25 17:32
describe('a thread he opens gets the cursor in its quill', () => {
    type Event = Parameters<typeof openingKeys>[1];
    const landed = (isOpening: boolean): Event => ({
        isOpening,
        type: 'landed',
    });
    const drawn = (isOpening: boolean, isHere = true): Event => ({
        isHere,
        isOpening,
        type: 'drawn',
    });
    const opened: Event = { type: 'opened' };
    /** what each event focuses, in order */
    const run = (...events: Event[]) => {
        let keys: Parameters<typeof openingKeys>[0] = 'none';
        return events.map((event) => {
            const step = openingKeys(keys, event);
            keys = step.keys;
            return step.focus;
        });
    };

    test.each<[string, Event[], (string | null)[]]>([
        [
            'one still opening: the chat holds it till its quill is drawn',
            [opened, landed(true), drawn(true), drawn(false), drawn(false)],
            [null, 'chat', null, 'quill', null],
        ],
        [
            'one there at once',
            [opened, landed(false), drawn(false)],
            [null, 'quill', null],
        ],
        [
            'one that opened before herdr’s focus landed',
            [opened, drawn(false), landed(false)],
            [null, null, 'quill'],
        ],
        [
            'a keyboard he took elsewhere meanwhile stays there',
            [opened, landed(true), drawn(false, false), drawn(false)],
            [null, 'chat', null, null],
        ],
        [
            'a second switch before the first is there',
            [
                opened,
                landed(true),
                opened,
                drawn(false),
                landed(true),
                drawn(false),
            ],
            [null, 'chat', null, null, 'chat', 'quill'],
        ],
        [
            'a late landing of an earlier switch',
            [opened, landed(false), landed(true)],
            [null, 'quill', null],
        ],
        [
            'Terminal view meanwhile',
            [opened, { type: 'left' }, landed(false), drawn(false)],
            [null, null, null, null],
        ],
        ['no thread opened', [drawn(false), landed(false)], [null, null]],
    ])('%s', (_what, events, focused) => {
        expect(run(...events)).toEqual(focused);
    });
});
