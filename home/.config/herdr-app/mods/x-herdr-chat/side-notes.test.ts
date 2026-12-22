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
const { sideNotesOf } = await import('./side-notes.js');
const { SIDE_FOLD } = await import('./side-row.js');

const PROBE_TRANSCRIPT = [
    '{"parentUuid":null,"type":"user","uuid":"27cd60e1-1ced-4f4e-915e-b3d691569c99","timestamp":"2026-12-03T16:14:06.161Z","promptId":"ba95877e-c95d-4fc3-9498-b2166e741611","origin":{"kind":"human"},"message":{"id":null,"role":"user","content":"The test fails. Find out why, fix money.js so splitBill always returns parts that add back to the to"}}',
    '{"parentUuid":"84a6c880-8a23-4c60-9bd3-4e996d5a8151","type":"assistant","uuid":"5137fc14-3304-4393-88b4-3ba688492094","timestamp":"2026-12-03T16:14:08.534Z","message":{"id":"msg_011Chf68AB98hHZFTeGVd4qa","role":"assistant","content":[{"type":"text","text":"hey Sonnet 5.5 here. I\'ll look at the repo and the failing test first."}]}}',
    '{"parentUuid":"5137fc14-3304-4393-88b4-3ba688492094","type":"assistant","uuid":"ef89d472-ce74-415f-9074-9c9214ccd7aa","timestamp":"2026-12-03T16:14:09.146Z","message":{"id":"msg_011Chf68AB98hHZFTeGVd4qa","role":"assistant","content":[{"type":"tool_use","id":"toolu_01WfioeNjtiFPbAwaZtENVpd","name":"Bash","input":{"command":"{\\"command\\":\\"ls -la; cat money.js; ls *test* 2>/dev/null; bun"}}]}}',
    '{"parentUuid":"ef89d472-ce74-415f-9074-9c9214ccd7aa","type":"user","uuid":"d7ca0005-7261-4a60-a929-b00ddf2aa1f6","timestamp":"2026-12-03T16:14:09.372Z","promptId":"ba95877e-c95d-4fc3-9498-b2166e741611","message":{"id":null,"role":"user","content":[{"type":"tool_result","tool_use_id":"toolu_01WfioeNjtiFPbAwaZtENVpd","content":"total 24\\ndrwxr-xr-x@   7 dima  wheel   224 Dec  3 18:13 .\\ndr"}]}}',
    '{"parentUuid":"46e26c97-de7c-4b12-b348-c15b9604c97a","type":"assistant","uuid":"5e2260cf-0601-4f12-a916-68b2e5115516","timestamp":"2026-12-03T16:14:26.315Z","message":{"id":"msg_011Chf69FarZfwCWbctYybbH","role":"assistant","content":[{"type":"text","text":"`splitBill` now always returns parts that add back to the total. `bun test` passes (7 tests), but yo"}]}}',
    '{"parentUuid":"a5cacfec-188b-42b1-9dd7-61a737b54994","type":"user","uuid":"5433c1e9-9e54-4576-bddc-ebd28af514a9","timestamp":"2026-12-03T16:14:40.696Z","promptId":"847f7888-da1a-4009-bbdd-3fc3f4f4005c","origin":{"kind":"human"},"message":{"id":null,"role":"user","content":"<hc from=\\"t1dh herdr-codie\\">Run this exact command and paste its output, nothing else: claude plugin"}}',
    '{"parentUuid":"7b46a9e4-ea9e-4829-ad5b-2348675403fe","type":"assistant","uuid":"e22992f4-b500-465c-904c-e9b0dc60b001","timestamp":"2026-12-03T16:14:43.650Z","message":{"id":"msg_011Chf6AhYbNbkqHSiGR7unU","role":"assistant","content":[{"type":"tool_use","id":"toolu_018jQPGh4yqAP2TGXsBebzoo","name":"Bash","input":{"command":"{\\"command\\":\\"claude plugin list 2>&1 | grep -B1 -A3 you-shoul"}}]}}',
    '{"parentUuid":"e22992f4-b500-465c-904c-e9b0dc60b001","type":"user","uuid":"4810900a-e87f-4db6-9ae1-50a8a0909035","timestamp":"2026-12-03T16:14:44.551Z","promptId":"847f7888-da1a-4009-bbdd-3fc3f4f4005c","message":{"id":null,"role":"user","content":[{"type":"tool_result","tool_use_id":"toolu_018jQPGh4yqAP2TGXsBebzoo","content":"  ❯ cc-plugin-you-should-know@builtin\\n    Status: ✔ enabled\\n"}]}}',
    '{"parentUuid":"be74dfa9-d578-491e-a169-59b791cdc55c","type":"assistant","uuid":"45759885-df64-41d3-a702-c9515f7c09ec","timestamp":"2026-12-03T16:14:45.530Z","message":{"id":"msg_011Chf6AybEPMDMeSk24hVeG","role":"assistant","content":[{"type":"text","text":"```\\n  ❯ cc-plugin-you-should-know@builtin\\n    Status: ✔ enabled\\n    Note: Disabled in ~/.claude/sett"}]}}',
];

// the note the probe's thread showed, as the stash copies it: its line and time read off the builtin's store at 18:14
const PROBE_NOTE = {
    explanation:
        "**Nightly charges now round unevenly**\n\nA bill can't always split evenly into whole cents. The fixed `splitBill` now gives the leftover cents to the first guests.",
    line: 'The fix makes the nightly charge job bill the first guests a cent more than the rest.',
    shownAt: 1796314468450,
    tag: 'Heads up',
};
const FIRST_REPLY = '5e2260cf-0601-4f12-a916-68b2e5115516';
const SECOND_REPLY = '45759885-df64-41d3-a702-c9515f7c09ec';

function shownWith(record: string, room = 700) {
    const model = createRowModel();
    model.add(PROBE_TRANSCRIPT);
    const find = createFind();
    const view = createMessageRows({
        column: () => 700,
        find: () => find,
        heldIn: () => [],
        hisReactionsOn: () => [],
        idNow: (id: string) => id,
        isShowMore: () => true,
        look: () => ({ space: 'normal', tools: 'show' }),
        noteOf: () => null,
        notesOn: () => [],
        reactionsOn: () => [],
        room: () => room,
        sent: { pathOf: () => null, relOf: () => null },
        sideNotes: () => sideNotesOf(record),
        withoutNotes: (row: { text: string }) => row.text,
    } as never);
    const shown = () =>
        view.shown(model.rows, { space: 'normal', tools: 'show' } as never);
    return { shown, view };
}
const line = (note: object) => JSON.stringify(note);
const after = (rows: { id: string; kind: string }[], id: string) =>
    rows[rows.findIndex((r) => r.id === id) + 1];

describe('a «You should know» note stands under the reply it followed (FRM-717)', () => {
    test("the probe's note sits right under the reply it showed after", () => {
        const rows = shownWith(line(PROBE_NOTE)).shown();
        expect(rows.filter((r) => r.kind === 'side')).toHaveLength(1);
        expect(after(rows, FIRST_REPLY)).toMatchObject({
            kind: 'side',
            text: PROBE_NOTE.line,
        });
    });

    test('two notes from two turns back to back each sit under their own reply', () => {
        const second = {
            ...PROBE_NOTE,
            line: 'the plugin list',
            shownAt: Date.parse('2026-12-03T16:14:47Z'),
        };
        const rows = shownWith(
            [line(PROBE_NOTE), line(second)].join('\n'),
        ).shown();
        expect(after(rows, FIRST_REPLY)?.text).toBe(PROBE_NOTE.line);
        expect(after(rows, SECOND_REPLY)?.text).toBe('the plugin list');
    });

    test('a note older than every reply read stands nowhere', () => {
        const early = {
            ...PROBE_NOTE,
            shownAt: Date.parse('2026-12-03T16:00:00Z'),
        };
        expect(
            shownWith(line(early))
                .shown()
                .some((r) => r.kind === 'side'),
        ).toBe(false);
    });

    test('a press in an open note leaves it open, its words stay his to select', () => {
        const { shown, view } = shownWith(line(PROBE_NOTE));
        const id = `${FIRST_REPLY}#side-${PROBE_NOTE.shownAt}`;
        expect(view.press(shown(), id)).toEqual({ kind: 'redraw' });
        const open = shown().find((r) => r.id === id);
        expect(open?.text).toContain('Nightly charges now round unevenly');
        expect(view.hasBody(open as never)).toBe(true);
        expect(view.press(shown(), id)).toBeNull();
    });
});

describe('the record is read whole lines only', () => {
    test('a broken line, a line with no words and a twin of one time are dropped', () => {
        const notes = sideNotesOf(
            [
                '{not json',
                line({ ...PROBE_NOTE, line: '  ' }),
                line(PROBE_NOTE),
                line({
                    ...PROBE_NOTE,
                    shownAt: new Date(PROBE_NOTE.shownAt).toISOString(),
                }),
            ].join('\n'),
        );
        // the tag the thread wrote is drawn lowercase, as every word herdr shows
        expect(notes).toEqual([{ ...PROBE_NOTE, tag: 'heads up' }]);
    });
});

describe('a folded note draws one line: its mark, its tag and its line', () => {
    test('the words it hands its elements', () => {
        const { shown, view } = shownWith(line(PROBE_NOTE));
        const folded = shown().find((r) => r.kind === 'side');
        gpui.words.length = 0;
        view.row(
            folded as never,
            new Proxy({}, { get: () => '#336699' }) as never,
            '',
        );
        expect(gpui.words).toEqual(['💡', 'heads up', `· ${PROBE_NOTE.line}`]);
    });
});

describe('a note that arrives above his place moves nothing he reads', () => {
    test('it counts among the note rows over a row', async () => {
        const { notesBefore } = await import('./note-rows.js');
        const rows = shownWith(line(PROBE_NOTE)).shown();
        const last = rows.at(-1)?.id ?? '';
        expect(notesBefore(rows, last)).toBe(1);
    });
});

describe('a turn begun just before a note showed is not the one it followed', () => {
    test('a note showing 5 s into the next turn stays under the reply before it', () => {
        const raced = {
            ...PROBE_NOTE,
            shownAt: Date.parse('2026-12-03T16:14:45.600Z'),
        };
        const rows = shownWith(line(raced)).shown();
        expect(after(rows, FIRST_REPLY)?.kind).toBe('side');
        expect(after(rows, SECOND_REPLY)).toBeUndefined();
    });

    test('a record line with no time is dropped, never read as 1970', () => {
        expect(sideNotesOf(line({ ...PROBE_NOTE, shownAt: null }))).toEqual([]);
    });
});

const THEME = new Proxy({}, { get: () => '#336699' }) as never;
const NOTE_ID = `${FIRST_REPLY}#side-${PROBE_NOTE.shownAt}`;
type Made = { kind: string; calls: [string, unknown[]][]; kids: Made[] };
const madeOf = (el: unknown) => gpui.made.get(el as object) as Made;
const callOf = (el: Made, name: string) =>
    el.calls.find(([n]) => n === name)?.[1];
/** every element under one, itself first */
const under = (el: Made): Made[] => [el, ...el.kids.flatMap(under)];
/** the note's bubble: the element its tint and left bar were drawn on */
const bubbleOf = (el: Made) =>
    under(el).find((e) => callOf(e, 'border_l_3')) as Made;

describe('an open note keeps its words inside its bubble (FRM-717:W8)', () => {
    // the Chat view's narrowest room (a bubble's floor is 240 px) and a wide one
    test.each([240, 1400])(
        'at a room of %i px its lines wrap inside the bubble',
        (room) => {
            const { shown, view } = shownWith(line(PROBE_NOTE), room);
            view.press(shown(), NOTE_ID);
            const open = shown().find((r) => r.id === NOTE_ID);
            const bubble = bubbleOf(madeOf(view.row(open as never, THEME, '')));
            expect(bubble.kind).toBe('v_flex');
            expect(callOf(bubble, 'max_w')).toEqual([
                Math.max(240, Math.floor(room * 0.8)),
            ]);
            expect(callOf(bubble, 'min_w')).toEqual([0]);
            // a set width, so its words wrap at the bubble's edge, never one line wide and clipped (W10)
            expect(callOf(bubble, 'w_full')).toEqual([]);
            const text = under(bubble).find((e) => e.kind === 'text') as Made;
            const holder = under(bubble).find((e) =>
                e.kids.includes(text),
            ) as Made;
            expect(callOf(holder, 'min_w')).toEqual([0]);
            expect(callOf(holder, 'w_full')).toEqual([]);
        },
    );
});

// a path or url with no space has no word break: it must still wrap inside the bubble, drawn as his chat draws it
const LONG_TOKEN = `/Users/me/frame/${'deep-folder-name/'.repeat(10)}file-with-a-very-long-name.ts`;

describe('an open note with a 200-char token keeps it inside its bubble (FRM-717:W10)', () => {
    test.each([240, 1400])(
        'at a room of %i px, through the body draw',
        (room) => {
            expect(LONG_TOKEN.length).toBeGreaterThanOrEqual(200);
            expect(LONG_TOKEN).not.toMatch(/\s/);
            const note = {
                ...PROBE_NOTE,
                explanation: `see ${LONG_TOKEN}`,
                line: LONG_TOKEN,
            };
            const { shown, view } = shownWith(line(note), room);
            view.press(shown(), NOTE_ID);
            const open = shown().find((r) => r.id === NOTE_ID);
            gpui.sources.length = 0;
            const made = madeOf(
                view.drawBody(open as never, THEME, '', {
                    pressing: (head: unknown) => head,
                    reporting: (el: unknown) => el,
                } as never),
            );
            // the token reaches the text whole: never cut, never lost
            expect(gpui.sources.some((s) => s.includes(LONG_TOKEN))).toBe(true);
            const texts = under(made).filter((e) => e.kind === 'text');
            expect(texts.length).toBeGreaterThan(0);
            // every element from the body down to a text may shrink below its words and spans the bubble,
            // so the text wraps at the bubble's edge
            const pathTo = (from: Made, to: Made): Made[] | null =>
                from.kids.includes(to)
                    ? [from]
                    : from.kids.reduce<Made[] | null>((found, kid) => {
                          if (found) return found;
                          const rest = pathTo(kid, to);
                          return rest ? [from, ...rest] : null;
                      }, null);
            for (const text of texts) {
                const path = pathTo(made, text);
                for (const holder of path ?? []) {
                    expect(callOf(holder, 'min_w')).toEqual([0]);
                    expect(callOf(holder, 'w_full')).toEqual([]);
                }
            }
        },
    );
});

describe('an open note folds back from its head, by a press (FRM-717:W9)', () => {
    test('a press on its head folds it back', () => {
        const { shown, view } = shownWith(line(PROBE_NOTE));
        view.press(shown(), NOTE_ID);
        expect(view.press(shown(), NOTE_ID, SIDE_FOLD)).toEqual({
            kind: 'redraw',
        });
        expect(shown().find((r) => r.id === NOTE_ID)?.look).toBe('fold');
    });
});

describe("an open note's body hands its head to the fold press", () => {
    test('the fold head carries the fold press, and the note takes no focus (dima, 8 Dec 14:54)', () => {
        const { shown, view } = shownWith(line(PROBE_NOTE));
        view.press(shown(), NOTE_ID);
        const open = shown().find((r) => r.id === NOTE_ID);
        const pressed: string[] = [];
        const made = madeOf(
            view.drawBody(open as never, THEME, '', {
                pressing: (head: unknown, picture: string) => {
                    pressed.push(picture);
                    return head;
                },
                reporting: (el: unknown) => el,
            } as never),
        );
        expect(pressed).toEqual([SIDE_FOLD]);
        expect(
            under(made).some((e) =>
                e.calls.some(
                    ([n]) => n === 'track_focus' || n === 'key_context',
                ),
            ),
        ).toBe(false);
    });
});
