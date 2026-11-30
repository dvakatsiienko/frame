import type { On } from 'claude-code';

import { TRANSCRIPT_PATH } from '../hooks/reaction-record.ts';
import { PARTS } from '../hooks/settings-store.ts';
import { HIS_TRANSCRIPT } from './fixtures/his-transcript.ts';
import { movedFile } from './moved-file.ts';
import { type Engine, expect, mock, test } from './shared-boot.ts';
import { THREADS_FILE, recordOf, threadsFile } from './threads.ts';

// a 🎛️ switch is the whole feature (mods/AGENTS.md § the rules): every registered part either runs its scenario here —
// switched on it reaches the model or spends a turn, switched off nothing does and its op is refused — or names why it
// never reaches a model; a part with neither turns this file red

const SID = 's1s1s1s1-switch';
const PID = 4545;
const TOOL = 'mcp__x-mod-stash__orbit';
const NOW = new Date(2026, 9, 12, 15, 0).getTime();
const MIN = 60_000;
const CAPPED = "You've hit your session limit · resets 11:40pm (Europe/Kiev)";

// clio's session with the band and the board drawn: `lines` holds every model-only line a prompt or a tool result
// carried, and every turn the mod started itself
function world(on: On, name = '🦉 clio') {
    const lines: string[] = [];
    const clock = mock.clock(on, { now: NOW });
    const store = new Map<string, unknown>();
    const files: Record<string, string> = {
        [`/home/.claude/sessions/${PID}.json`]: JSON.stringify({
            name,
            pid: PID,
        }),
        [THREADS_FILE]: threadsFile([
            { pid: PID, sessionId: SID, ...recordOf(name) },
        ]),
    };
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
    on('session.id', () => ({ value: SID }));
    on('env.get', () => ({ value: '/home' }));
    on('process.run', (_$, e) => {
        movedFile(files, e.argv);
        // the transcript a reaction reads his messages from
        const transcript = `/home/.claude/projects/-tmp/${SID}.jsonl`;
        return {
            value: {
                exitCode: 0,
                isStderrTruncated: false,
                isStdoutTruncated: false,
                stderr: '',
                stdout:
                    e.argv[2] === TRANSCRIPT_PATH
                        ? transcript in files
                            ? transcript
                            : ''
                        : `${PID}\nMon Oct 12 15:00:00 2026\n`,
            },
        };
    });
    on('fs.exists', (_$, e) => ({ value: e.path in files }));
    on('fs.read', (_$, e) =>
        e.path in files
            ? { value: files[e.path] ?? '' }
            : { deny: 'no such file' },
    );
    on('fs.write', (_$, e) => {
        files[e.path] = e.text;
        return { value: undefined };
    });
    on('fs.list', () => ({ value: [] }));
    on('ui.log', () => ({ value: undefined }));
    on('ui.render', ($, e) => $.ui.resolve(e).Box({}));
    on('session.start', (_$, e) => ({ cwd: e.cwd }));
    on('session.repo', () => ({
        value: { internal: false, name: null, remote: null, root: '/tmp' },
    }));
    on('session.measure', (_$, e) => ({ changed: e.changed }));
    on('tool.register', (_$, e) => ({
        value: { tool: `mcp__x-mod-stash__${e.name}` },
    }));
    on('prompt.submit', (_$, e) => {
        lines.push(...(e.context ?? []));
        if (e.origin?.kind === 'plugin') lines.push(`turn: ${e.text}`);
        return { text: e.text };
    });
    on('session.append', (_$, e, next) => next(e));
    on('turn.complete', () => ({ text: '' }));
    on('classic.Stop', () => ({}));
    on('tool.call', () => ({ result: {}, text: 'done' }));
    on('skill.prompt', (_$, e) => ({ text: e.text }));
    return { clock, files, lines, store };
}

type World = ReturnType<typeof world>;

const say = ($: Engine, text: string) =>
    $.prompt.submit({ origin: { kind: 'composer' }, text, wait: false });

const endTurn = (
    $: Engine,
    answer = '',
    reason: 'answer' | 'error' = 'answer',
) =>
    $.turn.complete({
        answer,
        durationMs: 1,
        isAborted: false,
        reason,
        turnId: 't',
    });

const orbit = ($: Engine, input: Record<string, unknown>) =>
    $.tool.call({ tool: TOOL, ...input } as never) as Promise<{
        deny?: string;
    }>;

// a working tool call whose model-only lines join the world's
async function edit($: Engine, w: World) {
    const r = await $.tool.call({
        file_path: '/tmp/a.ts',
        new_string: 'b',
        old_string: 'a',
        tool: 'Edit',
    } as never);
    w.lines.push(...(r.context ?? []));
}

async function mount($: Engine) {
    const band = await $.ui.mount({
        component: 'AbovePrompt',
        plugin: 'x-mod-stash',
        props: {
            bodyColumns: 100,
            hasSurvey: false,
            isCollapsed: false,
            isWorking: false,
            maxRows: 12,
            scroll: { bodyRows: 40, offset: 0 },
            view: {},
        },
        surface: 'desktop',
    });
    const board = await $.ui.mount({
        component: 'Pane',
        plugin: 'x-mod-stash',
        props: {
            bodyColumns: 100,
            isFocused: true,
            placement: 'dock',
            scroll: { bodyRows: 40, offset: 0 },
            title: 'fleet board',
            view: {},
        },
        requestId: 'x-cc-deck',
        surface: 'desktop',
    });
    return { band, board };
}

type Ui = Awaited<ReturnType<typeof mount>>;

// arm: what the part needs while on; fire: what would reach the model; trace: a line it leaves; op: its tool op
type Scenario = {
    arm: ($: Engine, w: World, ui: Ui) => Promise<unknown>;
    fire: ($: Engine, w: World) => Promise<unknown>;
    trace: RegExp;
    op?: Record<string, unknown>;
    name?: string;
};

const SCENARIOS: Record<string, Scenario> = {
    'stash.afk': {
        arm: (_$, _w, ui) => ui.band.press({ key: 'afk' }),
        // the away note at the prompt, then dima back mid-turn: the back note at the next tool call
        fire: async ($, w) => {
            await say($, 'go');
            w.store.set('afk', { at: NOW, on: false });
            await w.clock.advance(4_000);
            await edit($, w);
        },
        trace: /afk/,
    },
    'stash.assumed': {
        arm: async ($, _w, ui) => {
            await orbit($, { op: 'assume', texts: ['kept the old port'] });
            await ui.board.press({ key: 'orbit:wrong:a1' });
        },
        fire: ($) => say($, 'go'),
        op: { op: 'assume', texts: ['one more'] },
        trace: /wrong assumption/,
    },
    'stash.boot': {
        arm: ($) => $.skill.prompt({ skill: 'clio:boot', text: '# boot' }),
        // start_session returns inside the open boot: its result carries the line
        fire: async ($, w) => {
            const r = await $.tool.call({
                tool: 'mcp__ccd_session__start_session',
            } as never);
            w.lines.push(...(r.context ?? []));
        },
        trace: /the boot continues/,
    },
    'stash.cost': {
        // the world is clio's session, and dima asks her about cost
        arm: async () => undefined,
        fire: ($) => say($, 'what does a cache read cost on opus?'),
        trace: /a cost question/,
    },
    'stash.glide': {
        arm: async ($) => {
            await orbit($, {
                act: 'create',
                items: [{ text: 'a' }, { text: 'b' }],
                op: 'glide',
                title: 't',
            });
            for (let i = 0; i < 8; i++) await endTurn($);
        },
        fire: ($) => say($, 'go'),
        op: { act: 'create', items: [{ text: 'a' }], op: 'glide', title: 'u' },
        trace: /lane l1/,
    },
    'stash.hot': {
        // the ping is armed at the turn's end and held until an advance crosses it; a hold past 10 s of real time is let
        // go (the mock clock's hook budget), so at its 50 min default the ~750 polls on the way spent the budget at load ≥ 18
        // (6 of 12 reds on 19 Nov). the knob's 1 min floor times the hot path alone, and a slowed path still reds
        arm: async ($, w) => {
            w.store.set('hot-minutes', 1);
            await endTurn($);
        },
        fire: async (_$, w) => {
            for (
                let i = 0;
                i < 2 && !w.lines.some((l) => /^turn: .*keep-hot/.test(l));
                i++
            )
                await w.clock.advance(MIN);
        },
        trace: /^turn: .*keep-hot/,
    },
    'stash.joins': {
        // herdr's chatter wrote a message to join this thread's next turn
        arm: async (_$, w) => {
            w.files[`/home/.claude/shelf/herdr-joins/${SID}.jsonl`] =
                `${JSON.stringify({ id: 'j1', text: 'hi from herdr' })}\n`;
        },
        fire: ($) => say($, 'go'),
        trace: /dima wrote/,
    },
    'stash.orbit': {
        arm: async ($, _w, ui) => {
            await orbit($, {
                asks: [
                    {
                        area: 'mods',
                        hiddenNote: 'n',
                        pick: 'yes',
                        text: 'push it',
                        why: 'a test ask',
                    },
                    {
                        area: 'mods',
                        hiddenNote: 'n',
                        pick: 'no',
                        text: 'cut it',
                        why: 'a test ask',
                    },
                ],
                op: 'add',
            });
            await ui.board.press({ key: 'orbit:accepted:o1' });
        },
        // a tick at the prompt, and one pressed on herdr's board mid-turn at the next tool call
        fire: async ($, w) => {
            await say($, 'go');
            w.files[`/home/.claude/shelf/orbit-ticks/${SID}.jsonl`] =
                `${JSON.stringify({ at: NOW - 5_000, id: 'o2', verdict: 'tick' })}\n`;
            await edit($, w);
        },
        op: {
            asks: [
                {
                    area: 'mods',
                    hiddenNote: 'n',
                    pick: 'yes',
                    text: 'one more',
                    why: 'a test ask',
                },
            ],
            op: 'add',
        },
        trace: /orbit holds|dima marked/,
    },
    'stash.pace-watch': {
        arm: async (_$, w) => {
            w.files[`/home/.claude/shelf/cc-usage-window.json`] =
                JSON.stringify({
                    rate_limits: {
                        five_hour: {
                            resets_at: Math.round((NOW + 180 * MIN) / 1000),
                            used_percentage: 60,
                        },
                    },
                    written_at: Math.round(NOW / 1000),
                });
            w.store.set(`pace:${SID}`, { since: NOW });
        },
        fire: (_$, w) => w.clock.advance(5_000),
        trace: /^turn: 🔋 park/,
    },
    'stash.phases': {
        arm: ($) => orbit($, { lines: ['now: a'], op: 'plan' }),
        fire: async ($, w) => {
            await say($, 'go');
            for (let i = 0; i < 3; i++) await edit($, w);
        },
        op: { lines: ['now: b'], op: 'plan' },
        trace: /phases|plan/,
    },
    'stash.reactions': {
        // a message of his in the thread's transcript, and its 👀 through `react`
        arm: async (_$, w) => {
            w.files[`/home/.claude/projects/-tmp/${SID}.jsonl`] =
                HIS_TRANSCRIPT;
        },
        fire: async ($, w) => {
            const r = (await $.tool.call({
                emoji: '👀',
                tool: 'mcp__x-mod-stash__react',
            } as never)) as { result?: string };
            if (r.result) w.lines.push(r.result);
        },
        trace: /^on «/,
    },
    'stash.rounds': {
        arm: async (_$, w) => {
            // x's thread record names the lane a round counts under
            w.files[THREADS_FILE] = JSON.stringify({
                at: 0,
                threads: [
                    {
                        lane: 'mods-lane-4',
                        role: 'codie',
                        sessionId: SID,
                        ticket: 'FRM-500',
                    },
                ],
                v: 1,
            });
            // two rounds already in the one shelf file
            w.files['/home/.claude/shelf/lane-rounds.json'] = JSON.stringify({
                rounds: {
                    'mods-lane-4 | FRM-500': {
                        count: 2,
                        shas: ['aaaaaaa', 'bbbbbbb'],
                    },
                },
                v: 1,
            });
        },
        fire: async ($, w) => {
            const r = await $.tool.call({
                message: 'round 3 on ccccccc · P0/P1: 1',
                to: '⚡ 🔎 sixth sense: x',
                tool: 'SendMessage',
            } as never);
            w.lines.push(...((r as { context?: string[] }).context ?? []));
        },
        name: '⚡ 🔧 codie: x',
        trace: /round \d with a P0 or P1 in this chunk/,
    },
    'stash.seat': {
        // x moved the main seat while this thread works: its note waits for the thread
        arm: async (_$, w) => {
            w.files[`/home/.local/state/clio/seat-notes/${SID}`] =
                'you are a wing now\n';
        },
        fire: async ($, w) => {
            await say($, 'go');
            await edit($, w);
        },
        trace: /^🪑 the main seat moved/u,
    },
    'stash.second-wind': {
        // a board asked this session: the note rides its next prompt, and the op takes the handoff it wrote
        arm: async (_$, w) => {
            w.store.set(`wind:${SID}`, { at: NOW, state: 'asked' });
        },
        fire: ($) => say($, 'go'),
        op: { op: 'second-wind', pending: 'none', slug: 'mods-l14-2' },
        trace: /second wind/,
    },
    'stash.second-wind-auto': {
        // a fill past 55 % at the next prompt
        arm: async (_$, w) => {
            w.store.set(`context:${SID}`, 56);
        },
        fire: ($) => say($, 'go'),
        name: '⚡ 🔧 codie: x',
        trace: /^🐦‍🔥 context at \d+ %/,
    },
    // the wake waits out the 5h reset, held as 🔥's ping is: a reset 30 min out sat through every band poll on the way,
    // past the 10 s hook budget at load 14 (20 Nov). a reset 1 min out times the wake's path alone, and a slowed path still reds
    'stash.waker': {
        arm: async ($, w, ui) => {
            w.store.set(`pace:${SID}`, { off: true });
            await ui.band.press({ key: 'waker' });
            await $.session.measure({
                changed: ['rateLimits'],
                context: { window: 200_000 },
                rateLimits: [
                    {
                        kind: 'five_hour',
                        percentUsed: 100,
                        resetsAt: new Date(NOW + MIN).toISOString(),
                    },
                ],
            });
            await endTurn($, CAPPED, 'error');
        },
        fire: async (_$, w) => {
            for (
                let i = 0;
                i < 2 && !w.lines.some((l) => /^turn: .*waker/.test(l));
                i++
            )
                await w.clock.advance(MIN);
        },
        trace: /^turn: .*waker/,
    },
};

// the parts that never reach a model: each says why, so a new part has to choose
const NO_MODEL: Record<string, string> = {
    'stash.5h': 'a band bar, drawn only',
    'stash.board': 'the band button that opens the board',
    'stash.boldwords':
        'its rewrite of the stored reply already reads its switch',
    'stash.bullets': 'its rewrite of the stored reply already reads its switch',
    'stash.circled': 'a redraw of the reply on screen, drawn only',
    'stash.ctx': 'a band bar, drawn only',
    'stash.events':
        'a file per turn on the shelf, read by x fleet stats, never by a model',
    'stash.pace': 'a band number, drawn only',
    'stash.reset': 'a band timer, drawn only',
    'stash.rowmeta': 'board row text, drawn only',
    'stash.speak': 'board buttons, drawn only',
    'stash.tickets': 'a redraw of the reply on screen, drawn only',
    'stash.wait': 'the band line the last reply wrote, drawn only',
    'stash.waitaside': 'a redraw of the reply on screen, drawn only',
};

test('every 🎛️ part has a switch scenario or says why it never reaches a model', () => {
    expect(
        PARTS.map((p) => p.key).filter(
            (key) => !(key in SCENARIOS) && !(key in NO_MODEL),
        ),
    ).toEqual([]);
});

async function run($: Engine, on: On, key: string, isOn: boolean) {
    const s = SCENARIOS[key];
    if (!s) throw new Error(`no scenario for ${key}`);
    const w = world(on, s.name);
    await $.session.start({
        cwd: '/tmp',
        isInteractive: true,
        surface: 'desktop',
    });
    const ui = await mount($);
    await s.arm($, w, ui);
    w.lines.length = 0;
    w.store.set('shown', { [key]: isOn });
    await s.fire($, w);
    const refused = s.op ? (await orbit($, s.op)).deny : undefined;
    return { refused, traces: w.lines.filter((l) => s.trace.test(l)) };
}

for (const key of Object.keys(SCENARIOS)) {
    test(
        `${key} on: it reaches the model and its op works`,
        { timeoutMs: 60_000 },
        async ($, on) => {
            const r = await run($, on, key, true);
            expect([r.traces.length > 0, r.refused]).toEqual([true, undefined]);
        },
    );
    test(
        `${key} off: nothing reaches the model, no turn, its op refused in one line`,
        { timeoutMs: 60_000 },
        async ($, on) => {
            const r = await run($, on, key, false);
            expect([
                r.traces,
                SCENARIOS[key]?.op ? r.refused?.includes('🎛️ settings') : true,
                r.refused?.includes('\n') ?? false,
            ]).toEqual([[], true, false]);
        },
    );
}

test('🪐 orbit off tells the model its asks go into the reply as a ➡️ line', async ($, on) => {
    const w = world(on);
    await $.session.start({
        cwd: '/tmp',
        isInteractive: true,
        surface: 'desktop',
    });
    await orbit($, { lines: ['now: a'], op: 'plan' });
    w.store.set('shown', { 'stash.orbit': false });
    await say($, 'go');
    const r = await orbit($, SCENARIOS['stash.orbit']?.op ?? {});
    expect([w.lines.some((l) => l.includes('➡️ line')), r.deny]).toEqual([
        true,
        expect.stringContaining('into the reply as one ➡️ line'),
    ]);
});
