import type { On } from 'claude-code';

import { resetObject, serial } from '../hooks/util.ts';
import { type Engine, expect, mock, test } from './shared-boot.ts';

const PEER = 'c3c3c3c3-0000';
const TOOL = 'mcp__x-mod-stash__orbit';

// a session whose orbit holds an ask, beside a peer whose stash mirrored one; `/clear` and `/resume` hand the process
// a new conversation id
async function session($: Engine, on: On) {
    mock.clock(on);
    // a store in memory the test reads back
    const store = new Map<string, unknown>([
        [`asks:${PEER}`, { asks: ['a peer ask'], at: 0, label: 'frame' }],
    ]);
    const state = new Map<string, unknown>();
    on('state.get', (_$, e) => ({
        value: { value: state.get(e.key), version: state.has(e.key) ? 1 : 0 },
    }));
    on('state.set', (_$, e) => {
        state.set(e.key, e.value);
        return { value: { isSet: true, version: 2 } };
    });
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
    let sid = 'a1a1a1a1-0000';
    on('session.id', () => ({ value: sid }));
    on('env.get', () => ({ value: '/home' }));
    on('session.repo', () => ({ value: null }));
    on('session.start', (_$, e) => ({ cwd: e.cwd }));
    on('tool.register', (_$, e) => ({
        value: { tool: `mcp__x-mod-stash__${e.name}` },
    }));
    const world = {
        asks: () => (state.get('orbit') as { asks: unknown[] }).asks.length,
        // what the engine does inside the command, once it is on the new id
        onCommand: undefined as (() => Promise<unknown>) | undefined,
        orbit: () =>
            state.get('orbit') as {
                asks: { id: string }[];
                plan?: { lines: string[] };
            },
        // the engine moves to a new conversation id, as a /clear does before its session.end
        setSid: (next: string) => {
            sid = next;
        },
        store,
    };
    on('command.run', async (_$, e) => {
        if (e.command === 'clear' || e.command === 'resume')
            sid = `${e.command}-0000`;
        await world.onCommand?.();
        return { text: '' };
    });
    on('ui.render', ($, e) => $.ui.resolve(e).Box({}));
    on('session.end', (_$, e) => e);
    await $.session.start({
        cwd: '/tmp',
        isInteractive: true,
        surface: 'terminal',
    });
    await $.tool.call({
        asks: [
            { area: 'mods', pick: 'yes', text: 'ship it', why: 'a test ask' },
        ],
        op: 'add',
        tool: TOOL,
    } as never);
    return world;
}

const run = ($: Engine, command: 'clear' | 'resume') =>
    $.command.run({
        args: '',
        command,
        origin: { kind: 'composer' },
        presentation: { columns: 80, isFullscreen: false },
    });

for (const command of ['clear', 'resume'] as const)
    test(`/${command} empties orbit in the same turn`, async ($, on) => {
        const s = await session($, on);
        const before = s.asks();
        await run($, command);
        expect([before, s.asks()]).toEqual([1, 0]);
    });

// the engine is on the resumed id by then: an empty save deleted that conversation's kept copy (the hunt's bugs-cc 43)
test('/resume draws the resumed conversation as it was kept, its copy still stored', async ($, on) => {
    const s = await session($, on);
    const kept = {
        at: 0,
        orbit: {
            asks: [{ id: 'o4', pick: 'yes', text: 'the resumed ask' }],
            next: 5,
            plan: { at: 2, lines: ['its next move'] },
            turns: 3,
        },
    };
    s.store.set('kept:resume-0000', kept);
    s.onCommand = () =>
        $.session.end({
            reason: 'resume',
            sessionId: 'a1a1a1a1-0000',
        } as never);
    await run($, 'resume');
    const copy = s.store.get('kept:resume-0000') as typeof kept | undefined;
    expect([
        s.orbit().asks.map((a) => a.id),
        s.orbit().plan?.lines,
        copy?.orbit.asks.map((a) => a.id),
        s.store.has('asks:resume-0000'),
    ]).toEqual([['o4'], ['its next move'], ['o4'], true]);
});

test('/clear drops every key the old conversation kept', async ($, on) => {
    const s = await session($, on);
    const old = 'a1a1a1a1-0000';
    for (const key of ['reply:', 'context:', 'model:', 'hot:'])
        s.store.set(key + old, { at: 0 });
    await run($, 'clear');
    expect([...s.store.keys()].filter((k) => k.includes(old))).toEqual([]);
});

test("/clear leaves another session's asks in the store", async ($, on) => {
    const s = await session($, on);
    await run($, 'clear');
    expect(s.store.get(`asks:${PEER}`)).toEqual({
        asks: ['a peer ask'],
        at: 0,
        label: 'frame',
    });
});

test('after a session.end of reason clear, the next write keys on the new conversation id', async ($, on) => {
    const s = await session($, on);
    s.setSid('b2b2b2b2-0000');
    await $.session.end({
        reason: 'clear',
        sessionId: 'a1a1a1a1-0000',
    } as never);
    await $.tool.call({
        asks: [
            {
                area: 'mods',
                pick: 'yes',
                text: 'ship the next one',
                why: 'a test ask',
            },
        ],
        op: 'add',
        tool: TOOL,
    } as never);
    expect([
        s.store.has('asks:b2b2b2b2-0000'),
        s.store.has('asks:a1a1a1a1-0000'),
    ]).toEqual([true, false]);
});

test('an object back to what it loaded with loses the keys it gained', () => {
    const kept: Record<string, unknown> = { gained: 1, n: 2 };
    resetObject(kept, { n: 0 });
    expect(kept).toEqual({ n: 0 });
});

test('a lock given back runs the next job past one that never ends', async () => {
    const locked = serial();
    void locked(() => new Promise(() => {}));
    locked.reset();
    expect(await locked(async () => 'ran')).toBe('ran');
});
