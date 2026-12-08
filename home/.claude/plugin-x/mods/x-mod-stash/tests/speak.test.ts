import type { On } from 'claude-code';

import { POLL_MS } from '../hooks/keep-warm.ts';
import { lastContext, mobile } from './orbit-helpers.ts';
import { type Board, add, board, say, start, world } from './orbit-world.ts';
import { expect, test } from './shared-boot.ts';

test("🔊 sends the ask's text to speak's control socket", async ($, on) => {
    world(on);
    const runs: string[][] = [];
    on('process.run', (_$, e) => {
        runs.push([...e.argv]);
        return {
            value: {
                exitCode: 0,
                isStderrTruncated: false,
                isStdoutTruncated: false,
                stderr: '',
                stdout: '{"ok":true}',
            },
        };
    });
    await start($);
    const ui = await board($);
    await add($, ['name a bird', 'pelican']);
    await ui.press({ key: 'orbit:read:o1' });
    const sent = runs.find((argv) =>
        argv.includes('/home/.local/share/x-speak/control.sock'),
    );
    expect(JSON.parse(sent?.[4] ?? '{}')).toEqual({
        op: 'read',
        text: 'name a bird. pelican',
    });
});

const STATE = '/home/.local/share/x-speak/state.json';

// speak's daemon as a stub: its state file holds the given pair, every socket request is kept, `status` among them
function speakStub(on: On, state: { speaking: boolean; paused: boolean }) {
    const files: Record<string, string> = { [STATE]: JSON.stringify(state) };
    const w = world(on, files);
    const sent: Record<string, unknown>[] = [];
    on('process.run', (_$, e) => {
        const isSpeak = e.argv.some((a) => a.endsWith('x-speak/control.sock'));
        if (isSpeak) sent.push(JSON.parse(e.argv[4] ?? '{}'));
        return {
            value: {
                exitCode: 0,
                isStderrTruncated: false,
                isStdoutTruncated: false,
                stderr: '',
                stdout: '{"ok":true}',
            },
        };
    });
    const write = (next: typeof state) => {
        files[STATE] = JSON.stringify(next);
    };
    return { clock: w.clock, sent, write };
}

const playLabel = async (ui: Board, id: string) =>
    (await ui.find({ key: `orbit:pause:${id}` }))?.text;

test('the play button reads ⏸️ once speak reads, ▶️ while quiet, from its state file alone', async ($, on) => {
    const speak = speakStub(on, { paused: false, speaking: false });
    await start($);
    const ui = await board($);
    await add($, ['name a bird', 'pelican']);
    const quiet = await playLabel(ui, 'o1');
    await ui.press({ key: 'orbit:read:o1' });
    expect([quiet, await playLabel(ui, 'o1'), speak.sent]).toEqual([
        '▶️',
        '⏸️',
        [{ op: 'read', text: 'name a bird. pelican' }],
    ]);
});

test('the board draws what the file says once it lands, a pause from the keys included', async ($, on) => {
    const speak = speakStub(on, { paused: false, speaking: false });
    await start($);
    const ui = await board($);
    await add($, ['name a bird', 'pelican']);
    speak.write({ paused: false, speaking: true });
    await speak.clock.advance(POLL_MS);
    const reading = await playLabel(ui, 'o1');
    speak.write({ paused: true, speaking: true });
    await speak.clock.advance(POLL_MS);
    expect([reading, await playLabel(ui, 'o1'), speak.sent]).toEqual([
        '⏸️',
        '▶️',
        [],
    ]);
});

test('▶️ with speak quiet reads the row, asking speak nothing else', async ($, on) => {
    const speak = speakStub(on, { paused: false, speaking: false });
    await start($);
    const ui = await board($);
    await add($, ['name a bird', 'pelican']);
    await ui.press({ key: 'orbit:pause:o1' });
    expect(speak.sent).toEqual([{ op: 'read', text: 'name a bird. pelican' }]);
});

test('▶️ with speak paused resumes it, never reads anew', async ($, on) => {
    const speak = speakStub(on, { paused: true, speaking: true });
    await start($);
    const ui = await board($);
    await add($, ['name a bird', 'pelican']);
    await ui.press({ key: 'orbit:pause:o1' });
    expect([speak.sent, await playLabel(ui, 'o1')]).toEqual([
        [{ op: 'pause' }],
        '⏸️',
    ]);
});

test('⏹️ draws ▶️ at once, before the file catches up', async ($, on) => {
    const speak = speakStub(on, { paused: false, speaking: true });
    await start($);
    const ui = await board($);
    await add($, ['name a bird', 'pelican']);
    await speak.clock.advance(POLL_MS);
    const reading = await playLabel(ui, 'o1');
    await ui.press({ key: 'orbit:stop:o1' });
    expect([reading, await playLabel(ui, 'o1')]).toEqual(['⏸️', '▶️']);
});

test('a speak press keeps mobile mode on', async ($, on) => {
    const w = world(on);
    await start($);
    const ui = await board($);
    await add($, ['push FRM-1', 'yes']);
    await mobile($);
    await ui.press({ key: 'orbit:stop:o1' });
    await say($, 'hi');
    expect(lastContext(w.contexts)).toContain('asks fence');
});
