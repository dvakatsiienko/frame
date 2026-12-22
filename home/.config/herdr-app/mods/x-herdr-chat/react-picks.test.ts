import { beforeEach, expect, test, vi } from 'vitest';

import { reactionJoinRow as golden } from '../../../../.claude/plugin-x/mods/x-mod-stash/tests/fixtures/reaction-join-row.ts';

const files = new Map<string, string>();
type Asked = { pane: string; mine: string[] };
const overlays: {
    mod: string;
    props: Asked & { reactSeven?: Asked & { words: [string, string][] } };
}[] = [];
/** the picker's props, his seven's or the whole one's */
const askedOf = (o: (typeof overlays)[number] | undefined) =>
    o?.props.reactSeven ?? o?.props;
const said: string[] = [];
const lock = { isFree: true, now: 0 };

vi.mock('herdr', () => ({
    appHome: () => '/app',
    closeOverlay: () => null,
    home: () => '/home',
    notify: (n: { title: string }) => said.push(n.title),
    openOverlay: (o: (typeof overlays)[number]) => overlays.push(o),
    setShared: () => null,
    shared: () => null,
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
        breakLock: async () => false,
        lock: async () => lock.isFree,
        lockAge: async () => null,
        now: () => lock.now,
        read: async (path: string) => files.get(path) ?? null,
        sleep: async (ms: number) => {
            lock.now += ms;
        },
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

function chat(joined: string[] = [], isFeedRead = true, latest = 'm1') {
    const picks = createReactPicks({
        file: () => transcript,
        joinRows: () =>
            isFeedRead ? reactionRowsOf(files.get(joinFile) ?? null) : [],
        joined: () => joined,
        latestReply: () => latest,
    });
    /** opens the picker on a bubble and picks an emoji in it, its write awaited */
    const pick = async (row: { id: string }, emoji: string) => {
        picks.open(row as never, null);
        const pane = askedOf(overlays.at(-1))?.pane;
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
    said.length = 0;
    lock.isFree = true;
});

// a yes on a bubble a newer reply followed asks back, so the row says which it was at his press (FRM-729 wisp, 8 Dec)
test.each([
    ['the newest reply', 'm1', true],
    ['an older reply', 'm9', false],
])('a pick on %s marks the row so', async (_name, latest, isLatest) => {
    await chat([], true, latest).pick(reply, '🚄');
    expect(joinRows()[0]?.isLatest).toBe(isLatest);
});

test('a 👍 on an agent’s message writes one row in the golden row’s keys and kinds', async () => {
    await chat().pick(reply, '👍');
    const shape = (r: object) =>
        Object.entries(r)
            .map(([k, v]) => `${k}:${typeof v}`)
            .sort();
    expect(joinRows().map(shape)).toEqual([
        shape({ ...golden, isLatest: true }),
    ]);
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

test('a pick whose thread file stays held writes nothing and tells him', async () => {
    lock.isFree = false;
    await chat().pick(reply, '👍');
    expect(files.has(joinFile)).toBe(false);
    expect(said).toEqual(['the reaction was not saved']);
});

test('a second pick before the chat read its first back still writes the remove', async () => {
    const { pick } = chat([], false);
    await pick(reply, '👍');
    await pick(reply, '👍');
    expect(joinRows().map((r) => r.op)).toEqual(['add', 'remove']);
});

test('two chats keep both his picks on his own bubbles', async () => {
    const first = chat();
    const second = chat();
    await second.picks.load(cx as never);
    await first.pick(mine, '🎉');
    await second.pick(mine, '🚄');
    const reloaded = chat().picks;
    await reloaded.load(cx as never);
    expect(reloaded.hisOn(mine as never)).toEqual(['🎉', '🚄']);
});

// FRM-582 follow-up, dima's tick 3 Dec: his seven alone, the whole picker behind one setting
test('the smiley opens his seven with his words, the whole picker only with its setting on', () => {
    const { picks } = chat();
    picks.applySettings({ 'react.👍.label': 'good, go on' });
    picks.open(reply as never, null);
    const seven = overlays.at(-1);
    expect([seven?.mod, seven?.props.reactSeven?.words.slice(0, 2)]).toEqual([
        'x-herdr-chat',
        [
            ['🚄', '🚄'],
            ['👍', 'good, go on'],
        ],
    ]);
    picks.applySettings({ 'react.fullPicker': true });
    picks.open(reply as never, null);
    expect(overlays.at(-1)?.mod).toBe('chat-react');
});
