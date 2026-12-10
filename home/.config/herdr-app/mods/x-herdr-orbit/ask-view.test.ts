import {
    mkdirSync,
    mkdtempSync,
    realpathSync,
    symlinkSync,
    unlinkSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
    afterAll,
    beforeAll,
    beforeEach,
    describe,
    expect,
    test,
    vi,
} from 'vitest';

import { macExec } from '../_shared/mac-exec.ts';
import {
    type PressEvent,
    type PressRecord,
    next,
    pressState,
} from '../_shared/press.js';

// FRM-620 slice 7: the card as it draws, on a stand-in for herdr's elements that keeps each call and child
type Drawn = {
    args: unknown[];
    calls: Map<string, unknown[]>;
    kids: unknown[];
    kind: string;
};
const at = vi.hoisted(() => ({
    home: '/Users/me',
    opened: [] as string[][],
    urls: [] as string[],
    zoom: 1,
}));
const { element } = vi.hoisted(() => ({
    element: (kind: string, ...args: unknown[]) => {
        const drawn = {
            args,
            calls: new Map(),
            kids: [] as unknown[],
            kind,
        };
        const self: unknown = new Proxy(drawn, {
            get(_t, name: string) {
                if (name in drawn) return drawn[name as keyof typeof drawn];
                if (name === 'child' || name === 'children')
                    return (c: unknown) => {
                        drawn.kids.push(
                            ...(name === 'child' ? [c] : (c as unknown[])),
                        );
                        return self;
                    };
                if (name === 'when')
                    return (is: boolean, then: (el: unknown) => unknown) =>
                        is ? then(self) : self;
                return (...a: unknown[]) => {
                    drawn.calls.set(name, a);
                    return self;
                };
            },
        });
        return self;
    },
}));
vi.mock('gpui-kit', () => ({
    div: () => element('div'),
    image: (rel: string) => element('image', rel),
}));
vi.mock('gpui-base', () => ({
    Button: { new: (id: string) => element('button', id) },
    TextView: {
        markdown: (id: string, text: string) => element('text', id, text),
    },
    h_flex: () => element('row'),
    v_flex: () => element('column'),
}));
vi.mock('fs/promises', () => ({ mkdir: vi.fn(), unlink: vi.fn() }));
vi.mock('herdr', () => ({
    appHome: () => '/app',
    exec: async (program: string, args: string[]) => {
        if (program === 'open') {
            at.opened.push(args);
            return { code: 0, stdout: '' };
        }
        return macExec(program, args);
    },
    home: () => at.home,
    layout: () => null,
    run: vi.fn(),
    setShared: vi.fn(),
    settings: () => ({ zoom: at.zoom }),
    shared: () => null,
    theme: () => ({}),
}));

const { createCardFiles } = await import('./card-files.js');
const { createOrbitView } = await import('./orbit-view.js');
const { asksOf } = await import('./session-state.js');
const { CARD_DEFAULTS, cardLooks } = await import('./orbit-cards.js');

const theme = new Proxy({}, { get: (_t, name) => name }) as never;
// the stash's own rows: one sent in three parts, one the old way
const [look, plain] = asksOf({
    asks: [
        {
            body: 'it **opens** `it`:\n- one\n- two',
            id: 'o12',
            kind: 'look',
            pick: 'both work',
            text: 'look: 🐑 path links\n\nit **opens** `it`:\n- one\n- two',
            title: '🐑 path links',
        },
        { id: 'o3', pick: 'push it', text: 'push **FRM-1**' },
    ],
});
const row = {
    asks: [look, plain],
    name: '🦉🪽 clio: wing 1',
    sid: 's1',
} as never;
const press = vi.fn();
const files = createCardFiles({ audioApp: () => 'VLC' });
let looks = CARD_DEFAULTS;
const deps = {
    cards: () => looks,
    chipsOf: () => [],
    files: () => files,
    keyNotes: () => new Map(),
    press,
    pressStateOf: () => 'open',
    presses: () => new Map(),
    steers: () => new Map(),
    tabAt: () => new Map(),
    updated: () => new Set(['s1:o12']),
};
const view = createOrbitView(deps as never);

const all = (el: unknown): Drawn[] => {
    const d = el as Drawn;
    return d?.calls ? [d, ...d.kids.flatMap(all)] : [];
};
const find = (card: unknown, id: string) => {
    const hit = all(card).find(
        (d) => d.calls.get('id')?.[0] === id || d.args[0] === id,
    );
    if (!hit) throw new Error(`${id} is not drawn`);
    return hit;
};
const ids = (card: unknown) =>
    all(card).map((d) => d.calls.get('id')?.[0] ?? d.args[0]);
const cx = () => ({
    notify: vi.fn(),
    // herdr's own throws on any other scheme
    open_url: (url: string) => {
        if (!/^https?:/.test(url)) throw new TypeError(url);
        at.urls.push(url);
    },
    spawn: (job: (cx: unknown) => Promise<unknown>) => job(cx()),
    stop_propagation: vi.fn(),
    timer: { after: vi.fn() },
    write_to_clipboard: vi.fn(),
});
/** a handler the element was given, called as herdr would */
const fire = (d: Drawn, name: string, e: unknown, c: unknown) => {
    const handler = d.calls.get(name)?.at(-1);
    if (typeof handler !== 'function') throw new Error(`no ${name}`);
    return handler(e, c);
};
/** every element that reports its width gets the one it would draw at, window pixels as herdr reports them */
const measure = (
    ask: unknown,
    widths: { card: number; pill: number; title: number },
) => {
    for (const d of all(view.ask(theme, row, ask as never))) {
        const id = String(d.calls.get('id')?.[0]);
        const width = id.startsWith('head-')
            ? widths.card - 24
            : id.startsWith('id-')
              ? widths.pill
              : id.startsWith('title-width-')
                ? widths.title
                : null;
        if (width !== null && d.calls.has('on_size_change'))
            fire(
                d,
                'on_size_change',
                {
                    height: (id.startsWith('id-') ? 18 : 24) * at.zoom,
                    width: width * at.zoom,
                },
                cx(),
            );
    }
    return view.ask(theme, row, ask as never);
};
/** the card as it draws once its widths are known */
const drawn = (ask: unknown, card = 480) =>
    measure(ask, { card, pill: 60, title: 110 });

beforeEach(() => {
    at.zoom = 1;
    at.opened.length = 0;
    at.urls.length = 0;
});

describe('an ask in three parts', () => {
    test('its title is bold on one line he can select, a look’s 👀 first', () => {
        const title = find(drawn(look), 'title-s1:o12');
        expect(title.args[1]).toBe('**👀 🐑 path links**');
        expect(title.calls.has('selectable')).toBe(true);
    });

    test('a title past the edge is one line ending in «…», whole in its tooltip', () => {
        const cut = find(drawn(look, 160), 'title-cut-s1:o12');
        expect(cut.calls.has('text_ellipsis')).toBe(true);
        expect(cut.calls.has('whitespace_nowrap')).toBe(true);
        expect(cut.calls.has('font_bold')).toBe(true);
        expect(cut.calls.get('tooltip')).toEqual(['👀 🐑 path links']);
    });

    test('a new title of the same width, which herdr does not report, stays whole', () => {
        drawn(look);
        const renamed = { ...(look as object), title: '🐑 links path' };
        const card = view.ask(theme, row, renamed as never);
        expect(find(card, 'title-s1:o12').args[1]).toBe('**👀 🐑 links path**');
    });

    test('its body is small markdown, a step smaller than the title', () => {
        const card = drawn(look);
        const body = find(card, 'body-s1:o12');
        expect(body.args[1]).toBe('it **opens** `it`\\:\n\n- one\n- two');
        expect(body.calls.get('text_color')).toEqual(['foreground']);
        expect(body.calls.get('text_size')?.[0]).toBeLessThan(
            find(card, 'title-s1:o12').calls.get('text_size')?.[0] as number,
        );
    });

    test('a path in its title or body reads as the file’s name', () => {
        const named = {
            ...(look as object),
            body: 'read /tmp/x/notes.md',
            title: '🐑 /tmp/x/a.md',
        };
        const card = drawn(named);
        expect(find(card, 'body-s1:o12').args[1]).toBe('read notes\\.md');
        expect(find(card, 'title-s1:o12').args[1]).toBe('**👀 🐑 a\\.md**');
    });

    test('its area is a pill just left of the id pill, sized like it, its emoji not again in the title', () => {
        const areaed = { ...(look as object), area: 'herdr', areaEmoji: '🐑' };
        const card = drawn(areaed);
        const tag = find(card, 'area-s1:o12');
        const pill = find(card, 'id-s1:o12');
        expect(tag.kids).toEqual(['🐑 herdr']);
        expect(ids(find(card, 'head-s1:o12'))).not.toContain('area-s1:o12');
        // the id pill's right, its 60 px, then a 6 px gap
        expect(tag.calls.get('right')).toEqual([76]);
        expect(tag.calls.get('top')).toEqual(pill.calls.get('top'));
        for (const call of ['px', 'rounded', 'text_size', 'border_color'])
            expect(tag.calls.get(call)).toEqual(pill.calls.get(call));
        expect(find(card, 'title-s1:o12').args[1]).toBe('**👀 path links**');
        expect(ids(drawn(look))).not.toContain('area-s1:o12');
    });

    test('the title ends before both pills', () => {
        const areaed = { ...(look as object), area: 'herdr', areaEmoji: '🐑' };
        const bare = find(drawn(look), 'head-s1:o12').calls.get('pr')?.[0];
        const withArea = find(drawn(areaed), 'head-s1:o12').calls.get(
            'pr',
        )?.[0];
        expect(Number(withArea) - Number(bare)).toBeGreaterThan(6);
    });

    test('a quoted command in its pick wraps inside the card, monospace and grey, the ➡️ first', () => {
        const command = `x thread rename 'a' 'b' ${'c'.repeat(120)}`;
        const card = drawn(
            { ...(look as object), pick: `run \`${command}\`` },
            220,
        );
        const pick = find(card, 'pick-s1:o12');
        expect(pick.kids[0]).toMatchObject({ kids: ['➡️'] });
        const body = pick.kids[1] as Drawn;
        expect(body.calls.has('min_w')).toBe(true);
        const shown = find(card, 'pick-command-s1:o12');
        // whole, its quotes literal: markdown reads none of its signs
        expect(shown.args[1]).toBe(
            `x thread rename \\'a\\' \\'b\\' ${'c'.repeat(120)}`,
        );
        expect(shown.calls.get('font_family')).toEqual(['JetBrains Mono']);
        expect(shown.calls.get('text_color')).toEqual(['muted']);
        expect(shown.calls.has('whitespace_nowrap')).toBe(false);
        expect(find(card, 'pick-words-s1:o12').args[1]).toBe('run');
    });

    test('its pick is the grey ➡️ line', () => {
        const pick = find(drawn(look), 'pick-s1:o12');
        expect(pick.args[1]).toBe('➡️ both work');
        expect(pick.calls.get('text_color')).toEqual(['muted']);
    });
});

test('an ask sent the old way draws as before: its id first, its text, its pick bare', () => {
    const card = drawn(plain);
    expect(find(card, 'ask-s1:o3').args[1]).toMatch(/^\s+push \*\*FRM-1\*\*$/);
    expect(find(card, 'ask-s1:o3-label').kids).toEqual(['o3']);
    expect(find(card, 'pick-s1:o3').args[1]).toBe('push it');
    expect(ids(card)).not.toContain('id-s1:o3');
});

test('a relayed ask names who started it on one muted line with no tooltip; a session’s own ask has no line', () => {
    const [relayed] = asksOf({
        asks: [
            {
                from: { line: '🐦‍⬛ crow' },
                id: 'o4',
                pick: 'ok',
                text: 'a crow note',
            },
        ],
    });
    const card = drawn(relayed);
    const origin = find(card, 'origin-s1:o4');
    expect(origin.kids).toEqual(['🐦‍⬛ crow']);
    const holder = all(card).find((d) => d.kids.includes(origin as never));
    for (const d of [origin, holder])
        expect(d?.calls.has('tooltip')).toBe(false);
    expect(ids(drawn(plain))).not.toContain('origin-s1:o3');
});

describe('the id pill', () => {
    test('sits over the card’s far top right, its id plain in every thread, 🆕 first', () => {
        const pill = find(drawn(look), 'id-s1:o12');
        expect(pill.kids).toEqual(['🆕 o12']);
        expect(pill.calls.get('tooltip')).toEqual(['copy']);
        expect([...pill.calls.keys()]).toEqual(
            expect.arrayContaining(['absolute', 'top', 'right']),
        );
    });

    test('a press copies the bare id and goes no further than the pill', () => {
        const pill = find(drawn(look), 'id-s1:o12');
        const [down, click] = [cx(), cx()];
        fire(pill, 'on_mouse_down', {}, down);
        fire(pill, 'on_click', {}, click);
        expect(click.write_to_clipboard).toHaveBeenCalledWith('o12');
        expect(down.stop_propagation).toHaveBeenCalled();
        expect(click.stop_propagation).toHaveBeenCalled();
        expect(press).not.toHaveBeenCalled();
        // the ✓ takes the id's own width
        const ticked = find(view.ask(theme, row, look as never), 'id-s1:o12');
        expect(ticked.kids).toEqual(['✓']);
        expect(ticked.calls.get('w')).toEqual([60]);
    });
});

// FRM-654 exit 1: each code span and fenced block one press, a path still its open row
describe('the copy presses', () => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'ask-copy-')));
    writeFileSync(join(dir, 'brief.md'), '');
    const body = `run \`git status -s\` first:\n\`\`\`sh\nbun test\nbun lint\n\`\`\`\nthe brief: ${dir}/brief.md`;
    const copyAsk = {
        ...(look as object),
        body,
        id: 'o7',
        pick: 'yes, run `x lane push --apply`',
        text: `look: 🐑 path links\n\n${body}`,
    };

    test('a span and a block in the body and a span in the pick each draw one, the path keeps its row', async () => {
        await files.look([{ asks: [copyAsk] }] as never);
        const card = drawn(copyAsk);
        expect(
            find(card, 'copy-s1:o7-0').kids.flatMap((k) => (k as Drawn).kids),
        ).toEqual(['📋 copy', 'git status -s']);
        expect(
            find(card, 'copy-s1:o7-1').kids.flatMap((k) => (k as Drawn).kids),
        ).toEqual(['📋 copy', 'bun test', '+1 line']);
        expect(find(card, 'copy-s1:o7-2').calls.get('tooltip')).toEqual([
            'copy',
        ]);
        expect(ids(card)).not.toContain('copy-s1:o7-3');
        expect(ids(card)).toContain('chip-s1:o7-0');
    });

    test('a press copies the exact text, its ✓ gone after the moment', () => {
        const ends: (() => void)[] = [];
        const clock = {
            ...cx(),
            timer: {
                after: (ms: number, end: (c: unknown) => void) => {
                    expect(ms).toBe(1500);
                    ends.push(() => end(cx()));
                },
            },
        };
        fire(find(drawn(copyAsk), 'copy-s1:o7-1'), 'on_click', {}, clock);
        expect(clock.write_to_clipboard).toHaveBeenCalledWith(
            'bun test\nbun lint',
        );
        const mark = () =>
            (
                find(view.ask(theme, row, copyAsk as never), 'copy-s1:o7-1')
                    .kids[0] as Drawn
            ).kids;
        expect(mark()).toEqual(['✓ copied']);
        ends[0]?.();
        expect(mark()).toEqual(['📋 copy']);
    });

    test('a press in the pick ticks nothing and goes no further than itself', () => {
        const [down, click] = [cx(), cx()];
        const pressCopy = find(drawn(copyAsk), 'copy-s1:o7-2');
        fire(pressCopy, 'on_mouse_down', {}, down);
        fire(pressCopy, 'on_click', {}, click);
        expect(click.write_to_clipboard).toHaveBeenCalledWith(
            'x lane push --apply',
        );
        expect(down.stop_propagation).toHaveBeenCalled();
        expect(click.stop_propagation).toHaveBeenCalled();
        expect(press).not.toHaveBeenCalled();
    });

    test('a fenced block in the body stays a fence herdr draws as code, never as words', () => {
        const card = drawn(copyAsk);
        const texts = all(card)
            .filter((d) => d.kind === 'text')
            .map((d) => String(d.args[1]));
        expect(texts.filter((t) => t.includes('\\`'))).toEqual([]);
        expect(find(card, 'body-s1:o7-1').args[1]).toBe(
            '```sh\nbun test\nbun lint\n```',
        );
        expect(find(card, 'body-s1:o7').args[1]).toBe(
            'run `git status -s` first\\:',
        );
    });

    test('⌘⇧C in its steer box copies the first code, the ✓ on that press', () => {
        const c = cx();
        expect(view.copyFirst(c as never, row, copyAsk as never)).toBe(
            'git status -s',
        );
        expect(c.write_to_clipboard).toHaveBeenCalledWith('git status -s');
        const mark = (
            find(view.ask(theme, row, copyAsk as never), 'copy-s1:o7-0')
                .kids[0] as Drawn
        ).kids;
        expect(mark).toEqual(['✓ copied']);
        const none = cx();
        expect(view.copyFirst(none as never, row, plain as never)).toBeNull();
        expect(none.write_to_clipboard).not.toHaveBeenCalled();
    });

    test('an ask with no code span draws no copy row', () => {
        expect(
            ids(drawn(plain)).some((id) => String(id).startsWith('copies-')),
        ).toBe(false);
    });
});

// FRM-723:W23, dima's shot of 9 Dec: two files an ask named in code spans offered only a copy
describe('a file in a code span opens', () => {
    const repo = realpathSync(mkdtempSync(join(tmpdir(), 'ask-span-')));
    const cwd = join(repo, '_clio');
    beforeAll(() => {
        at.home = repo;
    });
    afterAll(() => {
        at.home = '/Users/me';
    });
    for (const dir of ['_clio/notes', 'rules', 'a', 'b'])
        mkdirSync(join(repo, dir), { recursive: true });
    for (const file of [
        '_clio/notes/today.md',
        'rules/fleet-identity.md',
        'rules/brief.md',
        'rules/Brewfile',
        'a/twice.md',
        'b/twice.md',
    ])
        writeFileSync(join(repo, file), '');
    for (const args of [
        ['init', '-q'],
        ['add', '.'],
    ])
        macExec('git', ['-C', repo, ...args]);
    // written since, in no commit
    for (const file of [
        '_clio/here-too.md',
        'a/here-too.md',
        'a/My File.md',
        'b/fresh.md',
    ])
        writeFileSync(join(repo, file), '');
    /** the openers and the copy presses a card draws for one code span, in the part of the ask it stands in */
    const doors = async (span: string, part: 'title' | 'body' | 'pick') => {
        const said = { body: 'words', pick: 'go', title: 'a title' };
        said[part] = `see \`${span}\` first`;
        const ask = {
            ...(look as object),
            ...said,
            id: 'o8',
            text: `${said.title}\n\n${said.body}`,
        };
        const thread = { asks: [ask], cwd, name: 'clio', sid: 's1' };
        await files.look([thread] as never);
        const card = view.ask(theme, thread as never, ask as never);
        const drawnIds = ids(card).map(String);
        return {
            copies: drawnIds.filter((id) => id.startsWith('copy-')).length,
            rows: drawnIds
                .filter((id) => id.startsWith('chip-'))
                .map((id) => find(card, id).kids.join(' ')),
        };
    };

    describe.each(['title', 'body', 'pick'] as const)('in the %s', (part) => {
        test.each([
            ['an absolute path', `${repo}/rules/brief.md`, '📄 brief.md'],
            ['a path with a line', `${repo}/rules/brief.md:12`, '📄 brief.md'],
            [
                'a file with no extension',
                `${repo}/rules/Brewfile`,
                '📄 Brewfile',
            ],
            [
                'a path from the thread’s folder',
                'notes/today.md',
                '📄 today.md',
            ],
            ['a folder', `${repo}/rules/`, '📁 rules'],
            ['a path from his home', '~/rules/brief.md', '📄 brief.md'],
            [
                'a path with an escaped space',
                `${repo}/a/My\\ File.md`,
                '📄 My File.md',
            ],
            ['a name one new file has', 'fresh.md', '📄 fresh.md'],
            [
                'a name one file in its repo has',
                'fleet-identity.md',
                '📄 fleet-identity.md',
            ],
        ])('%s has one opener and no copy press', async (_what, span, row) => {
            expect(await doors(span, part)).toEqual({ copies: 0, rows: [row] });
        });

        test.each([
            ['a name several files have', 'twice.md'],
            [
                'a name several files have, one in the thread’s folder',
                'here-too.md',
            ],
            ['a command', 'bun test rules/brief.md'],
            ['a command on a whole path', `cat ${repo}/rules/brief.md`],
            ['a word a folder shares', 'notes'],
            ['a path to no file', `${repo}/rules/gone.md`],
        ])('%s has one copy press and no row', async (_what, span) => {
            expect(await doors(span, part)).toEqual({ copies: 1, rows: [] });
        });
    });

    test('a name is looked for again as its files change, and a new answer is drawn', async () => {
        const named = 'later.md';
        const thread = {
            asks: [
                {
                    ...(look as object),
                    text: `see \`${named}\` and \`${repo}/rules/${named}\``,
                },
            ],
            cwd,
            name: 'clio',
            sid: 's1',
        };
        expect((await doors(named, 'body')).rows).toEqual([]);
        writeFileSync(join(repo, 'rules', named), '');
        expect(await files.look([thread] as never)).toBe(true);
        expect((await doors(named, 'body')).rows).toEqual([`📄 ${named}`]);
        writeFileSync(join(repo, 'a', named), '');
        // the paths are the same as before: the name's own answer is what changed
        expect(await files.look([thread] as never)).toBe(true);
        expect((await doors(named, 'body')).rows).toEqual([]);
    });

    test('⌘⇧C copies the first text that still has a press', async () => {
        const ask = {
            ...(look as object),
            body: `\`${repo}/rules/brief.md\` then \`git status\``,
            id: 'o8',
        };
        const thread = { asks: [ask], cwd, name: 'clio', sid: 's1' };
        const c = cx();
        const said = { ...ask, text: ask.body };
        await files.look([{ ...thread, asks: [said] }] as never);
        expect(view.copyFirst(c as never, thread as never, said as never)).toBe(
            'git status',
        );
    });
});

// FRM-723:W23: he ticked an ask that still read as open
describe('an ask his press is on', () => {
    const colors = new Proxy(
        {},
        {
            get: (_t, name) =>
                ({ ansi2: '#22803c', ansi4: '#2563eb', solid: '#111111' })[
                    String(name)
                ] ?? '#ffffff',
        },
    ) as never;
    /** what tells a card from an open one, as his presses and each read of the shelf leave it */
    const look = (events: PressEvent[], mark: string | null = null) => {
        const record = events.reduce<PressRecord | null>(next, null);
        const unpress = vi.fn();
        const own = createOrbitView({
            ...deps,
            pressStateOf: () => pressState(record),
            unpress,
        } as never);
        const card = own.ask(colors, row, { ...plain, mark } as never);
        return {
            bg: (card as never as Drawn).calls.get('bg')?.[0],
            buttons: ['tick', 'replay'].map((id) => {
                const { calls } = find(card, `${id}-s1:o3`);
                return [calls.get('bg')?.[0], calls.get('opacity')?.[0]];
            }),
            edge: (card as never as Drawn).calls.get('border_color')?.[0],
            label: ['tick', 'replay'].map((id) =>
                find(card, `${id}-s1:o3`).kids.join(''),
            ),
            press: () =>
                fire(
                    find(card, 'tick-s1:o3'),
                    'on_click',
                    {},
                    {
                        ...cx(),
                        spawn: (job: (c: unknown) => unknown) => job(cx()),
                    },
                ),
            unpress,
        };
    };
    const read = (over: object) =>
        ({
            isGone: false,
            isLocked: false,
            mark: null,
            pending: null,
            type: 'shelfRead',
            ...over,
        }) as PressEvent;
    const pressed = (verdict: 'tick' | 'replay'): PressEvent[] => [
        read({}),
        { at: 1, type: 'pressed', verdict },
    ];

    test('reads ticked from the press on, through every step until a turn took it', () => {
        const steps = [
            { at: 1, type: 'writeOk' } as PressEvent,
            // a read that began before the write
            read({}),
            read({ pending: 'tick' }),
            read({ mark: 'accepted' }),
        ];
        const open = look([read({})]);
        expect(open.label).toEqual(['🛎️', '🔁']);
        for (let i = 0; i <= steps.length; i++) {
            const now = look([...pressed('tick'), ...steps.slice(0, i)]);
            expect(now.label).toEqual(['🍕', '🔁']);
            expect(now.edge).not.toBe(open.edge);
            expect(now.bg).toBe(open.bg);
            expect(now.buttons).toEqual(open.buttons);
        }
        const taken = look(
            [...pressed('tick'), read({ isLocked: true, mark: 'accepted' })],
            'accepted',
        );
        expect(taken.label).toEqual(['😋', '🔁']);
        expect(taken.edge).toBe(look(pressed('tick')).edge);
        // black and white, unfaded, in every state (dima, 10 Dec)
        expect(taken.buttons).toEqual(open.buttons);
        expect(open.buttons).toEqual([
            ['#111111', undefined],
            ['#ffffff', undefined],
        ]);
    });

    test('a replayed one reads so in a hue of its own', () => {
        const replayed = look(pressed('replay'));
        expect(replayed.label).toEqual(['🛎️', '🍕']);
        expect(replayed.edge).not.toBe(look(pressed('tick')).edge);
        expect(replayed.buttons).toEqual(look([read({})]).buttons);
    });

    test('his second press takes a tick back', () => {
        const ticked = look(pressed('tick'));
        ticked.press();
        expect(ticked.unpress).toHaveBeenCalledTimes(1);
    });
});

test('three threads with an o1 each read o1, and a press reaches its own thread', () => {
    const open = { ...(look as object), id: 'o1' };
    for (const [sid, name] of [
        ['main', '🦉 clio'],
        ['wing', '🦉🪽 clio: wing 1'],
        ['herdr', '⚡ 🔧 herdr'],
    ]) {
        const thread = { asks: [open], name, sid } as never;
        const card = view.ask(theme, thread, open as never);
        const pill = find(card, `id-${sid}:o1`);
        expect(pill.kids).toEqual(['o1']);
        const copy = cx();
        fire(pill, 'on_click', {}, copy);
        expect(copy.write_to_clipboard).toHaveBeenCalledWith('o1');
        const old = { id: 'o1', pick: 'go', text: 'old' };
        const oldCard = view.ask(theme, thread, old as never);
        expect(find(oldCard, `ask-${sid}:o1-label`).kids).toEqual(['o1']);
        press.mockClear();
        fire(find(card, `tick-${sid}:o1`), 'on_click', {}, cx());
        expect(press.mock.calls.map(([, row]) => row.sid)).toEqual([sid]);
    }
    press.mockClear();
});

test('a second copy keeps its ✓ its own whole moment', () => {
    const ends: (() => void)[] = [];
    const clock = {
        ...cx(),
        timer: {
            after: (_ms: number, end: (c: unknown) => void) =>
                ends.push(() => end(cx())),
        },
    };
    const pill = () => find(view.ask(theme, row, look as never), 'id-s1:o12');
    fire(pill(), 'on_click', {}, clock);
    fire(pill(), 'on_click', {}, clock);
    ends[0]?.();
    expect(pill().kids).toEqual(['✓']);
    ends[1]?.();
    expect(pill().kids).toEqual(['🆕 o12']);
});

// exit 3: a 45-char title and a three-digit id at each width, zoomed or not
describe.each([1, 0.8, 1.5])('at herdr’s zoom %f', (zoom) => {
    const long = {
        ...(look as object),
        id: 'o123',
        title: `🐑 ${'m'.repeat(43)}`,
    };
    test.each([
        [240, 62, true],
        [420, 62, true],
        [504, 96, true],
        [520, 62, false],
        [640, 96, false],
    ])(
        'in a card %i wide the title ends before a pill of %i',
        (card, pill, isCut) => {
            at.zoom = zoom;
            const el = measure(long, { card, pill, title: 420 });
            const padding = find(el, 'head-s1:o123').calls.get(
                'pr',
            )?.[0] as number;
            const right = find(el, 'id-s1:o123').calls.get(
                'right',
            )?.[0] as number;
            const titleEnd = card - 12 - padding;
            expect(card - right - pill - titleEnd).toBe(8);
            expect(ids(el).includes('title-cut-s1:o123')).toBe(isCut);
            // the pill's middle on the title's
            expect(find(el, 'id-s1:o123').calls.get('top')).toEqual([15]);
        },
    );
});

// exit 5: the sixth sense's find, a bare `open` ran an app an ask named
describe('a file or link an ask names opens by the chat’s rule', () => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'ask-view-')));
    mkdirSync(join(dir, 'Calculator.app'));
    symlinkSync(join(dir, 'Calculator.app'), join(dir, 'notes.md'));
    writeFileSync(join(dir, 'real.md'), '');
    writeFileSync(join(dir, 'a.mp3'), '');
    const linked = (link: string) => ({ ...(look as object), id: 'o9', link });

    test.each([
        ['an app', 'Calculator.app/', ['-R', 'Calculator.app']],
        ['a symlink to one', 'notes.md', ['-R', 'Calculator.app']],
        ['an app by a file url', 'file', ['-R', 'Calculator.app']],
        ['a note', 'real.md', ['real.md']],
        [
            'a song, in the app his settings name',
            'a.mp3',
            ['-a', 'VLC', 'a.mp3'],
        ],
    ])('%s', async (_what, name, want) => {
        const link =
            name === 'file' ? `file://${dir}/Calculator.app` : `${dir}/${name}`;
        const ask = linked(link);
        await files.look([{ asks: [ask] }] as never);
        const chip = find(drawn(ask), 'chip-s1:o9-0');
        fire(chip, 'on_click', {}, cx());
        await vi.waitFor(() => expect(at.opened).toHaveLength(1));
        expect(at.opened).toEqual([
            want.map((w) => (/^-|^VLC$/.test(w) ? w : `${dir}/${w}`)),
        ]);
    });

    test.each([
        ['a page opens in his browser', 'https://a.b/c', ['https://a.b/c'], []],
        [
            'a note opens in obsidian',
            'obsidian://open?file=x',
            [],
            [['obsidian://open?file=x']],
        ],
        [
            'a ticket opens in linear',
            'linear://issue/FRM-1',
            [],
            [['linear://issue/FRM-1']],
        ],
    ])('%s', (_what, link, urls, opened) => {
        fire(find(drawn(linked(link)), 'link-s1:o9'), 'on_click', {}, cx());
        expect(at.urls).toEqual(urls);
        expect(at.opened).toEqual(opened);
    });

    test('one gone since reads «not found», a link to none too', async () => {
        symlinkSync(join(dir, 'gone.md'), join(dir, 'dangling.md'));
        const ask = linked(`${dir}/dangling.md`);
        await files.look([{ asks: [ask] }] as never);
        expect(find(drawn(ask), 'chip-s1:o9-0').kids).toEqual([
            'not found: dangling.md',
        ]);
    });

    test('one gone between the look and his click reads «not found»', async () => {
        writeFileSync(join(dir, 'brief.md'), '');
        const ask = linked(`${dir}/brief.md`);
        await files.look([{ asks: [ask] }] as never);
        unlinkSync(join(dir, 'brief.md'));
        const c = cx();
        fire(
            find(drawn(ask), 'chip-s1:o9-0'),
            'on_click',
            {},
            {
                ...c,
                spawn: (job: (cx: unknown) => Promise<unknown>) => job(c),
            },
        );
        await vi.waitFor(() => expect(c.notify).toHaveBeenCalled());
        expect(find(drawn(ask), 'chip-s1:o9-0').kids).toEqual([
            'not found: brief.md',
        ]);
    });

    test('a link that would run something draws none', () => {
        expect(
            ids(drawn(linked('shortcuts://run-shortcut?name=x'))),
        ).not.toContain('link-s1:o9');
    });
});

// FRM-654 B: each card kind's emoji and colour are his settings rows, today's 👀, 🧪, ansi5 and ansi6 when untouched
// a card's kind reads from the strip around its left edge: the frame's own fill, its kind's colour
const barColor = (card: { calls: Map<string, unknown[]> }) =>
    card.calls.get('bg');

describe('a card drawn from his card rows', () => {
    const [testAsk] = asksOf({
        asks: [
            {
                id: 'o4',
                kind: 'test',
                text: 'test: the quill',
                title: 'the quill',
            },
        ],
    });
    const set = cardLooks({
        'orbit.test.color': 'ansi2',
        'stash.orbit.look.emoji': '🔍',
    });

    test('an untouched file paints a look card magenta and a test card cyan', () => {
        looks = cardLooks({});
        expect(barColor(drawn(look))).toEqual(['ansi5']);
        expect(barColor(drawn(testAsk))).toEqual(['ansi6']);
    });

    test('a look opens with his emoji, once, and a test takes his colour', () => {
        looks = set;
        expect(find(drawn(look), 'title-s1:o12').args[1]).toBe(
            '**🔍 🐑 path links**',
        );
        expect(barColor(drawn(testAsk))).toEqual(['ansi2']);
        looks = CARD_DEFAULTS;
    });
});
