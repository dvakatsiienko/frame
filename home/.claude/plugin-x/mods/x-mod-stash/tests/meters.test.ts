// size: every usage-file row shares the meters world and its respond, weekly and usage helpers; a split copies them
import type { On, SessionContextBreakdown } from 'claude-code';

import { halfWrites } from './half-write.ts';
import { movedFile } from './moved-file.ts';
import { type Engine, expect, mock, test } from './shared-boot.ts';

const NOW = 10_000_000;
const HOUR = 60 * 60 * 1000;
const SID = 'm1m1m1m1-here';
const LOCAL = '/proj/.claude/settings.local.json';
const SHARED = '/proj/.claude/settings.json';
const USAGE = '/home/.claude/shelf/cc-usage-window.json';

// a session in /proj whose engine compacts at 70 % of a 1M window, the files in memory; `override` is the project's
// CLAUDE_AUTOCOMPACT_PCT_OVERRIDE as the merged settings carry it
function meters(on: On, files: Record<string, string> = {}, override?: string) {
    const store: Record<string, unknown> = {};
    const clock = mock.clock(on, { now: NOW });
    on('store.get', (_$, e) => ({ value: store[e.key] }));
    on('store.set', (_$, e) => {
        store[e.key] = e.value;
        return { value: undefined };
    });
    on('store.delete', (_$, e) => {
        delete store[e.key];
        return { value: undefined };
    });
    on('store.keys', () => ({ value: Object.keys(store) }));
    on('session.id', () => ({ value: SID }));
    on('env.get', (_$, e) => ({
        value: e.name === 'HOME' ? '/home' : undefined,
    }));
    on('settings.read', () => ({
        value: override
            ? { env: { CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: override } }
            : {},
    }));
    on('session.start', (_$, e) => ({ cwd: e.cwd }));
    on('session.repo', () => ({
        value: { internal: false, name: null, remote: null, root: '/proj' },
    }));
    // the engine measures again inside a compact, with the fill from before it (probed live on 2.1.322, FRM-505)
    // what the window holds now, as a breakdown counts it
    const during: { compact?: () => Promise<unknown>; tokens: number } = {
        tokens: 90_000,
    };
    on('session.measure', (_$, e) => ({ changed: e.changed }));
    on('session.compact', async (_$, e) => {
        await during.compact?.();
        return { messages: e.messages };
    });
    on('session.usage', () => ({
        value: {
            context: {
                breakdown: {
                    autoCompactThreshold: 700_000,
                    totalTokens: during.tokens,
                } as SessionContextBreakdown,
                window: 1_000_000,
            },
            rateLimits: [],
            startedAt: 0,
        },
    }));
    on('ui.render', ($, e) => $.ui.resolve(e).Box({}));
    on('fs.exists', (_$, e) => ({ value: e.path in files }));
    on('fs.read', (_$, e) => {
        const text = files[e.path];
        return text === undefined ? { deny: 'no such file' } : { value: text };
    });
    on('fs.write', (_$, e) => {
        files[e.path] = e.text;
        return { value: undefined };
    });
    // the usage endpoint's answer to the weekly read, as cc's get_usage prints it; none, a child that failed
    const endpoint: { answer?: string; asks: number } = { asks: 0 };
    // the usage file lands whole: written aside, then moved over its name
    on('process.run', (_$, e, next) => {
        if (e.argv[0] === 'claude') {
            endpoint.asks++;
            return {
                value: {
                    exitCode: endpoint.answer === undefined ? 1 : 0,
                    isStderrTruncated: false,
                    isStdoutTruncated: false,
                    stderr: '',
                    stdout: endpoint.answer ?? '',
                },
            };
        }
        if (e.argv[0] !== 'mv') return next(e);
        movedFile(files, e.argv);
        return {
            value: {
                exitCode: 0,
                isStderrTruncated: false,
                isStdoutTruncated: false,
                stderr: '',
                stdout: '',
            },
        };
    });
    return { clock, during, endpoint, files, store };
}

const measure = (
    $: Engine,
    used: number,
    context: number,
    resetsInMs = 3 * HOUR,
) =>
    $.session.measure({
        changed: ['context', 'rateLimits'],
        context: {
            percent: context,
            tokens: context * 10_000,
            window: 1_000_000,
        },
        rateLimits: [
            {
                kind: 'five_hour',
                percentUsed: used,
                resetsAt: new Date(NOW + resetsInMs).toISOString(),
            },
        ],
    });

async function band($: Engine, maxRows = 12) {
    await $.session.start({
        cwd: '/proj',
        isInteractive: true,
        surface: 'desktop',
    });
    return $.ui.mount({
        component: 'AbovePrompt',
        plugin: 'x-mod-stash',
        props: {
            bodyColumns: 100,
            hasSurvey: false,
            isCollapsed: false,
            isWorking: false,
            maxRows,
            scroll: { bodyRows: 40, offset: 0 },
            view: {},
        },
        surface: 'desktop',
    });
}

// the 🎛️ pane, where the auto-compact point lives (FRM-391, dima's pick a)
const settingsPane = ($: Engine) =>
    $.ui.mount({
        component: 'Pane',
        plugin: 'x-mod-stash',
        props: {
            bodyColumns: 80,
            isFocused: false,
            placement: 'dock',
            scroll: { bodyRows: 40, offset: 0 },
            title: '🎛️ settings',
            view: {},
        },
        requestId: 'stash-settings',
        surface: 'desktop',
    });

// the Text whose words start a row's part, with its colour
async function part($: Engine, start: RegExp) {
    const ui = await band($);
    const t = (await ui.findAll({ type: 'Text' })).find((n) =>
        start.test(n.text ?? ''),
    );
    return t ? { color: t.props.color, text: t.text } : 'no text';
}

test('the 5h bar ends in its used %, and the head reads the gap and the time left', async ($, on) => {
    meters(on);
    await measure($, 39, 35);
    const ui = await band($);
    const boxes = await ui.findAll({ type: 'Box' });
    const text = (key: string) => boxes.find((n) => n.key === key)?.text;
    expect([text('meter:5h'), text('meter:info')]).toEqual([
        expect.stringMatching(/39%$/),
        expect.stringMatching(/^🔋 \+1%.*⏳ 3h 0m/u),
    ]);
});

test('under a minute to the reset, ⏳ rounds up to 1m', async ($, on) => {
    meters(on);
    await measure($, 39, 35, 40_000);
    expect(await part($, /^⏳/u)).toMatchObject({ text: '⏳ 1m' });
});

test('once the reset has passed, ⏳ leaves the row until the next measure', async ($, on) => {
    meters(on);
    await measure($, 39, 35, -1000);
    expect(await part($, /^⏳/u)).toBe('no text');
});

test('a full desktop bar lights every cell through the ramp', async ($, on) => {
    meters(on);
    await measure($, 100, 0);
    const ui = await band($);
    const five = String((await ui.findAll({ type: 'Svg' }))[0]?.props.source);
    expect([five.includes('url(#ramp)'), five.includes('class="off"')]).toEqual(
        [true, false],
    );
});

test("the ctx bar's ramp reaches red at the compaction point", async ($, on) => {
    meters(on);
    await measure($, 39, 35);
    const ui = await band($);
    const ctx = String((await ui.findAll({ type: 'Svg' }))[1]?.props.source);
    const width = Number(ctx.match(/viewBox="0 0 ([\d.]+) /)?.[1]);
    const red = Number(ctx.match(/x2="([\d.]+)"/)?.[1]);
    expect(Math.round((red / width) * 100)).toBe(70);
});

// dima's wisp (10-28): the mark drawn as a 2px bar across both rows read as a stray bar; it is a hollow cell in the grid
for (const [bar, at] of [
    ['5h pace', 0],
    ['ctx compaction', 1],
] as const)
    test(`the ${bar} mark is a hollow cell in each row, never a thin bar`, async ($, on) => {
        meters(on);
        await measure($, 10, 35);
        const ui = await band($);
        const svg = String(
            (await ui.findAll({ type: 'Svg' }))[at]?.props.source,
        );
        const marks = [...svg.matchAll(/<rect class="mark"[^>]*>/g)].map(
            (m) => m[0],
        );
        expect([
            marks.length,
            marks.every(
                (r) => r.includes('width="4"') && r.includes('height="4"'),
            ),
        ]).toEqual([2, true]);
    });

test('an idle band takes the 5h reading another session wrote', async ($, on) => {
    const { clock, files } = meters(on);
    await measure($, 39, 35);
    const ui = await band($);
    files['/home/.claude/shelf/cc-usage-window.json'] = JSON.stringify({
        rate_limits: {
            five_hour: {
                resets_at: (NOW + 3 * HOUR) / 1000,
                used_percentage: 52,
            },
        },
    });
    await clock.advance(4000);
    const five = (await ui.findAll({ type: 'Box' })).find(
        (n) => n.key === 'meter:5h',
    );
    expect(five?.text).toMatch(/52%$/);
});

// FRM-555 fix 2 (dima o58, o59): 5 min after the last event the bookkeeping jobs tick every 30 s, and any prompt brings
// 4 s back at once (a prompt by its turn, a message or a tick by its event); the meter is one of them
const reading = (files: Record<string, string>, used: number) => {
    files[USAGE] = JSON.stringify({
        rate_limits: {
            five_hour: {
                resets_at: (NOW + 3 * HOUR) / 1000,
                used_percentage: used,
            },
        },
    });
};
const fiveHour = async (ui: Awaited<ReturnType<typeof band>>) =>
    (await ui.findAll({ type: 'Box' })).find((n) => n.key === 'meter:5h')?.text;

test('an idle band 5 min past its last event takes a new 5h reading at the 30 s poll, not the 4 s one', async ($, on) => {
    const { clock, files } = meters(on);
    await measure($, 39, 35);
    const ui = await band($);
    await clock.advance(5 * 60_000 + 30_000);
    reading(files, 52);
    await clock.advance(8000);
    const early = await fiveHour(ui);
    await clock.advance(30_000);
    expect([early, await fiveHour(ui)]).toEqual([
        expect.stringMatching(/39%$/),
        expect.stringMatching(/52%$/),
    ]);
});

test('a message into an idle session brings the 4 s poll back at once', async ($, on) => {
    const { clock, files } = meters(on);
    on('session.receive', (_$, e) => ({ text: e.text }));
    await measure($, 39, 35);
    const ui = await band($);
    await clock.advance(5 * 60_000 + 30_000);
    // settle on an idle 30 s tick, so the next one is far past the 4 s the prompt must bring
    reading(files, 45);
    for (let i = 0; i < 10 && !/45%$/.test((await fiveHour(ui)) ?? ''); i++)
        await clock.advance(4000);
    await $.session.receive({
        origin: { kind: 'task-notification' },
        text: 'a job ended',
    });
    reading(files, 52);
    await clock.advance(4000);
    expect(await fiveHour(ui)).toMatch(/52%$/);
});

test('a turn running past 5 min keeps the 4 s poll', async ($, on) => {
    const { clock, files } = meters(on);
    on('prompt.submit', (_$, e) => ({ text: e.text }));
    await measure($, 39, 35);
    const ui = await band($);
    await $.prompt.submit({
        origin: { kind: 'composer' },
        text: 'go',
        wait: false,
    });
    await clock.advance(6 * 60_000);
    reading(files, 52);
    await clock.advance(4000);
    expect(await fiveHour(ui)).toMatch(/52%$/);
});

test("the ctx row shows the fill and the engine's compaction point", async ($, on) => {
    meters(on);
    await measure($, 39, 35);
    await band($);
    const ui = await settingsPane($);
    const input = await ui.find({ key: 'compact-at', type: 'Input' });
    expect([
        (await part($, /^35%$/)) !== 'no text',
        input?.props.value,
    ]).toEqual([true, '70']);
});

// a compact whose own measure repeats the fill it started from
function compact(
    $: Engine,
    during: ReturnType<typeof meters>['during'],
    fill: number,
) {
    during.compact = () => measure($, 39, fill);
    during.tokens = fill * 10_000;
    const compacted = $.session.compact({
        messages: [{ role: 'user', text: 'hi', toolUses: [] }],
        trigger: 'manual',
    } as never);
    // the engine swaps in the compacted messages only once every hook settled
    return compacted.then((r) => {
        during.tokens = 90_000;
        return r;
    });
}

test('a compact never draws the old fill its own measure carries', async ($, on) => {
    const { during, store } = meters(on);
    await measure($, 39, 63);
    await compact($, during, 63);
    expect([await part($, /^63%$/), store[`context:${SID}`]]).toEqual([
        'no text',
        undefined,
    ]);
});

test('a second after a compact, the band and the board draw its new fill', async ($, on) => {
    const { clock, during, store } = meters(on);
    await measure($, 39, 63);
    await compact($, during, 63);
    await clock.advance(1000);
    expect([
        (await part($, /^9%$/)) !== 'no text',
        store[`context:${SID}`],
    ]).toEqual([true, 9]);
});

test("after a compact, the next turn's measure draws as before", async ($, on) => {
    const { during } = meters(on);
    await measure($, 39, 63);
    await compact($, during, 63);
    await measure($, 39, 12);
    expect((await part($, /^12%$/)) !== 'no text').toBe(true);
});

test("a repo top's compaction point lands in its shared settings.json, other keys kept", async ($, on) => {
    const { files } = meters(on, {
        [SHARED]: '{"permissions":{"allow":["Bash"]}}',
    });
    await measure($, 39, 35);
    await band($);
    const ui = await settingsPane($);
    await ui.input({ key: 'compact-at', text: '80' });
    expect([JSON.parse(files[SHARED] ?? '{}'), LOCAL in files]).toEqual([
        {
            env: { CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: '80' },
            permissions: { allow: ['Bash'] },
        },
        false,
    ]);
});

test("a compaction point write that stops halfway leaves the project's settings.json whole", async ($, on) => {
    const whole = '{"permissions":{"allow":["Bash"]}}';
    const files = { [SHARED]: whole };
    const half = halfWrites(on, files);
    meters(on, files);
    await measure($, 39, 35);
    await band($);
    const ui = await settingsPane($);
    half.isOn = true;
    await ui.input({ key: 'compact-at', text: '80' });
    expect(files[SHARED]).toBe(whole);
});

test('a usage file write that stops halfway leaves the old whole file', async ($, on) => {
    const files: Record<string, string> = {};
    const half = halfWrites(on, files);
    meters(on, files);
    await respond($, on);
    await measure($, 39, 35);
    const whole = files[USAGE];
    half.isOn = true;
    await measure($, 40, 36);
    expect([whole !== undefined, files[USAGE]]).toEqual([true, whole]);
});

test("a subdir session's compaction point lands in its own settings.local.json, not the repo top's", async ($, on) => {
    const { files } = meters(on, {
        '/home/.claude/sessions/4649.json': '{"cwd":"/launch"}',
    });
    on('process.run', (_$, e, next) =>
        e.argv[0] === 'mv'
            ? next(e)
            : {
                  value: {
                      exitCode: 0,
                      isStderrTruncated: false,
                      isStdoutTruncated: false,
                      stderr: '',
                      stdout: '4649\nFri Oct  9 09:39:32 2026\n',
                  },
              },
    );
    await measure($, 39, 35);
    await band($);
    const ui = await settingsPane($);
    await ui.input({ key: 'compact-at', text: '90' });
    expect([
        JSON.parse(files['/launch/.claude/settings.local.json'] ?? '{}').env,
        LOCAL in files,
    ]).toEqual([{ CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: '90' }, false]);
});

test('a compaction point outside 10–99 is refused and the file stays untouched', async ($, on) => {
    const { files } = meters(on, { [LOCAL]: '{}' });
    await measure($, 39, 35);
    await band($);
    const ui = await settingsPane($);
    await ui.input({ key: 'compact-at', text: '5' });
    expect([
        files[LOCAL],
        (await part($, /^compaction point must/)) !== 'no text',
    ]).toEqual(['{}', true]);
});

test('a small overrun of the pace already reads 🪫 in red', async ($, on) => {
    meters(on);
    await measure($, 45, 35);
    expect(await part($, /^🪫/u)).toEqual({
        color: '#e5484d',
        text: '🪫 -5%',
    });
});

test('the pace chip prints bold', async ($, on) => {
    meters(on);
    await measure($, 39, 35);
    const ui = await band($);
    const pace = (await ui.findAll({ type: 'Text' })).find((n) =>
        /^🔋/u.test(n.text ?? ''),
    );
    expect(pace?.props.bold).toBe(true);
});

test('room under the pace reads 🔋 in green', async ($, on) => {
    meters(on);
    await measure($, 30, 35);
    expect(await part($, /^🔋/u)).toEqual({
        color: '#47915a',
        text: '🔋 +10%',
    });
});

test("a project override of the compaction point beats the engine's default", async ($, on) => {
    meters(on, {}, '55');
    await measure($, 39, 35);
    await band($);
    const ui = await settingsPane($);
    expect(
        (await ui.find({ key: 'compact-at', type: 'Input' }))?.props.value,
    ).toBe('55');
});

test('the ctx fill turns amber 10 points before the compaction point', async ($, on) => {
    meters(on);
    await measure($, 39, 60);
    expect(await part($, /^60%$/)).toEqual({ color: '#d9661a', text: '60%' });
});

test('a measure writes the 5h window to the usage file in seconds', async ($, on) => {
    const { files } = meters(on);
    await respond($, on);
    await measure($, 39, 35);
    expect(JSON.parse(files[USAGE] ?? '{}').rate_limits.five_hour).toEqual({
        read_at: Math.round(NOW / 1000),
        resets_at: Math.round((NOW + 3 * HOUR) / 1000),
        used_percentage: 39,
    });
});

const bothLimits = (
    changed: 'rateLimits' | 'context',
): Parameters<Engine['session']['measure']>[0] => ({
    changed: [changed],
    context: { percent: 35, tokens: 350_000, window: 1_000_000 },
    rateLimits: [
        {
            kind: 'five_hour',
            percentUsed: 39,
            resetsAt: new Date(NOW + 3 * HOUR).toISOString(),
        },
        {
            kind: 'seven_day',
            percentUsed: 12,
            resetsAt: new Date(NOW + 48 * HOUR).toISOString(),
        },
    ],
});

test('a seven-day window and the write time ride the usage file', async ($, on) => {
    const { files } = meters(on);
    await respond($, on);
    await $.session.measure(bothLimits('rateLimits'));
    const written = JSON.parse(files[USAGE] ?? '{}');
    expect([written.rate_limits.seven_day, written.written_at]).toEqual([
        {
            read_at: Math.round(NOW / 1000),
            resets_at: Math.round((NOW + 48 * HOUR) / 1000),
            used_percentage: 12,
        },
        Math.round(NOW / 1000),
    ]);
});

// FRM-679, dima: «I want the exact number; even 1 percent matters to me». a measure carries the figures its session's
// last response named, so the newest response wins, whatever its figure and whichever session measures last
const weekly = (
    changed: 'rateLimits' | 'context',
    used: number,
    windows: readonly ('five_hour' | 'seven_day')[] = [
        'five_hour',
        'seven_day',
    ],
): Parameters<Engine['session']['measure']>[0] => {
    const both = bothLimits(changed);
    return {
        ...both,
        rateLimits: both.rateLimits
            .filter((r) => windows.some((kind) => kind === r.kind))
            .map((r) =>
                r.kind === 'seven_day' ? { ...r, percentUsed: used } : r,
            ),
    };
};
const usage = (files: Record<string, string>) => {
    const f = JSON.parse(files[USAGE] ?? '{}');
    return {
        at: f.written_at - Math.round(NOW / 1000),
        five: f.rate_limits.five_hour?.used_percentage ?? null,
        week: f.rate_limits.seven_day?.used_percentage ?? null,
    };
};
// the model answers one request of this session; `null` is a request that got no response
const steps = new WeakMap<
    On,
    { answering: () => Promise<void>; stopReason: 'end_turn' | null }
>();
const respond = async (
    $: Engine,
    on: On,
    stopReason: 'end_turn' | null = 'end_turn',
    answering = async () => {},
) => {
    if (!steps.has(on))
        // biome-ignore lint/correctness/useYield: the model's empty answer streams no chunk, only its result
        on('turn.step', async function* (_$, e) {
            const step = steps.get(on);
            await step?.answering();
            return {
                answer: '',
                index: e.index,
                stopReason: step?.stopReason ?? null,
                toolUses: [],
                turnId: e.turnId,
                usage: null,
            };
        });
    steps.set(on, { answering, stopReason });
    for await (const _ of $.turn.step({
        index: 0,
        messageCount: 1,
        model: 'claude-opus-5-5',
        turnId: 't1',
    }));
};
// another session's write, `used` read `sec` s after NOW
const peerWrote = (
    files: Record<string, string>,
    used: number,
    sec: number,
) => {
    const f = JSON.parse(files[USAGE] ?? '{}');
    files[USAGE] = JSON.stringify({
        rate_limits: {
            ...f.rate_limits,
            seven_day: {
                ...f.rate_limits.seven_day,
                read_at: Math.round(NOW / 1000) + sec,
                used_percentage: used,
            },
        },
        written_at: Math.round(NOW / 1000) + sec,
    });
};

test('a newer figure is written to the decimal, though the engine says no window moved', async ($, on) => {
    const { clock, files } = meters(on);
    await respond($, on);
    await $.session.measure(weekly('rateLimits', 92));
    await clock.advance(10_000);
    await respond($, on);
    await $.session.measure(weekly('context', 92.9));
    expect(usage(files)).toEqual({ at: 10, five: 39, week: 92.9 });
});

test('equal figures move only the time they were last confirmed', async ($, on) => {
    const { clock, files } = meters(on);
    await respond($, on);
    await $.session.measure(weekly('rateLimits', 92));
    await clock.advance(10_000);
    await respond($, on);
    await $.session.measure(weekly('context', 92));
    expect(usage(files)).toEqual({ at: 10, five: 39, week: 92 });
});

test('a measure after no response of its own leaves the figure a newer response wrote', async ($, on) => {
    const { clock, files } = meters(on);
    await respond($, on);
    await $.session.measure(weekly('rateLimits', 92));
    peerWrote(files, 93, 5);
    await clock.advance(10_000);
    await $.session.measure(weekly('context', 92));
    expect(usage(files)).toEqual({ at: 5, five: 39, week: 93 });
});

test('a request that got no response dates no figure', async ($, on) => {
    const { clock, files } = meters(on);
    await respond($, on);
    await $.session.measure(weekly('rateLimits', 92));
    peerWrote(files, 93, 5);
    await clock.advance(10_000);
    await respond($, on, null);
    await $.session.measure(weekly('context', 92));
    expect(usage(files)).toEqual({ at: 5, five: 39, week: 93 });
});

test('a measure the engine flags late is dated by its response too', async ($, on) => {
    const { clock, files } = meters(on);
    await respond($, on);
    await $.session.measure(weekly('rateLimits', 91));
    await respond($, on);
    peerWrote(files, 93, 5);
    await clock.advance(10_000);
    await $.session.measure(weekly('rateLimits', 92));
    expect(usage(files).week).toBe(93);
});

test('a long answer is dated by its ask, never past a newer one of a peer', async ($, on) => {
    const { clock, files } = meters(on);
    await respond($, on);
    await $.session.measure(weekly('rateLimits', 91));
    await respond($, on, 'end_turn', () => clock.advance(60_000));
    peerWrote(files, 93, 30);
    await $.session.measure(weekly('context', 92));
    expect(usage(files).week).toBe(93);
});

test('each window is newer on its own', async ($, on) => {
    const { clock, files } = meters(on);
    await respond($, on);
    await $.session.measure(weekly('rateLimits', 91));
    await clock.advance(3000);
    await respond($, on);
    peerWrote(files, 93, 5);
    await clock.advance(10_000);
    await $.session.measure(weekly('context', 92));
    const { five_hour, seven_day } = JSON.parse(
        files[USAGE] ?? '{}',
    ).rate_limits;
    expect([
        five_hour.read_at - Math.round(NOW / 1000),
        seven_day.used_percentage,
    ]).toEqual([3, 93]);
});

test('a time ahead of the clock holds no figure back', async ($, on) => {
    const { files } = meters(on);
    await respond($, on);
    await $.session.measure(weekly('rateLimits', 91));
    peerWrote(files, 93, 86_400);
    await $.session.measure(weekly('rateLimits', 92));
    expect(usage(files)).toEqual({ at: 0, five: 39, week: 92 });
});

test('an ended window stays null, though an idle session still carries it', async ($, on) => {
    const { clock, files } = meters(on);
    await respond($, on);
    await $.session.measure(weekly('rateLimits', 91));
    await clock.advance(3 * HOUR);
    await $.session.measure(weekly('context', 91));
    expect(usage(files)).toEqual({ at: 0, five: null, week: 91 });
});

test('a reading older than the file writes nothing', async ($, on) => {
    const { clock, files } = meters(on);
    await respond($, on);
    await $.session.measure(weekly('rateLimits', 91));
    peerWrote(files, 93, 5);
    const f = JSON.parse(files[USAGE] ?? '{}');
    f.rate_limits.five_hour.read_at += 5;
    const peers = JSON.stringify(f, null, 1);
    files[USAGE] = peers;
    await clock.advance(10_000);
    await $.session.measure(weekly('rateLimits', 92));
    expect(files[USAGE]).toBe(peers);
});

test("a step that asked before another's answer moves no time back", async ($, on) => {
    const { clock, files } = meters(on);
    await respond($, on);
    await $.session.measure(weekly('rateLimits', 91));
    let steps = 0;
    await respond($, on, 'end_turn', async () => {
        if (steps++) return;
        await clock.advance(20_000);
        await respond($, on);
    });
    peerWrote(files, 93, 10);
    await $.session.measure(weekly('context', 92));
    expect(usage(files).week).toBe(92);
});

test('a figure a newer response lowered is written too', async ($, on) => {
    const { clock, files } = meters(on);
    await respond($, on);
    await $.session.measure(weekly('rateLimits', 92));
    await clock.advance(10_000);
    await respond($, on);
    await $.session.measure(weekly('context', 3));
    expect(usage(files).week).toBe(3);
});

test('a reload with no response yet writes nothing, whatever the engine says moved', async ($, on) => {
    const { files } = meters(on, { [USAGE]: '{"written_at":1}' });
    await $.session.measure(weekly('rateLimits', 92));
    expect(files[USAGE]).toBe('{"written_at":1}');
});

test('a 100 % read before a newer reading gives way to it', async ($, on) => {
    const { clock, files } = meters(on);
    await respond($, on);
    await $.session.measure(weekly('rateLimits', 100));
    peerWrote(files, 5, 5);
    await clock.advance(10_000);
    await $.session.measure(weekly('context', 100));
    expect(usage(files).week).toBe(5);
});

// cc was refused at the cap while a peer's answer, asked earlier or later, still reads 99
test('a request refused at 100 % stands over a later answer at 99 until the window resets', async ($, on) => {
    const { clock, files } = meters(on);
    await respond($, on, null);
    await measure($, 100, 35);
    await clock.advance(10_000);
    await respond($, on);
    await measure($, 99, 35);
    const spent = usage(files).five;
    await clock.advance(3 * HOUR);
    await respond($, on);
    await measure($, 3, 35, 8 * HOUR);
    expect([spent, usage(files).five]).toEqual([100, 3]);
});

test('the band reads a refused window 100 %, a later answer at 99 or not', async ($, on) => {
    const { clock } = meters(on);
    await respond($, on, null);
    await measure($, 100, 35);
    await clock.advance(10_000);
    await respond($, on);
    await measure($, 99, 35);
    const ui = await band($);
    const boxes = await ui.findAll({ type: 'Box' });
    expect(boxes.find((n) => n.key === 'meter:5h')?.text).toMatch(/100%$/);
});

test('a refusal stands over a 99 a peer asked for after it and wrote first', async ($, on) => {
    const { clock, files } = meters(on);
    await respond($, on);
    await $.session.measure(weekly('rateLimits', 91));
    await clock.advance(3000);
    await respond($, on, null);
    await clock.advance(10_000);
    peerWrote(files, 99, 5);
    await $.session.measure(weekly('rateLimits', 100));
    expect(usage(files)).toEqual({ at: 5, five: 39, week: 100 });
    expect(JSON.parse(files[USAGE] ?? '{}').rate_limits.seven_day.read_at).toBe(
        Math.round(NOW / 1000) + 5,
    );
});

test('a failed request under 100 % marks no window spent', async ($, on) => {
    const { clock, files } = meters(on);
    await respond($, on, null);
    await $.session.measure(weekly('rateLimits', 99.6));
    const none = files[USAGE];
    await clock.advance(10_000);
    await respond($, on);
    await $.session.measure(weekly('rateLimits', 42));
    expect([none, usage(files).week]).toEqual([undefined, 42]);
});

test('a 100 % with no refused request behind it gives way to a newer answer', async ($, on) => {
    const { clock, files } = meters(on);
    await respond($, on, null);
    await respond($, on);
    await $.session.measure(weekly('rateLimits', 100));
    await clock.advance(10_000);
    await respond($, on);
    await $.session.measure(weekly('rateLimits', 98));
    expect(usage(files).week).toBe(98);
});

test('a refusal of an ended window writes no file', async ($, on) => {
    const { clock, files } = meters(on);
    await respond($, on, null);
    await clock.advance(3 * HOUR);
    await measure($, 100, 35);
    expect(files[USAGE]).toBeUndefined();
});

test('a refusal carried from a window a peer saw replaced marks the newer one not spent', async ($, on) => {
    const { clock, files } = meters(on);
    await respond($, on);
    await measure($, 39, 35);
    const f = JSON.parse(files[USAGE] ?? '{}');
    f.rate_limits.five_hour = {
        read_at: Math.round(NOW / 1000) + 5,
        resets_at: Math.round((NOW + 8 * HOUR) / 1000),
        used_percentage: 4,
    };
    files[USAGE] = JSON.stringify(f);
    await clock.advance(10_000);
    await respond($, on, null);
    await measure($, 100, 35);
    expect(usage(files).five).toBe(4);
});

test('a refusal of an ended window marks no newer one spent', async ($, on) => {
    const { clock, files } = meters(on);
    await respond($, on, null);
    await measure($, 100, 35);
    await clock.advance(3 * HOUR);
    const f = JSON.parse(files[USAGE] ?? '{}');
    f.rate_limits.five_hour = {
        read_at: Math.round(NOW / 1000) + 3 * 3600,
        resets_at: Math.round(NOW / 1000) + 8 * 3600,
        used_percentage: 4,
    };
    files[USAGE] = JSON.stringify(f);
    await measure($, 100, 35);
    expect(usage(files).five).toBe(4);
});

test('a newer window with no reset of its own stands against an older reading', async ($, on) => {
    const { clock, files } = meters(on);
    await respond($, on);
    await $.session.measure(weekly('rateLimits', 91));
    peerWrote(files, 93, 5);
    const f = JSON.parse(files[USAGE] ?? '{}');
    f.rate_limits.seven_day.resets_at = null;
    files[USAGE] = JSON.stringify(f);
    await clock.advance(10_000);
    await $.session.measure(weekly('context', 92));
    expect(usage(files).week).toBe(93);
});

test('a window a response left out keeps its value until its reset passes', async ($, on) => {
    const { clock, files } = meters(on);
    await respond($, on);
    await $.session.measure(weekly('rateLimits', 92));
    await clock.advance(10_000);
    await respond($, on);
    await $.session.measure(weekly('rateLimits', 93, ['seven_day']));
    const kept = usage(files);
    await clock.advance(3 * HOUR);
    await $.session.measure(weekly('rateLimits', 94, ['seven_day']));
    expect([kept, usage(files).five]).toEqual([
        { at: 10, five: 39, week: 93 },
        null,
    ]);
});

test('a window a response left out keeps the time it was read', async ($, on) => {
    const { clock, files } = meters(on);
    await respond($, on);
    await $.session.measure(weekly('rateLimits', 92));
    await clock.advance(10_000);
    await respond($, on);
    await $.session.measure(weekly('rateLimits', 93, ['seven_day']));
    const { five_hour, seven_day } = JSON.parse(
        files[USAGE] ?? '{}',
    ).rate_limits;
    expect(seven_day.read_at - five_hour.read_at).toBe(10);
});

test('a torn usage file is written over', async ($, on) => {
    const { files } = meters(on, { [USAGE]: '{"rate_' });
    await respond($, on);
    await $.session.measure(weekly('rateLimits', 92));
    expect(usage(files)).toEqual({ at: 0, five: 39, week: 92 });
});

test('a settings file that is not a json object is refused and left untouched', async ($, on) => {
    const { files } = meters(on, { [SHARED]: '[1, 2]' });
    await measure($, 39, 35);
    await band($);
    const ui = await settingsPane($);
    await ui.input({ key: 'compact-at', kind: 'change', text: '85' });
    expect([
        files[SHARED],
        (await part(
            $,
            /\/proj\/\.claude\/settings\.json is not a json object/,
        )) !== 'no text',
    ]).toEqual(['[1, 2]', true]);
});

test('every chip and reading in the row names itself on hover', async ($, on) => {
    meters(on);
    await measure($, 39, 35);
    const ui = await band($);
    const cards = (await ui.findAll({ type: 'Box' }))
        .filter((n) => n.props.display === 'none')
        .map((n) => n.text);
    expect(cards).toEqual(
        expect.arrayContaining([
            expect.stringMatching(/the 5h pace$/),
            'until the 5h window resets',
            '5h window used',
            'context window used',
        ]),
    );
});

test('typing a compaction point saves it with no Enter', async ($, on) => {
    const { files } = meters(on, { [SHARED]: '{}' });
    await measure($, 39, 35);
    await band($);
    const ui = await settingsPane($);
    await ui.input({ key: 'compact-at', kind: 'change', text: '85' });
    expect(JSON.parse(files[SHARED] ?? '{}').env).toEqual({
        CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: '85',
    });
});

test('a refused compaction point takes back what typing saved on the way to it', async ($, on) => {
    const { files } = meters(
        on,
        { [SHARED]: '{"env":{"CLAUDE_AUTOCOMPACT_PCT_OVERRIDE":"70"}}' },
        '70',
    );
    await measure($, 39, 35);
    await band($);
    const ui = await settingsPane($);
    for (const text of ['1', '10', '100'])
        await ui.input({ key: 'compact-at', kind: 'change', text });
    await ui.input({ key: 'compact-at', text: '100' });
    expect(JSON.parse(files[SHARED] ?? '{}').env).toEqual({
        CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: '70',
    });
});

test('a half-typed compaction point saves nothing and names no refusal', async ($, on) => {
    const { files } = meters(on, { [LOCAL]: '{}' });
    await measure($, 39, 35);
    await band($);
    const ui = await settingsPane($);
    await ui.input({ key: 'compact-at', kind: 'change', text: '8' });
    expect([files[LOCAL], await part($, /^compaction point must/)]).toEqual([
        '{}',
        'no text',
    ]);
});

// the band on one surface, mid-turn or idle; a frame is every Text's words and weight in draw order
async function bandOn(
    $: Engine,
    surface: 'terminal' | 'desktop',
    isWorking: boolean,
) {
    await $.session.start({ cwd: '/proj', isInteractive: true, surface });
    return $.ui.mount({
        component: 'AbovePrompt',
        plugin: 'x-mod-stash',
        props: {
            bodyColumns: 100,
            hasSurvey: false,
            isCollapsed: false,
            isWorking,
            maxRows: 12,
            scroll: { bodyRows: 40, offset: 0 },
            view: {},
        },
        surface,
    });
}
test('mid-turn the desktop bars carry their breathing, idle ones none', async ($, on) => {
    meters(on);
    await measure($, 39, 35);
    const sources = async (ui: Awaited<ReturnType<typeof bandOn>>) =>
        (await ui.findAll({ type: 'Svg' })).map((n) =>
            String(n.props.source).includes('<animate'),
        );
    const working = await sources(await bandOn($, 'desktop', true));
    const idle = await sources(await bandOn($, 'desktop', false));
    expect([working, idle]).toEqual([
        [true, true],
        [false, false],
    ]);
});

test("the breathing keeps every bar's cells and colours", async ($, on) => {
    meters(on);
    await measure($, 39, 35);
    const svgs = async (ui: Awaited<ReturnType<typeof bandOn>>) =>
        (await ui.findAll({ type: 'Svg' })).map((n) => String(n.props.source));
    const withoutEmbers = (svg: string) =>
        svg.replace(/<rect class="ember"[^>]*>.*?<\/rect>/g, '');
    const breathing = await svgs(await bandOn($, 'desktop', true));
    const still = await svgs(await bandOn($, 'desktop', false));
    expect(still.length).toBe(2);
    expect(breathing.map(withoutEmbers)).toEqual(still);
});

test('a terminal band draws no 5h or ctx bars and keeps its pace reading', async ($, on) => {
    meters(on);
    await measure($, 39, 35);
    const ui = await bandOn($, 'terminal', true);
    const texts = (await ui.findAll({ type: 'Text' })).map((t) => t.text);
    expect([
        texts.some((t) => t === '🔥 5h' || t === '🧠 ctx'),
        texts.some((t) => /^(🔋 \+|🪫 -)\d+%$/.test(t)),
    ]).toEqual([false, true]);
});

test('a desktop band keeps both bars', async ($, on) => {
    meters(on);
    await measure($, 39, 35);
    const ui = await bandOn($, 'desktop', false);
    expect((await ui.findAll({ type: 'Svg' })).length).toBe(2);
});

// each desktop meter part, drawn by default and gone under its switch
const METER_PARTS: [
    string,
    (ui: Awaited<ReturnType<typeof band>>) => Promise<boolean>,
][] = [
    [
        'stash.5h',
        async (ui) =>
            (await ui.findAll({ type: 'Box' })).some(
                (n) => n.key === 'meter:5h',
            ),
    ],
    [
        'stash.ctx',
        async (ui) =>
            (await ui.findAll({ type: 'Box' })).some(
                (n) => n.key === 'meter:ctx',
            ),
    ],
    [
        'stash.pace',
        async (ui) =>
            (await ui.findAll({ type: 'Text' })).some((n) =>
                /^🔋/u.test(n.text ?? ''),
            ),
    ],
    [
        'stash.reset',
        async (ui) =>
            (await ui.findAll({ type: 'Text' })).some((n) =>
                /^⏳/u.test(n.text ?? ''),
            ),
    ],
];
for (const [key, drawn] of METER_PARTS)
    test(`the ${key} switch hides its part`, async ($, on) => {
        const { clock, store } = meters(on);
        await measure($, 39, 35);
        const ui = await band($);
        const before = await drawn(ui);
        store.shown = { [key]: false };
        await clock.advance(4000);
        expect([before, await drawn(ui)]).toEqual([true, false]);
    });

// the 🎛️ bar knobs (FRM-391 slice 06)
test('with breathe switched off, mid-turn bars stand still', async ($, on) => {
    const { store } = meters(on);
    store.breathe = false;
    await measure($, 39, 35);
    const svgs = (
        await (await bandOn($, 'desktop', true)).findAll({ type: 'Svg' })
    ).map((n) => String(n.props.source).includes('<animate'));
    expect(svgs).toEqual([false, false]);
});

test('the breath speed knob stretches every spark: 0.25× runs twice as slow as 0.5×', async ($, on) => {
    const { store } = meters(on);
    store['breath-speed'] = 0.25;
    await measure($, 39, 35);
    const durs = (
        await (await bandOn($, 'desktop', true)).findAll({ type: 'Svg' })
    )
        .flatMap((n) => [
            ...String(n.props.source).matchAll(/dur="([\d.]+)s"/g),
        ])
        .map((m) => Number(m[1]));
    // at 0.5× a period runs 3.2–8.8 s; at 0.25× 6.4–17.6 s
    expect([Math.min(...durs) >= 6.4, Math.max(...durs) <= 17.6]).toEqual([
        true,
        true,
    ]);
});

// dima's wisp, 10-28 15:19/15:24: the bars ended short of the % — the desktop clamps an Svg to its slot but never stretches
// one, and a `width="100%"` drawing fell to the 300 px default; so each bar is drawn wider than its slot and squeezed in
test('each desktop bar is drawn wider than its slot and squeezed into it', async ($, on) => {
    meters(on);
    await measure($, 39, 35);
    const ui = await band($);
    const svgs = (await ui.findAll({ type: 'Svg' })).map(
        (n) => String(n.props.source).match(/^<svg[^>]*>/)?.[0] ?? '',
    );
    expect(
        svgs.map(
            (t) =>
                Number(t.match(/ width="([\d.]+)"/)?.[1]) > 100 * 9 - 90 &&
                t.includes('preserveAspectRatio="none"'),
        ),
    ).toEqual([true, true]);
});

// FRM-720: the desktop app's usage page draws the usage endpoint's `utilization`, a point over the responses' figure
// while its precise one sits between two whole points; cc's get_usage reads it, as its stream-json answer prints it
const endpointSays = (used: number | null, resetsInMs = 48 * HOUR) =>
    `${JSON.stringify({ subtype: 'init', type: 'system' })}\n${JSON.stringify({
        response: {
            request_id: 'week',
            response: {
                rate_limits:
                    used === null
                        ? null
                        : {
                              seven_day: {
                                  resets_at: new Date(
                                      NOW + resetsInMs,
                                  ).toISOString(),
                                  utilization: used,
                                  utilization_precise: used - 0.6,
                              },
                          },
            },
            subtype: 'success',
        },
        type: 'control_response',
    })}\n`;

test("the usage endpoint's weekly number reaches the usage file", async ($, on) => {
    const { clock, endpoint, files } = meters(on);
    endpoint.answer = endpointSays(93);
    await band($);
    await clock.advance(4000);
    expect(JSON.parse(files[USAGE] ?? '{}').rate_limits?.seven_day).toEqual({
        read_at: Math.round((NOW + 4000) / 1000),
        resets_at: Math.round((NOW + 48 * HOUR) / 1000),
        used_percentage: 93,
    });
});

test("a response a point under the endpoint's reading leaves it standing", async ($, on) => {
    const { clock, endpoint, files } = meters(on);
    endpoint.answer = endpointSays(93);
    await band($);
    await clock.advance(4000);
    await respond($, on);
    await $.session.measure(weekly('rateLimits', 92));
    expect(usage(files).week).toBe(93);
});

test("a response past the endpoint's reading is written", async ($, on) => {
    const { clock, endpoint, files } = meters(on);
    endpoint.answer = endpointSays(93);
    await band($);
    await clock.advance(4000);
    await respond($, on);
    await $.session.measure(weekly('rateLimits', 94));
    expect(usage(files).week).toBe(94);
});

test("a week reset early: a response far under the endpoint's reading is written", async ($, on) => {
    const { clock, endpoint, files } = meters(on);
    endpoint.answer = endpointSays(93);
    await band($);
    await clock.advance(4000);
    await respond($, on);
    await $.session.measure(weekly('rateLimits', 3));
    expect(usage(files).week).toBe(3);
});

test('the endpoint is asked every 3 min, and 20 s after a response moved the week', async ($, on) => {
    const { clock, endpoint } = meters(on);
    endpoint.answer = endpointSays(93);
    await band($);
    await clock.advance(4000);
    await clock.advance(1000);
    await respond($, on);
    await $.session.measure(weekly('rateLimits', 92));
    await respond($, on);
    await $.session.measure(weekly('rateLimits', 94));
    await clock.advance(7000);
    const early = endpoint.asks;
    await clock.advance(16_000);
    const moved = endpoint.asks;
    await clock.advance(60_000);
    const idle = endpoint.asks;
    await clock.advance(2 * 60_000);
    expect([early, moved, idle, endpoint.asks]).toEqual([1, 2, 2, 3]);
});

test('a week a refused request marked spent keeps its figure over the endpoint', async ($, on) => {
    const resets = Math.round((NOW + 48 * HOUR) / 1000);
    const { clock, endpoint, files } = meters(on, {
        [USAGE]: JSON.stringify({
            rate_limits: {
                five_hour: null,
                seven_day: {
                    read_at: Math.round(NOW / 1000) - 60,
                    refused_at: Math.round(NOW / 1000) - 60,
                    resets_at: resets,
                    used_percentage: 100,
                },
            },
            written_at: Math.round(NOW / 1000) - 60,
        }),
    });
    endpoint.answer = endpointSays(99);
    await band($);
    await clock.advance(4000);
    expect([endpoint.asks, usage(files).week]).toEqual([1, 100]);
});

test("a peer's response read after the ask, as high or higher, stands over the endpoint's answer", async ($, on) => {
    const { clock, endpoint, files } = meters(on, {
        [USAGE]: JSON.stringify({
            rate_limits: {
                five_hour: null,
                seven_day: {
                    read_at: Math.round(NOW / 1000) + 10,
                    resets_at: Math.round((NOW + 48 * HOUR) / 1000),
                    used_percentage: 94,
                },
            },
            written_at: Math.round(NOW / 1000) + 10,
        }),
    });
    endpoint.answer = endpointSays(93);
    await band($);
    await clock.advance(4000);
    expect([endpoint.asks, usage(files).week]).toEqual([1, 94]);
});

test('an endpoint answer with no plan limits writes nothing', async ($, on) => {
    const { clock, endpoint, files } = meters(on);
    endpoint.answer = endpointSays(null);
    await band($);
    await clock.advance(4000);
    expect([endpoint.asks, files[USAGE]]).toEqual([1, undefined]);
});
