import {
    HERDR_FILE,
    askOf,
    herdrPress,
    lastContext,
    lines,
    mobile,
    press,
    pressRace,
    tickLog,
} from './orbit-helpers.ts';
import {
    SID,
    add,
    asksShown,
    board,
    endTurn,
    joined,
    nextRequest,
    orbit,
    say,
    start,
    world,
} from './orbit-world.ts';
import { type Engine, expect, test } from './shared-boot.ts';
import { THREADS_FILE, threadsFile } from './threads.ts';
import { turnRows } from './turn-rows.ts';

test('check all accepts every open ask', async ($, on) => {
    const w = world(on);
    await start($);
    const ui = await board($);
    await add($, ['a one', 'x'], ['a two', 'y']);
    await ui.press({ key: 'orbit:all' });
    await say($, 'go');
    expect(
        joined(w.contexts)
            .join('\n')
            .match(/o\d 🛎️/g),
    ).toEqual(['o1 🛎️', 'o2 🛎️']);
});

// FRM-757: herdr's push writes the tick, then sends a prompt of his that names the ask
for (const [when, isBusy] of [
    ['idle: the turn it starts', false],
    ['mid-turn: the running turn, before the line it queued', true],
] as const)
    test(`a push from herdr reads its tick and steer once, ${when}`, async ($, on) => {
        const files: Record<string, string> = {};
        const w = world(on, files);
        await start($);
        await add($, ['push FRM-1', 'yes']);
        if (isBusy) await say($, 'run the long job');
        files[HERDR_FILE] = press({
            at: w.clock.now(),
            id: 'o1',
            steer: 'kiwi first',
            verdict: 'tick',
        });
        const step = async () =>
            (await $.tool.call({ command: 'ls', tool: 'Bash' })).context ?? [];
        const steps = [...(isBusy ? await step() : [])];
        await say($, '💥 o1 ticked');
        steps.push(...(await step()), ...(await step()));
        const heard = [...joined(w.contexts), ...steps].join('\n');
        expect([
            heard.match(/o1 🛎️ accepted from herdr/g)?.length,
            heard.match(/kiwi first/g)?.length,
        ]).toEqual([1, 1]);
    });

// the prompt his push sends is queued behind a running turn, its hook run at once: its own context carries the tick,
// wherever it lands (sixth sense round 1: a queued turn with no tool step read nothing)
type Queued = {
    $: Engine;
    files: Record<string, string>;
    w: ReturnType<typeof world>;
};
async function pushQueued(
    $: Engine,
    on: Parameters<typeof world>[0],
): Promise<Queued> {
    const files: Record<string, string> = {};
    const w = world(on, files);
    on('turn.start', (_$, e) => ({ turnId: e.turnId }));
    await start($);
    await add($, ['push FRM-1', 'yes']);
    await say($, 'write a story');
    files[HERDR_FILE] = press({
        at: w.clock.now(),
        id: 'o1',
        steer: 'kiwi first',
        verdict: 'tick',
    });
    await say($, '💥 o1 ticked');
    return { $, files, w };
}
const step = async ($: Engine) =>
    (await $.tool.call({ command: 'ls', tool: 'Bash' })).context ?? [];
const filed = ($: Engine, door: 'delivery' | 'prompt', text: string) =>
    $.session.append({
        door,
        message: {
            content: [{ text, type: 'text' }],
            role: 'user',
            type: 'user',
        },
        origin: { kind: 'composer' },
        uuid: `u-${text}`,
    } as never);
const delivered = ($: Engine, text = '💥 o1 ticked') =>
    filed(
        $,
        'delivery',
        `<system-reminder>\nThe user sent a new message while you were working:\n${text}\n\nThis is how Claude Code surfaces messages the user sends mid-turn\n</system-reminder>`,
    );
// what queued waits for the turn's end, then starts one turn: a row each, and a start naming the last (probed 21 Dec)
async function startQueued($: Engine, ...texts: string[]) {
    for (const text of texts) await filed($, 'prompt', text);
    await $.turn.start({ text: texts.at(-1) ?? '', turnId: `t-${texts}` });
}
const kiwis = (lines: readonly string[]) =>
    lines.join('\n').match(/kiwi first/g)?.length ?? 0;

for (const [how, isStopped] of [
    ['lands', false],
    ['is stopped with Esc', true],
] as const)
    test(`a push queued behind a turn with no step left, the turn then ${how}: read once, in its own prompt`, async ($, on) => {
        const { w } = await pushQueued($, on);
        await $.turn.complete({
            answer: '',
            durationMs: 1,
            isAborted: isStopped,
            reason: isStopped ? 'aborted' : 'answer',
            turnId: 't',
        });
        await startQueued($, '💥 o1 ticked');
        const steps = [...(await step($)), ...(await step($))];
        await endTurn($);
        await say($, 'next');
        expect([
            kiwis(w.contexts.flat()),
            kiwis(w.contexts[1] ?? []),
            kiwis(steps),
        ]).toEqual([1, 1, 0]);
    });

test('a push queued, then delivered into the running turn: no step reads it beside its own prompt, and that turn spends it', async ($, on) => {
    const { w } = await pushQueued($, on);
    const before = await step($);
    await delivered($);
    const steps = [...before, ...(await step($))];
    await endTurn($);
    await say($, 'next');
    expect([kiwis(w.contexts.flat()), kiwis(steps)]).toEqual([1, 0]);
});

test('a queued push he took back leaves its tick for his next prompt', async ($, on) => {
    const { w } = await pushQueued($, on);
    await endTurn($);
    await say($, 'next');
    expect(kiwis(w.contexts.at(-1) ?? [])).toBe(1);
});

test('a replay pressed over a queued push is read after it, never lost with it', async ($, on) => {
    const { files, w } = await pushQueued($, on);
    await w.clock.advance(1_000);
    files[HERDR_FILE] += press({
        at: w.clock.now(),
        id: 'o1',
        verdict: 'replay',
    });
    const before = await step($);
    await delivered($);
    const after = await step($);
    expect(
        [before, after].map((l) => l.join('\n').includes('o1 ↩️ rejected')),
    ).toEqual([false, true]);
});

// sixth sense round 2: two pushes on one ask behind the same turn, each a turn of its own with no tool step
async function pushTwice($: Engine, on: Parameters<typeof world>[0]) {
    const { files, w } = await pushQueued($, on);
    await add($, ['push FRM-2', 'yes']);
    await w.clock.advance(1_000);
    files[HERDR_FILE] += press({
        at: w.clock.now(),
        id: 'o1',
        steer: 'mango second',
        verdict: 'replay',
    });
    files[HERDR_FILE] += press({
        at: w.clock.now(),
        id: 'o2',
        verdict: 'tick',
    });
    await say($, '💥 o1 replay');
    return w;
}
const marksIn = (lines: readonly string[] = []) =>
    lines.join('\n').match(/o\d (🛎️ accepted|↩️ rejected)/g) ?? [];

for (const [how, turns] of [
    ['one turn', [['💥 o1 ticked', '💥 o1 replay']]],
    ['a turn each', [['💥 o1 ticked'], ['💥 o1 replay']]],
] as const)
    test(`two pushes on one ask behind a turn, then ${how}: each read in its own prompt, neither again`, async ($, on) => {
        const w = await pushTwice($, on);
        const steps: string[] = [];
        for (const texts of turns) {
            await endTurn($);
            await startQueued($, ...texts);
            steps.push(...(await step($)));
        }
        await endTurn($);
        await say($, 'next');
        expect([
            ...[1, 2, 3].map((n) => marksIn(w.contexts[n])),
            marksIn(steps),
            w.contexts[2]?.join('\n').includes('mango second'),
        ]).toEqual([
            ['o1 🛎️ accepted'],
            ['o1 ↩️ rejected', 'o2 🛎️ accepted'],
            [],
            [],
            true,
        ]);
    });

test('two pushes on two asks that start one turn are both read once', async ($, on) => {
    const { files, w } = await pushQueued($, on);
    await add($, ['push FRM-2', 'yes']);
    await w.clock.advance(1_000);
    files[HERDR_FILE] += press({
        at: w.clock.now(),
        id: 'o2',
        verdict: 'tick',
    });
    await say($, '💥 o2 ticked');
    await endTurn($);
    await startQueued($, '💥 o1 ticked', '💥 o2 ticked');
    const steps = await step($);
    await endTurn($);
    await say($, 'next');
    expect([marksIn(w.contexts.flat()), marksIn(steps)]).toEqual([
        ['o1 🛎️ accepted', 'o2 🛎️ accepted'],
        [],
    ]);
});

for (const [how, land] of [
    [
        'started its own turn',
        async ($: Engine) => {
            await endTurn($);
            await startQueued($, '💥 o1 ticked');
        },
    ],
    ['went into the running turn', ($: Engine) => delivered($)],
] as const)
    test(`the first of two queued pushes ${how}, the second taken back: its marks go with his next prompt`, async ($, on) => {
        const w = await pushTwice($, on);
        await land($);
        const steps = await step($);
        await endTurn($);
        await say($, 'next');
        expect([marksIn(steps), marksIn(w.contexts.at(-1))]).toEqual([
            [],
            ['o1 ↩️ rejected', 'o2 🛎️ accepted'],
        ]);
    });

// sixth sense round 3: a landing names its prompt by its words, and another queued one may say the same or be in them.
// `queued` after the push of o1 (kiwi): his words, and the ask he ticked just before them
for (const [how, queued, landed, left] of [
    ['the same words', [['💥 o1 ticked', 'o1']], ['💥 o1 ticked'], ['o1 plum']],
    [
        'the same words, both landed',
        [['💥 o1 ticked', 'o1']],
        ['💥 o1 ticked', '💥 o1 ticked'],
        [],
    ],
    [
        'words inside another’s',
        [['yes please, and tidy up'], ['yes', 'o2']],
        ['💥 o1 ticked', 'yes please, and tidy up'],
        ['o2 plum'],
    ],
    [
        'words that are a paragraph of another’s',
        [['yes\n\nplease'], ['yes', 'o2']],
        ['💥 o1 ticked', 'yes\n\nplease'],
        ['o2 plum'],
    ],
    [
        'more words than one before it that he took back',
        [['yes', 'o2'], ['yes please, and tidy up']],
        ['💥 o1 ticked', 'yes please, and tidy up'],
        ['o2 plum'],
    ],
    [
        'a word Claude Code wraps a prompt in',
        [['message', 'o2']],
        ['💥 o1 ticked'],
        ['o2 plum'],
    ],
] as const)
    for (const door of ['delivery', 'prompt'] as const)
        test(`a later queued prompt with ${how}, by its ${door} row: only what landed is spent`, async ($, on) => {
            const { files, w } = await pushQueued($, on);
            await add($, ['push FRM-2', 'yes']);
            for (const [text, id] of queued) {
                await w.clock.advance(1_000);
                if (id)
                    files[HERDR_FILE] += press({
                        at: w.clock.now(),
                        id,
                        steer: 'plum',
                        verdict: 'tick',
                    });
                await say($, text);
            }
            if (door === 'prompt') await endTurn($);
            if (door === 'prompt') await startQueued($, ...landed);
            else for (const text of landed) await delivered($, text);
            const steps = await step($);
            await endTurn($);
            await say($, 'next');
            const next = w.contexts.at(-1)?.join('\n') ?? '';
            expect([
                marksIn(steps),
                [...next.matchAll(/(o\d) 🛎️ .*steer: «(\w+)»/g)].map(
                    (m) => `${m[1]} ${m[2]}`,
                ),
            ]).toEqual([[], left]);
        });

test('a queued prompt another hook drops gives its marks to the running turn', async ($, on) => {
    const { files, w } = await pushQueued($, on);
    await add($, ['push FRM-2', 'yes']);
    await w.clock.advance(1_000);
    files[HERDR_FILE] += press({
        at: w.clock.now(),
        id: 'o2',
        verdict: 'tick',
    });
    w.prompts.isDropped = true;
    await say($, '💥 o2 ticked');
    w.prompts.isDropped = false;
    expect(marksIn(await step($))).toEqual(['o2 🛎️ accepted']);
});

test('a push queued before the turn it waits behind has started still rides its own prompt', async ($, on) => {
    const { w } = await pushQueued($, on);
    await $.turn.start({ text: 'write a story', turnId: 't' });
    const steps = [...(await step($))];
    await endTurn($);
    await startQueued($, '💥 o1 ticked');
    steps.push(...(await step($)));
    expect([kiwis(w.contexts.flat()), kiwis(steps)]).toEqual([1, 0]);
});

test("a peer's queued prompt that lands first leaves his push riding its own", async ($, on) => {
    const { w } = await pushQueued($, on);
    await endTurn($);
    await $.turn.start({ text: 'a line of a peer', turnId: 't2' });
    const steps = [...(await step($))];
    await $.turn.complete({
        answer: '',
        durationMs: 1,
        isAborted: true,
        reason: 'aborted',
        turnId: 't2',
    });
    await startQueued($, '💥 o1 ticked');
    steps.push(...(await step($)));
    await endTurn($);
    await say($, 'next');
    expect([kiwis(w.contexts.flat()), kiwis(steps)]).toEqual([1, 0]);
});

test('a steer cleared before the push is not read: the words his pitch brought are gone', async ($, on) => {
    const files: Record<string, string> = {};
    const w = world(on, files);
    await start($);
    await add($, ['push FRM-1', 'yes']);
    files[HERDR_FILE] = press({
        at: w.clock.now(),
        id: 'o1',
        steer: 'after tests',
        verdict: 'tick',
    });
    await w.clock.advance(4_000);
    files[HERDR_FILE] = press({
        at: w.clock.now(),
        id: 'o1',
        steer: '',
        verdict: 'tick',
    });
    await say($, '💥 o1 ticked');
    const heard = joined(w.contexts).join('\n');
    expect([
        heard.includes('o1 🛎️ accepted from herdr'),
        heard.includes('after tests'),
    ]).toEqual([true, false]);
});

test('a tick the running turn never reads starts no turn of its own', async ($, on) => {
    const w = world(on);
    await start($);
    const ui = await board($);
    await add($, ['name a bird', 'pelican']);
    await say($, 'answer in one line');
    await ui.press({ key: 'orbit:accepted:o1' });
    await endTurn($);
    expect([w.appended, w.contexts.length]).toEqual([[], 1]);
});

test('an untick clears the mark before it drops the record', async ($, on) => {
    world(on);
    const order: string[] = [];
    let isUnticking = false;
    on('state.set', (_$, e, next) => {
        if (isUnticking && (e.key === 'ticks' || e.key === 'orbit'))
            order.push(e.key);
        return next(e);
    });
    await start($);
    const ui = await board($);
    await add($, ['push `origin`', 'yes']);
    await ui.press({ key: 'orbit:accepted:o1' });
    isUnticking = true;
    await ui.press({ key: 'orbit:accepted:o1' });
    expect(order.slice(0, 2)).toEqual(['orbit', 'ticks']);
});

test('a tool call landing during a press takes its mark whole, record and all', async ($, on) => {
    world(on);
    const writes = tickLog(on);
    let open = () => {};
    let isHeld = false;
    const gate = new Promise<void>((resolve) => {
        open = resolve;
    });
    on('state.get', async (_$, e, next) => {
        if (isHeld && e.key === 'ticks') await gate;
        return next(e as never);
    });
    await start($);
    const ui = await board($);
    await add($, ['push `origin`', 'yes']);
    await say($, 'run the long job');
    await ui.press({ key: 'orbit:rejected:o1' });
    isHeld = true;
    await ui.press({ key: 'orbit:accepted:o1' });
    const call = $.tool.call({ command: 'ls', tool: 'Bash' });
    open();
    const r = await call;
    expect([
        (writes.at(-1) as { id: string }[]).map((t) => t.id),
        r.context?.some((c) => /o1 🛎️ accepted/.test(c)),
    ]).toEqual([['o1'], true]);
});

test('an untick whose record cannot be dropped says so', async ($, on) => {
    world(on);
    let isBroken = false;
    const toasts: string[] = [];
    on('ui.toast', (_$, e) => {
        toasts.push(e.text);
        return { value: undefined };
    });
    on('state.get', (_$, e, next) =>
        isBroken && e.key === 'ticks'
            ? { value: { value: 5, version: 1000 } }
            : next(e as never),
    );
    await start($);
    const ui = await board($);
    await add($, ['push `origin`', 'yes']);
    await ui.press({ key: 'orbit:accepted:o1' });
    isBroken = true;
    await ui.press({ key: 'orbit:accepted:o1' });
    expect(toasts).toEqual([expect.stringMatching(/^🛎️ untick not recorded/)]);
});

test('a second 🛎️ press takes the tick back', async ($, on) => {
    world(on);
    const writes = tickLog(on);
    await start($);
    const ui = await board($);
    await add($, ['push `origin`', 'yes']);
    await ui.press({ key: 'orbit:accepted:o1' });
    await ui.press({ key: 'orbit:accepted:o1' });
    expect(writes.at(-1)).toEqual([]);
});

test('a 🔁 replay press writes no tick', async ($, on) => {
    world(on);
    const writes = tickLog(on);
    await start($);
    const ui = await board($);
    await add($, ['push `origin`', 'yes']);
    await ui.press({ key: 'orbit:rejected:o1' });
    expect(writes.flat()).toEqual([]);
});

test('a 🛎️ press in orbit ends mobile mode', async ($, on) => {
    const w = world(on);
    await start($);
    const ui = await board($);
    await add($, ['push FRM-1', 'yes']);
    await mobile($);
    await ui.press({ key: 'orbit:accepted:o1' });
    await say($, 'hi');
    expect(lastContext(w.contexts)).not.toContain('asks fence');
});

// o88 wisp (dima, 20:39): a tick on an ask the running turn had just followed up was ignored until the turn ended
test('a tick on an ask just followed up mid-turn lands at once', async ($, on) => {
    const w = world(on);
    await start($);
    const ui = await board($);
    await add($, ['push FRM-1', 'yes']);
    await ui.press({ key: 'orbit:accepted:o1' });
    await say($, 'go');
    await orbit($, {
        id: 'o1',
        op: 'follow',
        pick: 'yes',
        text: 'push FRM-1 to main?',
    });
    await ui.press({ key: 'orbit:accepted:o1' });
    await w.clock.advance(5_000);
    expect((await ui.find({ key: 'orbit:accepted:o1' }))?.text).toBe('✅ tick');
});

/* a part switched off in 🎛️ settings is off for the model too (l13 r4) */

// a prompt queued behind a running turn takes no mark, so his prompt's lock is one of a thread at rest
for (const [site, act] of [
    [
        "his prompt's lock",
        async ($: Engine) => {
            await endTurn($);
            await say($, 'next');
        },
    ],
    [
        "a tool call's lock",
        ($: Engine) => $.tool.call({ command: 'ls', tool: 'Bash' }),
    ],
] as const) {
    test(`${site}, reading from before his press, keeps the mark and the tick`, async ($, on) => {
        world(on);
        const race = pressRace(on);
        await start($);
        const ui = await board($);
        await add($, ['push `origin`', 'yes'], ['push `backup`', 'yes']);
        await say($, 'run the long job');
        await ui.press({ key: 'orbit:accepted:o1' });
        await ui.find({ key: 'orbit:accepted:o1' });
        const stale = race.last;
        await ui.press({ key: 'orbit:accepted:o2' });
        race.frozen = stale;
        await act($);
        race.frozen = undefined;
        expect([
            askOf(race, 'o1')?.isLocked,
            askOf(race, 'o2')?.mark,
            race.ticks.map((t) => t.id),
        ]).toEqual([true, 'accepted', ['o1', 'o2']]);
    });

    test(`a press landing inside ${site}'s write stays marked`, async ($, on) => {
        world(on);
        const race = pressRace(on);
        await start($);
        const ui = await board($);
        await add($, ['push `origin`', 'yes'], ['push `backup`', 'yes']);
        await say($, 'run the long job');
        await ui.press({ key: 'orbit:accepted:o1' });
        race.onLock = () => void ui.press({ key: 'orbit:accepted:o2' });
        await act($);
        await ui.find({ key: 'orbit:accepted:o2' });
        expect([askOf(race, 'o1')?.isLocked, askOf(race, 'o2')?.mark]).toEqual([
            true,
            'accepted',
        ]);
    });
}

test("a press reading from before a turn's lock leaves the lock", async ($, on) => {
    world(on);
    const race = pressRace(on);
    await start($);
    const ui = await board($);
    await add($, ['push `origin`', 'yes'], ['push `backup`', 'yes']);
    await say($, 'run the long job');
    await ui.press({ key: 'orbit:accepted:o1' });
    await ui.find({ key: 'orbit:accepted:o1' });
    const stale = race.last;
    await $.tool.call({ command: 'ls', tool: 'Bash' });
    race.frozen = stale;
    await ui.press({ key: 'orbit:accepted:o2' });
    race.frozen = undefined;
    expect([askOf(race, 'o1')?.isLocked, askOf(race, 'o2')?.mark]).toEqual([
        true,
        'accepted',
    ]);
});

test('a second press reading ticks from before the first keeps both records', async ($, on) => {
    world(on);
    const race = pressRace(on);
    await start($);
    const ui = await board($);
    await add(
        $,
        ['push `origin`', 'yes'],
        ['push `backup`', 'yes'],
        ['push `third`', 'yes'],
    );
    await ui.press({ key: 'orbit:accepted:o3' });
    await ui.press({ key: 'orbit:accepted:o1' });
    race.frozenTicks = race.lastTicks;
    await ui.press({ key: 'orbit:accepted:o2' });
    race.frozenTicks = undefined;
    expect(race.ticks.map((t) => t.id)).toEqual(['o3', 'o1', 'o2']);
});

test('✅ on an ask quoting nothing marks it, with a record that unlocks nothing', async ($, on) => {
    const w = world(on);
    const writes = tickLog(on);
    await start($);
    const ui = await board($);
    await add($, ['trash the probe', 'yes']);
    await ui.press({ key: 'orbit:all' });
    await say($, 'go');
    expect([
        (writes.at(-1) as { targets: string[] }[]).map((t) => t.targets),
        joined(w.contexts).join('\n'),
    ]).toEqual([[[]], expect.stringMatching(/o1 🛎️ accepted/)]);
});

test('✅ leaves a ⚠️ ask unmarked, with no record', async ($, on) => {
    const w = world(on);
    const writes = tickLog(on);
    await start($);
    const ui = await board($);
    await add(
        $,
        ['⚠️ mirror: `git push --mirror origin`', 'yes'],
        ['push `backup`', 'yes'],
    );
    await ui.press({ key: 'orbit:all' });
    await say($, 'go');
    expect([
        (writes.at(-1) as { id: string }[]).map((t) => t.id),
        joined(w.contexts)
            .join('\n')
            .match(/o\d 🛎️/g),
    ]).toEqual([['o2'], ['o2 🛎️']]);
});

test('✅ leaves a bare merge ask for its own 🛎️', async ($, on) => {
    world(on);
    const writes = tickLog(on);
    await start($);
    const ui = await board($);
    await add(
        $,
        ['merge https://github.com/o/r/pull/7 at abc1234', 'yes'],
        ['push `backup`', 'yes'],
    );
    await ui.press({ key: 'orbit:all' });
    expect((writes.at(-1) as { id: string }[]).map((t) => t.id)).toEqual([
        'o2',
    ]);
});

test('✅ names every ask it left unticked', async ($, on) => {
    world(on);
    const toasts: string[] = [];
    on('ui.toast', (_$, e) => {
        toasts.push(e.text);
        return { value: undefined };
    });
    await start($);
    const ui = await board($);
    await add(
        $,
        ['⚠️ merge bytes#104 at abc1234: the guard fix', 'merge it'],
        ['push `backup`', 'yes'],
    );
    await orbit($, {
        asks: [
            {
                area: 'mods',
                body: 'its card\nwaits',
                kind: 'look',
                pick: 'merge it',
                title: '🧩 merge bytes#105',
                why: 'a test ask',
            },
        ],
        op: 'add',
    });
    await ui.press({ key: 'orbit:all' });
    expect([
        toasts,
        (await ui.find({ key: 'orbit:accepted:o1' }))?.text,
    ]).toEqual([
        [
            '✅ left unticked: o1 ⚠️ merge bytes#104 at abc1234: the guard fix; o3 look: 🧩 merge bytes#105 — its card — waits',
        ],
        '🛎️ tick',
    ]);
});

test('✅ is not drawn while only ⚠️ asks are left to mark', async ($, on) => {
    world(on);
    await start($);
    const ui = await board($);
    await add($, ['⚠️ mirror: `git push --mirror origin`', 'yes']);
    expect(await ui.find({ key: 'orbit:all' })).toBeUndefined();
});

test("a session's first presses, the second reading no ticks yet, keep both records", async ($, on) => {
    world(on);
    const race = pressRace(on);
    await start($);
    const ui = await board($);
    await add($, ['push `origin`', 'yes'], ['push `backup`', 'yes']);
    await ui.press({ key: 'orbit:accepted:o1' });
    race.frozenTicks = { value: undefined, version: 0 };
    await ui.press({ key: 'orbit:accepted:o2' });
    race.frozenTicks = undefined;
    expect(race.ticks.map((t) => t.id)).toEqual(['o1', 'o2']);
});

test('a mark whose orbit write is denied leaves no record', async ($, on) => {
    world(on);
    let ticks: unknown;
    let isDenied = false;
    on('state.set', (_$, e, next) => {
        if (e.key === 'ticks') ticks = e.value;
        return isDenied && e.key === 'orbit' ? { deny: 'disk full' } : next(e);
    });
    await start($);
    const ui = await board($);
    await add($, ['push `origin`', 'yes']);
    isDenied = true;
    await ui.press({ key: 'orbit:accepted:o1' });
    expect(ticks).toEqual([]);
});

test('a press landing right after a follow on that ask keeps its mark and its record', async ($, on) => {
    world(on);
    const race = pressRace(on);
    await start($);
    const ui = await board($);
    await add($, ['push `origin`', 'yes']);
    await ui.press({ key: 'orbit:accepted:o1' });
    // the turn took the old tick, so the write the press lands in is the follow's
    await say($, 'go');
    race.onWrite = () => void ui.press({ key: 'orbit:accepted:o1' });
    await orbit($, { id: 'o1', op: 'follow', pick: 'yes', text: 'push `new`' });
    await ui.find({ key: 'orbit:accepted:o1' });
    expect([
        askOf(race, 'o1')?.mark,
        race.ticks.map((t) => (t as { text?: string }).text),
    ]).toEqual(['accepted', ['push `new`']]);
});

test('✅ marks only the asks on the frame he pressed', async ($, on) => {
    const w = world(on);
    const writes = tickLog(on);
    // his 🛎️ waits inside its record read, so ✅ queues behind it and an ask lands before ✅ runs
    let open = () => {};
    let isHeld = false;
    const gate = new Promise<void>((resolve) => {
        open = resolve;
    });
    on('state.get', async (_$, e, next) => {
        if (isHeld && e.key === 'ticks') await gate;
        return next(e as never);
    });
    await start($);
    const ui = await board($);
    await add($, ['push `origin`', 'yes'], ['push `backup`', 'yes']);
    isHeld = true;
    await ui.press({ key: 'orbit:accepted:o1' });
    const late = add($, ['push `late`', 'yes']);
    await ui.press({ key: 'orbit:all' });
    open();
    await late;
    await w.clock.advance(1);
    expect((writes.at(-1) as { id: string }[]).map((t) => t.id)).toEqual([
        'o1',
        'o2',
    ]);
});

test('✅ leaves an ask followed up since the frame he pressed', async ($, on) => {
    const w = world(on);
    const writes = tickLog(on);
    let open = () => {};
    let isHeld = false;
    const gate = new Promise<void>((resolve) => {
        open = resolve;
    });
    // the follow waits inside its own write, so ✅ queues behind it, pressed on the frame from before it
    on('state.set', async (_$, e, next) => {
        if (isHeld && e.key === 'orbit') await gate;
        return next(e);
    });
    await start($);
    const ui = await board($);
    await add($, ['push `origin`', 'yes'], ['push `backup`', 'yes']);
    isHeld = true;
    const follow = orbit($, {
        id: 'o2',
        op: 'follow',
        pick: 'yes',
        text: 'push `late`',
    });
    await w.clock.advance(1);
    const all = ui.press({ key: 'orbit:all' });
    await w.clock.advance(1);
    open();
    await Promise.all([follow, all]);
    await w.clock.advance(1);
    expect((writes.at(-1) as { id: string }[]).map((t) => t.id)).toEqual([
        'o1',
    ]);
});

for (const [site, act] of [
    ['a turn end', ($: Engine) => endTurn($)],
    ['an orbit op', ($: Engine) => add($, ['push `late`', 'yes'])],
    [
        'a follow dropping its tick',
        ($: Engine) =>
            orbit($, {
                id: 'o1',
                op: 'follow',
                pick: 'yes',
                text: 'push `new`',
            }),
    ],
] as const)
    test(`a press landing inside ${site}'s write stays marked, its record kept`, async ($, on) => {
        world(on);
        const race = pressRace(on);
        await start($);
        const ui = await board($);
        await add($, ['push `origin`', 'yes'], ['push `backup`', 'yes']);
        race.onWrite = () => void ui.press({ key: 'orbit:accepted:o2' });
        await act($);
        await ui.find({ key: 'orbit:accepted:o2' });
        expect([askOf(race, 'o2')?.mark, race.ticks.map((t) => t.id)]).toEqual([
            'accepted',
            ['o2'],
        ]);
    });

/* FRM-531: a thread switch on the desktop detaches the client and drops the board's view; the return attaches it, and
   the board draws fresh 2–20 ms later and again 76–131 ms after that (the desktop log, 2026-11-07: detach → attach → draw, a timer firing in between) */

// FRM-645:W13: a look or a test is on his boards only while it is ready
const ASK = {
    area: 'mods',
    pick: 'yes',
    text: 'push it',
    why: 'it rang twice',
};
const items = (w: ReturnType<typeof world>) =>
    (w.store.get(`asks:${SID}`) as { items?: Record<string, unknown>[] })
        ?.items;
const followed = ($: Engine, fields: object) =>
    orbit($, { id: 'o1', op: 'follow', text: 'look: the card', ...fields });

test("a look ask its poster is fixing leaves the board and the published asks, its next follow shows it, the ask's own why kept", async ($, on) => {
    const w = world(on);
    await start($);
    const ui = await board($);
    const toasts: unknown[] = [];
    on('ui.toast', (_$, e) => {
        toasts.push(e.text);
        return { value: undefined };
    });
    await orbit($, {
        asks: [{ ...ASK, text: 'look: the card' }, ASK],
        op: 'add',
    });
    const seen: unknown[] = [];
    const read = async () =>
        seen.push([
            items(w)?.map((a) => `${a.id} ${a.why}`),
            await asksShown(ui),
        ]);
    await followed($, { why: 'fixing the wrap' });
    await read();
    await ui.press({ key: 'orbit:all' });
    await followed($, {});
    await read();
    await followed($, { why: 'Fixing' });
    await followed($, { why: 'prefixing holds now' });
    await read();
    const other = 'o2 it rang twice';
    expect([seen, toasts]).toEqual([
        [
            [[other], ['o2']],
            [
                ['o1 it rang twice', other],
                ['o1', 'o2'],
            ],
            [
                ['o1 prefixing holds now', other],
                ['o1', 'o2'],
            ],
        ],
        [],
    ]);
});

test('a plain ask never hides, whatever its why or his 🔁', async ($, on) => {
    const w = world(on);
    await start($);
    const ui = await board($);
    await orbit($, { asks: [ASK], op: 'add' });
    await followed($, { text: 'push it', why: 'fixing the wrap' });
    await ui.press({ key: 'orbit:rejected:o1' });
    await say($, 'go');
    expect([items(w)?.length, await asksShown(ui)]).toEqual([1, ['o1']]);
});

test('his 🔁 hides a test ask once a turn takes it and past that turn, his till then to take back, its follow shows it, a 🛎️ hides none', async ($, on) => {
    const w = world(on);
    await start($);
    const ui = await board($);
    await orbit($, {
        asks: [
            { ...ASK, text: 'test: press it' },
            { ...ASK, text: 'look: the card' },
        ],
        op: 'add',
    });
    for (let i = 0; i < 3; i++) await ui.press({ key: 'orbit:rejected:o1' });
    const seen = [await asksShown(ui)];
    await say($, 'go');
    seen.push(await asksShown(ui));
    const heard = joined(w.contexts).join('\n');
    await ui.press({ key: 'orbit:all' });
    await mobile($);
    await endTurn($);
    seen.push(await asksShown(ui));
    await say($, 'on my phone');
    const fence = lines(w);
    await orbit($, { id: 'o1', op: 'follow', text: 'test: press it now' });
    seen.push(await asksShown(ui));
    expect([
        seen,
        /o1 ↩️ rejected/u.test(heard),
        fence.includes('(o2)'),
        fence.includes('o1'),
    ]).toEqual([
        [['o2', 'o1'], ['o2'], ['o2'], ['o2', 'o1']],
        true,
        true,
        false,
    ]);
});

test("herdr's 🔁 hides a look ask once a turn takes it", async ($, on) => {
    const w = world(on);
    await start($);
    const ui = await board($);
    await orbit($, { asks: [{ ...ASK, text: 'look: the card' }], op: 'add' });
    const at = await w.clock.now();
    herdrPress(w, 'o1', { at: at + 1, verdict: 'replay' });
    await w.clock.advance(5_000);
    const seen = [await asksShown(ui)];
    // a prompt another hook drops carried nothing to the session, so it hides nothing and the next one carries the mark
    w.prompts.isDropped = true;
    await say($, 'lost');
    w.prompts.isDropped = false;
    seen.push(await asksShown(ui));
    await say($, 'go');
    seen.push(await asksShown(ui));
    expect([seen, joined(w.contexts).length]).toEqual([
        [['o1'], ['o1'], []],
        1,
    ]);
});

test("his mid-turn 🔁 and its steer reach the poster in its very next orbit call, which changes nothing it names; a subagent's is refused; his dropped prompt gives the mark back", async ($, on) => {
    const w = world(on);
    await start($);
    const ui = await board($);
    await orbit($, {
        asks: [{ ...ASK, text: 'look: the card' }, ASK, ASK],
        op: 'add',
    });
    await endTurn($);
    herdrPress(w, 'o2', { at: w.clock.now() + 1, verdict: 'replay' });
    await w.clock.advance(5_000);
    w.prompts.isDropped = true;
    await say($, 'lost').catch(() => undefined);
    w.prompts.isDropped = false;
    await ui.press({ key: 'orbit:accepted:o3' });
    await say($, 'go');
    const again = joined(w.contexts).join('');
    await ui.press({ key: 'orbit:rejected:o1' });
    await ui.input({ key: 'orbit:steer:o1', text: 'the wrap is off' });
    const bySubagent = (await followed($, { agentId: 'a1' })) as {
        deny?: string;
    };
    type Answer = { context?: string[]; result?: string };
    const heard = (await orbit($, {
        ops: [
            { ids: ['o3'], op: 'resolve', words: { o3: 'changed: less' } },
            { id: 'o1', op: 'follow', text: 'look: done' },
        ],
    })) as Answer;
    const beside = (await followed($, { text: 'look: done' })) as Answer;
    const shown = await asksShown(ui);
    await nextRequest($);
    await followed($, { text: 'look: done' });
    await ui.press({ key: 'orbit:accepted:o1' });
    w.taps.set = (key) =>
        key === 'ask-counter' ? 'the store is full' : undefined;
    const thrown = (await add($, ['push it', 'yes'])) as Answer;
    expect([
        again,
        bySubagent.deny,
        heard.context?.join(''),
        heard.result,
        beside,
        shown,
        await asksShown(ui),
        thrown.context?.join(''),
        thrown.result,
    ]).toEqual([
        expect.stringMatching(/o2 ↩️ rejected/u),
        expect.stringMatching(/dima marked o1 after you wrote this/),
        expect.stringMatching(
            /o1 ↩️ rejected: look: the card .*the wrap is off/u,
        ),
        expect.stringMatching(/^refused — 1 resolve: refused.*dima marked o1/s),
        { deny: expect.stringMatching(/dima marked o1 after you wrote this/) },
        ['o2', 'o3'],
        ['o1', 'o2', 'o3'],
        expect.stringMatching(/o1 🛎️ accepted/u),
        expect.stringMatching(/^refused — orbit: .*full/),
    ]);
});

test("a mark pressed in herdr and not polled yet is no subagent's nor a second wind's to take, and refuses its batch whole", async ($, on) => {
    const w = world(on);
    await start($);
    const ui = await board($);
    await orbit($, {
        asks: [{ ...ASK, text: 'look: the card' }, ASK],
        op: 'add',
    });
    await ui.press({ key: 'orbit:accepted:o2' });
    await say($, 'go');
    herdrPress(w, 'o1', {
        at: w.clock.now() + 1,
        steer: 'the wrap is off',
        verdict: 'replay',
    });
    const denied = (await orbit($, {
        agentId: 'a1',
        ops: [
            { ids: ['o2'], op: 'resolve', words: { o2: 'changed: less' } },
            { id: 'o1', op: 'follow', text: 'look: done' },
        ],
    })) as { deny?: string };
    const closed = (await orbit($, {
        agentId: 'a1',
        ids: ['o1'],
        op: 'resolve',
    })) as { deny?: string };
    const wind = await orbit($, { op: 'second-wind', slug: 'x' });
    const left = await asksShown(ui);
    const heard = (await orbit($, { lines: ['now: a'], op: 'plan' })) as {
        context?: string[];
    };
    expect([
        denied.deny,
        closed.deny,
        JSON.stringify(wind).includes('rejected'),
        left,
        heard.context?.join(''),
    ]).toEqual([
        expect.stringMatching(/1 resolve: refused.*2 follow: refused/s),
        expect.stringMatching(/orbit resolve: dima marked o1/),
        false,
        ['o1', 'o2'],
        expect.stringMatching(/o1 ↩️ rejected from herdr.*the wrap is off/u),
    ]);
});

test('a look ask hidden 60 min with no follow is told to its coordinator once the send goes, and stays hidden', async ($, on) => {
    on('env.get', (_$, e) => ({
        value: e.name === 'X_STASH_POLL_MS' ? String(10 * 60_000) : '/home',
    }));
    const w = world(on, {
        [THREADS_FILE]: threadsFile([
            {
                coordinator: 'clio-wing-2',
                role: 'codie',
                sessionId: SID,
                ticket: 'FRM-9',
            },
            { pid: 7, role: 'coordinator', sessionId: 'main' },
            { pid: 8, role: 'wing', sessionId: 'wing2', wing: 2 },
        ]),
    });
    const sent: unknown[] = [];
    let onSent = async () => {};
    on('session.send', async (_$, e) => {
        sent.push([e.to, e.text]);
        if (sent.length === 1)
            return { isDelivered: false, reason: 'not reachable' };
        await onSent();
        return { isDelivered: true };
    });
    await start($);
    const ui = await board($);
    await orbit($, {
        asks: [{ ...ASK, text: 'look: the card' }],
        op: 'add',
    });
    await followed($, {
        text: 'look: the card',
        why: 'fixing the wrap',
    });
    const hide = () => followed($, { why: 'fixing the wrap again' });
    onSent = async () => {
        onSent = async () => {};
        await hide();
    };
    const counts: number[] = [];
    // the first send is refused, the second goes while a newer «fixing» lands: that hide is owed its own line
    for (const min of [55, 10, 10, 50, 20, 50]) {
        await w.clock.advance(min * 60_000);
        counts.push(sent.length);
    }
    expect([
        counts,
        sent,
        await asksShown(ui),
        await ui.find({ key: 'orbit:all' }),
    ]).toEqual([
        [0, 1, 2, 2, 3, 3],
        Array(3).fill([
            'wing2',
            expect.stringMatching(
                /^\[escalate\] a look ask stands hidden 60 min with no follow: o1 «look: the card» \(FRM-9\)/,
            ),
        ]),
        [],
        undefined,
    ]);
});

test("main clio's own look ask hidden 60 min wakes her once idle, a turn the turn log names stranded", async ($, on) => {
    on('env.get', (_$, e) => ({
        value: e.name === 'X_STASH_POLL_MS' ? String(10 * 60_000) : '/home',
    }));
    const w = world(on, {
        [THREADS_FILE]: threadsFile([
            { pid: 7, role: 'coordinator', sessionId: SID },
        ]),
    });
    const row = turnRows(on);
    await start($);
    await orbit($, {
        asks: [{ ...ASK, text: 'look: the card' }],
        op: 'add',
    });
    await followed($, { text: 'look: the card', why: 'fixing the wrap' });
    await endTurn($);
    // keep-hot pings the idle thread at 50 min; its turn ends before the 60
    await w.clock.advance(55 * 60_000);
    const hot = await row($, 'hot');
    await w.clock.advance(10 * 60_000);
    expect([hot, await row($)]).toEqual(['keep-hot', 'stranded']);
});
