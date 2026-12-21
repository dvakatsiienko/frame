import type { On } from 'claude-code';

import {
    NOW as BOARD_NOW,
    HERE,
    PEER,
    board,
    band as boardBand,
    fleet,
} from './board-world.ts';
import { SWAPPED, storeRead, withStore } from './emoji-store.ts';
import { SENT_TEXTS } from './fixtures/sent-texts.ts';
import { completedAgent, failedCommand, killedAgent } from './notices.ts';
import { type Engine, expect, mock, test } from './shared-boot.ts';
import * as wind from './wind-world.ts';

const SID = 'b1b1b1b1-band';
const TOOL = 'mcp__x-mod-stash__orbit';
const STORE = '/home/frame/home/.claude/plugin-x/mods/emoji.json';

function world(on: On, hasStore = true) {
    const clock = mock.clock(on);
    // every session starts with 🔥 on (FRM-729:W11); the press rows flip it from off
    if (hasStore) mock.store(on, { [`hot:${SID}`]: { off: true } });
    on('session.id', () => ({ value: SID }));
    on('env.get', () => ({ value: '/home' }));
    on('fs.read', { path: STORE }, () => storeRead(STORE));
    on('session.start', (_$, e) => ({ cwd: e.cwd }));
    on('session.repo', () => ({ value: null }));
    on('classic.Stop', () => ({}));
    on('ui.render', ($, e) => $.ui.resolve(e).Box({}));
    on('tool.register', (_$, e) => ({
        value: { tool: `mcp__x-mod-stash__${e.name}` },
    }));
    return clock;
}

async function band($: Engine, surface: 'terminal' | 'desktop' = 'terminal') {
    await $.session.start({ cwd: '/tmp', isInteractive: true, surface });
    return $.ui.mount({
        component: 'AbovePrompt',
        plugin: 'x-mod-stash',
        props: {
            bodyColumns: 140,
            hasSurvey: false,
            isCollapsed: false,
            isWorking: false,
            maxRows: 12,
            scroll: { bodyRows: 40, offset: 0 },
            view: {},
        },
        surface,
    });
}

const orbit = ($: Engine, input: Record<string, unknown>) =>
    $.tool.call({ tool: TOOL, ...input } as never);

const reply = ($: Engine, text: string) =>
    $.classic.Stop({
        last_assistant_message: text,
        session_id: SID,
        stop_hook_active: false,
    });

for (const surface of ['terminal', 'desktop'] as const)
    test(`the band is its row and the two meters on ${surface}`, async ($, on) => {
        world(on);
        const ui = await band($, surface);
        await orbit($, {
            asks: [
                {
                    area: 'mods',
                    pick: 'yes',
                    text: 'ship it',
                    why: 'a test ask',
                },
            ],
            op: 'add',
        });
        const texts = (await ui.findAll({ type: 'Text' })).map((t) => t.text);
        const shown = [
            (await ui.find({ key: 'row', type: 'Box' }))?.text ?? '',
            (await ui.find({ key: 'meters', type: 'Box' }))?.text ?? '',
        ].join('');
        expect(texts.filter((t) => t && !shown.includes(t))).toEqual([]);
    });

// FRM-696 done test: the launchd job unloaded, then the band shows the watcher's stamp red within 3 min
for (const [why, status, chip] of [
    [
        'stopped 4 min',
        { deliver: true, stamp: -4 * 60_000 },
        '🩺 watcher down 4 min',
    ],
    ['ticking', { deliver: true, stamp: -60_000 }, undefined],
    [
        'stopped, not delivering',
        { deliver: false, stamp: -4 * 60_000 },
        undefined,
    ],
] as const)
    test(`hang-heal's watcher ${why}: ${chip ? 'a red chip' : 'no chip'}`, async ($, on) => {
        const clock = world(on);
        on('fs.read', (_$, e) =>
            e.path === '/home/.claude/shelf/hang-heal/status.json'
                ? {
                      value: JSON.stringify({
                          ...status,
                          stamp: clock.now() + status.stamp,
                      }),
                  }
                : { deny: 'no such file' },
        );
        const ui = await band($);
        await clock.advance(4_000);
        const red = await ui.find({ text: /^🩺 watcher down/, type: 'Text' });
        expect([red?.text, red?.props?.color]).toEqual(
            chip ? [chip, 'error'] : [undefined, undefined],
        );
    });

test('the band draws no asks or phases count', async ($, on) => {
    world(on);
    const ui = await band($);
    await orbit($, {
        asks: [
            { area: 'mods', pick: 'yes', text: 'ship it', why: 'a test ask' },
        ],
        op: 'add',
    });
    await orbit($, { lines: ['now: a'], op: 'plan' });
    expect([
        await ui.find({ text: /^🪐/, type: 'Text' }),
        await ui.find({ text: /^🌔/, type: 'Text' }),
    ]).toEqual([undefined, undefined]);
});

test('a reply that waits on something draws its 🔭 line under the row', async ($, on) => {
    world(on);
    const ui = await band($);
    await reply($, 'pushed.\n\n🔭 waiting on ci — the watcher wakes me');
    expect((await ui.find({ text: /^🔭/, type: 'Text' }))?.text).toBe(
        '🔭 waiting on ci — the watcher wakes me',
    );
});

test('the 🔭 line prints who it waits on in bold', async ($, on) => {
    world(on);
    const ui = await band($);
    await reply(
        $,
        'pushed.\n\n🔭 waiting on ci — the watcher wakes me\n🔭 waiting on 🔎 sixth sense',
    );
    expect(
        (await ui.findAll({ type: 'Text' }))
            .filter((t) => t.props.bold)
            .map((t) => t.text)
            .filter((t) => ['ci', '🔎 sixth sense'].includes(t ?? '')),
    ).toEqual(['ci', '🔎 sixth sense']);
});

test('a control character in a reply never reaches the drawn band', async ($, on) => {
    world(on);
    const ui = await band($);
    await reply($, 'pushed.\n\n🔭 waiting on ci\u0007 — the\twatcher');
    expect((await ui.find({ text: /^🔭/, type: 'Text' }))?.text).toBe(
        '🔭 waiting on ci — the watcher',
    );
});

test('the 🔭 line reads in the theme grey, not dimmed', async ($, on) => {
    world(on);
    const ui = await band($);
    await reply($, 'pushed.\n\n🔭 waiting on ci — the watcher wakes me');
    const line = await ui.find({ text: /^🔭/, type: 'Text' });
    expect([line?.props.color, Boolean(line?.props.dimColor)]).toEqual([
        'inactive',
        false,
    ]);
});

test('a reply that waits on nothing keeps the 🔭 mark as «not waiting»', async ($, on) => {
    world(on);
    const ui = await band($);
    await reply($, 'pushed.\n\n🔭 waiting on ci — the watcher wakes me');
    await reply($, 'ci is green, all done.');
    expect((await ui.find({ text: /^🔭/, type: 'Text' }))?.text).toBe(
        '🔭 not waiting',
    );
});

test('the 🔭 wait sits in the row, and the 📦 field no longer does', async ($, on) => {
    world(on);
    const ui = await band($);
    await reply($, 'pushed.\n\n🔭 waiting on ci — the watcher wakes me');
    const row = (await ui.find({ key: 'row', type: 'Box' }))?.text ?? '';
    expect([/🔭 waiting on ci/u.test(row), row.includes('📦')]).toEqual([
        true,
        false,
    ]);
});

test('every control in the row carries a hover card that names it', async ($, on) => {
    world(on);
    const ui = await band($);
    // the harness keeps `hover` out of props, so a card is a hidden Box with words
    const cards = (await ui.findAll({ type: 'Box' }))
        .filter((n) => n.props.display === 'none')
        .map((n) => n.text);
    expect(cards).toEqual([
        'second wind',
        'second wind auto',
        'keep cache hot',
        'fleet wake',
        'afk',
        'settings',
        'board',
    ]);
});

test('the keys ride the hover cards, never the icons', async ($, on) => {
    world(on);
    const ui = await band($, 'desktop');
    const keyed = (await ui.findAll({ type: 'Button' }))
        .filter((n) => n.props.hotkey)
        .map((n) => `${n.key?.split(':')[1]} ${n.props.hotkey}`);
    expect(keyed).toEqual(['board b']);
});

test("a toggle's hover card reads the same after a press", async ($, on) => {
    world(on);
    const ui = await band($);
    await ui.press({ key: 'afk' });
    const cards = (await ui.findAll({ type: 'Box' }))
        .filter((n) => n.props.display === 'none')
        .map((n) => n.text);
    expect(cards.slice(-3)).toEqual(['afk', 'settings', 'board']);
});

// FRM-729 D: a shell step's own words («Wait for idle») never reach the row
const waitForIdle = {
    description: 'Wait for idle',
    id: 't9',
    status: 'running',
    type: 'shell',
};

test('a reply with no 🔭 line over a shell task reads a background run', async ($, on) => {
    world(on);
    const ui = await band($);
    await $.classic.Stop({
        background_tasks: [waitForIdle],
        last_assistant_message: 'waiting for the peer.',
        session_id: SID,
        stop_hook_active: false,
    });
    expect((await ui.find({ text: /^🔭/, type: 'Text' }))?.text).toBe(
        '🔭 waiting on a background run',
    );
});

test('a 🔭 line wins over a shell task', async ($, on) => {
    world(on);
    const ui = await band($);
    await $.classic.Stop({
        background_tasks: [waitForIdle],
        last_assistant_message: 'pushed.\n\n🔭 waiting on ci',
        session_id: SID,
        stop_hook_active: false,
    });
    expect((await ui.find({ text: /^🔭/, type: 'Text' }))?.text).toBe(
        '🔭 waiting on ci',
    );
});

test('a reply with no 🔭 line names its background work in the row', async ($, on) => {
    world(on);
    const ui = await band($);
    await $.classic.Stop({
        background_tasks: [
            {
                description: 'critic',
                id: 't1',
                status: 'running',
                type: 'subagent',
            },
        ],
        last_assistant_message: 'spawned the critic.',
        session_id: SID,
        stop_hook_active: false,
    });
    expect((await ui.find({ text: /^🔭/, type: 'Text' }))?.text).toBe(
        '🔭 waiting on critic',
    );
});

// the two watches as clio arms them: the pr one names its script, the ci one only its description
const standingWatch = (id: string) =>
    id === 'w1'
        ? {
              command: '~/frame/_clio/.claude/hooks/watch-once.sh pr',
              description: 'Arm the one-shot pr watch',
              id,
              status: 'running',
              type: 'shell',
          }
        : {
              description: 'Arm the one-shot ci watch',
              id,
              status: 'running',
              type: 'shell',
          };

test("clio's standing pr/ci watches are not counted as waits", async ($, on) => {
    world(on);
    const ui = await band($);
    await $.classic.Stop({
        background_tasks: [
            standingWatch('w1'),
            standingWatch('w2'),
            {
                description: 'critic',
                id: 't1',
                status: 'running',
                type: 'subagent',
            },
        ],
        last_assistant_message: 'spawned the critic.',
        session_id: SID,
        stop_hook_active: false,
    });
    expect((await ui.find({ text: /^🔭/, type: 'Text' }))?.text).toBe(
        '🔭 waiting on critic',
    );
});

test('a session running only the standing watches reads not waiting', async ($, on) => {
    world(on);
    const ui = await band($);
    await $.classic.Stop({
        background_tasks: [standingWatch('w1'), standingWatch('w2')],
        last_assistant_message: 'done.',
        session_id: SID,
        stop_hook_active: false,
    });
    expect((await ui.find({ text: /^🔭/, type: 'Text' }))?.text).toBe(
        '🔭 not waiting',
    );
});

test("an artifact page's auto-armed watch is not a wait", async ($, on) => {
    world(on);
    const ui = await band($);
    await $.classic.Stop({
        background_tasks: [
            {
                description:
                    'live updates for artifact https://claude.ai/artifact/Vgx13 (auto-armed on publish)',
                id: 'w4',
                status: 'running',
                type: 'monitor',
            },
        ],
        last_assistant_message: 'done.',
        session_id: SID,
        stop_hook_active: false,
    });
    expect((await ui.find({ text: /^🔭/, type: 'Text' }))?.text).toBe(
        '🔭 not waiting',
    );
});

test('a watch named only by its watch-once.sh command is not a wait', async ($, on) => {
    world(on);
    const ui = await band($);
    await $.classic.Stop({
        background_tasks: [
            {
                command: '~/frame/_clio/.claude/hooks/watch-once.sh ci',
                description: 'Watch ci on the head once',
                id: 'w3',
                status: 'running',
                type: 'shell',
            },
        ],
        last_assistant_message: 'done.',
        session_id: SID,
        stop_hook_active: false,
    });
    expect((await ui.find({ text: /^🔭/, type: 'Text' }))?.text).toBe(
        '🔭 not waiting',
    );
});

// 🐦‍🔥 on the band asks this session alone for a second wind (dima, 10-13 18:01)
test("the band's 🐦‍🔥 asks this session, and reads its state", async ($, on) => {
    world(on);
    // the idle bird comes from the fleet's emoji store
    on('fs.read', (_$, e) =>
        e.path.endsWith('/plugin-x/mods/emoji.json')
            ? { value: JSON.stringify({ 'second-wind': '🐦‍🔥' }) }
            : { deny: 'no such file' },
    );
    const ui = await band($);
    const before = (await ui.find({ key: 'wind', type: 'Button' }))?.text;
    await ui.press({ key: 'wind' });
    const cards = (await ui.findAll({ type: 'Box' }))
        .filter((n) => n.props.display === 'none')
        .map((n) => n.text);
    expect([
        before,
        (await ui.find({ key: 'wind', type: 'Button' }))?.text,
        cards.includes('second wind'),
    ]).toEqual(['🐦‍🔥', '🥚', true]);
});

// FRM-426 (PK-147): a background task's end notice settles it, so a finished agent never reads as running
const task = (id: string, type: string, description: string) => ({
    agent_type: type === 'subagent' ? 'scout' : undefined,
    description,
    id,
    status: 'running',
    type,
});
const ENDED = [
    ['a7a34037b01ca23ed', completedAgent, 'subagent', '🦅 scout done'],
    ['a4c6c8ac8c77cb247', killedAgent, 'subagent', '🦅 scout failed'],
    ['bsn44h04g', failedCommand, 'shell', 'a background run failed'],
] as const;
const notice = ($: Engine, text: string) =>
    $.session.receive({ origin: { kind: 'task-notification' }, text });
const stopWith = ($: Engine, background_tasks: ReturnType<typeof task>[]) =>
    $.classic.Stop({
        background_tasks,
        last_assistant_message: 'spawned them.',
        session_id: SID,
        stop_hook_active: false,
    });
const wait = async (ui: Awaited<ReturnType<typeof band>>) =>
    (await ui.find({ text: /^🔭/, type: 'Text' }))?.text;

for (const [id, text, type, said] of ENDED)
    test(`a ${said.split(' ').at(-1)} task alone reads «${said}», no longer running`, async ($, on) => {
        world(on);
        on('session.receive', (_$, e) => ({ text: e.text }));
        const ui = await band($);
        await stopWith($, [
            task(
                id,
                type,
                type === 'shell'
                    ? 'Serve atelier from the badge worktree'
                    : 'Read changed watches',
            ),
        ]);
        expect(await wait(ui)).toMatch(/^🔭 waiting on /);
        await notice($, text);
        expect(await wait(ui)).toBe(`🔭 ${said}`);
    });

test('three tasks ended and one still running: only the running one reads as waited on', async ($, on) => {
    world(on);
    on('session.receive', (_$, e) => ({ text: e.text }));
    const ui = await band($);
    await stopWith($, [
        task('a7a34037b01ca23ed', 'subagent', 'Read changed watches'),
        task('a4c6c8ac8c77cb247', 'subagent', 'Greptile local review'),
        task('bsn44h04g', 'shell', 'Serve atelier from the badge worktree'),
        { ...task('run1', 'subagent', 'critic'), agent_type: 'wishkeeper' },
    ]);
    expect(await wait(ui)).toBe('🔭 waiting on 🦅 scout +3');
    for (const [, text] of ENDED) await notice($, text);
    expect(await wait(ui)).toBe(
        '🔭 waiting on 🐬 wishkeeper (1 done, 2 failed)',
    );
});

test('a Stop listing a task whose own status says it ended reads it done, not running', async ($, on) => {
    world(on);
    const ui = await band($);
    await $.classic.Stop({
        background_tasks: [
            { ...task('t9', 'subagent', 'Read watches'), status: 'completed' },
        ],
        last_assistant_message: 'spawned it.',
        session_id: SID,
        stop_hook_active: false,
    });
    expect(await wait(ui)).toBe('🔭 🦅 scout done');
});

test('a notice that reaches the session as a prompt settles the task too', async ($, on) => {
    world(on);
    on('prompt.submit', (_$, e) => ({ text: e.text }));
    const ui = await band($);
    await stopWith($, [task('a7a34037b01ca23ed', 'subagent', 'Read watches')]);
    await $.prompt.submit({
        origin: { kind: 'task-notification' },
        text: completedAgent,
        wait: false,
    });
    expect(await wait(ui)).toBe('🔭 🦅 scout done');
});

test('a notice for a task the reply never listed leaves the wait as it was', async ($, on) => {
    world(on);
    on('session.receive', (_$, e) => ({ text: e.text }));
    const ui = await band($);
    await stopWith($, [task('run1', 'subagent', 'critic')]);
    await notice($, completedAgent);
    expect(await wait(ui)).toBe('🔭 waiting on 🦅 scout');
});

// FRM-426 (PK-160, PK-164): the band prints one «waiting on» with each marked name in real bold, never literal asterisks
test('the band shows the holders comma-joined, each name bold', async ($, on) => {
    world(on);
    const ui = await band($);
    await reply(
        $,
        'done.\n🔭 waiting on **🐬 wishkeeper**\n🔭 waiting on **🐝 researcher**, **🙋‍♂️ dima**',
    );
    expect(await wait(ui)).toBe(
        '🔭 waiting on 🐬 wishkeeper, 🐝 researcher, 🙋‍♂️ dima',
    );
    const bold = (await ui.findAll({ type: 'Text' }))
        .filter((t) => t.props.bold)
        .map((t) => t.text);
    expect(bold).toEqual(['🐬 wishkeeper', '🐝 researcher', '🙋‍♂️ dima']);
});

// FRM-498 (W1912): turning 💨 off after members finished draws no away block
test('afk off after two members finished leaves the band as it was with afk on', async ($, on) => {
    world(on);
    const ui = await band($);
    await ui.press({ key: 'afk' });
    const finish = (sid: string) =>
        $.classic.Stop({
            last_assistant_message: 'done',
            session_id: sid,
            stop_hook_active: false,
        });
    await finish('c1c1c1c1-codie');
    await finish('d2d2d2d2-sixth');
    const lines = async () =>
        (await ui.findAll({ type: 'Text' })).map((t) => t.text);
    const away = await lines();
    await ui.press({ key: 'afk' });
    const back = await lines();
    expect(back.filter((t) => /were away|^done · /.test(t))).toEqual([]);
    expect(back.length).toBe(away.length);
});

/* a press draws first, the store after */
const windDrawn = (events: string[]) =>
    events.findIndex(
        (x) => x.startsWith('view') && x.includes('"wind":"asked"'),
    );

test('🐦‍🔥 draws lit before its store write', async ($, on) => {
    const { events } = pressWorld(on);
    const ui = await band($);
    const from = events.length;
    await ui.press({ key: 'wind' });
    const after = events.slice(from);
    expect([
        windDrawn(after) >= 0,
        windDrawn(after) < after.indexOf(`store wind:${SID}`),
    ]).toEqual([true, true]);
});

test('🐦‍🔥 goes back when its store write fails', async ($, on) => {
    const { views } = pressWorld(on, `wind:${SID}`);
    const ui = await band($);
    await ui.press({ key: 'wind' });
    expect(views.at(-1)?.wind).toBeUndefined();
});

test("🐦‍🔥 lands on the store's value, not the one it drew", async ($, on) => {
    const { store, views } = pressWorld(on);
    const ui = await band($);
    store.set(`wind:${SID}`, { at: 1, state: 'writing' });
    await ui.press({ key: 'wind' });
    expect([
        views.at(-1)?.wind,
        (store.get(`wind:${SID}`) as { state: string }).state,
    ]).toEqual(['cancelled', 'cancelled']);
});

function pressWorld(
    on: On,
    refused?: string,
    // every session starts with 🔥 on (FRM-729:W11); the press rows flip it from off
    store = new Map<string, unknown>([[`hot:${SID}`, { off: true }]]),
) {
    const clock = world(on, false);
    const hooks: { onDraw?: () => Promise<unknown>; refusedRead?: string } = {};
    const events: string[] = [];
    const views: Record<string, unknown>[] = [];
    on('store.get', (_$, e) =>
        e.key === hooks.refusedRead
            ? { deny: 'disk full' }
            : { value: store.get(e.key) },
    );
    on('store.keys', () => ({ value: [...store.keys()] }));
    on('store.delete', (_$, e) => {
        store.delete(e.key);
        return { value: undefined };
    });
    on('store.set', (_$, e) => {
        if (e.key === refused) return { deny: 'disk full' };
        events.push(`store ${e.key}`);
        store.set(e.key, e.value);
        return { value: undefined };
    });
    on('state.set', (_$, e, next) => {
        if (e.key === 'view') {
            const view = e.value as Record<string, unknown>;
            views.push(view);
            events.push(`view ${JSON.stringify(view)}`);
            const onDraw = hooks.onDraw;
            hooks.onDraw = undefined;
            return Promise.resolve(onDraw?.()).then(() => next(e));
        }
        return next(e);
    });
    on('ui.log', () => ({ value: undefined }));
    on('ui.open', () => {
        events.push('open');
        return { value: { isPlaced: true as const } };
    });
    on('ui.close', () => ({ value: undefined }));
    return { clock, events, hooks, store, views };
}

const drawnAt = (events: string[], field: string) =>
    events.findIndex(
        (x) => x.startsWith('view') && x.includes(`"${field}":true`),
    );

for (const [press, key, field] of [
    ['afk', 'afk', 'afk'],
    ['waker', 'waker', 'isWaker'],
    ['hot', `hot:${SID}`, 'isHot'],
] as const) {
    test(`${press} draws before its store write`, async ($, on) => {
        const { events } = pressWorld(on);
        const ui = await band($);
        const from = events.length;
        await ui.press({ key: press });
        const after = events.slice(from);
        const drawn = drawnAt(after, field);
        expect([drawn >= 0, drawn < after.indexOf(`store ${key}`)]).toEqual([
            true,
            true,
        ]);
    });

    test(`${press} goes back when its store write fails`, async ($, on) => {
        const { views } = pressWorld(on, key);
        const ui = await band($);
        await ui.press({ key: press });
        expect(views.at(-1)?.[field]).toBeFalsy();
    });
}

test('afk reads the store, so a flip from another session still wins', async ($, on) => {
    const { store, views } = pressWorld(on);
    const ui = await band($);
    store.set('afk', { on: true });
    await ui.press({ key: 'afk' });
    expect([
        views.at(-1)?.afk,
        (store.get('afk') as { on: boolean }).on,
    ]).toEqual([false, false]);
});

for (const [press, field] of [
    ['settings', 'isSettingsOpen'],
    ['board', 'isBoardOpen'],
] as const)
    test(`${press} draws before its pane opens`, async ($, on) => {
        const { events } = pressWorld(on);
        const ui = await band($);
        const from = events.length;
        await ui.press({ key: press });
        const after = events.slice(from);
        const drawn = drawnAt(after, field);
        expect([drawn >= 0, drawn < after.indexOf('open')]).toEqual([
            true,
            true,
        ]);
    });

for (const [press, key, field] of [
    ['afk', 'afk', 'afk'],
    ['waker', 'waker', 'isWaker'],
    ['hot', `hot:${SID}`, 'isHot'],
] as const)
    test(`a poll during the draw leaves the ${press} press standing`, async ($, on) => {
        const { clock, hooks, store, views } = pressWorld(on);
        const ui = await band($);
        let drawn: Promise<unknown> | undefined;
        hooks.onDraw = () => {
            drawn = clock.advance(10_000);
            return drawn;
        };
        await ui.press({ key: press });
        await drawn;
        await clock.advance(10_000);
        expect([
            views.at(-1)?.[field],
            JSON.stringify(store.get(key) ?? {}).includes('"off"'),
            store.get(key) === undefined,
        ]).toEqual([true, false, false]);
    });

test('a half-failed afk puts its first write back', async ($, on) => {
    const { store, views } = pressWorld(on, 'waker');
    const ui = await band($);
    await ui.press({ key: 'afk' });
    expect([
        views.at(-1)?.afk,
        (store.get('afk') as { on?: boolean }).on,
    ]).toEqual([false, false]);
});

test('a half-failed waker puts its first write back', async ($, on) => {
    const seeded = new Map<string, unknown>([['afk', { on: true }]]);
    const { store, views } = pressWorld(on, 'afk', seeded);
    const ui = await band($);
    await ui.press({ key: 'waker' });
    expect([
        views.at(-1)?.isWaker,
        (store.get('waker') as { on?: boolean }).on,
    ]).toEqual([false, false]);
});

test('a press ending during another keeps the poll off it', async ($, on) => {
    const { clock, hooks, store, views } = pressWorld(on);
    const ui = await band($);
    hooks.onDraw = async () => {
        await ui.press({ key: 'waker' });
        await clock.advance(10_000);
    };
    await ui.press({ key: 'hot' });
    await clock.advance(10_000);
    await clock.advance(10_000);
    expect([
        views.at(-1)?.isHot,
        JSON.stringify(store.get(`hot:${SID}`) ?? {}).includes('"off"'),
    ]).toEqual([true, false]);
});

test('a press landing during another draws the other one still flipped', async ($, on) => {
    const { hooks, views } = pressWorld(on);
    const ui = await band($);
    let mid: Record<string, unknown> | undefined;
    let drawn: Promise<unknown> | undefined;
    hooks.onDraw = () => {
        drawn = ui.press({ key: 'waker' }).then(() => {
            mid = views.at(-1);
        });
        return drawn;
    };
    await ui.press({ key: 'hot' });
    await drawn;
    expect([mid?.isWaker, mid?.isHot]).toEqual([true, true]);
});

test('a press ending during another keeps its own flip until the last one loads', async ($, on) => {
    const { hooks, views } = pressWorld(on);
    const ui = await band($);
    const was = views.at(-1)?.isAutoWind;
    let mid: Record<string, unknown> | undefined;
    let drawn: Promise<unknown> | undefined;
    hooks.onDraw = () => {
        drawn = ui.press({ key: 'auto-wind' }).then(() => {
            mid = views.at(-1);
        });
        return drawn;
    };
    await ui.press({ key: 'hot' });
    await drawn;
    expect(mid?.isAutoWind).toBe(!was);
});

test('an afk press whose first read fails writes nothing back', async ($, on) => {
    const seeded = new Map<string, unknown>([['afk', { on: true }]]);
    const { clock, hooks, store } = pressWorld(on, undefined, seeded);
    const ui = await band($);
    hooks.refusedRead = 'afk';
    await ui.press({ key: 'afk' });
    await clock.advance(10_000);
    expect((store.get('afk') as { on?: boolean }).on).toBe(true);
});

// FRM-753:W17, W18: the band draws keep hot and second wind from the emoji store, the one json herdr reads too

function emojiWorld(on: On, store: Record<string, string> | null) {
    mock.clock(on);
    mock.store(on);
    on('session.id', () => ({ value: 'e1e1e1e1-emoji' }));
    on('env.get', () => ({ value: '/home' }));
    on('session.start', (_$, e) => ({ cwd: e.cwd }));
    on('session.repo', () => ({ value: null }));
    on('classic.Stop', () => ({}));
    on('ui.render', ($, e) => $.ui.resolve(e).Box({}));
    on('tool.register', (_$, e) => ({
        value: { tool: `mcp__x-mod-stash__${e.name}` },
    }));
    on('fs.read', (_$, e) =>
        e.path === STORE && store
            ? { value: JSON.stringify(store) }
            : { deny: 'no such file' },
    );
}

async function emojiBand($: Engine) {
    await $.session.start({
        cwd: '/tmp',
        isInteractive: true,
        surface: 'terminal',
    });
    return $.ui.mount({
        component: 'AbovePrompt',
        plugin: 'x-mod-stash',
        props: {
            bodyColumns: 140,
            hasSurvey: false,
            isCollapsed: false,
            isWorking: false,
            maxRows: 12,
            scroll: { bodyRows: 40, offset: 0 },
            view: {},
        },
        surface: 'terminal',
    });
}

test('the band draws keep hot and second wind as the store names them', async ($, on) => {
    emojiWorld(on, { 'keep-hot': '🌶️', 'second-wind': '🦤' });
    const ui = await emojiBand($);
    expect([
        (await ui.find({ text: /🌶️/ }))?.text !== undefined,
        (await ui.find({ text: /🦤/ }))?.text !== undefined,
        await ui.find({ text: /🔥/ }),
    ]).toEqual([true, true, undefined]);
});

test('a name the store lacks draws «?»', async ($, on) => {
    emojiWorld(on, { 'second-wind': '🦤' });
    const ui = await emojiBand($);
    expect((await ui.find({ text: /^\?/ }))?.text).toBeDefined();
});

test('a store that never reads draws «?», never a blank', async ($, on) => {
    emojiWorld(on, null);
    const ui = await emojiBand($);
    expect((await ui.find({ text: /^\?/ }))?.text).toBeDefined();
});

// FRM-759 exits 1, 4 and 5, the cc half: a swap in the store alone shows everywhere it is drawn, and moves nothing else
const pane = ($: Engine) =>
    $.ui.mount({
        component: 'Pane',
        plugin: 'x-mod-stash',
        props: {
            bodyColumns: 80,
            isFocused: false,
            placement: 'dock',
            scroll: { bodyRows: 40, offset: 0 },
            title: 'settings',
            view: {},
        },
        requestId: 'stash-settings',
        surface: 'terminal',
    });
const s = (name: string) => SWAPPED[name] ?? 'no such name';

test('a swapped store shows on the band', async ($, on) => {
    fleet(on);
    await withStore(SWAPPED, async () => {
        await $.session.start({
            cwd: '/tmp',
            isInteractive: true,
            surface: 'desktop',
        });
        const ui = await boardBand($);
        const button = async (key: string) =>
            (await ui.find({ key, type: 'Button' }))?.text;
        const meters = await ui.find({ key: 'meters', type: 'Box' });
        expect([
            await button('wind'),
            await button('hot'),
            await button('afk'),
            meters?.text?.includes(`${s('usage-5h')} 5h`),
        ]).toEqual([s('second-wind'), s('keep-hot'), s('afk'), true]);
    });
});

test('a swapped store shows on the board: a working row, its buttons, a tick and a wind', async ($, on) => {
    fleet(on, {
        [`wind:${PEER}`]: { at: BOARD_NOW, state: 'writing' },
    });
    await withStore(SWAPPED, async () => {
        await $.session.start({
            cwd: '/tmp',
            isInteractive: true,
            surface: 'desktop',
        });
        await $.tool.call({
            asks: [
                { area: 'mods', pick: 'yes', text: 'ship it', why: 'a row' },
            ],
            lines: ['one step'],
            op: 'add',
            tool: 'mcp__x-mod-stash__orbit',
        } as never);
        const ui = await board($);
        const texts = (await ui.findAll({})).map((n) => n.text ?? '');
        const has = (text: string) => texts.some((t) => t.includes(text));
        expect([
            (await ui.find({ key: `wind:${HERE}`, type: 'Button' }))?.text,
            has(s('busy')),
            has(s('keep-hot')),
            has(`${s('tick')} tick`),
            has(`${s('second-wind')} second wind: `),
        ]).toEqual([s('second-wind'), true, true, true, true]);
    });
});

test('a swapped store shows on every settings row', async ($, on) => {
    wind.world(on);
    await withStore(SWAPPED, async () => {
        await wind.start($);
        const ui = await pane($);
        const texts = (await ui.findAll({})).map((n) => n.text ?? '');
        const wanted = [
            `${s('keep-hot')} keep-hot`,
            `${s('afk')} afk`,
            `${s('usage-5h')} 5h bar (desktop)`,
            `${s('pitcher-pitch')} herdr joins`,
            `${s('second-wind')} second wind`,
            `${s('board-colour')} board colour`,
            `${s('usage-5h')} bars`,
            `${s('usage-5h')} bars breathe while a turn runs`,
            `${s('usage-5h')} bars breathe all the time`,
            `${s('usage-5h')} breath speed`,
            `${s('keep-hot')} stop after, hours of pings only`,
            `${s('keep-hot')} last ping, min before the reset`,
            `${s('keep-hot')} ping every, min`,
            `${s('second-wind')} wind at, % context`,
            `${s('second-wind')} notice at, % context`,
        ];
        expect(wanted.filter((w) => !texts.includes(w))).toEqual([]);
        expect(texts.filter((t) => /^\?/.test(t))).toEqual([]);
    });
});

test('with the store as it is, the knobs cards read as before', async ($, on) => {
    wind.world(on);
    await wind.start($);
    const texts = (await (await pane($)).findAll({})).map((n) => n.text ?? '');
    const wanted = [
        '🎨 board colour',
        '🔥 bars',
        '🔥 bars breathe while a turn runs',
        '🔥 bars breathe all the time',
        '🔥 breath speed',
    ];
    expect(wanted.filter((w) => !texts.includes(w))).toEqual([]);
});

test('a swapped store shows in a second wind note', async ($, on) => {
    const w = wind.world(on);
    await withStore(SWAPPED, async () => {
        w.store.set(`wind:${wind.SID}`, { at: wind.NOW, state: 'asked' });
        await wind.start($);
        await wind.say($);
        expect(w.lines.filter((l) => l.includes('second wind: dima'))).toEqual([
            expect.stringMatching(new RegExp(`^${s('second-wind')} second`)),
        ]);
    });
});

test('a second wind note asked for before the store was read goes out whole', async ($, on) => {
    const w = wind.world(on);
    w.store.set(`wind:${wind.SID}`, { at: wind.NOW, state: 'asked' });
    await wind.say($);
    expect(w.lines.filter((l) => l.includes('second wind: dima'))).toEqual([
        SENT_TEXTS['wind stash.wind.text.press'],
    ]);
});

test('a reply that ends before the store was read keeps its wait with the badge', async ($, on) => {
    const w = wind.world(on);
    on('classic.Stop', () => ({}));
    await $.classic.Stop({
        background_tasks: [
            {
                agent_type: 'helper',
                description: 'a look',
                id: 'b1',
                status: 'running',
                type: 'subagent',
            },
        ],
        last_assistant_message: 'on it',
        session_id: wind.SID,
        stop_hook_active: false,
    } as never);
    expect(w.store.get(`reply:${wind.SID}`)).toMatchObject({
        wait: 'waiting on 🐜 helper',
    });
});

test('a swapped clio badge still reaches clio by her thread name', async ($, on) => {
    const to: unknown[] = [];
    on('session.send', (_$, e) => {
        to.push(e.to);
        return { isDelivered: true };
    });
    wind.world(on);
    await withStore({ 'badge-clio': '🍇' }, async () => {
        await wind.start($);
        await $.command.run({
            args: 'c7',
            command: 'quiet-delivery-test',
        } as never);
    });
    expect(to).toEqual(['🦉 clio']);
});
