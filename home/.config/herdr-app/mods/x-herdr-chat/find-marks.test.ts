import { beforeEach, describe, expect, test, vi } from 'vitest';
import '../_shared/emoji-fixture.ts';

type Handler = (...args: unknown[]) => unknown;
const gpui = vi.hoisted(() => {
    const painted: { color: string; id: string; range: number[] }[] = [];
    /** the markdown each text view was handed */
    const sources: string[] = [];
    /** the plain words handed to an element as a child */
    const words: string[] = [];
    /** the plain words handed to an element, with the text colour it held then */
    const colored: { color: string | null; text: string }[] = [];
    /** the grounds handed to an element */
    const grounds: string[] = [];
    const make = (id = ''): unknown => {
        let color: string | null = null;
        const self: unknown = new Proxy(
            {},
            {
                get:
                    (_target, name) =>
                    (...args: unknown[]) => {
                        if (name === 'highlight_range')
                            painted.push({
                                color: String(args[2]),
                                id,
                                range: args.slice(0, 2) as number[],
                            });
                        if (name === 'bg') grounds.push(String(args[0]));
                        if (name === 'text_color') color = String(args[0]);
                        if (name === 'child' && typeof args[0] === 'string') {
                            words.push(args[0]);
                            colored.push({ color, text: args[0] });
                        }
                        if (name === 'when' && args[0])
                            (args[1] as Handler)(self);
                        return self;
                    },
            },
        );
        return self;
    };
    return { colored, grounds, make, painted, sources, words };
});
vi.mock('herdr', () => ({ home: () => '/Users/me' }));
vi.mock('gpui-kit', () => ({
    div: () => gpui.make(),
    image: () => gpui.make(),
}));
vi.mock('gpui-base', () => ({
    TextView: {
        markdown: (id: string, source: string) => {
            gpui.sources.push(source);
            return gpui.make(id);
        },
    },
    h_flex: () => gpui.make(),
    v_flex: () => gpui.make(),
}));

const { createFind } = await import('./find.js');
const { createHeights } = await import('./heights.js');
const { createMessageRows } = await import('./message-row.js');

const t = new Proxy({}, { get: () => '#336699' }) as never;
const reply = (id: string, text: string) => ({
    files: [],
    id,
    kind: 'reply',
    pictures: [],
    text,
    version: 1,
});
const LONG = reply(
    'long',
    Array.from({ length: 80 }, (_, i) => `line ${i} **viewer**`).join('\n\n'),
);
const rows = [
    reply('old', 'the viewer, `viewer`'),
    LONG,
    reply('new', 'one viewer'),
] as never[];

function createRows() {
    const find = createFind();
    /** a picture's square, once it is made */
    const made = new Map<string, string>();
    const notes = new Map<string, object[]>();
    /** the notes he made, by the words their message shows */
    /** the text views of a message that hold words he selected */
    const held = new Map<string, number[]>();
    const noted = new Map<
        string,
        { isJoined?: boolean; quote: string; text: string }
    >();
    /** each code block's paints, by place in its own lines */
    const codePaints: [string, number, number][] = [];
    return {
        codePaints,
        find,
        held,
        made,
        noted,
        notes,
        view: createMessageRows({
            // a code block draws its own rows, its paints handed to it
            code: {
                prepare: () => {},
                stampOf: () => 0,
                view: (
                    _block: unknown,
                    key: string,
                    _t: unknown,
                    drawn: { paints: { start: number; end: number }[] },
                ) => {
                    for (const { end, start } of drawn.paints)
                        codePaints.push([key, start, end]);
                    return drawn;
                },
            } as never,
            column: () => 700,
            find: () => find,
            heldIn: (id: string) => held.get(id) ?? [],
            hisReactionsOn: () => [],
            idNow: (id: string) => id,
            isShowMore: () => true,
            look: () => ({ space: 'normal' }),
            noteOf: (row: { text: string }) => noted.get(row.text) ?? null,
            notesOn: (row: { id: string }) => notes.get(row.id) ?? [],
            reactionsOn: () => [],
            room: () => 700,
            sent: {
                pathOf: (p: { path: string | null }) => p.path,
                relOf: (p: { id: string }) => made.get(p.id) ?? null,
            },
            sideNotes: () => [],
            withoutNotes: (row: { text: string }) =>
                row.text.replace(/^dima on [^\n]*\n\n/, ''),
        } as never),
    };
}

beforeEach(() => {
    gpui.painted.length = 0;
});

// FRM-699 exit 2: the old stepped row was a second drawing with its own height, so each step swapped two rows
describe('find moves no row (FRM-699:W3)', () => {
    test('a folded reply unfolds once when it becomes a hit, and no step changes a height again', () => {
        const { find, view } = createRows();
        const heights = createHeights();
        const sizes = () => heights.sizes(view.booked(rows), () => 1);
        view.markTurn([]);
        for (const row of view.booked(rows)) heights.record(row, 100);
        const looks = () =>
            view.booked(rows).map((r) => (r as { look?: string }).look);
        expect(looks()).toEqual([undefined, 'fold', undefined]);

        find.open();
        find.search(rows, 'viewer');
        expect(looks()).toEqual([undefined, undefined, undefined]);
        for (const row of view.booked(rows))
            heights.record(row, row.id === 'long' ? 900 : 100);
        expect(sizes()).toEqual([100, 900, 100]);
        // the newest row, then the long one, then the oldest: every row was stepped to, none was measured again
        for (let i = 0; i < find.state.hits.length; i++) {
            find.step('older');
            expect(looks()).toEqual([undefined, undefined, undefined]);
            expect(heights.toMeasure(view.booked(rows), null)).toEqual([]);
            expect(sizes()).toEqual([100, 900, 100]);
        }

        find.close();
        expect(looks()).toEqual([undefined, 'fold', undefined]);
    });
});

// FRM-699 exit 5: a reply and his own message alike
// a code block draws its own rows, no text view: his selection starts only in words
test.each([
    ['a reply', 'reply', 2],
    ['his own message', 'mine', 1],
])('each text view of %s can report his selection', (_what, kind, count) => {
    const { view } = createRows();
    const at = {
        ...(reply('a', 'one\n```\ntwo\n```') as object),
        kind,
    } as never;
    const blocks: number[] = [];
    expect(view.hasBody(at)).toBe(true);
    view.texts(at, t, 'p', true, (drawn, block) => {
        blocks.push(block);
        return drawn;
    });
    expect(blocks).toEqual([0]);
    expect(view.textsCount(at)).toBe(count);
});

test('a message’s look changes with what its text views draw, and only then', () => {
    const { find, view } = createRows();
    view.markTurn([]);
    const look = (i: number) => view.bodyLook(rows[i] as never, t, 'p');
    const before = [look(0), look(1)];
    find.open();
    // the newest row is the one shown; the oldest is a match, the long one none
    find.search(rows, 'e viewer');
    expect(look(0)).not.toBe(before[0]);
    expect(look(1)).toBe(before[1]);
    const first = look(0);
    find.step('older');
    expect(look(0)).not.toBe(first);
    view.markTurn([
        { ...(LONG as object), isTurnStart: true, kind: 'mine' } as never,
        LONG as never,
    ]);
    expect(look(1)).not.toBe(before[1]);
});

// the hunt's architect-reading 57: a hand-kept list of colours left out the ones a theme edit moved
test.each(['mark_taken', 'code_string', 'chip_ground', 'done', 'hover'])(
    'a theme that moves only %s draws a message and its line again',
    (color) => {
        const { view } = createRows();
        const at = (theme: object) => [
            view.bodyLook(rows[0] as never, theme as never, 'p'),
            view.lineLook(rows[0] as never, theme as never),
        ];
        const had = { [color]: '#111111', foreground: '#222222' };
        const before = at(had);
        expect(at({ ...had })).toEqual(before);
        const after = at({ ...had, [color]: '#333333' });
        expect(after[0]).not.toBe(before[0]);
        expect(after[1]).not.toBe(before[1]);
    },
);

// FRM-585 A4
test('each text view reports the words it drew, and its place', () => {
    const { view } = createRows();
    const said: [number, string][] = [];
    view.texts(reply('a', 'one\n\n```ts\ntwo\n```') as never, t, 'p', true, ((
        drawn: unknown,
        block: number,
        source: string,
    ) => {
        said.push([block, source]);
        return drawn;
    }) as never);
    expect(said).toEqual([[0, expect.stringContaining('one')]]);
});

// FRM-585 B4
// FRM-585:W77: a note's link rewrote the markdown and herdr let his selected words go; F6 F6 «randomly» kept them
test('words selected in a text view keep its markdown as drawn, painted still; the links come once they are let go', () => {
    const { held, notes, view } = createRows();
    const source = 'one viewer';
    notes.set('new', [
        {
            id: 'n',
            passage: {
                parts: [
                    {
                        block: 0,
                        range: { end: 10, start: 4 },
                        source,
                        words: 'viewer',
                    },
                ],
            },
            state: 'draft',
        },
    ]);
    const draw = () => {
        gpui.sources.length = 0;
        gpui.painted.length = 0;
        view.texts(rows[2] as never, t, 'p', true, (drawn) => drawn);
        return [gpui.sources[0], gpui.painted.map((p) => p.range)];
    };
    held.set('new', [0]);
    expect(draw()).toEqual(['one viewer', [[4, 10]]]);
    const look = view.bodyLook(rows[2] as never, t, 'p');
    held.delete('new');
    expect(draw()).toEqual(['one [viewer](note:n)¹', [[5, 11]]]);
    expect(view.bodyLook(rows[2] as never, t, 'p')).not.toBe(look);
    // words selected where a note's link already stands keep that link: dropping it rewrites the markdown too (the 🔎's P1)
    held.set('new', [0]);
    expect(draw()).toEqual(['one [viewer](note:n)¹', [[5, 11]]]);
});

test('his notes’ words are painted under find’s hits, the stepped one last, and stay once find shuts', () => {
    const { find, notes, view } = createRows();
    const source = 'one viewer';
    const note = (id: string, state: string) => ({
        id,
        passage: {
            parts: [
                {
                    block: 0,
                    range: { end: 10, start: 4 },
                    source,
                    words: 'viewer',
                },
            ],
        },
        state,
    });
    const before = view.bodyLook(rows[2] as never, t, 'p');
    notes.set('new', [note('a', 'waiting'), note('b', 'joined')]);
    expect(view.bodyLook(rows[2] as never, t, 'p')).not.toBe(before);
    // a ready note on T7's waiting mark, a joined one on its taken mark (FRM-725:W4)
    const hues = new Proxy(
        {},
        {
            get: (_t, k) =>
                k === 'mark_waits'
                    ? '#e4e5f9'
                    : k === 'mark_taken'
                      ? '#cfe8d5'
                      : '#336699',
        },
    ) as never;
    const paint = () => {
        gpui.painted.length = 0;
        view.texts(rows[2] as never, hues, 'p', true, (drawn) => drawn);
        return gpui.painted.map(({ color, range }) => [color, ...range]);
    };
    // drawn inside the newer note's link: «one [viewer](note:b)²»
    const mine = [
        ['#cfe8d5', 5, 11],
        ['#e4e5f9', 5, 11],
    ];
    gpui.sources.length = 0;
    expect(paint()).toEqual(mine);
    // of two on the same words the newer is the link, whatever each one's state
    expect(gpui.sources).toEqual(['one [viewer](note:b)²']);
    find.open();
    find.search(rows, 'viewer');
    expect(paint()).toEqual([...mine, ['#33669959', 5, 11]]);
    find.close();
    expect(paint()).toEqual(mine);
    gpui.painted.length = 0;
    view.texts(rows[2] as never, t, 'p', false, (drawn) => drawn);
    expect(gpui.painted).toEqual([]);
});

test('the list draws a note’s row under its message', () => {
    const { notes, view } = createRows();
    notes.set('new', [
        { id: 'n1', passage: { parts: [] }, state: 'joined', text: 'why?' },
    ]);
    const ids = view.shown(rows, { tools: 'show' } as never).map((r) => r.id);
    expect(ids.slice(-2)).toEqual(['new', 'new#note-n1']);
});

// FRM-591 E: a note's card says where it stands as T7 does: its state's emoji and word in ink (the strip takes the hue)
test.each([
    ['joined', '😋', 'catch', '#336699'],
    ['sending', '💥', 'push', '#336699'],
    ['sent', '😋', 'catch', '#336699'],
])(
    'a %s note’s card says %s and «%s» in ink, as its button does',
    (state, emoji, word, hue) => {
        const { notes, view } = createRows();
        notes.set('new', [
            { id: 'n1', passage: { parts: [] }, state, text: 'why?' },
        ]);
        const note = view
            .shown(rows, { tools: 'show' } as never)
            .find((r) => r.id === 'new#note-n1');
        const hues = new Proxy(
            {},
            {
                get: (_t, k) =>
                    k === 'ansi2'
                        ? '#22aa55'
                        : k === 'ansi4'
                          ? '#cc8800'
                          : '#336699',
            },
        ) as never;
        gpui.colored.length = 0;
        view.row(note as never, hues, 'p');
        // the emoji its own node at T7's glyph size, the word beside it in ink
        expect(gpui.colored.some((w) => w.text === emoji)).toBe(true);
        expect(gpui.colored.find((w) => w.text === word)).toEqual({
            color: hue,
            text: word,
        });
    },
);

// the hunt's architect-reading 23: T7's card dropped the thumb, and a 👎🏼 with no words read like a 👍🏼
test.each([
    ['bad', ['👎🏼']],
    ['good', ['👍🏼']],
    [undefined, []],
])('a note graded %s shows its thumb on its card', (grade, thumbs) => {
    const { notes, view } = createRows();
    notes.set('new', [
        { grade, id: 'n1', passage: { parts: [] }, state: 'joined', text: 'x' },
    ]);
    const card = view.shown(rows, { tools: 'show' } as never).at(-1);
    gpui.words.length = 0;
    view.row(card as never, t, 'p');
    expect(gpui.words.filter((w) => /[👍👎📝]/u.test(w))).toEqual(thumbs);
});

// FRM-585 C3
test('a note of his draws his words under its quote; one that only reads like a note stays as typed', () => {
    const { noted, view } = createRows();
    const line = 'dima on "the retry" (reply 1a2b3c4d): why here?';
    noted.set(line, { quote: 'the retry', text: 'why here?' });
    const mine = (id: string, text: string) =>
        ({ ...reply(id, text), kind: 'mine' }) as never;
    const shown = view.shown(
        [mine('m1', line), mine('m2', 'dima on "x" (reply 99): typed')],
        { tools: 'show' } as never,
    );
    expect(shown.map((r) => [r.text, r.quote ?? null, r.look ?? null])).toEqual(
        [
            ['why here?', 'the retry', 'note'],
            ['dima on "x" (reply 99): typed', null, null],
        ],
    );
    gpui.words.length = 0;
    view.texts(shown[0] as never, t, 'p');
    expect(gpui.words).toContain('on "the retry"');
});

// dima's o1, 26 Nov 15:20: a joined note's bubble reprinted the note its row already shows
test('a note that joined a turn draws no bubble of its own', () => {
    const { noted, view } = createRows();
    const line = 'dima on "the retry" (reply 1a2b3c4d): why here?';
    noted.set(line, { isJoined: true, quote: 'the retry', text: 'why here?' });
    const mine = { ...reply('m1', line), kind: 'mine' } as never;
    expect(view.shown([mine], { tools: 'show' } as never)).toEqual([]);
    const topped = { ...reply('m2', `${line}\n\ngo`), kind: 'mine' } as never;
    expect(
        view.shown([topped], { tools: 'show' } as never).map((r) => r.text),
    ).toEqual(['go']);
});

test('a waiting message leaves at its ↩️, and shows again when the pull ends with it still queued', () => {
    const { view } = createRows();
    const waiting = {
        ...reply('waiting-1', 'and the dark one'),
        isWaiting: true,
        kind: 'mine',
        queued: 'and the dark one',
    } as never;
    const shown = () => view.shown([waiting], { tools: 'show' } as never);
    const drawn = shown();
    const press = view.press(drawn, 'waiting-1#unsend');
    expect(shown()).toEqual([]);
    expect(view.press(drawn, 'waiting-1#unsend')).toBeNull();
    if (press?.kind === 'unsend') press.done();
    expect(shown().map((r) => r.id)).toEqual(['waiting-1', 'waiting-1#unsend']);
});

test('a folded reply paints no mark past its first lines', () => {
    const { notes, view } = createRows();
    view.markTurn([]);
    const source = (LONG as { text: string }).text;
    const words = 'line 79 **viewer**';
    const start = source.indexOf(words);
    notes.set('long', [
        {
            id: 'n',
            passage: {
                parts: [
                    {
                        block: 0,
                        range: { end: start + words.length, start },
                        source,
                        words,
                    },
                ],
            },
            state: 'draft',
        },
    ]);
    const painted = () => {
        gpui.painted.length = 0;
        view.texts(LONG as never, t, 'p', true, (drawn) => drawn);
        return gpui.painted.length;
    };
    expect(painted()).toBe(0);
    view.press([LONG as never], 'long');
    expect(painted()).toBe(1);
});

/** a note on one text view's words @param {number} block */
const noteOn = (source: string, words: string, block = 0, from = 0) => {
    const start = source.indexOf(words, from);
    return {
        id: 'n',
        passage: {
            parts: [
                {
                    block,
                    range: { end: start + words.length, start },
                    source,
                    words,
                },
            ],
        },
        state: 'draft',
    };
};

// a wisphunter read of c5c8c4cf: a message that turns into a note after it drew
test('a message of his that turns into a note draws again, and find reads its new words', () => {
    const { find, view } = createRows();
    const line = { ...reply('m', 'dima on "x" (reply 1): why'), kind: 'mine' };
    const noted = { ...line, look: 'note', quote: 'x', text: 'why' };
    expect(view.bodyLook(noted as never, t, 'p')).not.toBe(
        view.bodyLook(line as never, t, 'p'),
    );
    find.open();
    find.search([line] as never, 'reply');
    expect(find.rangesOf(line as never)).toHaveLength(1);
    expect(find.rangesOf(noted as never)).toEqual([]);
});

// the 🔎's round 1 on slice B
test('a folded code reply paints no mark on the fence it closes with', () => {
    const { notes, view } = createRows();
    view.markTurn([]);
    const lines = Array.from(
        { length: 60 },
        (_, i) => `l${String(i).padStart(2, '0')}`,
    );
    const source = `\`\`\`js\n${lines.join('\n')}\n\`\`\``;
    const code = reply('code', source);
    notes.set('code', [noteOn(source, 'l22')]);
    gpui.painted.length = 0;
    view.texts(code as never, t, 'p', true, (drawn) => drawn);
    expect(gpui.painted).toEqual([]);
});

test('a mark of one text view never paints another at its offsets', () => {
    const { notes, view } = createRows();
    const text = '```ts\none two\n```\n\none two';
    notes.set('a', [noteOn('one two', 'two', 1)]);
    gpui.painted.length = 0;
    view.texts(reply('a', text) as never, t, 'p', true, (drawn) => drawn);
    expect(gpui.painted.map((p) => p.id)).toEqual(['pa@1-1']);
});

// FRM-585 B5
test('a note’s words are a link to it in what the text view draws, its mark on them there', () => {
    const { notes, view } = createRows();
    notes.set('a', [noteOn('the retry is cheap', 'retry')]);
    gpui.painted.length = 0;
    gpui.sources.length = 0;
    view.texts(
        reply('a', 'the retry is cheap') as never,
        t,
        'p',
        true,
        (drawn) => drawn,
    );
    expect(gpui.sources).toEqual(['the [retry](note:n)¹ is cheap']);
    expect(gpui.painted.map((p) => p.range)).toEqual([[5, 10]]);
});

test('a selection over a note’s link is reported back in the markdown as written', () => {
    const { notes, view } = createRows();
    notes.set('a', [noteOn('the retry is cheap', 'retry')]);
    const backs: ((r: { start: number; end: number }) => unknown)[] = [];
    view.texts(reply('a', 'the retry is cheap') as never, t, 'p', true, ((
        drawn: unknown,
        _block: number,
        _source: string,
        back: never,
    ) => {
        backs.push(back);
        return drawn;
    }) as never);
    // «the [retry](note:n)¹ is» selected from «retry» to «is»
    expect(backs[0]?.({ end: 23, start: 5 })).toEqual({ end: 12, start: 4 });
});

test('a press on a note’s row names its note', () => {
    const { view } = createRows();
    const row = {
        ...(reply('a#note-n1', 'why?') as object),
        kind: 'note',
    } as never;
    expect(view.press([row], 'a#note-n1')).toEqual({ id: 'n1', kind: 'note' });
});

test('a note’s words in a code block are painted in its own lines alone', () => {
    const { codePaints, notes, view } = createRows();
    const source = '```ts\ntwo\n```';
    notes.set('a', [
        {
            id: 'n',
            passage: {
                parts: [
                    {
                        block: 1,
                        range: { end: 9, start: 6 },
                        source,
                        words: 'two',
                    },
                ],
            },
            state: 'draft',
        },
    ]);
    const row = reply('a', `one\n${source}`) as never;
    gpui.painted.length = 0;
    view.texts(row, t, 'p', true, (drawn) => drawn);
    expect(gpui.painted).toEqual([]);
    expect(codePaints.map(([, start, end]) => [start, end])).toEqual([[0, 3]]);
});

describe('a click on a message’s pictures', () => {
    const squares = {
        ...(reply('a', '') as object),
        kind: 'file',
        pictures: [
            { id: 'p1', path: '/tmp/1.png' },
            { id: 'p2', path: null },
            { id: 'p3', path: '/tmp/3.png' },
        ],
    } as never;
    const open = (picture: string | null) =>
        createRows().view.press([squares], 'a', picture);
    const files = ['/tmp/1.png', '/tmp/3.png'];

    test.each([
        ['the third, the second not on disk', 'p3', 1],
        ['the first, pressed beside them', null, 0],
    ])('opens %s', (_what, picture, at) => {
        expect(open(picture)).toEqual({ at, files, kind: 'pictures' });
    });

    test('never opens a sibling of the one pressed', () => {
        expect(open('p2')).toBeNull();
    });

    test('its row draws again once a square is made', () => {
        const { made, view } = createRows();
        expect(view.hasBody(squares)).toBe(true);
        const before = view.bodyLook(squares, t, 'p');
        made.set('p1', 'sent/p1.png');
        expect(view.bodyLook(squares, t, 'p')).not.toBe(before);
    });
});

// spec exit 6: the counter said 1 while the reply's cards and files lit up beside it
test('find paints the reply that holds the word, never the rows under it that do not', () => {
    const { find, notes, view } = createRows();
    notes.set('r', [
        { id: 'n1', passage: { parts: [] }, state: 'joined', text: 'why?' },
    ]);
    const joined = reply('r#1', 'nothing here');
    const shown = view.shown(
        [reply('r', 'the viewer in [a](file:///tmp/a.md)'), joined] as never,
        { tools: 'show' } as never,
    );
    expect(shown.map((r) => r.kind)).toEqual([
        'reply',
        'note',
        'file',
        'reply',
    ]);
    find.open();
    const FOUND = '#abcdef';
    const hues = new Proxy(
        {},
        { get: (_t, k) => (k === 'found' ? FOUND : '#336699') },
    ) as never;
    const isPainted = (row: object) => {
        gpui.painted.length = 0;
        gpui.grounds.length = 0;
        view.row(row as never, hues, 'p');
        return gpui.painted.length > 0 || gpui.grounds.includes(FOUND);
    };
    find.search(shown, 'viewer');
    expect(shown.map(isPainted)).toEqual([true, false, false, false]);
    // a file row that holds it is lit whole, by its own words
    find.search(shown, 'a.md');
    expect(isPainted(shown[2] as never)).toBe(true);
});

describe('each match painted in the drawn message (FRM-699:W3)', () => {
    const draw = (i: number, isShown = true) => {
        gpui.painted.length = 0;
        return (view: ReturnType<typeof createRows>['view']) => {
            view.row(rows[i] as never, t, 'p', isShown);
            return gpui.painted.map((m) => [m.id, ...m.range, m.color]);
        };
    };

    test('every match, the stepped one last and stronger', () => {
        const { find, view } = createRows();
        find.open();
        find.search(rows, 'viewer');
        expect(draw(2)(view)).toEqual([['pnew@1-0', 4, 10, '#33669959']]);
        expect(draw(0)(view)).toEqual([
            ['pold@1-0', 4, 10, '#336699'],
            ['pold@1-0', 13, 19, '#336699'],
        ]);
        find.step('newer');
        // wrapped to the oldest row's last match, then to its first
        expect(draw(0)(view)).toEqual([
            ['pold@1-0', 4, 10, '#336699'],
            ['pold@1-0', 13, 19, '#33669959'],
        ]);
        find.step('newer');
        expect(draw(0)(view)).toEqual([
            ['pold@1-0', 13, 19, '#336699'],
            ['pold@1-0', 4, 10, '#33669959'],
        ]);
    });

    test('each block paints its own', () => {
        const { codePaints, find, view } = createRows();
        const mixed = reply('mix', 'a viewer\n```\nviewer\n```') as never;
        find.open();
        find.search([mixed], 'viewer');
        gpui.painted.length = 0;
        view.row(mixed, t, 'p');
        expect(gpui.painted.map((m) => [m.id, ...m.range])).toEqual([
            ['pmix@1-0', 2, 8],
        ]);
        expect(codePaints).toEqual([['mix-1', 0, 6]]);
    });

    test('none in the hidden measured copy', () => {
        const { find, view } = createRows();
        find.open();
        find.search(rows, 'viewer');
        expect(draw(2, false)(view)).toEqual([]);
    });

    test('none in a row the count left out, though its words match', () => {
        const { find, view } = createRows();
        find.open();
        find.search(rows.slice(0, 2), 'viewer');
        expect(draw(2)(view)).toEqual([]);
        expect(draw(0)(view)).toHaveLength(2);
    });
});
