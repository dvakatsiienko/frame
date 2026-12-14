import {
    A,
    JOINS,
    TOOL,
    endTurn,
    row,
    say,
    session,
    step,
} from './herdr-world.ts';
import { type Engine, expect, mock, test } from './shared-boot.ts';

const props = {
    bodyColumns: 100,
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 12,
    scroll: { bodyRows: 40, offset: 0 },
    view: {},
};

for (const surface of ['terminal', 'desktop'] as const) {
    test(`the button flips afk on ${surface}`, async ($, on) => {
        mock.clock(on);
        mock.store(on);
        on('session.start', (_$, e) => ({ cwd: e.cwd }));
        on('ui.render', ($, e) => $.ui.resolve(e).Box({}));
        await $.session.start({ cwd: '/tmp', isInteractive: true, surface });
        const ui = await $.ui.mount({
            component: 'AbovePrompt',
            plugin: 'x-mod-stash',
            props,
            surface,
        });
        // one icon either way; the secondary chip is the state
        const before = (await ui.find({ key: 'afk' }))?.props.variant;
        await ui.press({ key: 'afk' });
        const after = (await ui.find({ key: 'afk' }))?.props.variant;
        expect([before, after]).toEqual([undefined, 'secondary']);
    });
}

test('the button flips what the store holds, even when another session flipped it since the last poll', async ($, on) => {
    mock.clock(on);
    const store = new Map<string, unknown>();
    on('store.get', (_$, e) => ({ value: store.get(e.key) }));
    on('store.set', (_$, e) => {
        store.set(e.key, e.value);
        return { value: undefined };
    });
    on('store.keys', () => ({ value: [...store.keys()] }));
    on('store.delete', (_$, e) => {
        store.delete(e.key);
        return { value: undefined };
    });
    on('session.start', (_$, e) => ({ cwd: e.cwd }));
    on('ui.render', ($, e) => $.ui.resolve(e).Box({}));
    await $.session.start({
        cwd: '/tmp',
        isInteractive: true,
        surface: 'terminal',
    });
    const ui = await $.ui.mount({
        component: 'AbovePrompt',
        plugin: 'x-mod-stash',
        props,
        surface: 'terminal',
    });
    store.set('afk', { at: 0, on: true });
    await ui.press({ key: 'afk' });
    expect((store.get('afk') as { on?: boolean }).on).toBe(false);
});

test('every prompt carries the local clock', async ($, on) => {
    mock.clock(on, { now: new Date(2026, 9, 7, 14, 5).getTime() });
    mock.store(on);
    const seen: (readonly string[] | undefined)[] = [];
    on('session.start', (_$, e) => ({ cwd: e.cwd }));
    on('prompt.submit', (_$, e) => {
        seen.push(e.context);
        return { text: e.text };
    });
    await $.session.start({
        cwd: '/tmp',
        isInteractive: true,
        surface: 'terminal',
    });
    await $.prompt.submit({
        origin: { kind: 'composer' },
        text: 'hi',
        wait: false,
    });
    const offset = -new Date(2026, 9, 7, 14, 5).getTimezoneOffset() / 60;
    expect(seen[0]).toContainEqual(
        `now 14:05 UTC${offset >= 0 ? '+' : ''}${offset}`,
    );
});

test('a prompt carries the away note only while afk is on', async ($, on) => {
    mock.clock(on);
    mock.store(on);
    const seen: (readonly string[] | undefined)[] = [];
    on('session.start', (_$, e) => ({ cwd: e.cwd }));
    on('ui.render', ($, e) => $.ui.resolve(e).Box({}));
    on('prompt.submit', (_$, e) => {
        seen.push(e.context);
        return { text: e.text };
    });
    await $.session.start({
        cwd: '/tmp',
        isInteractive: true,
        surface: 'terminal',
    });
    const ui = await $.ui.mount({
        component: 'AbovePrompt',
        plugin: 'x-mod-stash',
        props,
        surface: 'terminal',
    });
    await $.prompt.submit({
        origin: { kind: 'composer' },
        text: 'hi',
        wait: false,
    });
    await ui.press({ key: 'afk' });
    await $.prompt.submit({
        origin: { kind: 'composer' },
        text: 'hi again',
        wait: false,
    });
    expect(seen[0] ?? []).not.toContainEqual(expect.stringContaining('afk'));
    expect(seen[1]).toContainEqual(
        expect.stringMatching(
            /^dima is afk since \d\d:\d\d: run on your own\. anything that waits only on his hands .*\(a real-pointer click, a probe, a pick with a clear default\) is yours: do it, log it with its undo\. what he must see or decide waits for his return: .* send no ping\.$/,
        ),
    );
});

// FRM-747: a member's turn comes from clio's SendMessage, never his typing; it carries the same line
test("a member's turn a peer message starts carries the AFK line, and none while AFK is off", async ($, on) => {
    mock.clock(on);
    mock.store(on);
    const seen: (readonly string[] | undefined)[] = [];
    on('session.start', (_$, e) => ({ cwd: e.cwd }));
    on('ui.render', ($, e) => $.ui.resolve(e).Box({}));
    on('prompt.submit', (_$, e) => {
        seen.push(e.context);
        return { text: e.text };
    });
    on('turn.complete', () => ({ text: '' }));
    await $.session.start({
        cwd: '/tmp',
        isInteractive: true,
        surface: 'terminal',
    });
    const ui = await $.ui.mount({
        component: 'AbovePrompt',
        plugin: 'x-mod-stash',
        props,
        surface: 'terminal',
    });
    const peer = (text: string) =>
        $.prompt.submit({
            origin: { kind: 'peer' } as never,
            text,
            wait: false,
        });
    const end = () =>
        $.turn.complete({
            answer: '',
            durationMs: 1,
            isAborted: false,
            reason: 'answer',
            turnId: 't',
        });
    await peer('[ask] step 1?');
    await end();
    await ui.press({ key: 'afk' });
    await peer('🟢 go');
    const afk = (c: readonly string[] | undefined) =>
        (c ?? []).filter((l) => l.startsWith('dima is afk'));
    expect([afk(seen[0]), afk(seen[1])]).toEqual([
        [],
        [
            expect.stringMatching(
                /^dima is afk since \d\d:\d\d: run on your own\. .*a real-pointer click.* send no ping\.$/,
            ),
        ],
    ]);
});

test('an AFK pressed on an earlier day names its date in the line', async ($, on) => {
    const clock = mock.clock(on);
    const entries: Record<string, unknown> = {};
    on('store.get', (_$, e) => ({ value: entries[e.key] }));
    on('store.set', (_$, e) => {
        entries[e.key] = e.value;
        return { value: undefined };
    });
    on('store.delete', (_$, e) => {
        delete entries[e.key];
        return { value: undefined };
    });
    on('store.keys', () => ({ value: Object.keys(entries) }));
    const seen: (readonly string[] | undefined)[] = [];
    on('session.start', (_$, e) => ({ cwd: e.cwd }));
    on('ui.render', ($, e) => $.ui.resolve(e).Box({}));
    on('prompt.submit', (_$, e) => {
        seen.push(e.context);
        return { text: e.text };
    });
    await $.session.start({
        cwd: '/tmp',
        isInteractive: true,
        surface: 'terminal',
    });
    entries.afk = { at: clock.now() - 30 * 60 * 60 * 1000, on: true };
    // from his phone: a typed prompt at the mac would end the afk (FRM-751)
    await $.prompt.submit({
        origin: { kind: 'bridge' } as never,
        text: 'still away?',
        wait: false,
    });
    expect((seen[0] ?? []).filter((l) => l.startsWith('dima is afk'))).toEqual([
        expect.stringMatching(
            /^dima is afk since [A-Z][a-z]{2} \d\d \d\d:\d\d: /,
        ),
    ]);
});

test('an afk flip mid-turn reaches the next tool call once', async ($, on) => {
    mock.clock(on);
    mock.store(on);
    on('session.start', (_$, e) => ({ cwd: e.cwd }));
    on('ui.render', ($, e) => $.ui.resolve(e).Box({}));
    on('prompt.submit', (_$, e) => ({ text: e.text }));
    on('tool.call', () => ({ result: {}, text: 'done' }));
    await $.session.start({
        cwd: '/tmp',
        isInteractive: true,
        surface: 'terminal',
    });
    const ui = await $.ui.mount({
        component: 'AbovePrompt',
        plugin: 'x-mod-stash',
        props,
        surface: 'terminal',
    });
    await $.prompt.submit({
        origin: { kind: 'composer' },
        text: 'go',
        wait: false,
    });
    await ui.press({ key: 'afk' });
    const bash = () => $.tool.call({ command: 'ls', tool: 'Bash' });
    expect((await bash()).context).toContainEqual(
        expect.stringMatching(
            /^dima is afk since \d\d:\d\d: run on your own\. .* send no ping\.$/,
        ),
    );
    expect((await bash()).context ?? []).toHaveLength(0);
});

// FRM-751: his keyboard turns 💨 off once it has been on 2 min; «i'm afk» sent right after the press keeps it
type World = Awaited<ReturnType<typeof session>>;
const afkOn = (s: World) => {
    s.store.set('afk', { at: s.clock.now(), on: true, wakerBefore: false });
    s.store.set('waker', { at: s.clock.now(), on: true });
};
const isAfk = (s: World) => (s.store.get('afk') as { on?: boolean }).on;
const lines = (s: World, at: number) =>
    (s.contexts[at] ?? []).filter((l) => /^(?:afk off|dima is afk)/.test(l));
const prompt = ($: Engine, kind: string) =>
    $.prompt.submit({ origin: { kind } as never, text: 'hi', wait: false });

test('a typed prompt inside the 2 min grace keeps afk on, one after it turns afk off and puts the waker back', async ($, on) => {
    const s = await session($, on);
    afkOn(s);
    await s.clock.advance(30_000);
    await say($, "i'm afk");
    await endTurn($);
    const early = [isAfk(s), lines(s, 0)];
    await s.clock.advance(3 * 60_000);
    await say($, 'back');
    expect([
        ...early,
        isAfk(s),
        (s.store.get('waker') as { on?: boolean }).on,
        lines(s, 1),
    ]).toEqual([
        true,
        [expect.stringMatching(/^dima is afk since \d\d:\d\d: /)],
        false,
        false,
        [expect.stringMatching(/^afk off: dima typed at \d\d:\d\d$/)],
    ]);
});

test('a phone prompt, a peer message and a plugin turn past the grace leave afk on', async ($, on) => {
    const s = await session($, on);
    afkOn(s);
    await s.clock.advance(5 * 60_000);
    for (const kind of ['bridge', 'peer', 'plugin']) {
        await prompt($, kind);
        await endTurn($);
    }
    expect(isAfk(s)).toBe(true);
});

test('switching afk on again restarts the grace', async ($, on) => {
    const s = await session($, on);
    afkOn(s);
    await s.clock.advance(5 * 60_000);
    afkOn(s);
    await s.clock.advance(60_000);
    await say($);
    expect(isAfk(s)).toBe(true);
});

test('a herdr line he typed past the grace turns afk off at the next tool step', async ($, on) => {
    const s = await session($, on);
    await say($);
    afkOn(s);
    await s.clock.advance(3 * 60_000);
    s.files.set(JOINS, row('j1', 'still here'));
    s.mtimes.set(JOINS, s.clock.now());
    expect([await step($), isAfk(s)]).toEqual([
        expect.stringMatching(
            /(?:^|\n)afk off: dima typed at \d\d:\d\d\n💨 dima wrote/,
        ),
        false,
    ]);
});

// a long tool step takes his row late: the file's write time, never the take, says when he typed
test('a herdr line typed inside the grace and taken after it keeps afk on', async ($, on) => {
    const s = await session($, on);
    await say($);
    afkOn(s);
    await s.clock.advance(30_000);
    s.files.set(JOINS, row('j1', "i'm afk"));
    s.mtimes.set(JOINS, s.clock.now());
    await s.clock.advance(3 * 60_000);
    await step($);
    expect(isAfk(s)).toBe(true);
});

// a line typed before the press and still untaken counts for nothing once a later grade is the newest row
test('a herdr grade past the grace leaves afk on, a line typed before afk beside it', async ($, on) => {
    const s = await session($, on);
    await say($);
    s.files.set(JOINS, row('j1', 'one more thing'));
    afkOn(s);
    await s.clock.advance(3 * 60_000);
    s.files.set(
        JOINS,
        `${row('j1', 'one more thing')}${JSON.stringify({ id: 'g1', kind: 'grade', text: '🎚️ grade: 👍' })}\n`,
    );
    s.mtimes.set(JOINS, s.clock.now());
    await step($);
    expect(isAfk(s)).toBe(true);
});

test('a herdr line he typed past the grace turns afk off when a peer message starts the turn that takes it', async ($, on) => {
    const s = await session($, on);
    afkOn(s);
    await s.clock.advance(3 * 60_000);
    s.files.set(JOINS, row('j1', 'still here'));
    s.mtimes.set(JOINS, s.clock.now());
    await prompt($, 'peer');
    expect([isAfk(s), lines(s, 0)]).toEqual([
        false,
        [expect.stringMatching(/^afk off: dima typed at \d\d:\d\d$/)],
    ]);
});

// dima, 14 Dec: «if I type "steer note" into Orbit, it counts as AFK off but simple ticks do not»
const TICKS = `/home/.claude/shelf/orbit-ticks/${A}.jsonl`;
async function tickedFromHerdr(
    $: Engine,
    s: World,
    press: Record<string, unknown>,
) {
    await $.tool.call({
        asks: [
            { area: 'mods', pick: 'yes', text: 'ship it', why: 'a test ask' },
        ],
        op: 'add',
        tool: TOOL,
    } as never);
    afkOn(s);
    await s.clock.advance(3 * 60_000);
    s.files.set(
        TICKS,
        `${JSON.stringify({ at: s.clock.now(), id: 'o1', pick: 'yes', text: 'ship it', verdict: 'tick', ...press })}\n`,
    );
    await step($);
    return isAfk(s);
}

test('a steer he typed into an orbit ask past the grace turns afk off', async ($, on) => {
    const s = await session($, on);
    await say($);
    expect(await tickedFromHerdr($, s, { steer: 'after the siesta' })).toBe(
        false,
    );
});

test('a plain tick past the grace leaves afk on', async ($, on) => {
    const s = await session($, on);
    await say($);
    expect(await tickedFromHerdr($, s, {})).toBe(true);
});
