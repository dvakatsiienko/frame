import {
    HERDR_FILE,
    askOf,
    press,
    pressRace,
    tickLog,
} from './orbit-helpers.ts';
import {
    add,
    board,
    endTurn,
    joined,
    nextRequest,
    orbit,
    registered,
    say,
    start,
    world,
} from './orbit-world.ts';
import { type Engine, expect, test } from './shared-boot.ts';

// FRM-661: an ask's text caps at 90 chars, so its pick quotes the command whole, any length, and his tick runs that
const CLEANUP =
    'git -C ~/frame worktree remove --force .claude/worktrees/x-herdr-deck-rename && git -C ~/frame branch -D codie/x-herdr-deck-rename';

test("a 🛎️ press records the command the ask's pick quotes, 130 characters long", async ($, on) => {
    world(on);
    const writes = tickLog(on);
    await start($);
    const ui = await board($);
    await add($, [
        '⚠️ x-herdr-deck-rename cleanup: remove its worktree and its branch',
        `run \`${CLEANUP}\``,
    ]);
    await ui.press({ key: 'orbit:accepted:o1' });
    expect(writes.at(-1)?.map((t) => t.targets)).toEqual([[CLEANUP]]);
});

// an odd backtick in the text never swallows the pick's span (wisphunter on 6e0349e9)
test("a text with one stray backtick still leaves the pick's command recorded", async ($, on) => {
    world(on);
    const writes = tickLog(on);
    await start($);
    const ui = await board($);
    await add($, ['rename `foo to bar', `run \`${CLEANUP}\``]);
    await ui.press({ key: 'orbit:accepted:o1' });
    expect(writes.at(-1)?.[0]?.targets).toContain(CLEANUP);
});

// wisphunter on 6e0349e9: a follow that keeps the text and swaps the pick, before his herdr press is read, never puts
// the new command under his tick
test('a herdr press on a pick a follow swapped since marks nothing and records nothing', async ($, on) => {
    const files: Record<string, string> = {};
    const w = world(on, files);
    const writes = tickLog(on);
    await start($);
    await add($, ['the deck-rename cleanup', `run \`${CLEANUP}\``]);
    const at = w.clock.now();
    await orbit($, {
        id: 'o1',
        op: 'follow',
        pick: 'run `git -C ~/frame branch -D main`',
        text: 'the deck-rename cleanup',
    });
    files[HERDR_FILE] = `${JSON.stringify({
        at,
        id: 'o1',
        pick: `run \`${CLEANUP}\``,
        text: 'the deck-rename cleanup',
        verdict: 'tick',
    })}\n`;
    await $.tool.call({ command: 'ls', tool: 'Bash' });
    expect(writes.flat().flatMap((t) => t.targets)).toEqual([]);
});

// FRM-661 exit 4: a command of any length rides the pick, so no ask sends him to type it
test("orbit's guard line puts the command in the pick and never asks for his typed word", async ($, on) => {
    world(on);
    await start($);
    const guard = registered.described
        .split('\n')
        .find((l) => l.startsWith('guard:'));
    expect([
        guard?.includes('the pick quotes it whole in one backtick span'),
        /too long|typed word/.test(registered.described),
    ]).toEqual([true, false]);
});

test("a 🛎️ press writes the tick record: the ask's id, text, quoted targets and time", async ($, on) => {
    const w = world(on);
    const writes = tickLog(on);
    await start($);
    const ui = await board($);
    await add($, ['⚠️ push `git push --mirror origin` to the backup', 'yes']);
    const at = await w.clock.now();
    await ui.press({ key: 'orbit:accepted:o1' });
    expect(writes.at(-1)).toEqual([
        {
            at,
            id: 'o1',
            targets: ['git push --mirror origin'],
            text: '⚠️ push `git push --mirror origin` to the backup',
        },
    ]);
});

test('a press that lands on an ask his prompt already locked keeps the tick record (S1)', async ($, on) => {
    world(on);
    const writes = tickLog(on);
    await start($);
    const ui = await board($);
    await add($, ['push `origin`', 'yes']);
    await ui.press({ key: 'orbit:accepted:o1' });
    await say($, 'go');
    await ui.press({ key: 'orbit:accepted:o1' }).catch(() => undefined);
    expect(writes.at(-1)).toEqual([expect.objectContaining({ id: 'o1' })]);
});

test('the tick record lands before the mark a running turn can take', async ($, on) => {
    world(on);
    const order: string[] = [];
    on('state.set', (_$, e, next) => {
        const isMarked =
            e.key === 'orbit' &&
            (e.value as { asks: { mark?: string }[] }).asks.some((a) => a.mark);
        if (e.key === 'ticks' || isMarked) order.push(e.key);
        return next(e);
    });
    await start($);
    const ui = await board($);
    await add($, ['push `origin`', 'yes']);
    await ui.press({ key: 'orbit:accepted:o1' });
    expect(order.slice(0, 2)).toEqual(['ticks', 'orbit']);
});

test('two presses at once leave no mark and no tick record', async ($, on) => {
    const w = world(on);
    const writes = tickLog(on);
    // the first press waits inside its record read, so the second lands while it is in flight
    let open = () => {};
    const gate = new Promise<void>((resolve) => {
        open = resolve;
    });
    on('state.get', async (_$, e, next) => {
        if (e.key === 'ticks') await gate;
        return next(e as never);
    });
    await start($);
    const ui = await board($);
    await add($, ['push `origin`', 'yes']);
    await ui.press({ key: 'orbit:accepted:o1' });
    await ui.press({ key: 'orbit:accepted:o1' });
    open();
    await w.clock.advance(1);
    expect([
        writes.at(-1),
        (await ui.find({ key: 'orbit:accepted:o1' }))?.text,
    ]).toEqual([[], '🛎️ tick']);
});

test('a 🛎️ press on a followed-up ask writes the tick record with the new text', async ($, on) => {
    const w = world(on);
    const writes = tickLog(on);
    await start($);
    const ui = await board($);
    await add($, ['push `git push origin --delete old`', 'yes']);
    await ui.press({ key: 'orbit:accepted:o1' });
    await $.tool.call({ command: 'true', tool: 'Bash' });
    await nextRequest($);
    await orbit($, { ids: ['o1'], op: 'resolve' });
    await orbit($, {
        id: 'o1',
        op: 'follow',
        pick: 'yes',
        text: '⚠️ delete `git push origin --delete cloud/x-help-drift`',
    });
    const at = await w.clock.now();
    await ui.press({ key: 'orbit:accepted:o1' });
    expect(writes.at(-1)).toEqual([
        {
            at,
            id: 'o1',
            targets: ['git push origin --delete cloud/x-help-drift'],
            text: '⚠️ delete `git push origin --delete cloud/x-help-drift`',
        },
    ]);
});

/* FRM-510: ✅ is his word on what it marks, one record per ask; a ⚠️ ask takes its own 🛎️ */
test('✅ writes one tick record per ask it marks', async ($, on) => {
    world(on);
    const writes = tickLog(on);
    await start($);
    const ui = await board($);
    await add($, ['push `origin`', 'yes'], ['push `backup`', 'yes']);
    await ui.press({ key: 'orbit:all' });
    expect(
        (writes.at(-1) as { id: string; targets: string[] }[]).map((t) => [
            t.id,
            t.targets,
        ]),
    ).toEqual([
        ['o1', ['origin']],
        ['o2', ['backup']],
    ]);
});

// a throwing state mock is skipped by the harness (engine.md), so a kept value nothing can filter forces the failure
test('a tick record that cannot be written still marks the ask', async ($, on) => {
    const w = world(on);
    on('state.get', (_$, e, next) =>
        e.key === 'ticks'
            ? { value: { value: 5, version: 1 } }
            : next(e as never),
    );
    await start($);
    const ui = await board($);
    await add($, ['push FRM-1', 'yes']);
    await ui.press({ key: 'orbit:accepted:o1' });
    await say($, 'go');
    expect(joined(w.contexts).join('\n')).toMatch(/o1 🛎️ accepted/);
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
const filed = (
    $: Engine,
    door: 'delivery' | 'prompt' | 'queue',
    text: string,
) =>
    $.session.append({
        door,
        message: {
            content: [{ text, type: 'text' }],
            role: 'user',
            type: 'user',
        },
        origin: { kind: door === 'queue' ? 'engine' : 'composer' },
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

// the hunt's architect-cc 4: the board's old press time beat herdr's, so a steer he changed over a queued push was never read
for (const [since, isFollowed] of [
    ['its turn ended', false],
    ['another round', true],
] as const)
    test(`a tick on the board, ${since}, then two from herdr: the thread hears the newest steer`, async ($, on) => {
        const files: Record<string, string> = {};
        const w = world(on, files);
        on('turn.start', (_$, e) => ({ turnId: e.turnId }));
        await start($);
        const ui = await board($);
        await add($, ['push FRM-1', 'yes']);
        await ui.press({ key: 'orbit:accepted:o1' });
        await say($, 'go');
        if (isFollowed)
            await orbit($, {
                area: 'cli',
                from: null,
                id: 'o1',
                op: 'follow',
                pick: 'yes',
                title: 'push FRM-1 again',
                why: 'the branch moved',
            });
        await endTurn($);
        await say($, 'write a story');
        for (const steer of ['kiwi first', 'mango second']) {
            await w.clock.advance(1_000);
            files[HERDR_FILE] =
                (files[HERDR_FILE] ?? '') +
                press({ at: w.clock.now(), id: 'o1', steer, verdict: 'tick' });
            if (steer === 'kiwi first') await say($, '💥 o1 ticked');
        }
        const steps = [...(await step($))];
        await delivered($);
        steps.push(...(await step($)));
        await endTurn($);
        await say($, 'next');
        expect(
            [...w.contexts.flat(), ...steps].join('\n').match(/mango second/g),
        ).toHaveLength(1);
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

// sixth sense round 4: he takes the queued push back and sends it again while the same turn runs. Claude Code files a
// record as a prompt enters its queue and one as it leaves (probed 21 Dec, cc 2.1.353)
const PUSHED = '💥 o1 ticked';
for (const [how, resent] of [
    ['as it was', PUSHED],
    ['edited', '💥 o1 ticked, now'],
] as const)
    for (const door of ['delivery', 'prompt'] as const)
        test(`a queued push taken back and sent again ${how}, by its ${door} row: read in the one that landed`, async ($, on) => {
            const { w } = await pushQueued($, on);
            await filed($, 'queue', PUSHED);
            await filed($, 'queue', PUSHED);
            await say($, resent);
            await filed($, 'queue', resent);
            if (door === 'prompt') {
                await endTurn($);
                await startQueued($, resent);
            } else {
                await filed($, 'queue', resent);
                await delivered($, resent);
            }
            const steps = await step($);
            await endTurn($);
            await say($, 'next');
            expect([
                kiwis(w.contexts[2] ?? []),
                kiwis(steps),
                kiwis(w.contexts.at(-1) ?? []),
            ]).toEqual([1, 0, 0]);
        });

test('a push delivered with its queue records is read once, one that says the same riding on', async ($, on) => {
    const { files, w } = await pushQueued($, on);
    await filed($, 'queue', PUSHED);
    await w.clock.advance(1_000);
    files[HERDR_FILE] += press({
        at: w.clock.now(),
        id: 'o1',
        steer: 'mango second',
        verdict: 'tick',
    });
    await say($, PUSHED);
    await filed($, 'queue', PUSHED);
    await filed($, 'queue', PUSHED);
    await delivered($);
    const steps = [...(await step($))];
    await endTurn($);
    await startQueued($, PUSHED);
    steps.push(...(await step($)));
    await endTurn($);
    await say($, 'next');
    expect([
        kiwis(w.contexts.flat()),
        w.contexts
            .flat()
            .join('\n')
            .match(/mango second/g)?.length,
        marksIn(steps),
        marksIn(w.contexts.at(-1)),
    ]).toEqual([1, 1, [], []]);
});

test('two queued prompts that say the same, one taken back: the other spends the marks it carried', async ($, on) => {
    const { files, w } = await pushQueued($, on);
    await filed($, 'queue', PUSHED);
    await w.clock.advance(1_000);
    files[HERDR_FILE] += press({
        at: w.clock.now(),
        id: 'o1',
        steer: 'mango second',
        verdict: 'tick',
    });
    await say($, PUSHED);
    await filed($, 'queue', PUSHED);
    await filed($, 'queue', PUSHED);
    await endTurn($);
    await startQueued($, PUSHED);
    await endTurn($);
    await say($, 'next');
    expect(marksIn(w.contexts.at(-1))).toEqual([]);
});

test('a prompt queued after two that say the same carries nothing they hold', async ($, on) => {
    const { w } = await pushQueued($, on);
    await filed($, 'queue', PUSHED);
    await say($, PUSHED);
    await filed($, 'queue', PUSHED);
    await say($, 'and one more thing');
    expect(kiwis(w.contexts.flat())).toBe(1);
});

// the hunt's slice A review: his last word on the board lost to a herdr press he had made before it
for (const [how, first, verdict, stands] of [
    ['an untick after a tick', [], 'tick', undefined],
    ['a tick after an untick', ['x'], 'untick', 'accepted'],
] as const)
    test(`a herdr press read after his later one on the board changes nothing: ${how}`, async ($, on) => {
        const files: Record<string, string> = {};
        const w = world(on, files);
        const race = pressRace(on);
        await start($);
        const ui = await board($);
        await add($, ['push `origin`', 'yes']);
        await say($, 'run the long job');
        // an untick later on the board needs a tick to take back first
        if (!first.length) await ui.press({ key: 'orbit:accepted:o1' });
        await w.clock.advance(1_000);
        files[HERDR_FILE] = press({ at: w.clock.now(), id: 'o1', verdict });
        await w.clock.advance(1_000);
        await ui.press({ key: 'orbit:accepted:o1' });
        await w.clock.advance(1_000);
        await $.tool.call({ command: 'ls', tool: 'Bash' });
        expect([askOf(race, 'o1')?.mark, race.ticks.map((t) => t.id)]).toEqual([
            stands,
            stands ? ['o1'] : [],
        ]);
    });

// his newest press and his newest steer are two answers: whatever board each came from, one late read of herdr's presses
// leaves what the order he made them in says
const LATE_READS = {
    'a board steer, a herdr steer': 'S k',
    'a board steer, a herdr tick with none': 'S t',
    'a board steer, a herdr untick': 'T S u',
    'a board steer, one cleared in herdr': 'S e',
    'a board tick, a herdr untick': 'T u',
    'a herdr steer, a board steer': 'T k S',
    'a herdr steer, a board steer cleared, a board tick': 'S k C T',
    'a herdr steer, a board tick': 'k T',
    'a herdr steer, a board tick and untick': 'k T T',
    'a herdr steer, a herdr tick with none': 'k t',
    'a herdr steer, a herdr tick with none, a board steer': 'k t S',
    'a herdr steer, a herdr untick and tick': 'k u t',
    'a herdr untick, a board steer, a board tick': 'k u S T',
    'a steer cleared in herdr, a board tick': 'S e T',
} as const;
const HERDR_PRESSES = {
    e: { steer: '', verdict: 'tick' },
    k: { steer: 'kiwi', verdict: 'tick' },
    t: { verdict: 'tick' },
    u: { verdict: 'untick' },
};
for (const [name, order] of Object.entries(LATE_READS))
    test(`a late read of herdr's presses keeps his order: ${name}`, async ($, on) => {
        const files: Record<string, string> = {};
        const w = world(on, files);
        const race = pressRace(on);
        await start($);
        const ui = await board($);
        await add($, ['push `origin`', 'yes']);
        let mark: string | undefined;
        let steer = '';
        let presses = '';
        for (const step of order.split(' ')) {
            if (step === 'T') {
                await ui.press({ key: 'orbit:accepted:o1' });
                // the board has not read herdr's presses yet, so its own mark is what its button flips
                mark = askOf(race, 'o1')?.mark;
            } else if (step === 'S' || step === 'C') {
                steer = step === 'S' ? 'mango' : '';
                await ui.input({ key: 'orbit:steer:o1', text: steer });
            } else {
                const p = HERDR_PRESSES[step as keyof typeof HERDR_PRESSES];
                presses += press({ at: w.clock.now(), id: 'o1', ...p });
                mark = p.verdict === 'tick' ? 'accepted' : undefined;
                if ('steer' in p) steer = p.steer;
                if (p.verdict === 'untick') steer = '';
            }
            await w.clock.advance(5_000);
        }
        files[HERDR_FILE] = presses;
        await w.clock.advance(10_000);
        const ask = askOf(race, 'o1') as { mark?: string; steer?: string };
        expect([ask.mark, ask.steer ?? '', race.ticks.length]).toEqual([
            mark,
            steer,
            mark ? 1 : 0,
        ]);
    });

test("a steer changed in the board's own box over a queued prompt is heard", async ($, on) => {
    const w = world(on, {});
    on('turn.start', (_$, e) => ({ turnId: e.turnId }));
    await start($);
    const ui = await board($);
    await add($, ['push FRM-1', 'yes']);
    await say($, 'write a story');
    await ui.input({ key: 'orbit:steer:o1', text: 'kiwi first' });
    await ui.press({ key: 'orbit:accepted:o1' });
    await w.clock.advance(1_000);
    await say($, 'and one more');
    await w.clock.advance(1_000);
    await ui.input({ key: 'orbit:steer:o1', text: 'mango second' });
    await w.clock.advance(10_000);
    const steps = [...(await step($))];
    await delivered($, 'and one more');
    steps.push(...(await step($)));
    await endTurn($);
    await say($, 'next');
    await endTurn($);
    await say($, 'next again');
    expect(
        [...w.contexts.flat(), ...steps].join('\n').match(/mango second/g),
    ).toHaveLength(1);
});

// a turn took his tick and still runs: what he presses in herdr since is his newest word, for the guard's record at once
// and for the thread at its next step. each row: the presses, a step after each group of them
for (const [how, groups, records, heard] of [
    ['taken back', [['untick']], [], []],
    ['turned to a replay', [['replay']], [], ['o1 ↩️ rejected']],
    [
        'taken back and ticked again, a step between',
        [['untick'], ['tick']],
        ['o1'],
        ['o1 🛎️ accepted'],
    ],
    [
        'taken back and ticked again in one read',
        [['untick', 'tick']],
        ['o1'],
        ['o1 🛎️ accepted'],
    ],
    ['ticked twice', [['tick']], ['o1'], []],
] as const)
    test(`a tick the running turn took, then ${how} in herdr: the guard's record follows`, async ($, on) => {
        const files: Record<string, string> = {};
        const w = world(on, files);
        const writes = tickLog(on);
        await start($);
        await add($, ['push FRM-1', 'yes']);
        await say($, 'go');
        const pressed = async (verdict: string) => {
            await w.clock.advance(1_000);
            files[HERDR_FILE] =
                (files[HERDR_FILE] ?? '') +
                press({ at: w.clock.now(), id: 'o1', verdict });
        };
        await pressed('tick');
        await step($);
        const steps: string[] = [];
        for (const group of groups) {
            for (const verdict of group) await pressed(verdict);
            steps.push(...(await step($)));
        }
        await endTurn($);
        await say($, 'next');
        expect([
            writes.at(-1)?.map((t) => t.id),
            marksIn(steps),
            marksIn(w.contexts.at(-1)),
        ]).toEqual([records, heard, []]);
    });

test('of two ticks a turn took, the one taken back in herdr drops its record alone', async ($, on) => {
    const files: Record<string, string> = {};
    const w = world(on, files);
    const writes = tickLog(on);
    await start($);
    await add($, ['push FRM-1', 'yes'], ['push FRM-2', 'yes']);
    await say($, 'go');
    const at = w.clock.now();
    files[HERDR_FILE] =
        press({ at: at + 1, id: 'o1', verdict: 'tick' }) +
        press({ at: at + 2, id: 'o2', verdict: 'tick' });
    await step($);
    files[HERDR_FILE] += press({ at: at + 3, id: 'o1', verdict: 'untick' });
    await step($);
    expect(writes.at(-1)?.map((t) => t.id)).toEqual(['o2']);
});

test('a tick taken back in herdr after its ask was resolved drops its record', async ($, on) => {
    const files: Record<string, string> = {};
    const w = world(on, files);
    const writes = tickLog(on);
    await start($);
    await add($, ['push FRM-1', 'yes']);
    await say($, 'go');
    const at = w.clock.now();
    files[HERDR_FILE] = press({ at: at + 1, id: 'o1', verdict: 'tick' });
    await step($);
    await nextRequest($);
    await orbit($, { op: 'resolve', words: { o1: 'as ticked' } });
    files[HERDR_FILE] += press({ at: at + 2, id: 'o1', verdict: 'untick' });
    await step($);
    expect(writes.at(-1)).toEqual([]);
});
