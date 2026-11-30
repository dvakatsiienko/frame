import { reactionJoinRow as golden } from './fixtures/reaction-join-row.ts';
import { A, BACK, JOINS, endTurn, row, say, session } from './herdr-world.ts';
import { type Engine, expect, test } from './shared-boot.ts';

// FRM-582: his emoji on a herdr bubble join the thread's next turn as their own line, never a wake
const YES =
    'yes: that proposal only; a push, delete, merge, post or payment still needs its orbit ask';
const react = (
    id: string,
    emoji: string,
    op: 'add' | 'remove' = 'add',
    messageId = golden.messageId,
) => `${JSON.stringify({ ...golden, emoji, id, messageId, op })}\n`;
const reacted = (s: { contexts: string[][] }) =>
    s.contexts.flat().filter((l) => l.startsWith('🫟'));
const failTurn = ($: Engine) =>
    $.turn.complete({
        answer: '',
        durationMs: 1,
        isAborted: false,
        reason: 'error',
        turnId: 't',
    });

test('exit 1: the golden row and a typed row join his words first, the reaction its own line, marked before', async ($, on) => {
    const s = await session($, on);
    s.files.set(JOINS, `${JSON.stringify(golden)}\n${row('j1', 'and also')}`);
    await say($);
    expect(
        s.contexts.flat().filter((l) => /^(?:💨 dima wrote|🫟)/u.test(l)),
    ).toEqual([
        '💨 dima wrote this in herdr while you worked; it joins this turn as his own words:\n«and also»',
        `🫟 dima reacted 🚄 (${YES}) to: «${golden.firstWords}» · reacted before your message`,
    ]);
});

test('exit 2: a 👍 and a 👎 on one message count for neither and ask him', async ($, on) => {
    const s = await session($, on);
    s.files.set(JOINS, react('r1', '👍') + react('r2', '👎'));
    await say($);
    expect(reacted(s)).toEqual([
        `🫟 dima reacted both 👍 and 👎: neither counts, ask him to: «${golden.firstWords}»`,
    ]);
});

test('exit 2: several on one message join as one line, strongest kind first', async ($, on) => {
    const s = await session($, on);
    s.files.set(
        JOINS,
        react('r1', '🎉') + react('r2', '👎') + react('r3', '✅'),
    );
    await say($);
    expect(reacted(s)).toEqual([
        `🫟 dima reacted ✅ (${YES}), 👎 (replay: ask him why if he gave none), 🎉 (mood) to: «${golden.firstWords}»`,
    ]);
});

test('exit 2: added, removed and added in one take joins once', async ($, on) => {
    const s = await session($, on);
    s.files.set(
        JOINS,
        react('r1', '👍') + react('r2', '👍', 'remove') + react('r3', '👍'),
    );
    await say($);
    expect(reacted(s)).toEqual([
        `🫟 dima reacted 👍 (${YES}) to: «${golden.firstWords}»`,
    ]);
});

test('exit 2: a reaction a landed turn delivered stays delivered: its removal and re-add join nothing', async ($, on) => {
    const s = await session($, on);
    s.files.set(JOINS, react('r1', '👍'));
    await say($);
    await endTurn($);
    s.files.set(
        JOINS,
        react('r1', '👍') + react('r2', '👍', 'remove') + react('r3', '👍'),
    );
    await say($);
    expect(reacted(s)).toHaveLength(1);
});

test('exit 2: a removal before any turn read the add cancels it, the agent hears nothing', async ($, on) => {
    const s = await session($, on);
    s.files.set(JOINS, react('r1', '👍') + react('r2', '👍', 'remove'));
    await say($);
    expect(reacted(s)).toEqual([]);
});

for (const [end, close] of [
    ['an error', failTurn],
    ['an Esc', ($: Engine) => endTurn($, true)],
] as const)
    test(`exit 2: a 👍 a turn read that ended in ${end}, then taken back, joins as taken back and no yes`, async ($, on) => {
        const s = await session($, on);
        s.files.set(JOINS, react('r1', '👍'));
        await say($);
        await close($);
        s.files.set(JOINS, react('r1', '👍') + react('r2', '👍', 'remove'));
        await say($);
        expect(reacted(s).slice(1)).toEqual([
            `🫟 dima took back 👍 on: «${golden.firstWords}»`,
        ]);
    });

test('exit 2: a thread that ends drops its reaction rows, never handing them to a successor', async ($, on) => {
    const s = await session($, on);
    s.files.set(JOINS, react('r1', '🚄') + row('j1', 'waits'));
    await $.session.end({ reason: 'other', sessionId: A } as never);
    expect([s.files.get(BACK), s.store.has(`join-reactions:${A}`)]).toEqual([
        row('j1', 'waits'),
        false,
    ]);
});

test('exit 5: a 🚄 joined writes none of the stores the guard reads', async ($, on) => {
    const s = await session($, on);
    const guarded = () =>
        JSON.stringify([
            [...s.files].filter(([p]) =>
                /\/(?:orbit-ticks|band-presses)\/|operator-override/u.test(p),
            ),
            s.state.get('ticks') ?? null,
            (
                (s.state.get('orbit') as { asks?: { mark?: unknown }[] }) ?? {}
            ).asks?.map((a) => a.mark ?? null) ?? [],
        ]);
    s.files.set('/home/.claude/shelf/orbit-ticks/x.jsonl', '{"at":1}\n');
    s.files.set('/home/.local/state/x/operator-override.json', '{}');
    const before = guarded();
    s.files.set(JOINS, react('r1', '🚄'));
    await say($);
    await endTurn($);
    expect([reacted(s).length, guarded()]).toEqual([1, before]);
});

test('exit 6: a 👍 on an idle thread starts no turn and joins its next one as its own line', async ($, on) => {
    const s = await session($, on);
    s.files.set(JOINS, react('r1', '👍'));
    await s.clock.advance(60_000);
    const idle = s.contexts.length;
    await say($, 'hi');
    expect([idle, reacted(s)]).toEqual([
        0,
        [`🫟 dima reacted 👍 (${YES}) to: «${golden.firstWords}»`],
    ]);
});
