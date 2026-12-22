import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { byId } from '../_shared/element-recorder.ts';

const SETTINGS = '/Users/me/.claude/shelf/herdr-settings/settings.json';
const KEYS = '/app/keys.json';
const { boxes, files, hud, said } = vi.hoisted(() => ({
    boxes: [] as {
        fire: (event: string) => void;
        placeholder: string;
        text: string;
    }[],
    files: new Map<string, string>(),
    /** Metal HUD's writes as they landed, and the ones held on their way */
    hud: { landed: [] as string[], waits: [] as (() => void)[] },
    said: [] as string[],
}));
vi.mock('gpui-base', async () => {
    const { element } = await import('../_shared/element-recorder.ts');
    return {
        HoverCard: { new: element },
        Input: { new: element },
        InputState: {
            new: ({ placeholder }: { placeholder: string }) => {
                const on = new Map<string, (e: unknown, cx: unknown) => void>();
                const box = {
                    fire: (event: string) => on.get(event)?.({}, cx),
                    focus: () => {},
                    on: (event: string, run: never) => on.set(event, run),
                    placeholder,
                    set_value: (text: string) => {
                        box.text = text;
                    },
                    text: '',
                    value: () => box.text,
                };
                boxes.push(box);
                return box;
            },
        },
        ScrollHandle: { new: () => ({ scroll_to_item: () => {} }) },
        Textarea: { new: element },
        TextareaState: {
            new: () => ({
                on: () => {},
                set_auto_grow: () => {},
                set_value: () => {},
                value: () => '',
            }),
        },
        h_flex: element,
        v_flex: element,
    };
});
vi.mock('gpui-kit', async () => {
    const { element } = await import('../_shared/element-recorder.ts');
    return { PathBuilder: element, div: element, image: element, svg: element };
});
vi.mock('herdr', () => ({
    appHome: () => '/app',
    closeOverlay: () => {},
    exec: async (_command: string, args: string[]) => {
        if (args[0] === 'write') {
            await new Promise<void>((done) => hud.waits.push(done));
            hud.landed.push(String(args.at(-1)));
        }
        return { code: 0, stderr: '', stdout: '' };
    },
    home: () => '/Users/me',
    keys: () => [],
    notify: ({ title }: { title: string }) => said.push(title),
    readTextFile: async (path: string) => files.get(path) ?? null,
    settings: () => ({}),
    shared: () => null,
    theme: () => new Proxy({}, { get: (_t, name) => `#${String(name)}` }),
    watchFolder: () => new Promise(() => {}),
    writeTextFile: async (path: string, next: string) => {
        files.set(path, next);
    },
}));
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });

const { createSettingsWindow } = await import('./settings-window.js');
const { settingRows } = await import('./settings-model.js');

const cx: Record<string, unknown> = {
    bind_keys: () => {},
    focus_handle: () => ({ focus: () => {}, is_focused: () => false }),
    notify: () => {},
    spawn: (run: (c: unknown) => unknown) => run(cx),
    stop_propagation: () => {},
    timer: { after: () => {} },
};
const settled = async () => {
    for (let i = 0; i < 200; i++) await Promise.resolve();
};
const open = async (page: string) => {
    const made = createSettingsWindow({ overlay: 'o1', page }, cx);
    await settled();
    return made;
};

beforeEach(() => {
    boxes.length = 0;
    files.clear();
    said.length = 0;
});
afterEach(() => vi.clearAllMocks());

describe('the Keys page changes the row he pressed', () => {
    const OURS = 'x-herdr-status.quill';
    const rebound = async (id: string, keystroke: string) => {
        const w = await open('keys');
        const drawn = () => w.render();
        // a recording cap hangs under its hint card, off the tree the ids are looked up in
        const caps = () =>
            [OURS, 'app.palette', 'app.help'].flatMap((action) =>
                ['cmd-k', 'cmd-/', 'cmd-shift-/']
                    .map((key) => `chat-settings-key-${key}-${action}`)
                    .filter((row) => {
                        try {
                            return byId(drawn(), row).has('on_click');
                        } catch {
                            return false;
                        }
                    }),
            );
        const before = caps();
        byId(drawn(), id).handler('on_click')?.({}, cx);
        const after = caps();
        const lit = before.filter((row) => !after.includes(row));
        byId(drawn(), 'chat-settings-keys').handler('on_key_down')?.(
            { keystroke },
            cx,
        );
        await settled();
        return { global: JSON.parse(files.get(KEYS) ?? '{}').global, lit };
    };

    // the hunt's architect-quill 39: both rows showed ⌘K, and the new chord went to herdr's
    test('ours, refused ⌘K by herdr’s own: ours takes the new key, herdr’s stays', async () => {
        files.set(KEYS, JSON.stringify({ global: { 'cmd-k': 'app.palette' } }));
        expect(
            await rebound(`chat-settings-key-cmd-k-${OURS}`, 'cmd-j'),
        ).toEqual({
            global: { 'cmd-j': OURS, 'cmd-k': 'app.palette' },
            lit: [`chat-settings-key-cmd-k-${OURS}`],
        });
    });

    test('one action on two chords: only the chord he pressed moves', async () => {
        const global = { 'cmd-/': 'app.help', 'cmd-shift-/': 'app.help' };
        files.set(KEYS, JSON.stringify({ global }));
        expect(
            await rebound('chat-settings-key-cmd-shift-/-app.help', 'f1'),
        ).toEqual({
            global: { 'cmd-/': 'app.help', f1: 'app.help' },
            lit: ['chat-settings-key-cmd-shift-/-app.help'],
        });
    });

    test('⌘Enter is the quill’s own: its cap takes no press', async () => {
        const w = await open('keys');
        const cap = byId(
            w.render(),
            'chat-settings-key-cmd-enter-x-herdr-chat.send',
        );
        expect(cap.has('on_click')).toBe(false);
    });
});

// the hunt's architect-quill 15: a word box saved past the row's other changes
test('a word changed back while its save is still on its way ends as he left it', async () => {
    const row = settingRows.find((r) => r.control.kind === 'word');
    if (!row) throw new Error('no word row');
    await open('general');
    const box = boxes.find((b) => b.placeholder === String(row.default));
    if (!box) throw new Error('no word box');
    box.text = 'another';
    box.fire('submit');
    box.text = String(row.default);
    box.fire('submit');
    await settled();
    expect(JSON.parse(files.get(SETTINGS) ?? '{}').rows[row.key]).toBe(
        row.default,
    );
    expect(said).toEqual([]);
});

test('two quick Metal HUD presses save in his order, however long the first takes', async () => {
    const w = await open('general');
    for (const _press of [1, 2])
        byId(w.render(), 'chat-settings-chatter.metalHud').handler(
            'on_click',
        )?.({}, cx);
    await settled();
    // the newest write on its way lands first, as a process may
    while (hud.waits.length) {
        hud.waits.pop()?.();
        await settled();
    }
    expect(hud.landed).toEqual(['YES', 'NO']);
    expect(
        JSON.parse(files.get(SETTINGS) ?? '{}').rows['chatter.metalHud'],
    ).toBe(false);
});
