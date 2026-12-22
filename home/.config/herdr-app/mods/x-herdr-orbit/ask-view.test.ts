import {
    mkdirSync,
    mkdtempSync,
    readFileSync,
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
import { type PressEvent, type PressRecord, next } from '../_shared/press.js';
import '../_shared/emoji-fixture.ts';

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
}));
const { element } = vi.hoisted(() => ({
    element: (kind: string, ...args: unknown[]) => {
        const drawn = {
            args,
            calls: new Map(),
            kids: [] as unknown[],
            kind,
            log: [] as [string, unknown[]][],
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
                    drawn.log.push([name, a]);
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
vi.mock('../_shared/midturn-strip.js', () => ({
    midturnStrip: () => element('strip'),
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
    settings: () => ({}),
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
const act = vi.fn();
const files = createCardFiles({ audioApp: () => 'VLC' });
let looks = CARD_DEFAULTS;
/** the threads as the last read of the shelf has them */
let rows = [row] as unknown[];
const deps = {
    act,
    cards: () => looks,
    chipsOf: () => [],
    files: () => files,
    isMidturn: (s: { activity?: { state: string } | null }) =>
        s.activity?.state === 'working',
    isReduced: () => false,
    keyNotes: () => new Map(),
    recordOf: () => undefined,
    rows: () => rows,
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
/** a pill's words as he reads them: its emoji element, then its words */
const textOf = (d: Drawn): string =>
    d.kids
        .map((k) => (typeof k === 'string' ? k : textOf(k as Drawn)))
        .join(' ');
/** the emoji drawn before a card's title */
const emojiOf = (card: unknown) =>
    (find(card, 'head-s1:o12').kids[0] as Drawn).kids as unknown[];
/** the id an id pill shows, under the ✓ while a copy holds it */
const idOf = (pill: Drawn) => (pill.kids[1] as Drawn).kids;
/** a pill's ✓ over its id, the id kept beneath at no opacity so the row never moves */
const isTicked = (pill: Drawn) =>
    (pill.kids[1] as Drawn).calls.get('opacity')?.[0] === 0 &&
    (pill.kids[2] as Drawn | undefined)?.kids[0] === '✓';
const cx = () => ({
    notify: vi.fn(),
    // herdr's own throws on any other scheme
    open_url: (url: string) => {
        if (!/^https?:/.test(url)) throw new TypeError(url);
        at.urls.push(url);
    },
    spawn: (job: (cx: unknown) => Promise<unknown>) => job(cx()),
    stop_propagation: vi.fn(),
    timer: { after: vi.fn(), every: () => ({ cancel: vi.fn() }) },
    write_to_clipboard: vi.fn(),
});
/** a handler the element was given, called as herdr would */
const fire = (d: Drawn, name: string, e: unknown, c: unknown) => {
    const handler = d.calls.get(name)?.at(-1);
    if (typeof handler !== 'function') throw new Error(`no ${name}`);
    return handler(e, c);
};
/** his click on a button that can be held: down and up at once */
const tap = (d: Drawn) => {
    fire(d, 'on_mouse_down', {}, cx());
    fire(d, 'on_mouse_up', {}, cx());
};
/** the card as herdr would draw it */
const drawn = (ask: unknown) => view.ask(theme, row, ask as never);

beforeEach(() => {
    at.opened.length = 0;
    at.urls.length = 0;
});

describe('an ask in three parts', () => {
    test('its title is bold words he can select, a look’s 👀 drawn before them', () => {
        const card = drawn(look);
        const title = find(card, 'title-s1:o12');
        expect(title.args[1]).toBe('**🐑 path links**');
        expect(title.calls.has('selectable')).toBe(true);
        expect(emojiOf(card)).toEqual(['👀']);
    });

    test('its title wraps, never cut', () => {
        const title = find(drawn(look), 'title-s1:o12');
        expect(title.calls.has('text_ellipsis')).toBe(false);
        expect(title.calls.has('whitespace_nowrap')).toBe(false);
    });

    test('its body is grey markdown, a step smaller than the title', () => {
        const card = drawn(look);
        const body = find(card, 'body-s1:o12');
        expect(body.args[1]).toBe('it **opens** `it`\\:\n\n- one\n- two');
        expect(body.calls.get('text_color')).toEqual(['muted']);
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
        expect(find(card, 'title-s1:o12').args[1]).toBe('**🐑 a\\.md**');
    });

    test('its area is a pill in the title row just before the id pill, sized like it, its emoji not again in the title', () => {
        const areaed = { ...(look as object), area: 'herdr', areaEmoji: '🐑' };
        const card = drawn(areaed);
        const tag = find(card, 'area-s1:o12');
        const pill = find(card, 'id-s1:o12');
        expect(textOf(tag)).toBe('🐑 herdr');
        // herdr draws an emoji a fifth larger: 10 draws T8's 12
        expect((tag.kids[0] as Drawn).calls.get('text_size')).toEqual([10]);
        const head = find(card, 'head-s1:o12').kids as Drawn[];
        expect(head.indexOf(pill) - head.indexOf(tag)).toBe(1);
        for (const call of ['h', 'px', 'rounded', 'text_size', 'border_color'])
            expect(tag.calls.get(call)).toEqual(pill.calls.get(call));
        expect(find(card, 'title-s1:o12').args[1]).toBe('**path links**');
        expect(ids(drawn(look))).not.toContain('area-s1:o12');
    });

    test('a quoted command in its pick wraps inside the card, monospace, the ➡️ first', () => {
        const command = `x thread rename 'a' 'b' ${'c'.repeat(120)}`;
        const card = drawn({ ...(look as object), pick: `run \`${command}\`` });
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
        expect(shown.calls.get('text_color')).toEqual(['foreground']);
        expect(shown.calls.has('whitespace_nowrap')).toBe(false);
        expect(find(card, 'pick-words-s1:o12').args[1]).toBe('run');
    });

    test('its pick is the ➡️ line in ink', () => {
        const pick = find(drawn(look), 'pick-s1:o12');
        expect(pick.args[1]).toBe('➡️ both work');
        expect(pick.calls.get('text_color')).toEqual(['foreground']);
    });
});

test('an ask sent the old way draws its text as the title, its id as a pill', () => {
    const card = drawn(plain);
    expect(find(card, 'title-s1:o3').args[1]).toBe('**push FRM\\-1**');
    expect(idOf(find(card, 'id-s1:o3'))).toEqual(['o3']);
    expect(find(card, 'pick-s1:o3').args[1]).toBe('➡️ push it');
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
    test('ends the title row, its id plain, no 🆕: the round pill says it came back', () => {
        const card = drawn(look);
        const pill = find(card, 'id-s1:o12');
        expect(idOf(pill)).toEqual(['o12']);
        expect(pill.calls.get('tooltip')).toEqual(['copy']);
        expect(find(card, 'head-s1:o12').kids.at(-1)).toBe(pill);
    });

    test('a press copies the bare id and goes no further than the pill', () => {
        const pill = find(drawn(look), 'id-s1:o12');
        const [down, click] = [cx(), cx()];
        fire(pill, 'on_mouse_down', {}, down);
        fire(pill, 'on_click', {}, click);
        expect(click.write_to_clipboard).toHaveBeenCalledWith('o12');
        expect(down.stop_propagation).toHaveBeenCalled();
        expect(click.stop_propagation).toHaveBeenCalled();
        expect(act).not.toHaveBeenCalled();
        expect(
            isTicked(find(view.ask(theme, row, look as never), 'id-s1:o12')),
        ).toBe(true);
    });
});

// FRM-654 exit 1: each code span and fenced block one press, a path still its open row
describe('the copy presses', () => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'ask-copy-')));
    writeFileSync(join(dir, 'brief.md'), '');
    const body = `run \`git status -s\` first:\n\`\`\`sh\nbun test\nbun lint\n\`\`\`\nthe brief: ${dir}/brief.md\n\`\`\`\nx-fleet-key\n\`\`\``;
    const copyAsk = {
        ...(look as object),
        body,
        id: 'o7',
        kind: 'look',
        pick: 'yes, run `x lane push --apply`',
        text: `look: 🐑 path links\n\n${body}`,
    };

    test('each block draws one, a span in the body or the pick none, the path keeps its row', async () => {
        await files.look([{ asks: [copyAsk] }] as never);
        const card = drawn(copyAsk);
        expect(
            find(card, 'copy-s1:o7-0').kids.flatMap((k) => (k as Drawn).kids),
        ).toEqual(['📋 copy', 'bun test', '+1 line']);
        expect(
            find(card, 'copy-s1:o7-1').kids.flatMap((k) => (k as Drawn).kids),
        ).toEqual(['📋 copy', 'x-fleet-key']);
        expect(find(card, 'copy-s1:o7-1').calls.get('tooltip')).toEqual([
            'copy',
        ]);
        expect(ids(card)).not.toContain('copy-s1:o7-2');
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
        fire(find(drawn(copyAsk), 'copy-s1:o7-0'), 'on_click', {}, clock);
        expect(clock.write_to_clipboard).toHaveBeenCalledWith(
            'bun test\nbun lint',
        );
        const mark = () =>
            (
                find(view.ask(theme, row, copyAsk as never), 'copy-s1:o7-0')
                    .kids[0] as Drawn
            ).kids;
        expect(mark()).toEqual(['✓ copied']);
        ends[0]?.();
        expect(mark()).toEqual(['📋 copy']);
    });

    test('a press ticks nothing and goes no further than itself', () => {
        const [down, click] = [cx(), cx()];
        const pressCopy = find(drawn(copyAsk), 'copy-s1:o7-1');
        fire(pressCopy, 'on_mouse_down', {}, down);
        fire(pressCopy, 'on_click', {}, click);
        expect(click.write_to_clipboard).toHaveBeenCalledWith('x-fleet-key');
        expect(down.stop_propagation).toHaveBeenCalled();
        expect(click.stop_propagation).toHaveBeenCalled();
        expect(act).not.toHaveBeenCalled();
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

    test('⌘⇧C in its steer box copies the first block, the ✓ on that press', () => {
        const c = cx();
        expect(view.copyFirst(c as never, row, copyAsk as never)).toBe(
            'bun test\nbun lint',
        );
        expect(c.write_to_clipboard).toHaveBeenCalledWith('bun test\nbun lint');
        const mark = (
            find(view.ask(theme, row, copyAsk as never), 'copy-s1:o7-0')
                .kids[0] as Drawn
        ).kids;
        expect(mark).toEqual(['✓ copied']);
        const none = cx();
        expect(view.copyFirst(none as never, row, plain as never)).toBeNull();
        expect(none.write_to_clipboard).not.toHaveBeenCalled();
    });

    test('an ask with no block draws no copy row', () => {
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
        'rules/notes.txt',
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
                .map((id) => textOf(find(card, id))),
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
            ['a path to no file', `${repo}/rules/gone.md`],
            ['a bare name no file has', 'made.txt'],
        ])('%s has no copy press and no row', async (_what, span) => {
            expect(await doors(span, part)).toEqual({ copies: 0, rows: [] });
        });

        // dima, 2026-12-19: a name styled as code is words he reads, so it draws no press
        test.each([
            ['a command', 'bun test rules/brief.md'],
            ['a command on a whole path', `cat ${repo}/rules/brief.md`],
            ['a word a folder shares', 'notes'],
            ['a ref', 'origin/main'],
            ['a key path', 'stash.hot.hours'],
            ['a range of shas', '7b9a9f4e..3c73f254'],
            ['a url', 'https://example.com/a.md'],
            ['a version', 'v2.1'],
            ['a slash command', '/compact'],
            ['a plugin slash command', '/x:handoff'],
            ['a bare domain', 'example.com'],
        ])(
            '%s is words, with no copy press and no row',
            async (_what, span) => {
                expect(await doors(span, part)).toEqual({
                    copies: 0,
                    rows: [],
                });
            },
        );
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
});

// FRM-723:W23: he ticked an ask that still read as open
describe('an ask his press is on', () => {
    const colors = new Proxy(
        {},
        {
            get: (_t, name) =>
                ({ ansi2: '#22803c', ansi4: '#2563eb', solid: '#111111' })[
                    String(name)
                ] ?? String(name),
        },
    ) as never;
    /** what tells a card from an open one, as his presses and each read of the shelf leave it */
    const look = (events: PressEvent[], mark: string | null = null) => {
        const record = events.reduce<PressRecord | null>(next, null);
        const did = vi.fn();
        const own = createOrbitView({
            ...deps,
            act: did,
            recordOf: () => record,
        } as never);
        const card = own.ask(colors, row, { ...plain, mark } as never);
        const frame = card as never as Drawn;
        return {
            buttons: ['tick', 'replay'].map((id) => {
                const { calls } = find(card, `${id}-s1:o3`);
                return [calls.get('bg')?.[0], calls.get('opacity')?.[0]];
            }),
            did,
            faded: frame.calls.get('opacity')?.[0],
            ground: (frame.kids[0] as Drawn).calls.get('bg')?.[0],
            label: ['tick', 'replay'].map((id) =>
                textOf(find(card, `${id}-s1:o3`)),
            ),
            press: () => tap(find(card, 'tick-s1:o3')),
            strip: stripOf(card)?.[0],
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
            expect([now.strip, open.strip]).toEqual(['note_waits', 'blocked']);
            expect(now.ground).toBe(open.ground);
            expect(now.buttons).toEqual(open.buttons);
        }
        const taken = look(
            [...pressed('tick'), read({ isLocked: true, mark: 'accepted' })],
            'accepted',
        );
        expect(taken.label).toEqual(['😋', '🔁']);
        expect([taken.strip, taken.faded]).toEqual(['idle', 0.72]);
        expect(open.faded).toBeUndefined();
        // black and an outline, unfaded, in every state (dima, 10 Dec)
        expect(taken.buttons).toEqual(open.buttons);
    });

    test('a replayed one waits in the same strip, its 🍕 on replay', () => {
        const replayed = look(pressed('replay'));
        expect(replayed.label).toEqual(['🛎️', '🍕']);
        expect(replayed.strip).toBe('note_waits');
        expect(replayed.buttons).toEqual(look([read({})]).buttons);
    });

    test('his second press takes a tick back', () => {
        const ticked = look(pressed('tick'));
        ticked.press();
        expect(ticked.did.mock.calls.map((c) => c[3])).toEqual([
            { isPush: false, verdict: 'untick' },
        ]);
    });
});

// FRM-758:W20: among several threads' asks, the busy one tells itself
describe('an ask of a thread in a turn', () => {
    const thread = (sid: string, state: string | null) => ({
        activity: state && { since: 1, state },
        asks: [plain],
        name: sid,
        sid,
    });
    const tick = (at: unknown) => {
        const sid = (at as { sid: string }).sid;
        return find(
            view.ask(theme, at as never, plain as never),
            `tick-${sid}:o3`,
        );
    };

    test('shows 💨 on its tick, two idle ones and one never read 🛎️, 🔁 the same on all', () => {
        const rows = [
            thread('a', 'idle'),
            thread('b', 'working'),
            thread('c', 'waiting'),
            thread('d', null),
        ];
        expect(rows.map((r) => textOf(tick(r)).trim())).toEqual([
            '🛎️',
            '💨',
            '🛎️',
            '🛎️',
        ]);
        // the busy one's pulses, as the quill's (dima, 21 Dec 10:46)
        const strips = (r: (typeof rows)[number]) =>
            all(view.ask(theme, r as never, plain as never)).filter(
                (d) => d.kind === 'strip',
            ).length;
        expect(rows.map(strips)).toEqual([0, 1, 0, 0]);
        for (const r of rows)
            expect(
                textOf(
                    find(
                        view.ask(theme, r as never, plain as never),
                        `replay-${r.sid}:o3`,
                    ),
                ),
            ).toBe('🔁');
    });

    test.each([
        ['idle', 'working'],
        ['working', 'idle'],
    ])(
        'drawn %s and %s by the press: one tick, to its own thread',
        (was, now) => {
            const at = thread('a', was);
            rows = [at];
            const button = tick(at);
            at.activity = { since: 2, state: now };
            act.mockClear();
            tap(button);
            expect(
                act.mock.calls.map((c) => [c[1].sid, c[2].id, c[3]?.verdict]),
            ).toEqual([['a', 'o3', 'tick']]);
            act.mockClear();
            rows = [row];
        },
    );
});

// FRM-757:W2, W6: the asker of a held tick wakes
describe('a hold on an ask’s button', () => {
    /** a button held for `ms`, then let go; every tick of the hold runs */
    const held = (
        id: string,
        ms: number,
        record: unknown = undefined,
        meanwhile = (_own: typeof view, _clock: unknown) => {},
    ) => {
        vi.useFakeTimers();
        const did = vi.fn();
        const own = createOrbitView({
            ...deps,
            act: did,
            recordOf: () => record,
        } as never);
        const draw = () => find(own.ask(theme, row, plain as never), id);
        const clock = {
            ...cx(),
            timer: {
                every: (every: number, run: (c: unknown) => void) => {
                    const timer = setInterval(() => run(clock), every);
                    return { cancel: () => clearInterval(timer) };
                },
            },
        };
        fire(draw(), 'on_mouse_down', {}, clock);
        vi.advanceTimersByTime(60);
        meanwhile(own, clock);
        vi.advanceTimersByTime(ms - 60);
        const fills = ['tick', 'replay'].map((b) =>
            all(find(own.ask(theme, row, plain as never), `${b}-s1:o3`))
                .map((d) => d.calls.get('w')?.[0])
                .find((w) => String(w).endsWith('%')),
        );
        fire(draw(), 'on_mouse_up', {}, clock);
        vi.useRealTimers();
        return { acts: did.mock.calls.map((c) => c[3]), fills };
    };

    test.each([
        ['tick-s1:o3', 'tick'],
        ['replay-s1:o3', 'replay'],
    ])(
        '%s: a tap pitches, a whole hold pushes once, one let go midway does nothing',
        (id, verdict) => {
            expect(held(id, 60).acts).toEqual([{ isPush: false, verdict }]);
            expect(held(id, 1500).acts).toEqual([{ isPush: true, verdict }]);
            expect(held(id, 600).acts).toEqual([]);
        },
    );

    test('only the held button fills', () => {
        const [tick, replay] = held('replay-s1:o3', 600).fills;
        expect(tick).toBeUndefined();
        expect(Number.parseInt(String(replay), 10)).toBeGreaterThan(40);
    });

    test('a release its button never heard ends the hold: nothing goes', () => {
        const letGo = (own: typeof view, clock: unknown) =>
            own.endHold(clock as never);
        expect(held('tick-s1:o3', 1500, undefined, letGo).acts).toEqual([]);
    });

    test.each([
        ['left', []],
        ['got a new round', [{ ...(plain as object), text: 'push FRM-2' }]],
        ['got a new pick', [{ ...(plain as object), pick: 'wait' }]],
    ])('an ask that %s under the held button takes nothing', (_what, asks) => {
        const read = () => {
            rows = [{ ...(row as object), asks }];
        };
        expect(held('tick-s1:o3', 1500, undefined, read).acts).toEqual([]);
        rows = [row];
    });

    test('a hold on a pitched tick pushes it, a tap on a pushed one does nothing', () => {
        const pitched = { phase: 'read', verdict: 'tick' };
        expect(held('tick-s1:o3', 1500, pitched).acts).toEqual([
            { isPush: true, verdict: 'tick' },
        ]);
        expect(
            held('tick-s1:o3', 60, { ...pitched, isPush: true }).acts,
        ).toEqual([null]);
    });
});

// T11: a write that failed says why in red, «try again» under it presses the same verdict again
test('a press that failed says why in red, and «try again» presses it again', () => {
    const failing = createOrbitView({
        ...deps,
        recordOf: () => ({
            phase: 'failed',
            reason: 'could not reach it',
            tried: { isPush: true, verdict: 'replay' },
            verdict: null,
        }),
    } as never);
    const card = failing.ask(theme, row, plain as never);
    const why = all(card).find((d) => d.kids.includes('could not reach it'));
    expect(why?.calls.get('text_color')).toEqual(['ansi1']);
    act.mockClear();
    fire(find(card, 'retry-s1:o3'), 'on_click', {}, cx());
    expect(act.mock.calls.map((c) => c[3])).toEqual([
        { isPush: true, verdict: 'replay' },
    ]);
    act.mockClear();
});

// dima, 21 Dec 11:25: 💥 and the taken card's dim tell a push, never a line of text on the card
test.each([
    ['tick', false, 'pushed: its turn starts with your tick'],
    ['tick', true, 'pushed: it reads your tick at its next step'],
    ['replay', true, 'pushed: it reads your replay at its next step'],
    ['tick', undefined, 'sending your tick to its thread'],
])(
    'a pushed %s adds no text to its card, its tooltip says where it is (midturn: %s)',
    (verdict, wasMidturn, said) => {
        const cardOf = (record: object | null) =>
            createOrbitView({ ...deps, recordOf: () => record } as never).ask(
                theme,
                row,
                plain as never,
            );
        const pushed = cardOf({
            isPush: true,
            phase: 'read',
            verdict,
            ...(wasMidturn === undefined ? {} : { sentAt: 1, wasMidturn }),
        });
        expect(find(pushed, `${verdict}-s1:o3`).calls.get('tooltip')).toEqual([
            said,
        ]);
        const wordsOf = (card: ReturnType<typeof cardOf>) =>
            all(card)
                .flatMap((d) => d.kids)
                .filter((k) => typeof k === 'string' && /[a-z]/.test(k));
        expect(wordsOf(pushed)).toEqual(wordsOf(cardOf(null)));
    },
);

test('three threads with an o1 each read o1, and a press reaches its own thread', () => {
    const open = { ...(look as object), id: 'o1' };
    for (const [sid, name] of [
        ['main', '🦉 clio'],
        ['wing', '🦉🪽 clio: wing 1'],
        ['herdr', '⚡ 🔧 herdr'],
    ]) {
        const thread = { asks: [open], name, sid } as never;
        rows = [thread];
        const card = view.ask(theme, thread, open as never);
        const pill = find(card, `id-${sid}:o1`);
        expect(idOf(pill)).toEqual(['o1']);
        const copy = cx();
        fire(pill, 'on_click', {}, copy);
        expect(copy.write_to_clipboard).toHaveBeenCalledWith('o1');
        const old = { id: 'o1', pick: 'go', text: 'old' };
        const oldCard = view.ask(theme, thread, old as never);
        expect(idOf(find(oldCard, `id-${sid}:o1`))).toEqual(['o1']);
        act.mockClear();
        tap(find(card, `tick-${sid}:o1`));
        expect(act.mock.calls.map(([, row]) => row.sid)).toEqual([sid]);
    }
    act.mockClear();
    rows = [row];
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
    expect(isTicked(pill())).toBe(true);
    ends[1]?.();
    expect(isTicked(pill())).toBe(false);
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

    test('a link to a file never there draws no row', async () => {
        symlinkSync(join(dir, 'gone.md'), join(dir, 'dangling.md'));
        const ask = linked(`${dir}/dangling.md`);
        await files.look([{ asks: [ask] }] as never);
        expect(ids(drawn(ask)).map(String)).not.toContain('chip-s1:o9-0');
    });

    test('one gone since the look reads «not found», struck', async () => {
        writeFileSync(join(dir, 'went.md'), '');
        const ask = linked(`${dir}/went.md`);
        await files.look([{ asks: [ask] }] as never);
        unlinkSync(join(dir, 'went.md'));
        await files.look([{ asks: [ask] }] as never);
        const chip = find(drawn(ask), 'chip-s1:o9-0');
        expect(chip.kids).toEqual(['went.md']);
        expect(chip.calls.has('line_through')).toBe(true);
        expect(chip.calls.get('tooltip')).toEqual(['not found']);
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
        expect(find(drawn(ask), 'chip-s1:o9-0').kids).toEqual(['brief.md']);
    });

    test('a page link sits on the files’ row, after the files', async () => {
        const ask = {
            ...linked('https://a.b/c'),
            text: `see ${dir}/real.md`,
        };
        await files.look([{ asks: [ask] }] as never);
        const card = drawn(ask);
        const row = all(card).find((d) =>
            d.kids.includes(find(card, 'link-s1:o9') as never),
        );
        expect(
            ((row?.kids ?? []) as Drawn[]).map(
                (k) => k.calls.get('id')?.[0] ?? k.args[0],
            ),
        ).toEqual(['chip-s1:o9-0', 'link-s1:o9']);
    });

    test('a link that would run something draws none', () => {
        expect(
            ids(drawn(linked('shortcuts://run-shortcut?name=x'))),
        ).not.toContain('link-s1:o9');
    });
});

// T20: pictures on one row, two of them and «+N» for the rest
describe('an ask with more pictures than two', () => {
    const paths = ['a', 'b', 'c', 'd'].map((n) => `/tmp/fold-${n}.png`);
    const many = {
        ...(look as object),
        id: 'o5',
        kind: 'look',
        text: `look: shots\n\n${paths.join(' ')}`,
    };
    const tiles = (card: unknown) =>
        ids(card).filter((id) => String(id).startsWith('tile-')).length;

    test('shows two and «+2»; a press opens the rest and «less» folds them back', () => {
        const card = drawn(many);
        expect(tiles(card)).toBe(2);
        const fold = find(card, 'fold-s1:o5');
        expect(fold.kids).toEqual(['+2']);
        expect(fold.calls.get('tooltip')).toEqual(['show 2 more pictures']);
        fire(fold, 'on_click', {}, cx());
        const open = drawn(many);
        expect(tiles(open)).toBe(4);
        expect(find(open, 'fold-s1:o5').kids).toEqual(['less']);
        fire(find(open, 'fold-s1:o5'), 'on_click', {}, cx());
        expect(tiles(drawn(many))).toBe(2);
    });

    test('two pictures draw whole, with no fold', () => {
        const two = {
            ...many,
            kind: 'look',
            text: `look: shots\n\n${paths.slice(0, 2).join(' ')}`,
        };
        expect(tiles(drawn(two))).toBe(2);
        expect(ids(drawn(two))).not.toContain('fold-s1:o5');
    });
});

// FRM-654 B: each card kind's emoji and colour are his settings rows; untouched, the board's own pink and green
/** a card's strip: the left border of the frame inside its edge */
const stripOf = (card: unknown) =>
    ((card as Drawn).kids[0] as Drawn).calls.get('border_color');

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

    test('an untouched file paints a look and a test in the board’s own colours', () => {
        looks = cardLooks({});
        expect(stripOf(drawn(look))).toEqual(['ask_look']);
        expect(stripOf(drawn(testAsk))).toEqual(['ask_test']);
    });

    test('a look opens with his emoji, once, and a test takes his colour', () => {
        looks = set;
        const card = drawn(look);
        expect(emojiOf(card)).toEqual(['🔍']);
        expect(find(card, 'title-s1:o12').args[1]).toBe('**🐑 path links**');
        expect(stripOf(drawn(testAsk))).toEqual(['ansi2']);
        looks = CARD_DEFAULTS;
    });
});

// FRM-753:W19: the words a follow changed wear a highlighter, never T11's ink box that read as a broken code span
test('the words a follow changed are painted in the theme’s changed colour', () => {
    const followed = {
        ...(look as object),
        before: { body: 'it opens a file', text: 'look' },
        body: 'it opens a folder',
        round: 2,
    };
    const body = find(drawn(followed), 'body-s1:o12');
    expect(body.calls.get('highlight_range')?.[2]).toBe('ask_changed');
});

// FRM-753 exit 7: a follow that changed three words paints exactly those three, in both themes' own key
test('a follow that changed three words paints exactly those three', () => {
    const before = 'it opens the file once the tray has gone quiet';
    const after = 'it shows the file once the deck has gone still';
    const followed = {
        ...(look as object),
        before: { body: before, text: 'look' },
        body: after,
        round: 2,
    };
    const body = find(drawn(followed), 'body-s1:o12');
    const painted = (body as unknown as { log: [string, unknown[]][] }).log
        .filter(([name]) => name === 'highlight_range')
        .map(([, [start, end, color]]) => [
            after.slice(start as number, end as number),
            color,
        ]);
    expect(painted).toEqual([
        ['shows', 'ask_changed'],
        ['deck', 'ask_changed'],
        ['still', 'ask_changed'],
    ]);
    const themes = ['light', 'dark'].map(
        (name) =>
            JSON.parse(
                readFileSync(
                    join(
                        import.meta.dirname,
                        `../../themes/itrout-${name}.json`,
                    ),
                    'utf8',
                ),
            ).colors.ask_changed,
    );
    expect(themes).toEqual(['#fdeaa0', '#5a4a14']);
});
