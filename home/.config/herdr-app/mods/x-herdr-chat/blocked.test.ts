import { expect, test } from 'vitest';

import { isSameAsk, readAsk, screenTail } from './blocked.js';
import { answeredLine, asWritten, toolFields } from './blocked-look.js';
import { createBlockedState } from './blocked-state.js';

const solid = '─'.repeat(92);
const dashed = '╌'.repeat(92);
const hint =
    ' tab to amend · ctrl+x r to report unwanted prompt · esc to cancel';

// claude code 2.1.341's screens, as `hc read` prints them
function screen(...rows: string[]) {
    return [
        '⏺ Calling…',
        '',
        solid,
        ...rows,
        '',
        hint,
        `${solid} 🎨 herdr ─`,
        '',
    ].join('\n');
}
const body = (...rows: string[]) => ['', dashed, ...rows, dashed, ''];

// his shot of 10 Dec 18:41
const twoAnswers = screen(
    ' Tool use',
    ' Claude Artifacts — Read All Comments Tool: (MCP)',
    ...body(
        ' slug: "a3f3391b-3cfe-4390-848c-e309559f91f0"',
        ' thread: "3d407dd2-9c67-4391-a74b-ae3c754af488"',
    ),
    ' About the Claude Artifacts — Read All Comments Tool:',
    ' │ Read the comment threads that read_comments held back. The user is asked',
    ' │ before each read, so call it only where it takes the same arguments and…',
    ' (ctrl+o to expand description)',
    '',
    ' Do you want to proceed?',
    ' ❯ 1. Yes',
    '   2. No',
);
const threeAnswers = (cursor = 1) =>
    screen(
        ' Edit file',
        ' a.txt',
        ...body(' 1 -hello', ' 1 +goodbye'),
        ' Do you want to make this edit to a.txt?',
        ` ${cursor === 1 ? '❯' : ' '} 1. Yes`,
        ` ${cursor === 2 ? '❯' : ' '} 2. Yes, and switch to accept edits (auto-approve file edits and common file commands)`,
        '      for this session (shift+tab)',
        '   3. No',
    );

test('the ask from his shot: its two answers, its fields, the tool’s words apart', () => {
    expect(readAsk(twoAnswers)).toEqual({
        about: 'Read the comment threads that read_comments held back. The user is asked before each read, so call it only where it takes the same arguments and…',
        above: 0,
        answers: [
            { key: '1', text: 'yes' },
            { key: '2', text: 'no' },
        ],
        body: 'slug: "a3f3391b-3cfe-4390-848c-e309559f91f0"\nthread: "3d407dd2-9c67-4391-a74b-ae3c754af488"',
        lead: 'a tool of claude artifacts',
        notes: '',
        title: 'claude asks to read all comments',
    });
});

test('three answers, the long second one whole', () => {
    expect(readAsk(threeAnswers())).toMatchObject({
        answers: [
            { key: '1', text: 'yes' },
            {
                key: '2',
                text: 'yes, and switch to accept edits (auto-approve file edits and common file commands) for this session',
            },
            { key: '3', text: 'no' },
        ],
        body: '1 -hello\n1 +goodbye',
        lead: 'a.txt',
        title: 'claude asks to edit a file',
    });
});

test('a command that prints a numbered list of its own adds no answer', () => {
    const ask = readAsk(
        screen(
            ' Bash command',
            ' Append three rows',
            ...body(
                ' │ for n in 1 2 3; do',
                ' │   echo " ❯ 1. Yes"',
                ' │ done',
            ),
            " A variable in this command can't be checked before it runs",
            '',
            ' Do you want to proceed?',
            ' ❯ 1. Yes',
            '   2. No',
        ),
    );
    expect(ask).toMatchObject({
        answers: [{ text: 'yes' }, { text: 'no' }],
        body: 'for n in 1 2 3; do\n  echo " ❯ 1. Yes"\ndone',
        notes: "A variable in this command can't be checked before it runs",
    });
});

test('an ask of an agent names the agent', () => {
    const ask = readAsk(
        screen(
            ' Fetch · from the web-fetch agent                ctrl+x r to report unwanted prompt',
            ' Claude wants to fetch content from example.org',
            ...body(' url: https://example.org/'),
            ' Do you want to allow Claude to fetch this content?',
            ' ❯ 1. Yes',
            '   2. No, and tell Claude what to do differently',
        ),
    );
    expect(ask?.title).toBe('the web-fetch agent asks to fetch a page');
});

test('an ask taller than the screen says how much of it is above', () => {
    const tall = [
        " │ print('row 60')",
        ' │ EOF',
        dashed,
        '',
        ' Do you want to proceed?',
        ' ❯ 1. Yes',
        '   2. No',
        ' ↑ 35 more lines',
        hint,
        solid,
    ];
    expect(readAsk(tall.join('\n'))).toMatchObject({
        above: 35,
        answers: [{ text: 'yes' }, { text: 'no' }],
        body: "print('row 60')\nEOF",
        title: 'claude is asking',
    });
});

const asked = [' Bash command', ...body(' ls'), ' Do you want to proceed?'];
test.each([
    ['nothing asked', `⏺ Done\n\n${solid}\n❯ \n${solid}\n`],
    [
        'a command scrolled off whole',
        [
            ' Do you want to proceed?',
            ' ❯ 1. Yes',
            '   2. No',
            ' ↑ 52 more lines',
            hint,
            solid,
        ].join('\n'),
    ],
    ['one answer', screen(...asked, ' ❯ 1. Yes')],
    ['a number missing', screen(...asked, ' ❯ 1. Yes', '   3. No')],
    ['no cursor', screen(...asked, '   1. Yes', '   2. No')],
    ['a row of no answer', screen(...asked, ' ❯ 1. Yes', ' ls', '   2. No')],
    [
        'more below',
        screen(...asked, ' ❯ 1. Yes', '   2. No', ' ↓ 2 more lines'),
    ],
    [
        'a question with its own second list',
        screen(
            ' Which one?',
            ' ❯ 1. Red',
            '   2. Blue',
            solid,
            '   3. Chat about this',
        ),
    ],
    [
        'a hint that is not a permission’s',
        screen(...asked, ' ❯ 1. Yes', '   2. No').replace(
            'esc to cancel',
            'ctrl-g to edit',
        ),
    ],
])('%s: no answer is guessed', (_name, text) => {
    expect(readAsk(text)).toBe(null);
});

test('the same ask wherever the cursor stands, never another one', () => {
    expect(isSameAsk(readAsk(threeAnswers(1)), readAsk(threeAnswers(2)))).toBe(
        true,
    );
    expect(isSameAsk(readAsk(threeAnswers()), readAsk(twoAnswers))).toBe(false);
});

test('an unreadable ask keeps its own text, with no rule, hint or blank row', () => {
    const text = screen(
        ' Which one?',
        '',
        ' ❯ 1. Red',
        '   2. Blue',
        dashed,
        '   3. Chat',
    );
    expect(screenTail(text)).toBe(
        ' Which one?\n ❯ 1. Red\n   2. Blue\n   3. Chat',
    );
});

function world(first: string) {
    const at = {
        address: 't1' as string | null,
        isBlocked: true,
        keys: [] as string[][],
        keysCode: 0,
        keysGate: null as Promise<null> | null,
        ms: 1,
        readCode: 0,
        readGate: null as Promise<null> | null,
        screen: first,
    };
    const state = createBlockedState({
        address: () => at.address,
        hc: async (args) => {
            if (args[0] === 'read') {
                const out = { code: at.readCode, stdout: at.screen };
                await at.readGate;
                return out;
            }
            at.keys.push(args);
            await at.keysGate;
            return { code: at.keysCode, stdout: '' };
        },
        isBlocked: () => at.isBlocked,
        now: () => at.ms,
    });
    const cx = {
        notify() {},
        spawn: (run: (cx: unknown) => Promise<unknown>) => run(cx),
        // biome-ignore lint/suspicious/noExplicitAny: the two calls of herdr's context the state makes
    } as any;
    return { at, cx, state };
}

test('a press sends its number to the ask he read, once', async () => {
    const { at, cx, state } = world(twoAnswers);
    await state.read(cx);

    await Promise.all([state.press('2', cx), state.press('1', cx)]);
    await state.press('1', cx);

    expect(at.keys).toEqual([['keys', 't1', '2']]);
    expect(state.pressed()).toBe('2');
});

test('a newer ask on the screen gets no key, and is shown', async () => {
    const { at, cx, state } = world(twoAnswers);
    await state.read(cx);
    at.screen = threeAnswers();

    await state.press('1', cx);

    expect(at.keys).toEqual([]);
    expect(state.note()).toBe('the ask changed, so nothing was sent');
    expect(state.shown()).toMatchObject({ ask: { lead: 'a.txt' } });
    await state.press('3', cx);
    expect(at.keys).toEqual([['keys', 't1', '3']]);
});

test('another thread shown while a press reads gets no key', async () => {
    const { at, cx, state } = world(twoAnswers);
    await state.read(cx);

    const press = state.press('1', cx);
    at.address = 't2';
    state.clear();
    await press;

    expect(at.keys).toEqual([]);
});

test('an answer that did not go says so and can be pressed again', async () => {
    const { at, cx, state } = world(twoAnswers);
    await state.read(cx);
    at.keysCode = 1;
    await state.press('1', cx);
    expect(state.note()).toBe('the answer did not go, press again');

    at.keysCode = 0;
    await state.press('1', cx);

    expect(at.keys).toHaveLength(2);
});

test('a press holds while its key is on its way, then 15 s past it', async () => {
    const { at, cx, state } = world(twoAnswers);
    await state.read(cx);
    let arrive = () => {};
    at.keysGate = new Promise((done) => {
        arrive = () => done(null);
    });
    const press = state.press('1', cx);
    at.ms = 60_000;
    await state.read(cx);
    await state.press('2', cx);
    expect(at.keys).toEqual([['keys', 't1', '1']]);

    arrive();
    await press;
    at.ms += 15_000;
    await state.read(cx);
    expect(state.pressed()).toBe('1');

    at.ms += 1;
    await state.read(cx);
    expect(state.pressed()).toBe(null);
});

test('an answered ask stays while herdr still says blocked', async () => {
    const { at, cx, state } = world(twoAnswers);
    await state.read(cx);
    await state.press('1', cx);
    at.screen = '⏺ Done';

    await state.read(cx);

    expect([state.shown().kind, state.pressed()]).toEqual(['ask', '1']);
});

test('a press whose screen can’t be read sends nothing and keeps the ask', async () => {
    const { at, cx, state } = world(twoAnswers);
    await state.read(cx);
    at.readCode = 1;

    await state.press('1', cx);

    expect([at.keys, state.shown().kind, state.pressed()]).toEqual([
        [],
        'ask',
        null,
    ]);
    expect(state.note()).toBe(
        'the screen could not be read, so nothing was sent',
    );
});

test('a slow read never brings an older ask back', async () => {
    const { at, cx, state } = world(twoAnswers);
    let arrive = () => {};
    at.readGate = new Promise((done) => {
        arrive = () => done(null);
    });
    const slow = state.read(cx);
    at.readGate = null;
    at.screen = threeAnswers();
    await state.read(cx);

    arrive();
    await slow;

    expect(state.shown()).toMatchObject({ ask: { lead: 'a.txt' } });
});

test('a thread that waits no more shows nothing of its ask', async () => {
    const { at, cx, state } = world(twoAnswers);
    await state.read(cx);
    at.isBlocked = false;

    state.read(cx);

    expect(state.shown()).toEqual({ kind: 'reading' });
});

test('an answered ask stays folded while the thread runs on, and goes for the next ask', async () => {
    const { at, cx, state } = world(twoAnswers);
    await state.read(cx);
    await state.press('1', cx);
    expect(state.answered()).toMatchObject({ text: 'yes' });

    at.isBlocked = false;
    await state.read(cx);
    expect(state.answered()).toMatchObject({ text: 'yes' });

    at.isBlocked = true;
    at.screen = threeAnswers();
    await state.read(cx);
    expect(state.answered()).toBeNull();
});

test('an answer that did not go folds nothing', async () => {
    const { at, cx, state } = world(twoAnswers);
    await state.read(cx);
    at.keysCode = 1;
    await state.press('1', cx);
    expect(state.answered()).toBeNull();
});

test('a tool body reads as fields, its quotes off; a body with one other line reads as it stands', () => {
    expect(toolFields('slug: "a3f3"\nthread: "3d40"')).toEqual([
        ['slug', 'a3f3'],
        ['thread', '3d40'],
    ]);
    expect(toolFields('slug: "a3f3"\nnot a field')).toBeNull();
});

test('a one-line command folds beside «claude asked to run»; other asks keep their words', () => {
    const ask = readAsk(twoAnswers);
    if (!ask) throw new Error('no ask');
    expect(
        answeredLine({
            ...ask,
            body: 'git push origin main',
            title: 'claude asks to run a command',
        }),
    ).toEqual({
        asked: 'claude asked to run',
        code: 'git push origin main',
    });
    expect(answeredLine(ask)).toEqual({
        asked: 'claude asked to read all comments',
        code: '',
    });
});

test('a command shows as written: its marks, list starts and indents kept as plain words, a line each', () => {
    expect(asWritten('git log *.md\n1. Yes\n- a\n  done')).toBe(
        'git log \\*.md  \n1\\. Yes  \n\\- a  \n  done',
    );
});

test('a question that is no ask he answered takes the old fold away', async () => {
    const { at, cx, state } = world(twoAnswers);
    await state.read(cx);
    await state.press('1', cx);
    at.isBlocked = false;
    await state.read(cx);
    at.isBlocked = true;
    at.screen = 'a plan to read, no numbered answers\n';
    await state.read(cx);
    expect(state.answered()).toBeNull();
});
