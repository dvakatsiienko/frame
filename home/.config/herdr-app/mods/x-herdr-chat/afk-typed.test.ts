import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

// his typing in the real quill and the real band over a stand-in herdr: what writes the afk-typed press (FRM-755)
type Handler = (event: unknown, cx: unknown) => void;
const { at, make } = vi.hoisted(() => {
    const at = {
        box: {} as Record<string, Handler>,
        clipboard: undefined as string | undefined,
        home: '',
        text: '',
        wrapper: {} as Record<string, Handler>,
    };
    // every element call answers the element; the quill's own modifier handler is kept for a row to fire
    const make = (): unknown => {
        const self: unknown = new Proxy(
            {},
            {
                get:
                    (_t, name) =>
                    (...args: unknown[]) => {
                        if (name === 'on_modifiers_changed')
                            at.wrapper.modifiers = args[0] as Handler;
                        return self;
                    },
            },
        );
        return self;
    };
    return { at, make };
});
vi.mock('./midturn-strip.js', () => ({ midturnStrip: () => 'a strip' }));
vi.mock('gpui-kit', () => ({
    View: class {},
    div: make,
    image: make,
    svg: make,
}));
vi.mock('gpui-base', () => {
    const box = {
        focus: () => {},
        on: (event: string, run: Handler) => {
            at.box[event] = run;
        },
        selected_range: () => ({ end: at.text.length, start: at.text.length }),
        set_auto_grow: () => {},
        set_placeholder: () => {},
        set_selected_range: () => {},
        set_value: (text: string) => {
            at.text = text;
        },
        value: () => at.text,
    };
    return {
        Button: { new: make },
        HoverCard: { new: make },
        Input: { new: make },
        InputState: { new: () => box },
        TextView: { markdown: make },
        Textarea: { new: make },
        TextareaState: { new: () => box },
        h_flex: make,
        v_flex: make,
    };
});
vi.mock('herdr', async () => {
    const { mkdirSync } = await import('node:fs');
    const herdr: Record<string, unknown> = {
        agents: () => [],
        appHome: () => at.home,
        exec: async (_cmd: string, args: string[]) => {
            mkdirSync(String(args[1]), { recursive: true });
            return { code: 0, stderr: '', stdout: '' };
        },
        home: () => at.home,
        layout: () => null,
        notify: () => {},
        readTextFile: (path: string) => readFile(path, 'utf8'),
        settings: () => ({}),
        shared: () => null,
        terminals: () => [],
        theme: () => ({}),
        // herdr's compare-and-swap write: a file changed since its read is refused
        writeTextFile: async (
            path: string,
            text: string,
            was: string | null,
        ) => {
            const now = await readFile(path, 'utf8').catch(() => null);
            if (now !== was) throw new Error('changed since read');
            await writeFile(path, text);
        },
    };
    return herdr;
});
vi.stubGlobal('localStorage', {
    getItem: () => null,
    removeItem: () => {},
    setItem: () => {},
});
const { createBand } = await import('./band-view.js');
const { bandButtons, pendingOf, pressesWaiting } = await import('./band.js');
const { createQuill } = await import('./quill-view.js');

const NOON = 1_000_000;
const noop: unknown = new Proxy(() => undefined, {
    get: () => () => null,
});
// the send path as a quill with nothing sent or held reads it
const sendPath = new Proxy(
    {},
    {
        get: (_t, name) =>
            name === 'magic' || name === 'hold' ? noop : () => null,
    },
);
const cx = {
    bind_keys: () => {},
    notify: () => {},
    read_from_clipboard: () => at.clipboard,
    spawn: (run: (cx: unknown) => unknown) => void run(cx),
    timer: { after: () => {} },
};

let dir: string;
beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'afk-typed-'));
    at.home = dir;
    at.text = '';
    at.clipboard = undefined;
    vi.useFakeTimers({ now: NOON, toFake: ['Date'] });
});
afterEach(() => {
    vi.useRealTimers();
    rmSync(dir, { force: true, recursive: true });
});

/** a chat box drawn once while 💨 is on since a minute ago, his «AFK ends» row at `ends` */
function chatBox(ends = 'letter', file: string | null = null) {
    const band = createBand({
        column: () => 800,
        pid: () => null,
        shownAddress: () => null,
        turnStart: () => null,
    });
    band.applySettings({ 'stash.afk.ends': ends });
    /** 💨 as the stash writes it, `from` when its grace is over */
    const setAfk = (
        on: boolean,
        since = NOON - 60_000,
        from: number | null = on ? since + 30_000 : null,
    ) =>
        band.takeState({
            fleet: {
                afk: { at: since, from, on },
                waker: { at: null, on: false },
            },
            thread: null,
        });
    setAfk(true);
    const quill = createQuill({
        afkTyped: (c: never) => band.typed(c),
        column: () => 800,
        flash: noop,
        isReduced: () => false,
        isTurnRunning: () => false,
        leave: noop,
        messages: () => [],
        pickersView: () => null,
        pressEscape: noop,
        say: noop,
        sendPath: () => sendPath,
        showPictures: noop,
        shownFile: () => file,
        tab: noop,
        threadName: () => 'clio',
    } as never);
    quill.start(cx as never);
    quill.view({ foreground: '#000000' } as never);
    const modifiers = (held: Record<string, boolean>) =>
        at.wrapper.modifiers?.(
            { modifiers: { alt: false, control: false, ...held } },
            cx,
        );
    return {
        change: (text: string) => {
            at.text = text;
            at.box.change?.({}, cx);
        },
        focus: () => at.box.focus?.({}, cx),
        /** 💨 on the band as it draws now */
        isLit: () =>
            band
                .drawn(Date.now())
                .band.buttons.find((b: { key: string }) => b.key === 'afk')
                ?.isOn,
        modifiers,
        pasteFile: () => at.box.paste_other?.({}, cx),
        quill,
        setAfk,
    };
}

const presses = async () => {
    // the press is written after a mkdir and a read of its own
    await new Promise((done) => setTimeout(done, 30));
    try {
        return readFileSync(
            join(dir, '.claude/shelf/band-presses/band.jsonl'),
            'utf8',
        )
            .split('\n')
            .filter(Boolean)
            .map((line) => JSON.parse(line));
    } catch {
        return [];
    }
};
const press = expect.objectContaining({ button: 'afk-typed', on: false });

describe('💨 on the band goes off at the letter that ends it (FRM-755)', () => {
    test('off at once, and still off once the stash wrote it', async () => {
        const box = chatBox();
        expect(box.isLit()).toBe(true);
        box.change('h');
        expect(box.isLit()).toBe(false);
        box.setAfk(false, NOON);
        expect(box.isLit()).toBe(false);
        // on again right after, by a press of his: the old letter dims nothing
        box.setAfk(true, NOON + 1_000);
        expect(box.isLit()).toBe(true);
    });

    test('a letter inside the grace leaves it lit', () => {
        const box = chatBox();
        box.setAfk(true, NOON - 10_000);
        box.change('h');
        expect(box.isLit()).toBe(true);
    });

    test('with no answer it is back, only after the slowest poll', () => {
        const box = chatBox();
        box.change('h');
        const seen = [20_000, 31_000, 36_000].map((ms) => {
            vi.setSystemTime(NOON + ms);
            return box.isLit();
        });
        expect(seen).toEqual([false, false, true]);
    });

    test('at «on send» a letter changes nothing', () => {
        const box = chatBox('send');
        box.change('h');
        expect(box.isLit()).toBe(true);
    });

    test('a press that could not be written lights it again', async () => {
        const box = chatBox();
        at.home = '/dev/null';
        box.change('h');
        expect(box.isLit()).toBe(false);
        await vi.waitFor(() => expect(box.isLit()).toBe(true));
    });

    test('a letter in another chat window dims this one too, by the press file', () => {
        const line = `${JSON.stringify({ at: NOON, button: 'afk-typed', on: false })}\n`;
        const fleet = (from: number | null) => ({
            afk: { at: NOON - 60_000, from, on: true },
            waker: { at: null, on: false },
        });
        const off = (from: number | null, now: number) => {
            const read = bandButtons({
                fleet: fleet(from),
                isDeckShown: true,
                override: { isOn: false },
            });
            return pressesWaiting(
                {},
                pendingOf(line, null, now),
                read,
                now,
                fleet(from),
            ).afk?.on;
        };
        expect([
            off(NOON - 30_000, NOON + 30_000),
            off(NOON + 1, NOON),
            off(null, NOON),
            off(NOON - 30_000, NOON + 36_000),
        ]).toEqual([false, undefined, undefined, undefined]);
    });
});

describe('«AFK ends at the first letter» writes one afk-typed press (FRM-755 exits 1–3)', () => {
    test('the first letter writes one press asking afk off, the letters after it none', async () => {
        const box = chatBox();
        box.change('h');
        vi.setSystemTime(NOON + 200);
        box.change('hi');
        expect(await presses()).toEqual([press]);
    });

    test('a letter inside his grace leaves the next one, once he is back, its own press', async () => {
        const box = chatBox();
        box.change('i');
        await presses();
        // the stash kept 💨 on: the letter was inside the grace
        vi.setSystemTime(NOON + 10 * 60_000);
        box.change('ib');
        expect(await presses()).toEqual([press, press]);
    });

    test('typing on through the grace asks once, and again only after a pause of 30 s', async () => {
        const box = chatBox();
        for (let s = 0; s <= 60; s += 10) {
            vi.setSystemTime(NOON + s * 1000);
            box.change('x'.repeat(s + 1));
        }
        expect(await presses()).toEqual([press]);
        // 30 s after his last letter he is coming back, a moment sooner still typing on
        vi.setSystemTime(NOON + 89_999);
        box.change('x'.repeat(80));
        expect(await presses()).toEqual([press]);
        vi.setSystemTime(NOON + 119_999);
        box.change('x'.repeat(81));
        expect(await presses()).toEqual([press, press]);
    });

    test('a period with 💨 off writes none, and the next period its own', async () => {
        const box = chatBox();
        box.change('h');
        await presses();
        box.setAfk(false);
        vi.setSystemTime(NOON + 60_000);
        box.change('hi');
        expect(await presses()).toEqual([press]);
        box.setAfk(true, NOON + 61_000);
        vi.setSystemTime(NOON + 62_000);
        box.change('hi!');
        expect(await presses()).toEqual([press, press]);
    });

    test('a paste under ⌘ writes one press', async () => {
        const box = chatBox();
        at.clipboard = 'pasted words';
        box.modifiers({ platform: true });
        box.change('pasted words');
        expect(await presses()).toEqual([press]);
    });

    // a paste whose letters meet the ones around it: what changed is a shifted or cut stretch of it (sixth sense, round 1)
    test.each([
        [
            'before a word that starts the same',
            'hello world',
            'wow ',
            'hello wow world',
        ],
        ['over a selection that starts the same', 'abc', 'abd', 'abd'],
        [
            'over a selection that ends the same',
            'say abc now',
            'xbc',
            'say xbc now',
        ],
        ['at the end', 'one ', 'one ', 'one one '],
        ['with a line break from another app', 'a', 'x\r\ny', 'ax\ny'],
        ['in the middle of twins', 'aa', 'aba', 'aabaa'],
    ])('a paste under ⌘ %s writes one press', async (_what, was, clip, now) => {
        const box = chatBox();
        box.setAfk(false);
        box.change(was);
        box.setAfk(true, NOON - 60_000);
        vi.setSystemTime(NOON + 60_000);
        at.clipboard = clip;
        box.modifiers({ platform: true });
        box.change(now);
        expect(await presses()).toEqual([press]);
    });

    test.each([
        ['a deletion that leaves the clipboard’s words', 'abab', 'ab', 'ab'],
        [
            'an undo that changes the words after them',
            'ab cd gh',
            'x',
            'ab x ef',
        ],
        [
            'an undo that changes the words before them',
            'ab gh cd',
            'x',
            'zz x cd',
        ],
        ['an undo that doubles what lay around them', 'aba', 'x', 'abxba'],
        ['an undo that brings other words back', 'one', 'zzz', 'one two'],
        [
            'a redo beside the clipboard’s words',
            'zzz one',
            'zzz',
            'zzz one two',
        ],
    ])('%s under ⌘ writes none', async (_what, was, clip, now) => {
        const box = chatBox();
        box.setAfk(false);
        box.change(was);
        box.setAfk(true, NOON - 60_000);
        vi.setSystemTime(NOON + 60_000);
        at.clipboard = clip;
        box.modifiers({ platform: true });
        box.change(now);
        expect(await presses()).toEqual([]);
    });

    test('a restored draft writes none, and the letter after it is counted from it', async () => {
        const box = chatBox('letter', '/t/a.jsonl');
        box.quill.quills.apply('/t/a.jsonl', {
            text: 'kept words',
            type: 'typed',
        });
        at.text = '';
        box.quill.showDraft();
        expect(at.text).toBe('kept words');
        box.change(at.text);
        expect(await presses()).toEqual([]);
        box.change(`${at.text}!`);
        expect(await presses()).toEqual([press]);
    });

    test('a pasted picture writes one press', async () => {
        chatBox().pasteFile();
        expect(await presses()).toEqual([press]);
    });

    test.each(['platform', 'control', 'alt'])(
        'text a %s chord adds writes none',
        async (key) => {
            const box = chatBox();
            box.modifiers({ [key]: true });
            box.change('z');
            expect(await presses()).toEqual([]);
        },
    );

    test('a ⌘ let go in another app does not hold back his next letter', async () => {
        const box = chatBox();
        box.modifiers({ platform: true });
        box.focus();
        box.change('h');
        expect(await presses()).toEqual([press]);
    });

    test('a change with the same words (an arrow, Tab) writes none', async () => {
        const box = chatBox();
        box.change('');
        expect(await presses()).toEqual([]);
    });

    test('Enter clearing the box writes none', async () => {
        const box = chatBox('letter');
        box.quill.quills.apply(null, { text: 'done', type: 'typed' });
        box.change('');
        expect(await presses()).toEqual([]);
    });

    test('at «on send» a letter writes none', async () => {
        chatBox('send').change('h');
        expect(await presses()).toEqual([]);
    });
});
