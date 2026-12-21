import type { On } from 'claude-code';

import { KEEP_HOT_EMOJI, PING } from '../hooks/keep-warm.ts';
import { bgWorld, oldPlan, partOff } from './orbit-helpers.ts';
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

test("a peer's prompt carries no mark, but its turn takes the tick at its next tool call", async ($, on) => {
    const w = world(on);
    await start($);
    const ui = await board($);
    await add($, ['push FRM-1', 'yes']);
    await ui.press({ key: 'orbit:accepted:o1' });
    await w.clock.advance(5_000);
    await $.prompt.submit({
        origin: { kind: 'peer-send-message' } as never,
        text: 'status?',
        wait: false,
    });
    const r = await $.tool.call({ command: 'ls', tool: 'Bash' });
    expect([joined(w.contexts), (r.context ?? []).join('\n')]).toEqual([
        [],
        expect.stringMatching(/o1 🛎️ accepted/),
    ]);
});

// FRM-752: a parked thread answers with an emoji of a fixed 27, his handpicked set first, never a dot
test('the keep-hot ping asks for one emoji of 27, his handpicked set first', () => {
    const handpicked =
        '🐋 🐬 🐠 🫍 🦈 🐆 🪶 🐉 🐦‍🔥 🪸 🌼 🌻 🌞 🌘 🌗 🌔 🪐 💫 💨 🛼 🫟 🎑 🌠 🌌 🧞‍♂️ 🦅';
    const listed = PING.slice(PING.lastIndexOf(':') + 1).trim();
    const set = [
        ...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(
            listed,
        ),
    ]
        .map((g) => g.segment)
        .filter((g) => g.trim());
    expect(PING).toMatch(/answer with one emoji from this set, nothing else/);
    expect(set).toEqual([...KEEP_HOT_EMOJI]);
    expect(new Set(set).size).toBe(27);
    expect(set.slice(0, 26).join(' ')).toBe(handpicked);
});

test('a keep-hot ping turn never takes a tick', async ($, on) => {
    world(on);
    await start($);
    const ui = await board($);
    await add($, ['push FRM-1', 'yes']);
    await ui.press({ key: 'orbit:accepted:o1' });
    await $.prompt.submit({
        origin: { kind: 'plugin' } as never,
        text: PING,
        wait: false,
    });
    const r = await $.tool.call({ command: 'ls', tool: 'Bash' });
    expect((r.context ?? []).join('\n')).not.toMatch(/accepted/);
});

test('a keep-hot ping due while his tick waits carries it in as a real turn (FRM-729:W10)', async ($, on) => {
    const w = world(on);
    w.store.set('hot-minutes', 2);
    await start($);
    const ui = await board($);
    await add($, ['push FRM-1', 'yes']);
    await endTurn($);
    await ui.press({ key: 'orbit:accepted:o1' });
    await w.clock.advance(2 * 60_000);
    expect(w.sent).toEqual([
        expect.stringMatching(
            /keep-hot ping carries them in[\s\S]*o1 🛎️ accepted/,
        ),
    ]);
});

test('a catch-up carries his tick once: the next ping in a row is the plain one', async ($, on) => {
    // a slow poll over 100 min of mock time
    on('env.get', (_$, e) => ({
        value: e.name === 'X_STASH_POLL_MS' ? String(10 * 60_000) : '/home',
    }));
    const w = world(on);
    await start($);
    const ui = await board($);
    await add($, ['push FRM-1', 'yes']);
    await endTurn($);
    await ui.press({ key: 'orbit:accepted:o1' });
    await w.clock.advance(50 * 60_000);
    await endTurn($);
    await w.clock.advance(50 * 60_000);
    expect(w.sent).toEqual([expect.stringMatching(/o1 🛎️ accepted/), PING]);
});

// the want line (spec § slice G, exit 5): dima away, his tick waits, the ping wakes the thread with its pick to act
// on and the tick taken; the model's own act on it is no harness's to run
test('dima away: a ticked ask waits, the ping carries its pick in and the tick reads taken', async ($, on) => {
    const w = world(on);
    w.store.set('hot-minutes', 2);
    await start($);
    const ui = await board($);
    await add($, ['the bird file', 'write pelican to bird.txt']);
    await endTurn($);
    await ui.press({ key: 'orbit:accepted:o1' });
    await w.clock.advance(2 * 60_000);
    const step = await $.tool.call({ command: 'ls', tool: 'Bash' });
    expect([w.sent, /accepted/.test((step.context ?? []).join('\n'))]).toEqual([
        [expect.stringContaining('(your pick: write pelican to bird.txt)')],
        false,
    ]);
});

test('a catch-up the engine drops gives his tick back to his next prompt', async ($, on) => {
    const w = world(on);
    w.store.set('hot-minutes', 2);
    await start($);
    const ui = await board($);
    await add($, ['push FRM-1', 'yes']);
    await endTurn($);
    await ui.press({ key: 'orbit:accepted:o1' });
    w.prompts.isDropped = true;
    await w.clock.advance(2 * 60_000);
    w.prompts.isDropped = false;
    await say($, 'next');
    expect(joined(w.contexts)).toEqual([expect.stringMatching(/o1/)]);
});

test('a ping turn a reload kept in state still takes no tick', async ($, on) => {
    world(on);
    // a fresh module after a mid-turn reload: its own flag is the default, the ping turn lives on in $.state
    let keptTurn: unknown;
    on('state.get', (_$, e, next) =>
        e.key === 'turn' && keptTurn
            ? { value: { value: keptTurn, version: 1 } }
            : next(e),
    );
    await start($);
    const ui = await board($);
    await add($, ['push FRM-1', 'yes']);
    await ui.press({ key: 'orbit:accepted:o1' });
    keptTurn = { afk: false, isBusy: true, isPinged: true, isUserTurn: false };
    const r = await $.tool.call({ command: 'ls', tool: 'Bash' });
    expect((r.context ?? []).join('\n')).not.toMatch(/accepted/);
});

test('a tick while the turn runs reaches that turn, and its resolve takes it out at turn end', async ($, on) => {
    const w = world(on);
    await start($);
    const ui = await board($);
    await add($, ['name a bird', 'pelican']);
    await say($, 'run the long job');
    await ui.press({ key: 'orbit:accepted:o1' });
    await w.clock.advance(5_000);
    const r = await $.tool.call({ command: 'sleep 20', tool: 'Bash' });
    await nextRequest($);
    await orbit($, { ids: ['o1'], op: 'resolve', words: { o1: 'as ticked' } });
    await endTurn($);
    await say($, 'next');
    await endTurn($);
    expect([(r.context ?? []).join('\n'), await asksShown(ui)]).toEqual([
        expect.stringMatching(
            /o1 🛎️ accepted: name a bird \(your pick: pelican\)/,
        ),
        [],
    ]);
});

const tools = async ($: Engine, n: number) => {
    const out: string[] = [];
    for (let i = 0; i < n; i++)
        out.push(
            (
                (await $.tool.call({ command: 'ls', tool: 'Bash' })).context ??
                []
            ).join('\n'),
        );
    return out;
};

const edits = async ($: Engine, n: number) => {
    const out: string[] = [];
    for (let i = 0; i < n; i++)
        out.push(
            (
                (
                    await $.tool.call({
                        file_path: '/tmp/a.ts',
                        new_string: 'b',
                        old_string: 'a',
                        tool: 'Edit',
                    } as never)
                ).context ?? []
            ).join('\n'),
        );
    return out;
};

test('the third tool call of a working turn with no phases set carries the nudge, once', async ($, on) => {
    world(on);
    await start($);
    await say($, 'go');
    const seen = await edits($, 4);
    expect(seen.map((c) => /no phases yet/.test(c))).toEqual([
        false,
        false,
        true,
        false,
    ]);
});

test('a working --bg turn gets no phases nudge', async ($, on) => {
    bgWorld(on);
    await start($);
    await say($, 'go');
    expect((await edits($, 4)).join('\n')).not.toContain('phases');
});

test('a working --bg turn over phases it set long ago gets no nudge', async ($, on) => {
    bgWorld(on);
    oldPlan(on);
    await start($);
    await say($, 'go');
    expect((await edits($, 4)).join('\n')).not.toContain('phases');
});

test('a q&a turn of reads gets no phases nudge', async ($, on) => {
    world(on);
    await start($);
    await say($, 'why does it wrap?');
    const seen = await tools($, 5);
    expect(seen.some((c) => /phases/.test(c))).toBe(false);
});

test('a commit through bash makes the turn a working one', async ($, on) => {
    world(on);
    await start($);
    await say($, 'go');
    await $.tool.call({ command: 'x lane commit m.txt -- a.ts', tool: 'Bash' });
    const seen = await tools($, 2);
    expect(seen.at(-1)).toMatch(/no phases yet/);
});

test('a turn that set its phases gets no nudge', async ($, on) => {
    world(on);
    await start($);
    await say($, 'go');
    await orbit($, { lines: ['now: a'], op: 'plan' });
    const seen = await tools($, 3);
    expect(seen.some((c) => /phases/.test(c))).toBe(false);
});

test('phases set in the last 2 turns hold: working turns stay quiet till the third', async ($, on) => {
    world(on);
    await start($);
    await say($, 'go');
    await orbit($, { lines: ['now: a'], op: 'plan' });
    await endTurn($);
    const nudged: boolean[] = [];
    for (let i = 0; i < 3; i++) {
        await say($, 'go on');
        nudged.push(
            (await edits($, 3)).some((c) =>
                /phases not set for 3 turns/.test(c),
            ),
        );
        await endTurn($);
    }
    expect(nudged).toEqual([false, false, true]);
});

test('a tick taken back by a second press never reaches the turn', async ($, on) => {
    world(on);
    await start($);
    const ui = await board($);
    await add($, ['push FRM-1', 'yes']);
    await say($, 'run the long job');
    await ui.press({ key: 'orbit:accepted:o1' });
    await ui.press({ key: 'orbit:accepted:o1' });
    const r = await $.tool.call({ command: 'ls', tool: 'Bash' });
    expect((r.context ?? []).join('\n')).not.toMatch(/o1 🛎️ accepted/);
});

test('a running turn takes a tick at its next tool call', async ($, on) => {
    world(on);
    await start($);
    const ui = await board($);
    await add($, ['push FRM-1', 'yes']);
    await say($, 'run the long job');
    await ui.press({ key: 'orbit:accepted:o1' });
    const r = await $.tool.call({ command: 'ls', tool: 'Bash' });
    expect((r.context ?? []).join('\n')).toMatch(/o1 🛎️ accepted/);
});

test('a reorder joins the running turn at once, the new order listed', async ($, on) => {
    world(on);
    await start($);
    const ui = await board($);
    await orbit($, { lines: ['now: a', 'next: b'], op: 'plan' });
    await say($, 'go');
    await ui.press({ key: 'plan:0:down' });
    const first =
        (await $.tool.call({ command: 'ls', tool: 'Bash' })).context ?? [];
    const again =
        (await $.tool.call({ command: 'ls', tool: 'Bash' })).context ?? [];
    expect([
        first.join('\n'),
        again.some((c) => /reordered your phases/.test(c)),
    ]).toEqual([
        expect.stringMatching(
            /reordered your phases[\s\S]*1\. next: b\n2\. now: a/,
        ),
        false,
    ]);
});

test('a press on a dead end arrow sends the turn no reorder', async ($, on) => {
    const w = world(on);
    await start($);
    const ui = await board($);
    await orbit($, { lines: ['now: a', 'next: b'], op: 'plan' });
    await say($, 'go');
    await ui.press({ key: 'plan:0:up' });
    await w.clock.advance(5_000);
    const r = await $.tool.call({ command: 'ls', tool: 'Bash' });
    expect((r.context ?? []).some((c) => /reordered your phases/.test(c))).toBe(
        false,
    );
});

test('with 🌔 phases switched off, a working turn gets no nudge', async ($, on) => {
    const w = world(on);
    await start($);
    partOff(w, 'stash.phases');
    await say($, 'go');
    expect((await edits($, 4)).some((c) => /phases/.test(c))).toBe(false);
});

test("with 🌔 phases switched off, dima's phases tick joins no running turn", async ($, on) => {
    const w = world(on);
    await start($);
    const ui = await board($);
    await orbit($, { lines: ['now: a'], op: 'plan' });
    await say($, 'go');
    await ui.press({ key: 'plan:tick' });
    await w.clock.advance(5_000);
    partOff(w, 'stash.phases');
    const r = await $.tool.call({ command: 'ls', tool: 'Bash' });
    expect((r.context ?? []).join('\n')).not.toContain('🌔 phases: dima');
});

/* one no-board reply reminder: 📱 mobile mode and 🪐 orbit switched off both inject it (dima's o162) */

// FRM-596 done test line 2 and gap 4: x moved the main seat while this thread works, its record and note at once
const NOTE = `/home/.local/state/clio/seat-notes/${SID}`;
const recordFile = (role: string, display: string) =>
    threadsFile([{ display, pid: 4242, role, sessionId: SID }]);
function seatWorld(
    on: On,
    name: string,
    role: string,
    display: string,
    isDenied = false,
) {
    on('process.run', () => ({
        value: {
            exitCode: 0,
            isStderrTruncated: false,
            isStdoutTruncated: false,
            stderr: '',
            stdout: '4242\nMon Oct 12 15:00:00 2026\n',
        },
    }));
    const renames: string[] = [];
    on('command.run', (_$, e) => {
        if (e.command === 'rename') renames.push(e.args);
        return { text: '' };
    });
    if (isDenied) on('tool.call', () => ({ deny: 'held by another session' }));
    // x writes a note whole each time: a new write is a new mtime
    const writes = { n: 0 };
    on('fs.stat', (_$, e) =>
        e.path === NOTE
            ? {
                  value: {
                      isLink: false,
                      kind: 'file' as const,
                      mtimeMs: writes.n,
                      size: 1,
                  },
              }
            : { deny: 'no such file' },
    );
    const w = world(on, {
        [THREADS_FILE]: recordFile(role, display),
        '/home/.claude/sessions/4242.json': JSON.stringify({
            name,
            pid: 4242,
            sessionId: SID,
        }),
    });
    const writeNote = (line: string) => {
        writes.n++;
        w.files[NOTE] = `${line}\n`;
    };
    return { ...w, renames, writeNote };
}
const seatLines = (r: { context?: readonly string[] }) =>
    (r.context ?? []).filter((l) => l.startsWith('🪑'));
const WING_LINE =
    '🪑 the main seat moved while you worked: you are a wing now. read your role from that line before your next step';

test('a seat note written mid-turn reaches the next tool step once, and a later note again', async ($, on) => {
    const w = seatWorld(on, '🦉 clio', 'wing', '🦉🪽 clio: wing 1');
    await start($);
    await say($, 'go');
    w.writeNote('you are a wing now');
    const first = await $.tool.call({ command: 'ls', tool: 'Bash' });
    const second = await $.tool.call({ command: 'ls', tool: 'Bash' });
    delete w.files[NOTE];
    await $.tool.call({ command: 'ls', tool: 'Bash' });
    w.writeNote('you are a wing now');
    const again = await $.tool.call({ command: 'ls', tool: 'Bash' });
    expect([
        seatLines(first),
        seatLines(second),
        seatLines(again).length,
    ]).toEqual([[WING_LINE], [], 1]);
});

test('a refused first try carries the seat line in its reason', async ($, on) => {
    const w = seatWorld(on, '🦉 clio', 'wing', '🦉🪽 clio: wing 1', true);
    await start($);
    await say($, 'go');
    w.writeNote('you are a wing now');
    const r = await $.tool.call({
        file_path: '/tmp/a.ts',
        new_string: 'b',
        old_string: 'a',
        tool: 'Edit',
    } as never);
    expect(r.deny?.split('\n')).toEqual(['held by another session', WING_LINE]);
});

test("a seat's thread whose record moved renames itself at its turn's end, once", async ($, on) => {
    const w = seatWorld(on, '🦉🪽 clio: wing 1', 'wing', '🦉🪽 clio: wing 1');
    await start($);
    await say($, 'go');
    await endTurn($);
    w.files[THREADS_FILE] = recordFile('coordinator', '🦉 clio');
    await say($, 'more');
    await endTurn($);
    await say($, 'again');
    await endTurn($);
    expect(w.renames).toEqual(['🦉 clio']);
});

test('a hand rename of a seat thread stays: its record never moved', async ($, on) => {
    const w = seatWorld(on, '🦉 clio · taxes', 'coordinator', '🦉 clio');
    await start($);
    await say($, 'go');
    await endTurn($);
    await say($, 'more');
    await endTurn($);
    expect(w.renames).toEqual([]);
});

test('a member whose record moved is never renamed by the seat rule', async ($, on) => {
    const w = seatWorld(on, 'old name', 'codie', 'old name');
    await start($);
    await say($, 'go');
    await endTurn($);
    w.files[THREADS_FILE] = recordFile('codie', '⚡ 🔧 mods | FRM-1');
    await say($, 'more');
    await endTurn($);
    expect(w.renames).toEqual([]);
});

test('🎛️ seat switched off: a moved record renames nothing', async ($, on) => {
    const w = seatWorld(on, '🦉🪽 clio: wing 1', 'wing', '🦉🪽 clio: wing 1');
    w.store.set('shown', { 'stash.seat': false });
    await start($);
    await say($, 'go');
    await endTurn($);
    w.files[THREADS_FILE] = recordFile('coordinator', '🦉 clio');
    await say($, 'more');
    await endTurn($);
    expect(w.renames).toEqual([]);
});

test('a switch back while the prompt hook took the last note is told again, though its line reads the same', async ($, on) => {
    const w = seatWorld(on, '🦉 clio', 'wing', '🦉🪽 clio: wing 1');
    await start($);
    await say($, 'go');
    w.writeNote('you are a wing now');
    await $.tool.call({ command: 'ls', tool: 'Bash' });
    await endTurn($);
    delete w.files[NOTE];
    await say($, 'more');
    w.writeNote('you are a wing now');
    const r = await $.tool.call({ command: 'ls', tool: 'Bash' });
    expect(seatLines(r)).toEqual([WING_LINE]);
});

test("a subagent's step leaves the seat line for the thread's own next step", async ($, on) => {
    const w = seatWorld(on, '🦉 clio', 'wing', '🦉🪽 clio: wing 1');
    await start($);
    await say($, 'go');
    w.writeNote('you are a wing now');
    // its orbit call: the one path a subagent's answer would carry the line on
    const sub = await $.tool.call({
        agentId: 'a1',
        lines: ['now: a'],
        op: 'plan',
        tool: 'mcp__x-mod-stash__orbit',
    } as never);
    const own = await $.tool.call({ command: 'ls', tool: 'Bash' });
    expect([seatLines(sub), seatLines(own)]).toEqual([[], [WING_LINE]]);
});

test("a switch in a seat thread's first turn renames it at that turn's end", async ($, on) => {
    const w = seatWorld(on, '🦉 clio', 'coordinator', '🦉 clio');
    await start($);
    await say($, 'go');
    w.files[THREADS_FILE] = recordFile('wing', '🦉🪽 clio: wing 1');
    await endTurn($);
    expect(w.renames).toEqual(['🦉🪽 clio: wing 1']);
});

// a quit, a /clear and a /resume away each leave the seat keys, so the conversation resumed after a switch renames
const leaves: [string, ($: Engine) => Promise<unknown>][] = [
    [
        'a quit',
        ($) =>
            $.session.end({
                reason: 'prompt_input_exit',
                sessionId: SID,
            } as never),
    ],
    [
        'a /clear',
        ($) => $.session.end({ reason: 'clear', sessionId: SID } as never),
    ],
    [
        'a /resume away',
        ($) => $.command.run({ args: '', command: 'resume' } as never),
    ],
];
for (const [leave, end] of leaves)
    test(`a seat thread left by ${leave} through a switch renames at its resumed first turn, its told note not told again`, async ($, on) => {
        const w = seatWorld(on, '🦉 clio', 'coordinator', '🦉 clio');
        on('session.end', (_$, e) => ({ sessionId: e.sessionId }));
        await start($);
        await say($, 'go');
        w.writeNote('you are main now');
        await $.tool.call({ command: 'ls', tool: 'Bash' });
        await endTurn($);
        await end($);
        w.files[THREADS_FILE] = recordFile('wing', '🦉🪽 clio: wing 1');
        await start($);
        await say($, 'back');
        const r = await $.tool.call({ command: 'ls', tool: 'Bash' });
        await endTurn($);
        expect([w.renames, seatLines(r)]).toEqual([['🦉🪽 clio: wing 1'], []]);
    });

test('a moved record the live name already reads renames nothing', async ($, on) => {
    const w = seatWorld(on, '🦉 clio', 'wing', '🦉🪽 clio: wing 1');
    await start($);
    await say($, 'go');
    w.files[THREADS_FILE] = recordFile('coordinator', '🦉 clio');
    await endTurn($);
    expect(w.renames).toEqual([]);
});
