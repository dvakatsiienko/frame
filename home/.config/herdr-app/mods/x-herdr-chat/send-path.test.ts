import { exec, hc, readTextFile, writeTextFile } from 'herdr';
import { beforeEach, describe, expect, test, vi } from 'vitest';

vi.mock('herdr', () => ({
    exec: vi.fn(async () => ({ code: 0, stderr: '', stdout: '' })),
    hc: vi.fn(async () => ({ code: 0, stderr: '', stdout: '' })),
    home: () => '/h',
    readTextFile: vi.fn(async () => null),
    writeTextFile: vi.fn(async () => null),
}));

import { createNotes } from './notes.js';
import { sendArgs } from './queued.js';
import { createQuills } from './quill.js';
import { createSendPath } from './send-path.js';

// a / command pushed (⌘ held) says nothing of its own under the quill (dima, 19 Nov 17:28)
let sendings = 0;

function sent(message: string) {
    const said: (string | null)[] = [];
    const kept: Record<string, string> = {};
    const store = {
        getItem: (key: string) => kept[key] ?? null,
        removeItem: (key: string) => {
            delete kept[key];
        },
        setItem: (key: string, value: string) => {
            kept[key] = value;
        },
    };
    const path = createSendPath({
        attachments: { of: () => [], take: () => [] } as never,
        pushed: () => {},
        quillBox: () => null,
        quills: createQuills(store),
        say: (note) => {
            said.push(note);
        },
        sending: () => {
            sendings += 1;
        },
        sendingInto: new Set(),
        shownAddress: () => 't1',
        shownFile: () => '/t/a.jsonl',
        store,
        typerOf: () => null,
        typingInto: new Set(),
    });
    const cx = {
        notify: () => {},
        spawn: (run: (cx: unknown) => unknown) => run(cx),
        timer: { after: () => {} },
    };
    path.push({ value: () => message } as never, cx as never);
    shownPath = path;
    return said;
}
/** what the thread's transcript gained since the press, as `tail` prints it */
let written: string[] = [];
const popAll = (...texts: string[]) =>
    texts.map((content) =>
        JSON.stringify({
            content,
            operation: 'popAll',
            type: 'queue-operation',
        }),
    );
let shownPath: ReturnType<typeof createSendPath>;

/** the deliver path's last awaits run out: a second send would be in by then */
const settled = () => new Promise((done) => setTimeout(done, 20));

/** `tail -c`'s answer: `+N` from byte N on, `N` the last N bytes @param {string} file @param {string} count */
const tailOf = (file: string, count: string) =>
    count.startsWith('+')
        ? file.slice(Number(count.slice(1)) - 1)
        : file.slice(-Number(count));

/**
 * a thread whose first send herdr stops at 30 s: the stopped call shows in `ps` for `psRuns` reads, then its screen,
 * its transcript lines, the Enter's and the retry's answers
 */
function stoppedThread({
    earlier = [],
    enter = 0,
    isStatRefused = false,
    psRuns = 0,
    retry = 0,
    screen,
    transcript = [],
}: {
    earlier?: string[];
    enter?: number;
    isStatRefused?: boolean;
    psRuns?: number;
    retry?: number;
    screen: string;
    transcript?: string[];
}) {
    let sends = 0;
    let ps = 0;
    const keys: string[][] = [];
    const order: string[] = [];
    vi.mocked(hc).mockImplementation(async (args) => {
        order.push(args[0] ?? '');
        if (args[0] === 'send' && ++sends === 1)
            throw new Error(
                '`herdr.hc`: hc took longer than 30 s and was stopped',
            );
        if (args[0] === 'keys') keys.push(args.slice(2));
        const code =
            args[0] === 'send' ? retry : args[0] === 'keys' ? enter : 0;
        return {
            code,
            stderr: code ? 'refused' : '',
            stdout: args[0] === 'read' ? screen : '',
        } as never;
    });
    /** the transcript's bytes at the send; what was written since follows them */
    const before = `${[...earlier, 'x'.repeat(4096)].join('\n')}\n`;
    vi.mocked(exec).mockImplementation(async (command, args) => {
        if (command === 'ps')
            order.push(++ps <= psRuns ? 'ps running' : 'ps gone');
        if (command === 'tail') order.push('tail');
        const file = `${before}${transcript.join('\n')}`;
        const stdout =
            command === 'ps' && ps <= psRuns
                ? '/opt/homebrew/bin/hc send t1 -- hello there'
                : command === 'stat'
                  ? `${before.length}\n`
                  : command === 'tail'
                    ? tailOf(file, String(args?.[1]))
                    : '';
        return {
            code: command === 'stat' && isStatRefused ? 1 : 0,
            stderr: '',
            stdout,
        } as never;
    });
    return { keys, order, sends: () => sends };
}

test('a pushed / command leaves no note under the quill', async () => {
    const said = sent('/clio:halt wire+');
    await vi.waitFor(() => expect(said.length).toBeGreaterThan(0));
    expect(said).toEqual([null]);
});

// FRM-723: a hold off the newest over his press lets go when he sends
test('his send tells the list as it starts', async () => {
    const before = sendings;
    const said = sent('words for the thread');
    await vi.waitFor(() => expect(said.length).toBeGreaterThan(0));
    expect(sendings).toBe(before + 1);
});

// FRM-585 A3: words and a picture wait in the quill, one note waits to join
describe('a note sent now', () => {
    const FILE = '/h/.claude/shelf/herdr-joins/a.jsonl';
    const THREAD = '/t/a.jsonl';
    const CX = {
        notify: () => {},
        spawn: (run: (cx: unknown) => unknown) => run(CX),
        timer: { after: () => {} },
    } as never;
    async function waiting(address: string | null = 't1') {
        const files = new Map<string, string>();
        const on = { joined: [], push: [], taken: [], waiting: [] };
        const kept = new Map<string, string>();
        const store = {
            getItem: (key: string) => kept.get(key) ?? null,
            removeItem: (key: string) => kept.delete(key),
            setItem: (key: string, text: string) => kept.set(key, text),
        };
        const notes = createNotes({
            dir: '/h/.claude/shelf/herdr-joins',
            io: {
                lock: async () => true,
                lockAge: async () => 0,
                now: () => 1_000,
                read: async (path) => files.get(path) ?? null,
                sleep: async () => {},
                unlock: async () => {},
                write: async (path, text) => {
                    files.set(path, text);
                },
            },
            joinsOf: () => on,
            linesWith: async () => [],
            logTrial: () => {},
            movedOn: () => {},
            newId: () => 'id-1',
            store,
        });
        const quills = createQuills(store);
        quills.apply(THREAD, { text: 'in the quill', type: 'typed' });
        const take = vi.fn(() => ['/a.png']);
        const attached = vi.fn();
        const typingInto = new Set<string>();
        const sendingInto = new Set<string>();
        const pushedInto = new Set<string>();
        const said: (string | null)[] = [];
        const told = { sendings: 0 };
        /** what he looks at */
        const at = { address, file: THREAD };
        const path = createSendPath({
            attachments: { add: attached, of: () => [], take } as never,
            editorMode: () => null,
            notePulled: (file, words) => notes.pulled(file, words),
            pushed: () => {},
            quillBox: () => null,
            quills,
            say: (note) => {
                said.push(note);
            },
            sending: () => {
                told.sendings += 1;
            },
            sendingInto,
            shownAddress: () => at.address,
            shownFile: () => at.file,
            store,
            typerOf: (a) =>
                typingInto.has(a)
                    ? 'chat'
                    : sendingInto.has(a)
                      ? 'chatSends'
                      : pushedInto.has(a)
                        ? 'orbit'
                        : null,
            typingInto,
        });
        path.takeJoins(on);
        const { id } = notes.open(THREAD, {
            parts: [{ block: 0, range: null, source: 'w', words: 'the retry' }],
            row: { at: null, id: '1a2b3c4d-0', kind: 'reply' },
        });
        notes.typed(THREAD, id, 'why?');
        await notes.join(THREAD, id, 3);
        const note = () => notes.of(THREAD).find((n) => n.id === id);
        return {
            at,
            attached,
            files,
            id,
            note,
            notes,
            path,
            pushedInto,
            quills,
            said,
            sendingInto,
            store,
            take,
            told,
            typingInto,
        };
    }
    beforeEach(() => {
        written = [];
        vi.mocked(exec).mockImplementation(
            async (command) =>
                ({
                    code: 0,
                    stderr: '',
                    stdout:
                        command === 'stat'
                            ? '100\n'
                            : command === 'tail'
                              ? written.join('\n')
                              : '',
                }) as never,
        );
        vi.mocked(hc).mockReset();
        vi.mocked(hc).mockResolvedValue({
            code: 0,
            stderr: '',
            stdout: '',
        } as never);
    });

    // FRM-723: a hold off the newest over his words lets go when they leave
    test('tells the list as it starts', async () => {
        const w = await waiting();
        await w.path.sendNote(w.notes, w.id, 2, CX);
        expect(w.told.sendings).toBe(1);
    });

    test('words he marks to join tell the list', async () => {
        const w = await waiting();
        w.path.click({ value: () => 'and this' } as never, CX);
        await vi.waitFor(() => expect(w.told.sendings).toBe(1));
    });

    test('goes alone, its row out first; the quill’s words and picture stay', async () => {
        const w = await waiting();
        expect(w.files.get(FILE)).toContain('why?');
        const rowAtSend: (string | undefined)[] = [];
        vi.mocked(hc).mockImplementationOnce(async () => {
            rowAtSend.push(w.files.get(FILE));
            return { code: 0, stderr: '', stdout: '' } as never;
        });
        expect(await w.path.sendNote(w.notes, w.id, 2, CX)).toBeNull();
        expect(rowAtSend).toEqual(['']);
        expect(vi.mocked(hc).mock.calls).toHaveLength(1);
        expect(vi.mocked(hc).mock.calls[0]?.[0]).toEqual(
            sendArgs(
                't1',
                'dima on "the retry" (reply 1a2b3c4d, 2 back): why?',
            ),
        );
        expect(w.take).not.toHaveBeenCalled();
        expect(
            w.quills.show(THREAD, { set_value() {}, value: () => '' } as never),
        ).toBe('in the quill');
        expect(w.note()?.state).toBe('sent');
    });

    test('refused, it is a draft with its words and why', async () => {
        const w = await waiting();
        vi.mocked(hc).mockResolvedValueOnce({
            code: 1,
            stderr: 'no thread',
            stdout: '',
        } as never);
        expect(await w.path.sendNote(w.notes, w.id, 2, CX)).toBe(
            'Not sent: no thread',
        );
        expect(w.note()).toMatchObject({
            reason: 'Not sent: no thread',
            state: 'draft',
            text: 'why?',
        });
    });

    // two hc sends into one prompt type into each other (sixth sense round 1)
    test('waits for a push of orbit’s to be out, and orbit reads it on its way', async () => {
        const w = await waiting();
        w.pushedInto.add('t1');
        const onItsWay: boolean[] = [];
        vi.mocked(hc).mockImplementationOnce(async () => {
            onItsWay.push(w.sendingInto.has('t1'));
            return { code: 0, stderr: '', stdout: '' } as never;
        });
        const sent = w.path.sendNote(w.notes, w.id, 2, CX);
        for (let i = 0; i < 10; i++) await Promise.resolve();
        expect(vi.mocked(hc)).not.toHaveBeenCalled();
        w.pushedInto.delete('t1');
        expect(await sent).toBeNull();
        expect([...onItsWay, w.sendingInto.has('t1')]).toEqual([true, false]);
    });

    test('two sends held by one push go one after the other, in his order', async () => {
        const w = await waiting();
        w.pushedInto.add('t1');
        const log: string[] = [];
        vi.mocked(hc).mockImplementation(async (args) => {
            const said = args.at(-1) ?? '';
            log.push(`in ${said}`);
            await settled();
            log.push(`out ${said}`);
            return { code: 0, stderr: '', stdout: '' } as never;
        });
        w.path.push({ value: () => 'first' } as never, CX);
        for (let i = 0; i < 10; i++) await Promise.resolve();
        const note = w.path.sendNote(w.notes, w.id, 2, CX);
        for (let i = 0; i < 5; i++) await Promise.resolve();
        w.pushedInto.delete('t1');
        await note;
        expect(
            log.map((l) => l.replace(/dima on.*/, 'note').split('\n')[0]),
        ).toEqual(['in first', 'out first', 'in note', 'out note']);
    });

    test('a push of orbit’s that never ends: not sent, a draft with why', async () => {
        const w = await waiting();
        w.pushedInto.add('t1');
        expect(await w.path.sendNote(w.notes, w.id, 2, CX)).toContain(
            'a push from orbit is still typing',
        );
        expect(vi.mocked(hc)).not.toHaveBeenCalled();
        expect(w.note()).toMatchObject({ state: 'draft', text: 'why?' });
    });

    test('while a pick types into the thread it waits where it is', async () => {
        const w = await waiting();
        w.typingInto.add('t1');
        expect(await w.path.sendNote(w.notes, w.id, 2, CX)).toBeTruthy();
        expect(vi.mocked(hc)).not.toHaveBeenCalled();
        expect(w.note()?.state).toBe('waiting');
    });

    test.each([
        ['it', 'sent', 'draft', 'in the quill', 'back in its note'],
        ['another message', 'else', 'sent', 'else\n\nin the quill', null],
    ])(
        'its × pulls %s out of the queue',
        async (_what, crossed, state, quill, note) => {
            const w = await waiting();
            await w.path.sendNote(w.notes, w.id, 2, CX);
            const line = 'dima on "the retry" (reply 1a2b3c4d, 2 back): why?';
            const queued = crossed === 'sent' ? line : crossed;
            vi.mocked(hc).mockImplementation(
                async (args) =>
                    ({
                        code: 0,
                        stderr: '',
                        stdout:
                            args[0] === 'read'
                                ? 'Press up to edit queued messages\n───\n❯ \n───'
                                : '',
                    }) as never,
            );
            written.push(...popAll(queued));
            w.path.unsend(
                queued,
                {
                    notify: () => {},
                    sleep: async () => {},
                    spawn: (run: (cx: unknown) => unknown) =>
                        run({ notify: () => {}, sleep: async () => {} }),
                } as never,
                () => {},
            );
            await vi.waitFor(() => expect(w.said.length).toBeGreaterThan(0));
            expect([w.note()?.state, w.note()?.text, w.said]).toEqual([
                state,
                'why?',
                [note],
            ]);
            expect(
                w.quills.show(THREAD, {
                    set_value() {},
                    value: () => '',
                } as never),
            ).toBe(quill);
        },
    );

    test.each([
        [
            'Claude’s box kept some of it',
            '❯ left over',
            0,
            'else\n\nin the quill',
            "Claude's box kept «left over»: 1 in your quill, 1 back in its note",
        ],
        [
            'it could not go again',
            '❯ ',
            1,
            'in the quill',
            'not sent again: 1 back in its note',
        ],
    ])(
        'another’s × pulled it too, and %s: its words are its note’s',
        async (_what, left, code, quill, note) => {
            const w = await waiting();
            await w.path.sendNote(w.notes, w.id, 2, CX);
            const line = 'dima on "the retry" (reply 1a2b3c4d, 2 back): why?';
            let isPulled = false;
            vi.mocked(hc).mockImplementation(async (args) => {
                const isRead = args[0] === 'read';
                if (args[0] === 'keys') isPulled = true;
                return {
                    code: isRead || args[0] === 'keys' ? 0 : code,
                    stderr: '',
                    stdout: isRead
                        ? `Press up to edit queued messages\n───\n${isPulled ? left : '❯ '}\n───`
                        : '',
                } as never;
            });
            written.push(...popAll('else', line));
            w.path.unsend(
                'else',
                {
                    notify: () => {},
                    sleep: async () => {},
                    spawn: (run: (cx: unknown) => unknown) =>
                        run({ notify: () => {}, sleep: async () => {} }),
                } as never,
                () => {},
            );
            await vi.waitFor(() => expect(w.said.length).toBeGreaterThan(0));
            expect([w.note()?.state, w.note()?.text, w.said]).toEqual([
                'draft',
                'why?',
                [note],
            ]);
            expect(
                w.quills.show(THREAD, {
                    set_value() {},
                    value: () => '',
                } as never),
            ).toBe(code ? `else\n\n${quill}` : quill);
        },
    );
    test.each([
        ['a pull that breaks', true],
        ['a press while the chat types into the thread', false],
    ])('%s ends with the message shown again', async (_what, isBroken) => {
        const w = await waiting();
        let fail = () => {};
        vi.mocked(hc).mockImplementation(
            () =>
                new Promise((_done, no) => {
                    fail = () => no(new Error('gone'));
                }),
        );
        const run = { notify: () => {}, sleep: async () => {} };
        const press = (done: () => void) =>
            w.path.unsend(
                'else',
                {
                    ...run,
                    spawn: (job: (cx: unknown) => unknown) => job(run),
                } as never,
                done,
            );
        const first = vi.fn();
        const second = vi.fn();
        press(first);
        expect(first).not.toHaveBeenCalled();
        press(second);
        expect(second).toHaveBeenCalledTimes(1);
        if (!isBroken) return;
        fail();
        await vi.waitFor(() => expect(first).toHaveBeenCalledTimes(1));
    });
    test('a ↩️ in a thread outside herdr says so', async () => {
        const w = await waiting(null);
        const done = vi.fn();
        w.path.unsend('else', {} as never, done);
        expect([done.mock.calls.length, w.said]).toEqual([
            1,
            ['not taken back: this thread does not run in herdr'],
        ]);
    });
    test('another’s × re-sent and stopped at 30 s goes once more, never «Not sent again»', async () => {
        const w = await waiting();
        await w.path.sendNote(w.notes, w.id, 2, CX);
        const line = 'dima on "the retry" (reply 1a2b3c4d, 2 back): why?';
        const t = stoppedThread({
            screen: 'Press up to edit queued messages\n───\n❯ \n───',
            transcript: popAll('else', line),
        });
        w.path.unsend(
            'else',
            {
                notify: () => {},
                sleep: async () => {},
                spawn: (run: (cx: unknown) => unknown) =>
                    run({ notify: () => {}, sleep: async () => {} }),
            } as never,
            () => {},
        );
        await vi.waitFor(() => expect(w.said.length).toBeGreaterThan(0));
        expect([t.sends(), w.said]).toEqual([2, [null]]);
    });
    test('after a stopped re-send the rest come to the quill, never re-sent', async () => {
        const w = await waiting();
        const t = stoppedThread({
            screen: 'Press up to edit queued messages\n───\n❯ \n───',
            transcript: popAll('else', 'first', 'second'),
        });
        w.path.unsend(
            'else',
            {
                notify: () => {},
                sleep: async () => {},
                spawn: (run: (cx: unknown) => unknown) =>
                    run({ notify: () => {}, sleep: async () => {} }),
            } as never,
            () => {},
        );
        await vi.waitFor(() => expect(w.said.length).toBeGreaterThan(0));
        expect([
            t.sends(),
            w.said,
            w.quills.show(THREAD, {
                set_value() {},
                value: () => '',
            } as never),
        ]).toEqual([
            2,
            ['A dialog held the thread: 1 in your quill'],
            'second\n\nelse\n\nin the quill',
        ]);
    });
});

// FRM-713:W3: a /plugin dialog held the thread past herdr's 30 s, and «Not sent» came though his words may have landed
describe('a send herdr stopped at 30 s', () => {
    const box = (left: string) => `───\n❯ ${left}\n───`;
    /** a transcript line of his prompt, `ago` ms before now */
    const prompt = (text: string, ago: number) =>
        JSON.stringify({
            message: { content: text, role: 'user' },
            timestamp: new Date(Date.now() - ago).toISOString(),
            type: 'user',
        });

    beforeEach(() => {
        vi.mocked(hc).mockReset();
        vi.mocked(exec).mockReset();
    });

    test('his words in neither the box nor the thread go once more, after the stopped call is gone, and no «Not sent» shows', async () => {
        const t = stoppedThread({ psRuns: 2, screen: box('') });
        const said = sent('hello there');
        await vi.waitFor(() => expect(t.sends()).toBe(2));
        expect([
            said,
            t.order.filter((o) => o !== 'read' && o !== 'tail'),
        ]).toEqual([
            [null],
            ['send', 'ps running', 'ps running', 'ps gone', 'send'],
        ]);
    });

    test('his words read as on their way from the push until they landed', async () => {
        let land = (_sent: never) => {};
        vi.mocked(exec).mockResolvedValue({ code: 1 } as never);
        vi.mocked(hc).mockReturnValue(
            new Promise((done) => {
                land = done;
            }),
        );
        sent('hello there');
        await vi.waitFor(() => expect(shownPath.isPushing()).toBe(true));
        await vi.waitFor(() => expect(hc).toHaveBeenCalled());
        land({ code: 0, stderr: '' } as never);
        await vi.waitFor(() => expect(shownPath.isPushing()).toBe(false));
    });

    test('his words waiting typed in the box are sent with Enter, never typed twice', async () => {
        const t = stoppedThread({ screen: box('hello there') });
        const said = sent('hello there');
        await vi.waitFor(() => expect(t.keys).toEqual([['enter']]));
        expect([t.sends(), said]).toEqual([1, [null]]);
    });

    test('an Enter that fails on his typed words says «Not sent»', async () => {
        const t = stoppedThread({ enter: 1, screen: box('hello there') });
        const said = sent('hello there');
        await vi.waitFor(() => expect(said.length).toBe(2));
        expect(t.sends()).toBe(1);
        expect(said[1]).toMatch(/^Not sent/);
    });

    test('a stopped send that landed late in the thread goes no second time', async () => {
        const t = stoppedThread({
            screen: box(''),
            transcript: [prompt('hello  there', -500)],
        });
        const said = sent('hello there');
        await vi.waitFor(() => expect(t.order).toContain('tail'));
        await settled();
        await vi.waitFor(() => expect(said).toEqual([null]));
        expect([t.sends(), t.keys]).toEqual([1, []]);
    });

    test.each([
        ['his «ok», a word too short to search', 'ok', prompt('ok', -60_000)],
        [
            'Claude Code’s queue taking it while the thread works',
            'fix the "scroll"',
            JSON.stringify({
                content: 'fix the "scroll"',
                operation: 'enqueue',
                timestamp: new Date(Date.now() + 60_000).toISOString(),
                type: 'queue-operation',
            }),
        ],
    ])(
        'a late landing read as %s goes no second time',
        async (_what, words, line) => {
            const t = stoppedThread({
                screen: box(''),
                transcript: [line],
            });
            const said = sent(words);
            await vi.waitFor(() => expect(t.order).toContain('tail'));
            await settled();
            await settled();
            await vi.waitFor(() => expect(said).toEqual([null]));
            expect(t.sends()).toBe(1);
        },
    );

    test('a landing followed by a megabyte of the thread’s own lines goes no second time', async () => {
        const hook = JSON.stringify({
            text: 'h'.repeat(4096),
            type: 'attachment',
        });
        const t = stoppedThread({
            screen: box(''),
            transcript: [
                prompt('hello there', -60_000),
                ...Array(256).fill(hook),
            ],
        });
        const said = sent('hello there');
        await vi.waitFor(() => expect(t.order).toContain('tail'));
        await settled();
        expect([t.sends(), said]).toEqual([1, [null]]);
    });

    test.each([
        [
            'a slash command, as Claude Code writes its tags',
            '/clio:halt wire+',
            '<command-message>clio:halt</command-message>\n<command-name>/clio:halt</command-name>\n<command-args>wire+</command-args>',
        ],
        [
            'a paste, in its wrapper',
            'see this:\nline one',
            'see this:\n<pasted_content>\nline one\n</pasted_content>',
        ],
    ])(
        '%s that landed late goes no second time',
        async (_what, words, written) => {
            const t = stoppedThread({
                screen: box(''),
                transcript: [prompt(written, 0)],
            });
            const said = sent(words);
            await vi.waitFor(() => expect(t.order).toContain('tail'));
            await settled();
            expect([t.sends(), said]).toEqual([1, [null]]);
        },
    );

    test('words with a picture that landed late as Claude Code’s [Image #1] go no second time', async () => {
        const t = stoppedThread({
            screen: box(''),
            transcript: [prompt('[Image #1] look at this', 0)],
        });
        const said = sent('look at this\n/Users/me/shot.png');
        await vi.waitFor(() => expect(t.order).toContain('tail'));
        await settled();
        expect([t.sends(), said]).toEqual([1, [null]]);
    });

    test('a message of paths alone has no words to find: «Not sent», never a second copy', async () => {
        const t = stoppedThread({ screen: box('') });
        const said = sent('/Users/me/shot.png');
        await vi.waitFor(() => expect(said.length).toBe(2));
        expect(t.sends()).toBe(1);
        expect(said[1]).toMatch(/^Not sent/);
    });

    test('his own longer words in the box are no typed copy: never Enter, never typed over', async () => {
        const t = stoppedThread({ screen: box('yes, but wait') });
        const said = sent('yes');
        await vi.waitFor(() => expect(said.length).toBe(2));
        expect([t.sends(), t.keys]).toEqual([1, []]);
    });

    test('a box holding other words is never typed over: «Not sent», his draft kept', async () => {
        const t = stoppedThread({ screen: box('[Pasted text #1 +40 lines]') });
        const said = sent('hello there');
        await vi.waitFor(() => expect(said.length).toBe(2));
        expect(t.sends()).toBe(1);
        expect(said[1]).toMatch(/^Not sent/);
    });

    test('a transcript it cannot read says «Not sent» and sends nothing twice', async () => {
        const t = stoppedThread({ isStatRefused: true, screen: box('') });
        const said = sent('hello there');
        await vi.waitFor(() => expect(said.length).toBe(2));
        expect(t.sends()).toBe(1);
        expect(said[1]).toMatch(/^Not sent/);
    });

    test('an older prompt of the same words is no landing: it goes once more', async () => {
        const t = stoppedThread({
            earlier: [prompt('yes', 60_000)],
            screen: box(''),
        });
        sent('yes');
        await vi.waitFor(() => expect(t.sends()).toBe(2));
    });

    test('a retry that fails too says «Not sent» and his words come back', async () => {
        const t = stoppedThread({ retry: 1, screen: box('') });
        const said = sent('hello there');
        await vi.waitFor(() => expect(said.length).toBe(2));
        expect([t.sends(), said[1]]).toEqual([2, 'Not sent: refused']);
    });
});

// FRM-768 slice A: his words arrive once or stand in the quill of the thread they were for
describe('his words outlive a tab switch, a reload and a busy terminal', () => {
    const A = '/t/a.jsonl';
    const B = '/t/b.jsonl';
    const QUEUE = 'Press up to edit queued messages\n───\n❯ \n───';
    let boxNow = QUEUE;
    const sendsTo = () =>
        vi
            .mocked(hc)
            .mock.calls.filter(([args]) => args[0] === 'send')
            .map(([args]) => [args[1], args.at(-1)]);

    beforeEach(() => {
        written = [];
        boxNow = QUEUE;
        vi.mocked(hc).mockReset();
        vi.mocked(hc).mockImplementation(
            async (args) =>
                ({
                    code: 0,
                    stderr: '',
                    stdout: args[0] === 'read' ? boxNow : '',
                }) as never,
        );
        vi.mocked(exec).mockImplementation(async (command) => {
            // a wait takes a beat, so a loop on a busy terminal lets the test run
            if (command === 'sleep')
                await new Promise((done) => setTimeout(done, 1));
            return {
                code: 0,
                stderr: '',
                stdout:
                    command === 'stat'
                        ? '100\n'
                        : command === 'tail'
                          ? written.join('\n')
                          : '',
            } as never;
        });
    });

    /** two threads in one chat over one store; `reload` is the mod loaded anew on it */
    function world() {
        const kept = new Map<string, string>();
        const store = {
            getItem: (key: string) => kept.get(key) ?? null,
            removeItem: (key: string) => kept.delete(key),
            setItem: (key: string, text: string) => kept.set(key, text),
        };
        const at = { address: 't1', file: A };
        const said: (string | null)[] = [];
        const files = new Map<string, string[]>();
        const typers = new Map<string, 'chat' | 'chatSends' | 'orbit'>();
        const list = (who: 'chat' | 'chatSends') => ({
            add: (a: string) => typers.set(a, who),
            delete: (a: string) => typers.delete(a),
            has: (a: string) => typers.get(a) === who,
        });
        const load = () => {
            const quills = createQuills(store);
            const path = createSendPath({
                attachments: {
                    add: (thread: string, paths: string[]) =>
                        files.set(thread, paths),
                    of: () => [],
                    take: (thread: string) => {
                        const paths = files.get(thread) ?? [];
                        files.delete(thread);
                        return paths;
                    },
                } as never,
                editorMode: () => null,
                notePulled: () => false,
                pushed: () => {},
                quillBox: () => null,
                quills,
                say: (note) => {
                    said.push(note);
                },
                sending: () => {},
                sendingInto: list('chatSends'),
                shownAddress: () => at.address,
                shownFile: () => at.file,
                store,
                typerOf: (a) => typers.get(a) ?? null,
                typingInto: list('chat'),
            });
            const text = (thread: string) => quills.get(thread).text;
            return { path, quills, text };
        };
        const cx = {
            notify: () => {},
            sleep: async () => {},
            spawn: (run: (cx: unknown) => unknown) => run(cx),
            timer: { after: () => {} },
        };
        const unsend = (chat: ReturnType<typeof load>, queued: string) =>
            new Promise<void>((done) => {
                chat.path.unsend(queued, cx as never, done);
            });
        const toB = () => {
            at.address = 't2';
            at.file = B;
        };
        return { at, cx, files, load, said, toB, typers, unsend };
    }

    test('× on one of two waiting messages, then a tab switch: both threads keep every word', async () => {
        const w = world();
        const chat = w.load();
        chat.quills.apply(B, { text: 'for b', type: 'typed' });
        written = popAll('first', 'second');
        const over = w.unsend(chat, 'first');
        w.toB();
        await over;
        expect([chat.text(A), chat.text(B), sendsTo()]).toEqual([
            'first',
            'for b',
            [['t1', 'second']],
        ]);
    });

    test.each([
        ['the same words twice', ['ok', 'ok'], 'ok', 'ok', ['ok']],
        [
            'a short one inside a long',
            ['fix it', 'fix'],
            'fix',
            'fix',
            ['fix it'],
        ],
        [
            'a long one round a short',
            ['fix', 'fix it'],
            'fix it',
            'fix it',
            ['fix'],
        ],
        ['the middle one', ['a', 'b', 'c'], 'b', 'b', ['a', 'c']],
        ['the last one', ['a', 'b'], 'b', 'b', ['a']],
        ['one the turn took first', ['a', 'b'], 'gone', '', ['a', 'b']],
    ])(
        '× on %s: it alone comes back, the others go in their order',
        async (_what, queue, crossed, back, again) => {
            const w = world();
            const chat = w.load();
            written = popAll(...queue);
            await w.unsend(chat, crossed);
            expect([chat.text(A), sendsTo().map(([, text]) => text)]).toEqual([
                back,
                again,
            ]);
        },
    );

    test('× whose pull no transcript line tells: the box’s words come to that thread’s quill', async () => {
        const w = world();
        const chat = w.load();
        const over = w.unsend(chat, 'first');
        boxNow = '───\n❯ first second\n───';
        w.toB();
        // the queue line was read before the ↑
        vi.mocked(hc).mockResolvedValueOnce({
            code: 0,
            stderr: '',
            stdout: QUEUE,
        } as never);
        await over;
        expect([chat.text(A), chat.text(B)]).toEqual(['first second', '']);
    });

    test('× that breaks once the messages are pulled: all of them are in the quill', async () => {
        const w = world();
        const chat = w.load();
        written = popAll('first', 'second');
        vi.mocked(hc).mockImplementation(async (args) => {
            if (args[0] === 'keys' && args[2] !== 'up') throw new Error('gone');
            return { code: 0, stderr: '', stdout: QUEUE } as never;
        });
        await w.unsend(chat, 'first');
        expect(chat.text(A)).toBe('first\n\nsecond');
        expect(w.said.at(-1)).toContain('2 in your quill');
    });

    test('a push he left the thread of goes to that thread, with its words as they stood', async () => {
        const w = world();
        const chat = w.load();
        chat.quills.apply(A, { text: 'go now', type: 'typed' });
        chat.path.push({ value: () => 'go now' } as never, w.cx as never);
        w.toB();
        await vi.waitFor(() => expect(sendsTo()).toHaveLength(1));
        expect([sendsTo(), chat.text(A), chat.text(B)]).toEqual([
            [['t1', 'go now']],
            '',
            '',
        ]);
    });

    test('a 🍕 he edits and leaves at once: its row carries the edit', async () => {
        const w = world();
        let joinFile: string | null = null;
        vi.mocked(readTextFile).mockImplementation(
            async () => joinFile as never,
        );
        vi.mocked(writeTextFile).mockImplementation(async (_path, body) => {
            joinFile = body;
            return null as never;
        });
        const chat = w.load();
        chat.path.takeJoins({
            joined: [],
            push: [],
            taken: [],
            waiting: [],
        } as never);
        chat.quills.apply(A, { text: 'old words', type: 'typed' });
        chat.path.click({ value: () => 'old words' } as never, w.cx as never);
        await vi.waitFor(() =>
            expect(chat.path.magic.markOf(A)?.state).toBe('pending'),
        );
        chat.path.typedUnderMark(
            { value: () => 'new words' } as never,
            w.cx as never,
        );
        w.toB();
        chat.path.leave(w.cx as never);
        chat.path.takeJoins(null);
        await vi.waitFor(() =>
            expect(chat.path.magic.markOf(A)?.said).toBe('new words'),
        );
        expect(joinFile).toContain('new words');
    });

    test('a send waits out a pick that opened behind it, and × waits for his send', async () => {
        const w = world();
        const chat = w.load();
        w.typers.set('t1', 'orbit');
        chat.path.push({ value: () => 'mine' } as never, w.cx as never);
        await settled();
        w.typers.set('t1', 'chat');
        await new Promise((done) => setTimeout(done, 40));
        expect(sendsTo()).toEqual([]);
        w.typers.delete('t1');
        await vi.waitFor(() => expect(sendsTo()).toHaveLength(1));
        w.typers.set('t1', 'chatSends');
        await w.unsend(chat, 'x');
        expect(w.said.at(-1)).toContain('herdr is typing into this thread');
        expect(
            vi.mocked(hc).mock.calls.filter(([args]) => args[0] === 'keys'),
        ).toEqual([]);
    });

    describe('the chat reloads with a send on its way', () => {
        /** a send herdr never answers, its chat dropped by a reload */
        async function reloaded(isHeldBack = false) {
            const w = world();
            const chat = w.load();
            w.files.set(A, ['/a.png']);
            if (isHeldBack) w.typers.set('t1', 'orbit');
            else
                vi.mocked(hc).mockImplementationOnce(
                    () => new Promise(() => {}),
                );
            chat.path.push(
                { value: () => 'on its way' } as never,
                w.cx as never,
            );
            await settled();
            expect(chat.text(A)).toBe('');
            if (!isHeldBack) w.typers.clear();
            const next = w.load();
            return { ...w, next };
        }

        test('it landed: nothing comes back, and nothing goes again', async () => {
            const w = await reloaded();
            written = [
                JSON.stringify({
                    message: { content: 'on its way\n/a.png', role: 'user' },
                    type: 'user',
                }),
            ];
            w.next.path.restore(w.cx as never);
            await settled();
            expect([w.next.text(A), w.files.get(A), sendsTo().length]).toEqual([
                '',
                undefined,
                1,
            ]);
        });

        test('it did not: the words and the picture are back, never sent by themselves', async () => {
            const w = await reloaded();
            w.next.path.restore(w.cx as never);
            await vi.waitFor(() => expect(w.next.text(A)).toBe('on its way'), {
                timeout: 1500,
            });
            expect([w.files.get(A), sendsTo().length, w.said.at(-1)]).toEqual([
                ['/a.png'],
                1,
                'the chat reloaded as it went: look before you send it again',
            ]);
            // a second reload finds nothing left to bring back
            const again = w.load();
            again.path.restore(w.cx as never);
            await settled();
            expect(again.text(A)).toBe('on its way');
        });

        test('it still waited its turn: the words are back at once', async () => {
            const w = await reloaded(true);
            w.next.path.restore(w.cx as never);
            await settled();
            expect([w.next.text(A), sendsTo()]).toEqual(['on its way', []]);
        });
    });
});
