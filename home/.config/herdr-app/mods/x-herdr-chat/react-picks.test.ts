import { beforeEach, expect, test, vi } from 'vitest';

import { reactionJoinRow as golden } from '../../../../.claude/plugin-x/mods/x-mod-stash/tests/fixtures/reaction-join-row.ts';

const files = new Map<string, string>();
const overlays: { props: { pane: string; mine: string[] } }[] = [];

vi.mock('herdr', () => ({
    appHome: () => '/app',
    home: () => '/home',
    openOverlay: (o: (typeof overlays)[number]) => overlays.push(o),
}));
vi.mock('fs/promises', () => ({
    mkdir: async () => {},
    readFile: async (path: string) => {
        const text = files.get(path);
        if (text === undefined) throw new Error('ENOENT');
        return text;
    },
    writeFile: async (path: string, text: string) => {
        files.set(path, text);
    },
}));
vi.mock('./join-io.js', () => ({
    joinIo: {
        lock: async () => true,
        lockAge: async () => null,
        now: () => 0,
        read: async (path: string) => files.get(path) ?? null,
        sleep: async () => {},
        unlock: async () => {},
        write: async (path: string, text: string) => {
            files.set(path, text);
        },
    },
    newId: () => `n${files.size}`,
}));

const { reactionRowsOf } = await import('./his-reactions.js');
const { createReactPicks } = await import('./react-picks.js');

const transcript = '/home/.claude/projects/p/s1.jsonl';
const joinFile = '/home/.claude/shelf/herdr-joins/s1.jsonl';
const reply = { id: 'm1', kind: 'reply', text: 'I can push the riders now' };
const mine = { id: 'm2', kind: 'mine', text: 'go on' };
const cx = { notify: () => {} };

function chat(joined: string[] = []) {
    const picks = createReactPicks({
        file: () => transcript,
        joinRows: () => reactionRowsOf(files.get(joinFile) ?? null),
        joined: () => joined,
    });
    /** opens the picker on a bubble and picks an emoji in it, its write awaited */
    const pick = async (row: { id: string }, emoji: string) => {
        picks.open(row as never, null);
        const pane = overlays.at(-1)?.props.pane;
        let written: unknown = null;
        picks.heard(
            {
                at: Date.now() + overlays.length,
                emoji,
                pane,
                target: row.id,
                text: '',
            },
            {
                ...cx,
                spawn: (f: (cx: unknown) => unknown) => {
                    written = f(cx);
                },
            } as never,
        );
        await written;
    };
    return { pick, picks };
}
const joinRows = () =>
    (files.get(joinFile) ?? '')
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line));

beforeEach(() => {
    files.clear();
    overlays.length = 0;
});

test('a 👍 on an agent’s message writes one row in the golden row’s keys and kinds', async () => {
    await chat().pick(reply, '👍');
    const shape = (r: object) =>
        Object.entries(r).map(([k, v]) => `${k}:${typeof v}`);
    expect(joinRows().map(shape)).toEqual([shape(golden)]);
    expect(joinRows()[0]).toMatchObject({
        emoji: '👍',
        kind: 'reaction',
        messageId: 'm1',
        op: 'add',
    });
});

test('a second 👍 no turn took yet writes its remove and leaves the bubble', async () => {
    const { pick, picks } = chat();
    await pick(reply, '👍');
    await pick(reply, '👍');
    expect(joinRows().map((r) => r.op)).toEqual(['add', 'remove']);
    expect(picks.hisOn(reply as never)).toEqual([]);
});

test('a 👍 a turn joined stays, and a second pick writes nothing', async () => {
    await chat().pick(reply, '👍');
    const { pick, picks } = chat([joinRows()[0].id]);
    await pick(reply, '👍');
    expect(joinRows()).toHaveLength(1);
    expect(picks.hisOn(reply as never)).toEqual(['👍']);
});

test('his reaction on his own bubble is drawn, writes no join row, and is drawn after a reload', async () => {
    const { pick, picks } = chat();
    await pick(mine, '🎉');
    expect(picks.hisOn(mine as never)).toEqual(['🎉']);
    expect(files.has(joinFile)).toBe(false);
    const reloaded = chat().picks;
    await reloaded.load(cx as never);
    expect(reloaded.hisOn(mine as never)).toEqual(['🎉']);
});
