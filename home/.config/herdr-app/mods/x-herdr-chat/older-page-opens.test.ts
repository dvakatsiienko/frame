import { expect, test, vi } from 'vitest';
import '../_shared/emoji-fixture.ts';

const { element } = await vi.hoisted(() => import('../_shared/herdr-fakes.ts'));
vi.mock('herdr', () => ({ home: () => '/Users/me' }));
vi.mock('gpui-kit', () => ({
    div: element,
    image: element,
    svg: element,
}));
vi.mock('gpui-base', () => ({
    TextView: {},
    h_flex: element,
    v_flex: element,
}));
const { createFind } = await import('./find.js');
const { createMessageRows } = await import('./message-row.js');
const { createRowModel } = await import('./row-model.js');

const LOOK = { space: 'normal', tools: 'show' } as never;
const said = (uuid: string, message: string, block: object) =>
    `{"parentUuid":"p",${JSON.stringify({
        message: { content: [block], id: message, role: 'assistant' },
        timestamp: '2026-12-22T08:00:00.000Z',
        type: 'assistant',
        uuid,
    }).slice(1)}`;
const words = (uuid: string, text: string) =>
    said(uuid, 'msg', { text, type: 'text' });
const call = (n: number) =>
    said(`u${n}`, `m${n}`, {
        id: `toolu_${n}`,
        input: { command: `echo ${n}` },
        name: 'Bash',
        type: 'tool_use',
    });
const LONG = Array.from({ length: 80 }, (_, i) => `line ${i}`).join('\n');
const SHOWN_AT = Date.parse('2026-12-22T08:00:07Z');

/** a thread whose newest lines are loaded, the older page still to come */
function world(lines: string[]) {
    const model = createRowModel();
    model.add(lines);
    const find = createFind();
    const rows = createMessageRows({
        column: () => 700,
        find: () => find,
        heldIn: () => [],
        hisReactionsOn: () => [],
        idNow: (id: string) => model.idNow(id),
        isShowMore: () => true,
        look: () => LOOK,
        noteOf: () => null,
        notesOn: () => [],
        reactionsOn: () => [],
        room: () => 700,
        sent: { pathOf: () => null, relOf: () => null },
        sideNotes: () => [
            { explanation: 'why', line: 'a note', shownAt: SHOWN_AT, tag: 'x' },
        ],
        withoutNotes: (row: { text: string }) => row.text,
    } as never);
    const shown = () => rows.booked(rows.shown(model.rows, LOOK));
    const press = (id: string) => rows.press(shown(), id);
    return { model, press, shown };
}

// the hunt's architect-reading 19: the older page gives the row he opened its own id
test('a tool run and a call he opened stay open when an older page joins the run', () => {
    const w = world([call(2), call(3)]);
    w.press('u2');
    w.press(w.shown().find((r) => r.text === 'Bash echo 3')?.id ?? '');
    const card = JSON.stringify({ command: 'echo 3' }, null, 2);
    const opened = ['Bash echo 2', 'Bash echo 3', card];
    const texts = () =>
        w
            .shown()
            .filter((r) => r.kind === 'tool')
            .slice(1)
            .map((r) => r.text);
    expect(texts()).toEqual(opened);
    w.model.addEarlier([call(1)]);
    expect(['u1', 'u2', 'gone'].map(w.model.idNow)).toEqual([
        'u1',
        'u1',
        'gone',
    ]);
    expect(texts()).toEqual(['Bash echo 1', ...opened]);
    // and each closes under its new id
    w.press(w.shown().find((r) => r.text === 'Bash echo 3')?.id ?? '');
    expect(texts()).toEqual(['Bash echo 1', 'Bash echo 2', 'Bash echo 3']);
    w.press('u1');
    expect(texts()).toEqual([]);
});

test('a long reply he opened and its side note stay open when an older page joins the reply', () => {
    const w = world([words('u2', LONG)]);
    const looks = () => w.shown().map((r) => [r.kind, r.look]);
    expect(looks()).toEqual([
        ['reply', 'fold'],
        ['side', 'fold'],
    ]);
    w.press('u2');
    w.press(`u2#side-${SHOWN_AT}`);
    const opened = [
        ['reply', undefined],
        ['side', undefined],
    ];
    expect(looks()).toEqual(opened);
    w.model.addEarlier([words('u1', 'its first part')]);
    expect(w.model.rows[0]?.id).toBe('u1');
    expect(looks()).toEqual(opened);
});
