import { describe, expect, test, vi } from 'vitest';

const gpui = vi.hoisted(() => {
    /** the plain words handed to an element as a child */
    const words: string[] = [];
    /** the markdown each text view was handed */
    const sources: string[] = [];
    type Made = { kind: string; calls: [string, unknown[]][]; kids: Made[] };
    /** every element made, by its proxy */
    const made = new WeakMap<object, Made>();
    const make = (kind = 'div'): unknown => {
        const it: Made = { calls: [], kids: [], kind };
        const self: object = new Proxy(
            {},
            {
                get:
                    (_target, name) =>
                    (...args: unknown[]) => {
                        it.calls.push([String(name), args]);
                        if (name === 'child' && typeof args[0] === 'string')
                            words.push(args[0]);
                        if (name === 'child' && made.has(args[0] as object))
                            it.kids.push(made.get(args[0] as object) as Made);
                        if (name === 'when' && args[0])
                            (args[1] as (el: unknown) => unknown)(self);
                        return self;
                    },
            },
        );
        made.set(self, it);
        return self;
    };
    return { made, make, sources, words };
});
vi.mock('herdr', () => ({ home: () => '/Users/me' }));
vi.mock('gpui-kit', () => ({
    div: () => gpui.make(),
    image: () => gpui.make(),
    svg: () => gpui.make(),
}));
vi.mock('gpui-base', () => ({
    TextView: {
        markdown: (_id: string, source: string) => {
            gpui.sources.push(source);
            return gpui.make('text');
        },
    },
    h_flex: () => gpui.make('h_flex'),
    v_flex: () => gpui.make('v_flex'),
}));

const { createFind } = await import('./find.js');
const { createMessageRows } = await import('./message-row.js');
const { createRowModel } = await import('./row-model.js');
const { dotNoteOf, noteDots, numberedNotes } = await import('./note-dots.js');

// FRM-753 A: his notes as numbered dots in the dim line, cards under the message only inline
const TRANSCRIPT = [
    '{"parentUuid":null,"type":"user","uuid":"u1","timestamp":"2026-12-03T16:14:06.161Z","promptId":"p1","origin":{"kind":"human"},"message":{"id":null,"role":"user","content":"why does it fail"}}',
    '{"parentUuid":"u1","type":"assistant","uuid":"r1","timestamp":"2026-12-03T16:14:08.534Z","message":{"id":"m1","role":"assistant","content":[{"type":"text","text":"the retry runs twice, so the count doubles"}]}}',
];
const note = (id: string, text: string) =>
    ({ grade: null, id, state: 'draft', text }) as never;
const NOTES = [
    note('n1', 'too long'),
    note('n2', ' '),
    note('n3', 'why twice'),
];

function rowsWith(kept = {}) {
    const model = createRowModel();
    model.add(TRANSCRIPT);
    const find = createFind();
    const look = { ...kept, space: 'normal', tools: 'show' };
    const view = createMessageRows({
        column: () => 700,
        find: () => find,
        heldIn: () => [],
        hisReactionsOn: () => [],
        idNow: (id: string) => id,
        isShowMore: () => true,
        look: () => look,
        noteOf: () => null,
        notesOn: (row: { id: string }) => (row.id === 'r1' ? NOTES : []),
        reactionsOn: () => [],
        room: () => 700,
        sent: { pathOf: () => null, relOf: () => null },
        sideNotes: () => [],
        withoutNotes: (row: { text: string }) => row.text,
    } as never);
    return { rows: view.shown(model.rows, look as never), view };
}

describe('his notes as dots in the dim line', () => {
    test('the live notes keep the number their words carry, the emptied one out', () => {
        expect(
            numberedNotes(NOTES).map(({ note, number }) => [note.id, number]),
        ).toEqual([
            ['n1', 1],
            ['n3', 3],
        ]);
    });

    test.each([
        ['nothing kept', {}],
        ['a kept «hover»', { notes: 'hover' }],
    ])(
        'each live note draws its card under the message too, with %s',
        (_what, kept) => {
            const cards = rowsWith(kept).rows.filter((r) => r.kind === 'note');
            expect(cards.map((r) => r.note?.number)).toEqual([1, 3]);
        },
    );

    test('the reply’s dim line draws a dot per live note and no count, each dot pressed as its note', () => {
        const { rows, view } = rowsWith();
        const reply = rows.find((r) => r.id === 'r1');
        const pressed: string[] = [];
        gpui.words.length = 0;
        view.drawLine(
            reply as never,
            T as never,
            (el: unknown, what: string) => {
                pressed.push(what);
                return el;
            },
        );
        expect([
            gpui.words.filter((w) => /^\d|note/.test(w)),
            pressed.sort(),
        ]).toEqual([
            ['1', '3'],
            ['note-dot:n1', 'note-dot:n3', 'react:icon'],
        ]);
    });

    test('a dot’s press opens its note’s box', () => {
        const { rows, view } = rowsWith();
        expect([
            view.press(rows, 'r1', 'note-dot:n3'),
            dotNoteOf('react:icon'),
        ]).toEqual([{ id: 'n3', kind: 'note' }, null]);
    });
});

const T = {
    foreground: '#1b2024',
    mark_parked: '#fbe38a',
    mark_taken: '#cfe8d5',
    mark_waits: '#e4e5f9',
};

test('a dot takes the ground its note’s words are marked with, in ink', () => {
    const [group] = noteDots(T as never, 'r1', NOTES, null);
    const group_ = gpui.made.get(group as object);
    const dots = (group_?.calls.find(([n]) => n === 'children')?.[1][0] ??
        []) as object[];
    const last = (el: object, name: string) =>
        gpui.made.get(el)?.calls.findLast(([n]) => n === name)?.[1][0];
    expect(dots.map((d) => [last(d, 'bg'), last(d, 'text_color')])).toEqual([
        ['#fbe38a', '#1b2024'],
        ['#fbe38a', '#1b2024'],
    ]);
});
