import { exec, hc, readTextFile, writeTextFile } from 'herdr';
import { beforeEach, describe, expect, test, vi } from 'vitest';

vi.mock('herdr', () => ({
    exec: vi.fn(async () => ({ code: 0, stderr: '', stdout: '' })),
    hc: vi.fn(async () => ({ code: 0, stderr: '', stdout: '' })),
    home: () => '/h',
    readTextFile: vi.fn(async () => null),
    writeTextFile: vi.fn(async () => null),
}));

import { createQuills } from './quill.js';
import { popAll, pressCx, settled } from './send-kit.ts';
import { createSendPath } from './send-path.js';

/** what the thread's transcript gained since the press, as `tail` prints it */
let written: string[] = [];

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
        const at = { address: 't1', file: A, moved: new Map<string, string>() };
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
                fileNow: (file) => at.moved.get(file) ?? file,
                notePulled: () => false,
                pushed: () => {},
                quillBox: () => null,
                quills,
                say: (note, cx) => {
                    said.push(note);
                    cx.notify();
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
                pressCx((cx) => chat.path.unsend(queued, cx, done));
            });
        const toB = () => {
            at.address = 't2';
            at.file = B;
        };
        return { at, cx, files, load, said, store, toB, typers, unsend };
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
        chat.quills.apply(B, { text: 'for b', type: 'typed' });
        // the one box shows the thread he is in
        const box = { value: () => chat.text(w.at.file) };
        chat.path.push(box as never, w.cx as never);
        w.toB();
        await vi.waitFor(() => expect(sendsTo()).toHaveLength(1));
        expect([sendsTo(), chat.text(A), chat.text(B)]).toEqual([
            [['t1', 'go now']],
            '',
            'for b',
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
            return { ...w, chat, next };
        }
        const prompt = (content: string) =>
            JSON.stringify({
                message: { content, role: 'user' },
                type: 'user',
            });
        /** `ps` shows the send for this many reads */
        const runsFor = (reads: number) => {
            const answer = vi.mocked(exec).getMockImplementation();
            let left = reads;
            vi.mocked(exec).mockImplementation(async (command, args) =>
                command === 'ps' && left-- > 0
                    ? ({
                          code: 0,
                          stderr: '',
                          stdout: 'hc send t1 -- on its way',
                      } as never)
                    : (answer?.(command, args) as never),
            );
        };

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

        test('it did not, and a /clear moved the thread meanwhile: they are back in the quill he sees', async () => {
            const w = await reloaded();
            w.at.file = B;
            w.at.moved.set(A, B);
            w.next.path.restore(w.cx as never);
            await vi.waitFor(() => expect(w.next.text(B)).toBe('on its way'), {
                timeout: 1500,
            });
            expect([w.next.text(A), w.files.get(B), w.said.at(-1)]).toEqual([
                '',
                ['/a.png'],
                'the chat reloaded as it went: look before you send it again',
            ]);
        });

        test('it still waited its turn: the words are back, and the old build never sends them', async () => {
            const w = await reloaded(true);
            w.next.path.restore(w.cx as never);
            await settled();
            w.typers.clear();
            await settled();
            expect([w.next.text(A), sendsTo(), w.typers.size]).toEqual([
                'on its way',
                [],
                0,
            ]);
        });

        test('a dialog holds it past 10 s and it lands: nothing comes back', async () => {
            const w = await reloaded();
            runsFor(45);
            w.next.path.restore(w.cx as never);
            await vi.waitFor(() => expect(w.next.path.isPushing()).toBe(true));
            written = [prompt('on its way\n/a.png')];
            await vi.waitFor(
                () => expect(w.next.path.isPushing()).toBe(false),
                { timeout: 3000 },
            );
            expect([w.next.text(A), sendsTo().length, w.said.at(-1)]).toEqual([
                '',
                1,
                null,
            ]);
        });

        test('herdr stopped it, its second try due: the words come back once, never sent again', async () => {
            const w = world();
            const chat = w.load();
            runsFor(18);
            boxNow = '───\n❯ \n───';
            vi.mocked(hc).mockRejectedValueOnce(
                new Error('hc took longer than 30 s and was stopped'),
            );
            chat.path.push(
                { value: () => 'on its way' } as never,
                w.cx as never,
            );
            await vi.waitFor(() => expect(sendsTo()).toHaveLength(1), {
                interval: 1,
            });
            const next = w.load();
            next.path.restore(w.cx as never);
            await vi.waitFor(() => expect(next.text(A)).toBe('on its way'), {
                timeout: 3000,
            });
            await settled();
            expect([w.load().text(A), sendsTo().length]).toEqual([
                'on its way',
                1,
            ]);
        });

        test('× was sending the others again: the one out landed, the rest come back once', async () => {
            const w = world();
            const chat = w.load();
            written = popAll('first', 'second', 'third');
            let answered = () => {};
            const answer = vi.mocked(hc).getMockImplementation();
            vi.mocked(hc).mockImplementation(async (args) => {
                if (args[0] === 'send')
                    await new Promise<void>((done) => {
                        answered = done;
                    });
                return answer?.(args) as never;
            });
            const over = w.unsend(chat, 'first');
            await vi.waitFor(() => expect(sendsTo()).toHaveLength(1));
            const next = w.load();
            written = [prompt('second')];
            next.path.restore(w.cx as never);
            answered();
            await over;
            await vi.waitFor(() => expect(next.path.isPushing()).toBe(false));
            expect([w.load().text(A), sendsTo()]).toEqual([
                'third\n\nfirst',
                [['t1', 'second']],
            ]);
        });

        test.each(['push', '×'])(
            'refused after the reload, a %s of the old build gives nothing back',
            async (what) => {
                const w = world();
                const chat = w.load();
                written = popAll('first', 'second');
                let refuse = () => {};
                const answer = vi.mocked(hc).getMockImplementation();
                vi.mocked(hc).mockImplementation(async (args) => {
                    if (args[0] !== 'send') return answer?.(args) as never;
                    await new Promise<void>((done) => {
                        refuse = done;
                    });
                    return { code: 1, stderr: 'refused', stdout: '' } as never;
                });
                if (what === '×') void w.unsend(chat, 'first');
                else
                    chat.path.push(
                        { value: () => 'mine' } as never,
                        w.cx as never,
                    );
                await vi.waitFor(() => expect(sendsTo()).toHaveLength(1));
                const before = chat.text(A);
                w.load().path.restore(w.cx as never);
                refuse();
                await settled();
                expect(chat.text(A)).toBe(before);
            },
        );

        test.each([
            [
                'their records are in',
                popAll('first', 'second'),
                QUEUE,
                'first\n\nsecond',
            ],
            [
                'only the box shows them',
                [],
                '───\n❯ first second\n───',
                'first second',
            ],
            ['↑ found nothing', [], '───\n❯ \n───', ''],
        ])(
            '× had pulled the messages, %s: they come back once and the box is emptied',
            async (_what, lines, box, back) => {
                const w = world();
                const chat = w.load();
                let pulling = () => {};
                const old: Record<string, unknown> = {
                    ...w.cx,
                    sleep: () =>
                        new Promise<void>((done) => {
                            pulling = done;
                        }),
                    spawn: (run: (cx: unknown) => unknown) => run(old),
                };
                const over = new Promise<void>((done) =>
                    chat.path.unsend('first', old as never, done),
                );
                await settled();
                boxNow = box;
                written = lines;
                const next = w.load();
                next.path.restore(w.cx as never);
                await settled();
                // the old build's code runs on
                const run = setInterval(() => pulling(), 1);
                await over;
                clearInterval(run);
                const clears = vi
                    .mocked(hc)
                    .mock.calls.filter(
                        ([args]) => args[0] === 'keys' && args[2] !== 'up',
                    );
                expect([
                    next.text(A),
                    clears.length,
                    sendsTo(),
                    w.typers.size,
                ]).toEqual([back, back ? 1 : 0, [], 0]);
            },
        );

        /** the context of a build a reload can end: every use of it throws from then on, as herdr's does */
        function mortal(cx: Record<string, unknown>) {
            let isDead = false;
            const own: Record<string, unknown> = {
                notify: () => {
                    if (isDead) throw new Error('reloaded');
                },
                sleep: async () => {
                    await new Promise((done) => setTimeout(done, 1));
                    if (isDead) throw new Error('reloaded');
                },
                spawn: (run: (cx: unknown) => Promise<unknown>) =>
                    void Promise.resolve(run(own)).catch(() => {}),
                timer: cx.timer,
            };
            return { cx: own as never, die: () => (isDead = true) };
        }

        test('× cut before its ↑: the old build presses nothing, and the messages stay queued', async () => {
            const w = world();
            const old = mortal(w.cx);
            const over = new Promise<void>((done) =>
                w.load().path.unsend('first', old.cx, done),
            );
            old.die();
            w.load().path.restore(w.cx as never);
            await over;
            expect(
                vi.mocked(hc).mock.calls.filter(([args]) => args[0] === 'keys'),
            ).toEqual([]);
        });

        test('× that ends on the reload before the new build looks: the messages still come back', async () => {
            const w = world();
            const old = mortal(w.cx);
            const over = new Promise<void>((done) =>
                w.load().path.unsend('first', old.cx, done),
            );
            await vi.waitFor(
                () =>
                    expect(
                        vi
                            .mocked(hc)
                            .mock.calls.some(([args]) => args[2] === 'up'),
                    ).toBe(true),
                { interval: 1 },
            );
            old.die();
            await over;
            written = popAll('first', 'second');
            // one more reload cuts the build that was ending it
            const cut = mortal(w.cx);
            w.load().path.restore(cut.cx);
            cut.die();
            await settled();
            const next = w.load();
            next.path.restore(w.cx as never);
            await settled();
            expect(next.text(A)).toBe('first\n\nsecond');
        });

        test('a push cut while its mark comes off leaves his words in the quill, once', async () => {
            const w = world();
            const old = mortal(w.cx);
            const chat = w.load();
            chat.quills.apply(A, { text: 'mine', type: 'typed' });
            chat.path.push({ value: () => 'mine' } as never, old.cx);
            old.die();
            await settled();
            const next = w.load();
            next.path.restore(w.cx as never);
            await settled();
            expect([next.text(A), sendsTo()]).toEqual(['mine', []]);
        });

        test('a note still waiting its turn is its draft again, and the old build never sends it', async () => {
            const w = world();
            const chat = w.load();
            w.typers.set('t1', 'orbit');
            const notes = {
                landed: vi.fn(),
                release: async () => ({ line: 'a note' }),
                returned: vi.fn(),
            };
            const over = chat.path.sendNote(
                notes as never,
                'n1',
                0,
                w.cx as never,
            );
            await settled();
            const next = w.load();
            next.path.restore(w.cx as never);
            w.typers.clear();
            await over;
            expect([sendsTo(), next.text(A)]).toEqual([[], '']);
            expect(notes.landed).not.toHaveBeenCalled();
            expect(notes.returned).not.toHaveBeenCalled();
        });

        test.each([
            ['', 'one\n\ntwo'],
            // words marked to join stay first: the turn takes them off the front
            ['marked', 'marked\n\none\n\ntwo'],
        ])(
            'two still waiting come back in his order, «%s» marked in the quill',
            async (marked, back) => {
                const w = world();
                const chat = w.load();
                w.typers.set('t1', 'orbit');
                for (const words of ['one', 'two'])
                    chat.path.push(
                        { value: () => words } as never,
                        w.cx as never,
                    );
                await settled();
                const next = w.load();
                if (marked) {
                    const mark = {
                        at: 0,
                        id: 'j',
                        said: marked,
                        sid: 'a',
                        state: 'pending' as const,
                        thread: A,
                    };
                    next.quills.apply(A, { text: marked, type: 'typed' });
                    next.quills.apply(A, { mark, type: 'marked' });
                }
                next.path.restore(w.cx as never);
                w.typers.clear();
                await settled();
                expect([next.text(A), sendsTo()]).toEqual([back, []]);
            },
        );

        test('a store that refuses writes still sends', async () => {
            const w = world();
            vi.spyOn(w.store, 'setItem').mockImplementation(() => {
                throw new Error('full');
            });
            w.load().path.push(
                { value: () => 'on its way' } as never,
                w.cx as never,
            );
            await vi.waitFor(() => expect(sendsTo()).toHaveLength(1));
        });
    });
});
