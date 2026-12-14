import { expect, mock, test } from './shared-boot.ts';

const props = {
    bodyColumns: 100,
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 12,
    scroll: { bodyRows: 40, offset: 0 },
    view: {},
};

for (const surface of ['terminal', 'desktop'] as const) {
    test(`the button flips afk on ${surface}`, async ($, on) => {
        mock.clock(on);
        mock.store(on);
        on('session.start', (_$, e) => ({ cwd: e.cwd }));
        on('ui.render', ($, e) => $.ui.resolve(e).Box({}));
        await $.session.start({ cwd: '/tmp', isInteractive: true, surface });
        const ui = await $.ui.mount({
            component: 'AbovePrompt',
            plugin: 'x-mod-stash',
            props,
            surface,
        });
        // one icon either way; the secondary chip is the state
        const before = (await ui.find({ key: 'afk' }))?.props.variant;
        await ui.press({ key: 'afk' });
        const after = (await ui.find({ key: 'afk' }))?.props.variant;
        expect([before, after]).toEqual([undefined, 'secondary']);
    });
}

test('the button flips what the store holds, even when another session flipped it since the last poll', async ($, on) => {
    mock.clock(on);
    const store = new Map<string, unknown>();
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
    on('session.start', (_$, e) => ({ cwd: e.cwd }));
    on('ui.render', ($, e) => $.ui.resolve(e).Box({}));
    await $.session.start({
        cwd: '/tmp',
        isInteractive: true,
        surface: 'terminal',
    });
    const ui = await $.ui.mount({
        component: 'AbovePrompt',
        plugin: 'x-mod-stash',
        props,
        surface: 'terminal',
    });
    store.set('afk', { at: 0, on: true });
    await ui.press({ key: 'afk' });
    expect((store.get('afk') as { on?: boolean }).on).toBe(false);
});

test('every prompt carries the local clock', async ($, on) => {
    mock.clock(on, { now: new Date(2026, 9, 7, 14, 5).getTime() });
    mock.store(on);
    const seen: (readonly string[] | undefined)[] = [];
    on('session.start', (_$, e) => ({ cwd: e.cwd }));
    on('prompt.submit', (_$, e) => {
        seen.push(e.context);
        return { text: e.text };
    });
    await $.session.start({
        cwd: '/tmp',
        isInteractive: true,
        surface: 'terminal',
    });
    await $.prompt.submit({
        origin: { kind: 'composer' },
        text: 'hi',
        wait: false,
    });
    const offset = -new Date(2026, 9, 7, 14, 5).getTimezoneOffset() / 60;
    expect(seen[0]).toContainEqual(
        `now 14:05 UTC${offset >= 0 ? '+' : ''}${offset}`,
    );
});

test('a prompt carries the away note only while afk is on', async ($, on) => {
    mock.clock(on);
    mock.store(on);
    const seen: (readonly string[] | undefined)[] = [];
    on('session.start', (_$, e) => ({ cwd: e.cwd }));
    on('ui.render', ($, e) => $.ui.resolve(e).Box({}));
    on('prompt.submit', (_$, e) => {
        seen.push(e.context);
        return { text: e.text };
    });
    await $.session.start({
        cwd: '/tmp',
        isInteractive: true,
        surface: 'terminal',
    });
    const ui = await $.ui.mount({
        component: 'AbovePrompt',
        plugin: 'x-mod-stash',
        props,
        surface: 'terminal',
    });
    await $.prompt.submit({
        origin: { kind: 'composer' },
        text: 'hi',
        wait: false,
    });
    await ui.press({ key: 'afk' });
    await $.prompt.submit({
        origin: { kind: 'composer' },
        text: 'hi again',
        wait: false,
    });
    expect(seen[0] ?? []).not.toContainEqual(expect.stringContaining('afk'));
    expect(seen[1]).toContainEqual(
        expect.stringMatching(
            /^dima is afk since \d\d:\d\d: run on your own\. anything that waits only on his hands .*\(a real-pointer click, a probe, a pick with a clear default\) is yours: do it, log it with its undo\. what he must see or decide waits for his return: .* send no ping\.$/,
        ),
    );
});

// FRM-747: a member's turn comes from clio's SendMessage, never his typing; it carries the same line
test("a member's turn a peer message starts carries the AFK line, and none while AFK is off", async ($, on) => {
    mock.clock(on);
    mock.store(on);
    const seen: (readonly string[] | undefined)[] = [];
    on('session.start', (_$, e) => ({ cwd: e.cwd }));
    on('ui.render', ($, e) => $.ui.resolve(e).Box({}));
    on('prompt.submit', (_$, e) => {
        seen.push(e.context);
        return { text: e.text };
    });
    on('turn.complete', () => ({ text: '' }));
    await $.session.start({
        cwd: '/tmp',
        isInteractive: true,
        surface: 'terminal',
    });
    const ui = await $.ui.mount({
        component: 'AbovePrompt',
        plugin: 'x-mod-stash',
        props,
        surface: 'terminal',
    });
    const peer = (text: string) =>
        $.prompt.submit({
            origin: { kind: 'peer' } as never,
            text,
            wait: false,
        });
    const end = () =>
        $.turn.complete({
            answer: '',
            durationMs: 1,
            isAborted: false,
            reason: 'answer',
            turnId: 't',
        });
    await peer('[ask] step 1?');
    await end();
    await ui.press({ key: 'afk' });
    await peer('🟢 go');
    const afk = (c: readonly string[] | undefined) =>
        (c ?? []).filter((l) => l.startsWith('dima is afk'));
    expect([afk(seen[0]), afk(seen[1])]).toEqual([
        [],
        [
            expect.stringMatching(
                /^dima is afk since \d\d:\d\d: run on your own\. .*a real-pointer click.* send no ping\.$/,
            ),
        ],
    ]);
});

test('an AFK pressed on an earlier day names its date in the line', async ($, on) => {
    const clock = mock.clock(on);
    const entries: Record<string, unknown> = {};
    on('store.get', (_$, e) => ({ value: entries[e.key] }));
    on('store.set', (_$, e) => {
        entries[e.key] = e.value;
        return { value: undefined };
    });
    on('store.delete', (_$, e) => {
        delete entries[e.key];
        return { value: undefined };
    });
    on('store.keys', () => ({ value: Object.keys(entries) }));
    const seen: (readonly string[] | undefined)[] = [];
    on('session.start', (_$, e) => ({ cwd: e.cwd }));
    on('ui.render', ($, e) => $.ui.resolve(e).Box({}));
    on('prompt.submit', (_$, e) => {
        seen.push(e.context);
        return { text: e.text };
    });
    await $.session.start({
        cwd: '/tmp',
        isInteractive: true,
        surface: 'terminal',
    });
    entries.afk = { at: clock.now() - 30 * 60 * 60 * 1000, on: true };
    await $.prompt.submit({
        origin: { kind: 'composer' },
        text: 'still away?',
        wait: false,
    });
    expect((seen[0] ?? []).filter((l) => l.startsWith('dima is afk'))).toEqual([
        expect.stringMatching(
            /^dima is afk since [A-Z][a-z]{2} \d\d \d\d:\d\d: /,
        ),
    ]);
});

test('an afk flip mid-turn reaches the next tool call once', async ($, on) => {
    mock.clock(on);
    mock.store(on);
    on('session.start', (_$, e) => ({ cwd: e.cwd }));
    on('ui.render', ($, e) => $.ui.resolve(e).Box({}));
    on('prompt.submit', (_$, e) => ({ text: e.text }));
    on('tool.call', () => ({ result: {}, text: 'done' }));
    await $.session.start({
        cwd: '/tmp',
        isInteractive: true,
        surface: 'terminal',
    });
    const ui = await $.ui.mount({
        component: 'AbovePrompt',
        plugin: 'x-mod-stash',
        props,
        surface: 'terminal',
    });
    await $.prompt.submit({
        origin: { kind: 'composer' },
        text: 'go',
        wait: false,
    });
    await ui.press({ key: 'afk' });
    const bash = () => $.tool.call({ command: 'ls', tool: 'Bash' });
    expect((await bash()).context).toContainEqual(
        expect.stringMatching(
            /^dima is afk since \d\d:\d\d: run on your own\. .* send no ping\.$/,
        ),
    );
    expect((await bash()).context ?? []).toHaveLength(0);
});
