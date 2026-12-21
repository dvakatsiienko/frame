import { tickLog } from './orbit-helpers.ts';
import {
    SID,
    add,
    board,
    joined,
    nextRequest,
    orbit,
    registered,
    say,
    start,
    world,
} from './orbit-world.ts';
import { expect, test } from './shared-boot.ts';

// FRM-661: an ask's text caps at 90 chars, so its pick quotes the command whole, any length, and his tick runs that
const CLEANUP =
    'git -C ~/frame worktree remove --force .claude/worktrees/x-herdr-deck-rename && git -C ~/frame branch -D codie/x-herdr-deck-rename';
const HERDR_FILE = `/home/.claude/shelf/orbit-ticks/${SID}.jsonl`;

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
