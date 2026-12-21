import { CATCH_UP_HEAD } from '../hooks/prompt-notes.ts';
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
    const clock = mock.clock(on);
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
    // in effect once its 30 s quiet grace passes (FRM-751:W5)
    await clock.advance(31_000);
    // from his phone: a line typed at the mac once afk is in effect ends it (FRM-751)
    await $.prompt.submit({
        origin: { kind: 'bridge' } as never,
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
    const clock = mock.clock(on);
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
    // in effect once its 30 s quiet grace passes (FRM-751:W5)
    await clock.advance(31_000);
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
    const clock = mock.clock(on);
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
    // in effect once its 30 s quiet grace passes (FRM-751:W5)
    await clock.advance(31_000);
    const bash = () => $.tool.call({ command: 'ls', tool: 'Bash' });
    expect((await bash()).context).toContainEqual(
        expect.stringMatching(
            /^dima is afk since \d\d:\d\d: run on your own\. .* send no ping\.$/,
        ),
    );
    expect((await bash()).context ?? []).toHaveLength(0);
});

// FRM-751: 💨 takes effect after a quiet grace (default 30 s, herdr's «AFK grace» row); each line he types inside it
// starts it again; once in effect, his next typed line switches it off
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
// what a turn's start reads: in effect or not, through the line every thread's turn carries
async function isInEffect($: Engine, s: World) {
    await prompt($, 'peer');
    await endTurn($);
    return lines(s, s.contexts.length - 1).length > 0;
}

test('a line typed inside the grace keeps afk pressed but not yet in effect; once in effect the next line switches it off and puts the waker back', async ($, on) => {
    const s = await session($, on);
    afkOn(s);
    await s.clock.advance(5_000);
    await say($, "i'm afk");
    await endTurn($);
    const early = [isAfk(s), lines(s, 0)];
    await s.clock.advance(31_000);
    const inEffect = await isInEffect($, s);
    await s.clock.advance(10_000);
    await say($, 'back');
    expect([
        ...early,
        inEffect,
        isAfk(s),
        (s.store.get('waker') as { on?: boolean }).on,
        lines(s, 2),
    ]).toEqual([
        true,
        [],
        true,
        false,
        false,
        [expect.stringMatching(/^afk off: dima typed at \d\d:\d\d$/)],
    ]);
});

test('each line typed inside the grace pushes it out: on at T, lines at T+20 s and T+45 s, in effect only at T+75 s', async ($, on) => {
    const s = await session($, on);
    afkOn(s);
    for (const wait of [20_000, 25_000]) {
        await s.clock.advance(wait);
        await say($);
        await endTurn($);
    }
    await s.clock.advance(25_000);
    const at70 = await isInEffect($, s);
    await s.clock.advance(5_000);
    expect([at70, await isInEffect($, s), isAfk(s)]).toEqual([
        false,
        true,
        true,
    ]);
});

test("herdr's «AFK grace» at 60 s holds afk out of effect for 60 s", async ($, on) => {
    const s = await session($, on);
    s.store.set('afk-grace', 60);
    afkOn(s);
    await s.clock.advance(45_000);
    const at45 = await isInEffect($, s);
    await s.clock.advance(16_000);
    expect([at45, await isInEffect($, s)]).toEqual([false, true]);
});

test('a phone prompt, a peer message and a plugin turn after the grace leave afk on', async ($, on) => {
    const s = await session($, on);
    afkOn(s);
    await s.clock.advance(5 * 60_000);
    for (const kind of ['bridge', 'peer', 'plugin']) {
        await prompt($, kind);
        await endTurn($);
    }
    expect(isAfk(s)).toBe(true);
});

test('switching afk on again starts a fresh grace', async ($, on) => {
    const s = await session($, on);
    afkOn(s);
    await s.clock.advance(5 * 60_000);
    afkOn(s);
    await s.clock.advance(10_000);
    await say($);
    expect(isAfk(s)).toBe(true);
});

test('a herdr line he typed after the grace turns afk off at the next tool step', async ($, on) => {
    const s = await session($, on);
    await say($);
    afkOn(s);
    await s.clock.advance(60_000);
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
    await s.clock.advance(10_000);
    s.files.set(JOINS, row('j1', "i'm afk"));
    s.mtimes.set(JOINS, s.clock.now());
    await s.clock.advance(3 * 60_000);
    await step($);
    expect(isAfk(s)).toBe(true);
});

// a line typed before the press and still untaken counts for nothing once a later grade is the newest row
test('a herdr grade after the grace leaves afk on, a line typed before afk beside it', async ($, on) => {
    const s = await session($, on);
    await say($);
    s.files.set(JOINS, row('j1', 'one more thing'));
    afkOn(s);
    await s.clock.advance(60_000);
    s.files.set(
        JOINS,
        `${row('j1', 'one more thing')}${JSON.stringify({ id: 'g1', kind: 'grade', text: '🎚️ grade: 👍' })}\n`,
    );
    s.mtimes.set(JOINS, s.clock.now());
    await step($);
    expect(isAfk(s)).toBe(true);
});

test('a herdr line he typed after the grace turns afk off when a peer message starts the turn that takes it', async ($, on) => {
    const s = await session($, on);
    afkOn(s);
    await s.clock.advance(60_000);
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
    await s.clock.advance(60_000);
    s.files.set(
        TICKS,
        `${JSON.stringify({ at: s.clock.now(), id: 'o1', pick: 'yes', text: 'ship it', verdict: 'tick', ...press })}\n`,
    );
    await step($);
    return isAfk(s);
}

test('a steer he typed into an orbit ask after the grace turns afk off', async ($, on) => {
    const s = await session($, on);
    await say($);
    expect(await tickedFromHerdr($, s, { steer: 'after the siesta' })).toBe(
        false,
    );
});

test('a plain tick after the grace leaves afk on', async ($, on) => {
    const s = await session($, on);
    await say($);
    expect(await tickedFromHerdr($, s, {})).toBe(true);
});

// FRM-755 B: his first letter in a herdr chat box ends 💨 outside any turn; the «afk off» note waits for his next typed
// turn, in whichever thread it lands, and a turn a member's message starts first does not take it
const PRESSES = '/home/.claude/shelf/band-presses/band.jsonl';
async function letterPressed(s: World, afterMs = 60_000) {
    // the poll reads presses for a thread the registry knows, from its start on
    s.files.set(
        '/home/.claude/sessions/100.json',
        JSON.stringify({ pid: 100, sessionId: A, startedAt: -60_000 }),
    );
    s.store.set('afk', {
        at: s.clock.now() - afterMs,
        on: true,
        wakerBefore: false,
    });
    s.files.set(
        PRESSES,
        JSON.stringify({ at: s.clock.now(), button: 'afk-typed', on: false }),
    );
    // one stash poll reads the press
    await s.clock.advance(4_000);
}

test('a herdr letter press turns afk off within one poll, and his next typed line carries «afk off» once', async ($, on) => {
    const s = await session($, on);
    await letterPressed(s);
    const offAfterPoll = isAfk(s);
    await say($, 'back');
    await endTurn($);
    await say($, 'again');
    expect([offAfterPoll, lines(s, 0), lines(s, 1)]).toEqual([
        false,
        [expect.stringMatching(/^afk off: dima typed at \d\d:\d\d$/)],
        [],
    ]);
});

test("a member's message turn before his line leaves the «afk off» note for his line", async ($, on) => {
    const s = await session($, on);
    await letterPressed(s);
    await prompt($, 'peer');
    await endTurn($);
    await say($, 'back');
    expect([lines(s, 0), lines(s, 1)]).toEqual([
        [],
        [expect.stringMatching(/^afk off: /)],
    ]);
});

test('afk on again drops an «afk off» note no typed turn took', async ($, on) => {
    const s = await session($, on);
    await letterPressed(s);
    // his 💨 press comes after the poll that turned it off
    await s.clock.advance(2_000);
    s.files.set(
        PRESSES,
        JSON.stringify({ at: s.clock.now() - 1_000, button: 'afk', on: true }),
    );
    await s.clock.advance(4_000);
    const isOnAgain = isAfk(s);
    await say($, 'hi');
    expect([isOnAgain, lines(s, 0)]).toEqual([true, []]);
});

// a shift reads the parks clause at its running step's own end, so the step is never cut short
const PARKS = '. your shift finishes the step it is in, then parks';
const BACK = 'dima is back from afk: orbit and pings reach him again';
const shiftOn = (s: World) =>
    s.store.set(`pace:${A}`, { on: true, since: s.clock.now() });
for (const isShift of [true, false])
    test(`a letter press mid-turn reaches ${isShift ? "a running shift's step with «then parks»" : 'a turn with no shift as a plain «back»'}, once`, async ($, on) => {
        const s = await session($, on);
        if (isShift) shiftOn(s);
        afkOn(s);
        await s.clock.advance(31_000);
        await prompt($, 'peer');
        const during = await step($);
        await letterPressed(s);
        const back = `${BACK}${isShift ? PARKS : ''}`;
        const backs = async () =>
            (await step($)).split('\n').filter((l) => l.startsWith(BACK));
        expect([during.includes(BACK), await backs(), await backs()]).toEqual([
            false,
            [back],
            [],
        ]);
    });

test('a line he sent mid-turn parks a running shift the same way, in its «afk off» line', async ($, on) => {
    const s = await session($, on);
    shiftOn(s);
    await say($);
    afkOn(s);
    await s.clock.advance(60_000);
    s.files.set(JOINS, row('j1', 'still here'));
    s.mtimes.set(JOINS, s.clock.now());
    const off = (await step($))
        .split('\n')
        .find((l) => l.startsWith('afk off'));
    expect(off?.replace(/\d\d:\d\d/, 'HH:MM')).toBe(
        `afk off: dima typed at HH:MM${PARKS}`,
    );
});

for (const isShift of [true, false])
    test(`afk off between turns: ${isShift ? 'an idle shift hears «then parks» in its next turn, once' : 'a thread with no shift hears nothing'}`, async ($, on) => {
        const s = await session($, on);
        if (isShift) shiftOn(s);
        afkOn(s);
        await s.clock.advance(31_000);
        await prompt($, 'peer');
        await endTurn($);
        await letterPressed(s);
        for (let i = 0; i < 2; i++) {
            await prompt($, 'peer');
            await endTurn($);
        }
        const backs = s.contexts.map((c) =>
            c.filter((l) => l.startsWith(BACK)),
        );
        expect(backs).toEqual([[], isShift ? [`${BACK}${PARKS}`] : [], []]);
    });

test('a line he sent in the same step as his letter tells the turn once, as «afk off»', async ($, on) => {
    const s = await session($, on);
    afkOn(s);
    await s.clock.advance(31_000);
    await prompt($, 'peer');
    await step($);
    await letterPressed(s);
    s.files.set(JOINS, row('j1', 'still here'));
    s.mtimes.set(JOINS, s.clock.now());
    const told = (await step($))
        .split('\n')
        .filter((l) => /^(?:afk off|dima is back)/.test(l));
    expect(told).toEqual([expect.stringMatching(/^afk off: /)]);
});

test('a ⏰ press he made after his letter, read in the same poll, stands', async ($, on) => {
    const s = await session($, on);
    s.files.set(
        '/home/.claude/sessions/100.json',
        JSON.stringify({ pid: 100, sessionId: A, startedAt: -60_000 }),
    );
    s.store.set('afk', {
        at: s.clock.now() - 60_000,
        on: true,
        wakerBefore: false,
    });
    const at = s.clock.now();
    s.files.set(
        PRESSES,
        [
            { at: at + 1_000, button: 'afk-typed', on: false },
            { at: at + 2_000, button: 'waker', on: true },
        ]
            .map((p) => JSON.stringify(p))
            .join('\n'),
    );
    await s.clock.advance(4_000);
    expect([isAfk(s), (s.store.get('waker') as { on?: boolean }).on]).toEqual([
        false,
        true,
    ]);
});

test("a turn the mod starts itself says nothing at its start, so a shift hears «then parks» at that turn's first step", async ($, on) => {
    const s = await session($, on);
    shiftOn(s);
    afkOn(s);
    await s.clock.advance(31_000);
    await prompt($, 'peer');
    await endTurn($);
    s.store.set('hot:' + A, { at: s.clock.now(), on: true });
    await letterPressed(s);
    // the keep-hot ping's turn, past this plugin's own prompt hook
    const sent = s.sent.length;
    await s.clock.advance(51 * 60_000);
    const isPinged = s.sent.length > sent;
    const backs = (await step($)).split('\n').filter((l) => l.startsWith(BACK));
    expect([isPinged, backs]).toEqual([true, [`${BACK}${PARKS}`]]);
});

test('💨 on again between turns, its grace running, says no «back»', async ($, on) => {
    const s = await session($, on);
    shiftOn(s);
    afkOn(s);
    await s.clock.advance(31_000);
    await prompt($, 'peer');
    await endTurn($);
    await letterPressed(s);
    afkOn(s);
    await prompt($, 'peer');
    expect(s.contexts.at(-1)?.some((l) => l.startsWith(BACK))).toBe(false);
});

// sixth sense, round 1: what a dropped prompt took of 💨 is said by the next turn that runs
test('a dropped line keeps its «afk off» for his next one, 💨 off all the while', async ($, on) => {
    const s = await session($, on);
    await letterPressed(s);
    s.dropped.add('lost');
    await say($, 'lost');
    const isStillOff = !isAfk(s);
    await say($, 'again');
    await endTurn($);
    await say($, 'and again');
    expect([isStillOff, lines(s, 0), lines(s, 1)]).toEqual([
        true,
        [expect.stringMatching(/^afk off: /)],
        [],
    ]);
});

test('a dropped line that itself ended afk keeps its «afk off» too', async ($, on) => {
    const s = await session($, on);
    afkOn(s);
    await s.clock.advance(60_000);
    s.dropped.add('lost');
    await say($, 'lost');
    await s.clock.advance(1_000);
    await say($, 'again');
    expect([isAfk(s), lines(s, 0)]).toEqual([
        false,
        [expect.stringMatching(/^afk off: /)],
    ]);
});

for (const [what, lost] of [
    ["a member's", 'peer'],
    ['his own', 'composer'],
] as const)
    test(`a shift still hears «then parks» after ${what} prompt that took it is dropped, once`, async ($, on) => {
        const s = await session($, on);
        shiftOn(s);
        afkOn(s);
        await s.clock.advance(31_000);
        await prompt($, 'peer');
        await endTurn($);
        await letterPressed(s);
        s.dropped.add('hi');
        await prompt($, lost);
        s.dropped.clear();
        for (let i = 0; i < 2; i++) {
            await prompt($, 'peer');
            await endTurn($);
        }
        expect(
            s.contexts.map((c) => c.filter((l) => l.startsWith(BACK))),
        ).toEqual([[], [`${BACK}${PARKS}`], []]);
    });

// FRM-755 exit 2: he types on as 💨 comes into effect: his one letter press fell inside the grace, the send ends it
test('a letter press inside the grace keeps afk on, and the line he sends once it is in effect ends it', async ($, on) => {
    const s = await session($, on);
    await letterPressed(s, 10_000);
    const isKept = isAfk(s);
    await s.clock.advance(60_000);
    const isKeptInEffect = isAfk(s);
    await say($, 'the whole line');
    expect([isKept, isKeptInEffect, isAfk(s), lines(s, 0)]).toEqual([
        true,
        true,
        false,
        [expect.stringMatching(/^afk off: /)],
    ]);
});

test('a dropped keep-hot ping leaves its «afk off» for the next one, and no step repeats it', async ($, on) => {
    const s = await session($, on);
    shiftOn(s);
    afkOn(s);
    await s.clock.advance(31_000);
    await prompt($, 'peer');
    await endTurn($);
    s.store.set('hot:' + A, { at: s.clock.now(), on: true });
    await s.clock.advance(60_000);
    s.files.set(JOINS, row('j1', 'still here'));
    s.mtimes.set(JOINS, s.clock.now());
    s.dropped.add(CATCH_UP_HEAD);
    await s.clock.advance(51 * 60_000);
    const isDropped = !isAfk(s) && !s.sent.some((t) => t.includes('afk off'));
    s.dropped.clear();
    await s.clock.advance(6 * 60_000);
    const told = s.sent.filter((t) => t.includes('afk off'));
    const after = await step($);
    expect([
        isDropped,
        told.length,
        told[0]?.includes(PARKS),
        after.includes(BACK),
    ]).toEqual([true, 1, true, false]);
});
