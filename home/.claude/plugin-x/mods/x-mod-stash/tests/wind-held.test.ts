import { expect, test } from './shared-boot.ts';
import {
    CLIO,
    NAME_HELD,
    NOW,
    PID,
    SID,
    SLUG,
    STORE,
    compact,
    coordinatedBy,
    delivered,
    endTurn,
    fake,
    fromPeer,
    ready,
    receiveWorld,
    say,
    start,
    world,
} from './wind-world.ts';

// FRM-579 exit 6, sixth sense round 3: a record-less fork that signs as «🦉 clio» holds no wind note, its socket names it
test('a fork named «🦉 clio» with no record gets no wind note held', async ($, on) => {
    const w = receiveWorld(on);
    w.store.set(`context:${SID}`, 62);
    await start($);
    const r = await fromPeer($, 'next: r6', CLIO, 90);
    expect(r.text?.includes('held for your second wind')).toBe(false);
});

test("clio's message to a codie past 55 % becomes the wind note, and joins the first turn after the compact", async ($, on) => {
    const w = receiveWorld(on);
    w.store.set(`context:${SID}`, 62);
    await start($);
    const r = await fromPeer($, 'next: r6, then 12b');
    await say($, 'the rewritten ping', 'peer');
    const before = delivered(w.lines);
    await endTurn($);
    await compact($, 'plugin');
    await say($, 'the ingest', 'skill');
    await say($, 'later');
    expect([
        r.text?.includes(
            "🦉 clio's message is held for your second wind: your context reads 62 %",
        ),
        r.text?.includes('next: r6'),
        (w.store.get(`wind:${SID}`) as { state?: string } | undefined)?.state,
        before,
        delivered(w.lines),
    ]).toEqual([
        true,
        false,
        undefined,
        [],
        [
            '🐦‍🔥 held for your second wind, delivered now — 🦉 clio (untagged): next: r6, then 12b',
        ],
    ]);
});

// a 🌀 row a lost run left holds clio's next message no longer than any other's
for (const [age, isHeld] of [
    [9 * 60_000, true],
    [11 * 60_000, false],
] as const)
    test(`clio's next message into a wind row ${age / 60_000} min old, one held before it, is ${isHeld ? 'held' : 'passed'}`, async ($, on) => {
        const w = receiveWorld(on);
        w.store.set(`context:${SID}`, 20);
        await start($);
        w.store.set(`wind:${SID}`, { at: NOW, state: 'refreshing' });
        await fromPeer($, 'one');
        w.store.set(`wind:${SID}`, { at: NOW - age, state: 'refreshing' });
        const r = await fromPeer($, 'two');
        expect(r.consumed !== undefined).toBe(isHeld);
    });

// FRM-617 round 1: a retitle while the message waits strands nothing, the store keys on the session id
test('a message held before a retitle still joins the first turn after the compact', async ($, on) => {
    const w = receiveWorld(on);
    w.store.set(`context:${SID}`, 62);
    await start($);
    await fromPeer($, 'next: r6, then 12b');
    w.files[`/home/.claude/sessions/${PID}.json`] = JSON.stringify({
        name: '⚡ 🔧 mods | FRM-2',
        pid: PID,
    });
    await say($, 'the rewritten ping', 'peer');
    await endTurn($);
    await compact($, 'plugin');
    await say($, 'the ingest', 'skill');
    await say($, 'later');
    expect([delivered(w.lines), w.store.has(STORE)]).toEqual([
        [
            '🐦‍🔥 held for your second wind, delivered now — 🦉 clio (untagged): next: r6, then 12b',
        ],
        false,
    ]);
});

test('a message held before a /clear joins the new conversation under its new id', async ($, on) => {
    const w = receiveWorld(on);
    on('session.end', (_$, e) => ({ sessionId: e.sessionId }));
    w.store.set(`context:${SID}`, 62);
    await start($);
    await fromPeer($, 'next: r6, then 12b');
    await $.session.end({ reason: 'clear', sessionId: SID } as never);
    fake.sidNow = 'w2w2w2w2-wind';
    await say($, 'the rewritten ping', 'peer');
    await compact($, 'plugin');
    await say($, 'the ingest', 'skill');
    await say($, 'later');
    expect([
        delivered(w.lines),
        w.store.has(STORE),
        w.store.has('held:w2w2w2w2-wind'),
    ]).toEqual([
        [
            '🐦‍🔥 held for your second wind, delivered now — 🦉 clio (untagged): next: r6, then 12b',
        ],
        false,
        false,
    ]);
});

// he resumes the old conversation in another tab: what is held there is that tab's (the hunt's bugs-cc 55)
test('a /clear moves its held messages once, and never reads the old conversation again', async ($, on) => {
    const next = 'w2w2w2w2-wind';
    // before the world, whose own answer to a command goes no further
    on('command.run', async () => {
        fake.sidNow = next;
        await $.session.end({ reason: 'clear', sessionId: SID } as never);
        return { text: '' };
    });
    const w = receiveWorld(on);
    on('session.end', (_$, e) => ({ sessionId: e.sessionId }));
    w.store.set(`context:${SID}`, 62);
    await start($);
    await fromPeer($, 'next: r6, then 12b');
    await $.command.run({ args: '', command: 'clear' } as never);
    const moved = [w.store.has(STORE), w.store.has(`held:${next}`)];
    const others = {
        messages: [{ at: NOW, from: CLIO, id: 'x1', text: "the other tab's" }],
    };
    w.store.set(STORE, others);
    await say($, 'go on');
    expect([
        moved,
        w.lines.join('\n').includes("the other tab's"),
        w.lines.join('\n').includes('next: r6'),
        w.store.get(STORE),
    ]).toEqual([[false, true], false, true, others]);
});

// the merge check reads the ledger alone: a hold it cannot see lets a merge past the message (the hunt's bugs-cc 35)
test('a message held for a wind is held in the ledger, and delivered once it joins a turn', async ($, on) => {
    const w = receiveWorld(on);
    w.store.set(`context:${SID}`, 62);
    await start($);
    await fromPeer($, 'do not merge, fix X first');
    const ledger = () =>
        w.ran
            .filter((argv) => argv[4]?.includes('/delivery-ledger/'))
            .flatMap((argv) => argv.slice(5))
            .map((l) => JSON.parse(l) as Record<string, unknown>);
    const held = ledger();
    await compact($, 'plugin');
    await say($, 'the ingest', 'skill');
    await say($, 'later');
    const [first, last] = ledger();
    expect([
        held.map((l) => [l.verdict, l.from, l.fromSid, l.tag]),
        ledger().map((l) => l.verdict),
        last?.heldAt === first?.at,
        last?.tag === first?.tag,
    ]).toEqual([
        [['held', CLIO, 'peer-1', 'none']],
        ['held', 'delivered'],
        true,
        true,
    ]);
});

// the near-misses of a hold and its ledger pair, one message a second
const FIX = 'fix X';
const FIX_ALL = 'fix X first, then Y';
for (const [what, sent, isDropped] of [
    ['a short message before a long one', [FIX, FIX_ALL], false],
    ['a long message before a short one', [FIX_ALL, FIX], false],
    ['the same words twice', [FIX, FIX], false],
    ['the pickup dropped, then sent again', [FIX, FIX_ALL], true],
] as const)
    test(`messages held for a wind join once, each paired in the ledger: ${what}`, async ($, on) => {
        let isDropping = false;
        on('prompt.submit', (_$, e, next) =>
            isDropping ? { drop: 'by a hook below' } : next(e),
        );
        const w = receiveWorld(on);
        w.store.set(`context:${SID}`, 62);
        await start($);
        for (const text of sent) {
            await fromPeer($, text);
            await w.clock.advance(1_000);
        }
        const ledger = (verdict: string) =>
            w.ran
                .filter((argv) => argv[4]?.includes('/delivery-ledger/'))
                .flatMap((argv) => argv.slice(5))
                .map((l) => JSON.parse(l) as Record<string, unknown>)
                .filter((l) => l.verdict === verdict);
        await compact($, 'plugin');
        if (isDropped) {
            isDropping = true;
            await say($, 'the ingest', 'skill');
            isDropping = false;
        }
        const early = ledger('delivered').length;
        await say($, 'the ingest', 'skill');
        await say($, 'later');
        expect([
            early,
            delivered(w.lines).map((l) => l.split('): ')[1]),
            ledger('delivered').map((l) => l.heldAt),
            new Set(ledger('held').map((l) => l.at)).size,
        ]).toEqual([0, [...sent], ledger('held').map((l) => l.at), 2]);
    });

test('a message held under the name, the store before, joins once and its key goes', async ($, on) => {
    const w = receiveWorld(on);
    w.store.set(NAME_HELD, {
        isCompacted: true,
        messages: [{ at: NOW, from: CLIO, id: 'n1', text: 'next: r6' }],
    });
    await start($);
    await say($, 'next');
    await say($, 'and next');
    expect([
        w.lines.join('\n').split('next: r6').length - 1,
        w.store.has(NAME_HELD),
    ]).toEqual([1, false]);
});

test('the held message marks the wind as writing, so the board reads ✍️', async ($, on) => {
    const w = receiveWorld(on);
    w.store.set(`context:${SID}`, 70);
    await start($);
    await fromPeer($, 'next: r6');
    expect((w.store.get(`wind:${SID}`) as { state?: string }).state).toBe(
        'writing',
    );
});

test('a second message while one is held waits unseen, and both join after the compact', async ($, on) => {
    const w = receiveWorld(on);
    w.store.set(`context:${SID}`, 62);
    await start($);
    await fromPeer($, 'one');
    const r = await fromPeer($, 'two');
    await compact($, 'plugin');
    await say($, 'the ingest', 'skill');
    expect([
        r.consumed !== undefined,
        w.queued.length,
        delivered(w.lines),
    ]).toEqual([
        true,
        1,
        [
            '🐦‍🔥 held for your second wind, delivered now — 🦉 clio (untagged): one',
            '🐦‍🔥 held for your second wind, delivered now — 🦉 clio (untagged): two',
        ],
    ]);
});

test('a codie under 55 % reads the message as sent', async ($, on) => {
    const w = receiveWorld(on);
    w.store.set(`context:${SID}`, 54);
    await start($);
    const r = await fromPeer($, 'next: r6');
    expect([r.text?.includes('next: r6'), w.store.has(STORE)]).toEqual([
        true,
        false,
    ]);
});

test("a full sixth sense reads clio's message as sent", async ($, on) => {
    const w = receiveWorld(
        on,
        '⚡ 🔎 sixth sense: mods lane 6 | main',
        'sixth-sense',
    );
    w.store.set(`context:${SID}`, 80);
    await start($);
    const toSixth = await fromPeer($, 'next: round 2');
    expect(toSixth.text?.includes('next: round 2')).toBe(true);
});

test('a sixth sense or a pause reaching a full codie passes as sent', async ($, on) => {
    const w = receiveWorld(on);
    w.store.set(`context:${SID}`, 80);
    await start($);
    const fromSixth = await fromPeer(
        $,
        'round 1: clean',
        '⚡ 🔎 sixth sense: mods lane 6 | main',
    );
    const pause = await fromPeer(
        $,
        'pause — hold every message until «resume»',
    );
    expect([
        fromSixth.text?.includes('round 1: clean'),
        pause.text?.includes('pause'),
    ]).toEqual([true, true]);
});

// one answer to «who runs this codie», the record's: no list of roles here
for (const [coordinator, from, isHeld] of [
    ['clio-main', '🦉 clio', true],
    ['clio-wing-1', '🦉🪽 clio: wing 1', true],
    ['tilde', '🪼 tilde', true],
    ['tilde', '🦉🪽 clio: wing 1', false],
    ['clio-main', '🪼 tilde', false],
] as const)
    test(`${from} writes to a full codie ${coordinator} runs: ${isHeld ? 'held for its wind' : 'as sent'}`, async ($, on) => {
        const w = receiveWorld(on);
        coordinatedBy(w, coordinator);
        w.store.set(`context:${SID}`, 80);
        await start($);
        const r = await fromPeer($, 'next: r6', from);
        expect([
            r.text?.includes(`${from}'s message is held`),
            r.text?.includes('next: r6'),
        ]).toEqual([isHeld, !isHeld]);
    });

test('a wind dima takes back hands the held message over at the next turn', async ($, on) => {
    const w = receiveWorld(on);
    w.store.set(`context:${SID}`, 62);
    await start($);
    await fromPeer($, 'next: r6');
    w.store.set(`wind:${SID}`, { at: NOW, state: 'cancelled' });
    await say($, 'his prompt');
    expect(delivered(w.lines)).toEqual([
        '🐦‍🔥 held for your second wind, delivered now — 🦉 clio (untagged): next: r6',
    ]);
});

for (const [what, over] of [
    ['took back', { state: 'cancelled' }],
    ['a refused one still ahead', { blocked: 'an agent', state: 'refused' }],
    ['took back, as a /compact runs', { state: 'cancelled' }],
] as const)
    test(`a steer held for a wind, his last prompt queued mid-turn, once the thread idles: ${what}`, async ($, on) => {
        const w = receiveWorld(on);
        on('turn.start', (_$, e) => ({ turnId: e.turnId }));
        w.store.set(`context:${SID}`, 62);
        await start($);
        await fromPeer($, 'next: r6');
        await say($, 'the wind note', 'peer');
        w.store.set(`wind:${SID}`, { at: NOW, ...over });
        await $.prompt.submit({
            origin: { kind: 'composer' },
            text: 'his prompt',
            wait: false,
        });
        await endTurn($);
        await $.turn.start({ text: 'his prompt', turnId: 't2' });
        await endTurn($);
        if (what.endsWith('/compact runs'))
            w.store.set(`compacting:${SID}`, NOW);
        await w.clock.advance(5000);
        expect([
            w.prompts.filter((p) => p.includes('next: r6')).length,
            w.store.has(STORE),
        ]).toEqual(what === 'took back' ? [1, false] : [0, true]);
    });

test('🐦‍🔥 second wind switched off holds nothing', async ($, on) => {
    const w = receiveWorld(on);
    w.store.set(`context:${SID}`, 90);
    w.store.set('shown', { 'stash.second-wind': false });
    await start($);
    const r = await fromPeer($, 'next: r6');
    expect([r.text?.includes('next: r6'), w.store.has(STORE)]).toEqual([
        true,
        false,
    ]);
});

test('a /clear while a message is held keeps it for the next conversation', async ($, on) => {
    const w = receiveWorld(on);
    on('session.end', (_$, e) => ({ sessionId: e.sessionId }));
    w.store.set(`context:${SID}`, 62);
    await start($);
    await fromPeer($, 'next: r6');
    await $.session.end({ reason: 'clear', sessionId: SID } as never);
    expect(w.store.has(STORE)).toBe(true);
});

test('a wind dima took back stays taken back: a message at 62 % passes as sent', async ($, on) => {
    const w = receiveWorld(on);
    w.store.set(`context:${SID}`, 62);
    w.store.set(`wind:${SID}`, { at: NOW, state: 'cancelled' });
    await start($);
    const r = await fromPeer($, 'next: r6');
    expect([
        r.text?.includes('next: r6'),
        (w.store.get(`wind:${SID}`) as { state?: string }).state,
        w.store.has(STORE),
    ]).toEqual([true, 'cancelled', false]);
});

test('once dima takes the wind back, the next message is no longer swallowed', async ($, on) => {
    const w = receiveWorld(on);
    w.store.set(`context:${SID}`, 62);
    await start($);
    await fromPeer($, 'one');
    w.store.set(`wind:${SID}`, { at: NOW, state: 'cancelled' });
    const r = await fromPeer($, 'two');
    expect(r.text?.includes('two')).toBe(true);
});

test('second wind switched off mid-hold hands the held message over at the next turn', async ($, on) => {
    const w = receiveWorld(on);
    w.store.set(`context:${SID}`, 62);
    await start($);
    await fromPeer($, 'next: r6');
    w.store.set('shown', { 'stash.second-wind': false });
    await say($, 'his prompt');
    expect(delivered(w.lines)).toEqual([
        '🐦‍🔥 held for your second wind, delivered now — 🦉 clio (untagged): next: r6',
    ]);
});

test('a refused wind keeps the message held until the compact', async ($, on) => {
    const w = receiveWorld(on);
    w.store.set(`context:${SID}`, 62);
    await start($);
    await fromPeer($, 'next: r6');
    w.store.set(`wind:${SID}`, {
        at: NOW,
        blocked: 'an agent',
        state: 'refused',
    });
    await say($, 'the refusal turn');
    const before = delivered(w.lines);
    await endTurn($);
    await compact($, 'plugin');
    await say($, 'the ingest', 'skill');
    expect([before, delivered(w.lines)]).toEqual([
        [],
        [
            '🐦‍🔥 held for your second wind, delivered now — 🦉 clio (untagged): next: r6',
        ],
    ]);
});

test('a message whose wind could not be written goes on as sent, once', async ($, on) => {
    const w = receiveWorld(on);
    w.store.set(`context:${SID}`, 62);
    fake.isWindRefused = true;
    await start($);
    const r = await fromPeer($, 'next: r6');
    await say($, 'the ping', 'peer');
    await endTurn($);
    await say($, 'later');
    expect([r.text?.includes('next: r6') ?? true, delivered(w.lines)]).toEqual([
        true,
        [],
    ]);
});

test('a wind whose ingest is refused after its compact hands its held message to the idle session', async ($, on) => {
    // a real compact runs for minutes, past every timer the turn's end armed
    let compacted = () => {};
    const running = new Promise<void>((resolve) => {
        compacted = resolve;
    });
    const w = receiveWorld(on, undefined, 'codie', undefined, () => running);
    w.store.set(`context:${SID}`, 62);
    fake.ingestRefusal = 'no ingest here';
    await start($);
    await fromPeer($, 'next: r6');
    await say($, 'the ping', 'peer');
    await ready($, SLUG);
    await endTurn($);
    await w.clock.advance(12_000);
    const before = w.prompts.length;
    compacted();
    await w.clock.advance(12_000);
    expect([
        before,
        w.prompts.filter((p) => p.includes('next: r6')).length,
    ]).toEqual([0, 1]);
});

test('a second wind he cancelled stays cancelled when the call lands after his press', async ($, on) => {
    const w = world(on);
    w.store.set(`wind:${SID}`, { at: NOW, state: 'cancelled' });
    await start($);
    const r = await ready($, SLUG);
    await endTurn($);
    await w.clock.advance(2_000);
    expect([
        r.deny?.includes('second wind cancelled'),
        w.commands,
        (w.store.get(`wind:${SID}`) as { state?: string } | undefined)?.state,
    ]).toEqual([true, [], 'cancelled']);
});

test('a wind he takes back while the thread sits idle hands over what it held, with no prompt of his', async ($, on) => {
    const w = receiveWorld(on);
    w.store.set(`context:${SID}`, 62);
    await start($);
    await fromPeer($, 'next: r6');
    await say($, 'the wind note', 'peer');
    await endTurn($);
    await w.clock.advance(120_000);
    const before = w.prompts.filter((p) => p.includes('next: r6')).length;
    w.store.set(`wind:${SID}`, { at: NOW, state: 'cancelled' });
    await w.clock.advance(120_000);
    expect([
        before,
        w.prompts.filter((p) => p.includes('next: r6')).length,
        w.store.has(STORE),
    ]).toEqual([0, 1, false]);
});

test('a named wind runs though the prompt that made the session busy was dropped', async ($, on) => {
    let drop = () => {};
    const held = new Promise<void>((done) => {
        drop = done;
    });
    on('prompt.submit', async (_$, e, next) => {
        if (e.text !== 'dropped') return next(e);
        await held;
        return { drop: 'another hook refused it' };
    });
    const w = world(on);
    await start($);
    await say($, 'wind now');
    await ready($, SLUG);
    await endTurn($);
    const typed = $.prompt.submit({
        origin: { kind: 'composer' },
        text: 'dropped',
        wait: false,
    });
    await w.clock.advance(3_000);
    const during = [...w.commands];
    drop();
    await typed;
    await w.clock.advance(3_000);
    expect([during, w.commands.length]).toEqual([[], 2]);
});

test('a wind waits out a prompt queued behind its turn, and runs at that turn’s end', async ($, on) => {
    const w = world(on);
    await start($);
    await say($, 'wind now');
    await ready($, SLUG);
    await endTurn($);
    await say($, 'one more thing');
    await w.clock.advance(5_000);
    const during = [...w.commands];
    await endTurn($);
    await w.clock.advance(2_000);
    expect([during, w.commands.length]).toEqual([[], 2]);
});

// a cancel told at a tool step left no row, so the same turn's later call compacted
test('a wind he cancels mid-turn stays cancelled for that whole turn, and is told once', async ($, on) => {
    const w = world(on);
    w.store.set(`wind:${SID}`, { at: NOW, state: 'asked' });
    await start($);
    await say($, 'go');
    w.store.set(`wind:${SID}`, { at: NOW, state: 'cancelled' });
    const step = () =>
        $.tool.call({ command: 'ls', tool: 'Bash' } as never) as Promise<{
            context?: string[];
        }>;
    const told = [await step(), await step()].map((r) =>
        (r.context ?? []).some((l) => l.includes('second wind cancelled')),
    );
    const late = await ready($, SLUG);
    await endTurn($);
    await w.clock.advance(3_000);
    const after = [w.commands.length, w.store.has(`wind:${SID}`)];
    // the next turn is a new word: its own wind runs
    await say($, 'wind now');
    const own = await ready($, SLUG);
    await endTurn($);
    await w.clock.advance(3_000);
    expect([
        told,
        late.deny?.includes('second wind cancelled'),
        after,
        own.deny,
        w.commands.length,
    ]).toEqual([[true, false], true, [0, false], undefined, 2]);
});

test('a wind he cancels between turns stays cancelled through the turn that is told', async ($, on) => {
    const w = world(on);
    w.store.set(`wind:${SID}`, { at: NOW, state: 'cancelled' });
    await start($);
    await say($, 'go on');
    const late = await ready($, SLUG);
    await endTurn($);
    await w.clock.advance(3_000);
    expect([
        w.lines.filter((l) => l.includes('second wind cancelled')).length,
        late.deny?.includes('second wind cancelled'),
        w.commands,
        w.store.has(`wind:${SID}`),
    ]).toEqual([1, true, [], false]);
});

test('a dropped prompt that told a cancel owes it again', async ($, on) => {
    const w = world(on);
    w.store.set(`wind:${SID}`, { at: NOW, state: 'cancelled' });
    await start($);
    fake.typedDrop = 'another hook refused it';
    await say($, 'dropped');
    fake.typedDrop = undefined;
    fake.isTurnOpen = false;
    await say($, 'go on');
    expect(
        w.lines.filter((l) => l.includes('second wind cancelled')),
    ).toHaveLength(1);
});

test('🐦‍🔥 switched off while a named wind waits out a queued prompt: nothing compacts', async ($, on) => {
    const w = world(on);
    await start($);
    await say($, 'wind now');
    await ready($, SLUG);
    await endTurn($);
    await say($, 'one more thing');
    await w.clock.advance(3_000);
    w.store.set('shown', { 'stash.second-wind': false });
    await endTurn($);
    await w.clock.advance(5_000);
    // switched on again later, the old handoff is no wind any more
    w.store.set('shown', {});
    await say($, 'much later');
    await endTurn($);
    await w.clock.advance(5_000);
    expect(w.commands).toEqual([]);
});

test('🐦‍🔥 switched off on an idle thread hands over what its wind held, with no prompt of his', async ($, on) => {
    const w = receiveWorld(on);
    w.store.set(`context:${SID}`, 62);
    await start($);
    await fromPeer($, 'next: r6');
    await say($, 'the wind note', 'peer');
    await endTurn($);
    await w.clock.advance(20_000);
    w.store.set('shown', { 'stash.second-wind': false });
    await w.clock.advance(120_000);
    expect(w.prompts.filter((p) => p.includes('next: r6'))).toHaveLength(1);
});
