import { describe, expect, test, vi } from 'vitest';

const gpui = vi.hoisted(() => {
    /** the plain words handed to an element as a child */
    const words: string[] = [];
    /** the markdown each text view was handed */
    const sources: string[] = [];
    const make = (): unknown => {
        const self: unknown = new Proxy(
            {},
            {
                get:
                    (_target, name) =>
                    (...args: unknown[]) => {
                        if (name === 'child' && typeof args[0] === 'string')
                            words.push(args[0]);
                        if (name === 'when' && args[0])
                            (args[1] as (el: unknown) => unknown)(self);
                        return self;
                    },
            },
        );
        return self;
    };
    return { make, sources, words };
});
vi.mock('herdr', () => ({ home: () => '/Users/me' }));
vi.mock('gpui-kit', () => ({
    div: () => gpui.make(),
    image: () => gpui.make(),
}));
vi.mock('gpui-base', () => ({
    TextView: {
        markdown: (_id: string, source: string) => {
            gpui.sources.push(source);
            return gpui.make();
        },
    },
    h_flex: () => gpui.make(),
    v_flex: () => gpui.make(),
}));

const { createFind } = await import('./find.js');
const { createMessageRows } = await import('./message-row.js');
const { createRowModel } = await import('./row-model.js');
const { sideNotesOf } = await import('./side-notes.js');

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

function shownWith(record: string) {
    const model = createRowModel();
    model.add(PROBE_TRANSCRIPT);
    const find = createFind();
    const view = createMessageRows({
        column: () => 700,
        find: () => find,
        heldIn: () => [],
        hisReactionsOn: () => [],
        isShowMore: () => true,
        look: () => ({ space: 'normal', tools: 'show' }),
        noteOf: () => null,
        notesOn: () => [],
        reactionsOn: () => [],
        room: () => 700,
        sent: { pathOf: () => null, relOf: () => null },
        sideNotes: () => sideNotesOf(record),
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

    test('a press opens a folded note to its explanation, and it stays open', () => {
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
        expect(notes).toEqual([PROBE_NOTE]);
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
        expect(gpui.words).toEqual(['💡', 'Heads up', `· ${PROBE_NOTE.line}`]);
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
