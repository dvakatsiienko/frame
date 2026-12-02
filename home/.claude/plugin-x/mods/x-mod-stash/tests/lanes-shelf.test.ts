import type { On } from 'claude-code';

import { LANES_SHELF } from './lanes-shelf.ts';
import { movedFile } from './moved-file.ts';
import { type Engine, expect, mock, test } from './shared-boot.ts';
import { THREADS_FILE, recordOf, threadsFile } from './threads.ts';

// the writer's half of the lanes.json contract (FRM-659): the stash writes exactly the fields the shared fixture holds,
// no more and no fewer, so the deck's reader test runs against the shape this mod really writes
const SID = 's1s1s1s1-shelf';
const PID = 4343;
const FILE = '/home/.claude/shelf/lanes.json';
const LOCK = `${FILE}.lock`;

// another clio thread writing the same file: it waits on the lock dir, or slips its write in just before ours lands when
// nothing holds the lock; `isHeld` is a lock that thread never gives back
type Peer = { isHeld?: boolean; lane?: object };
function world(on: On, peer: Peer = {}) {
    const dirs = new Set<string>(peer.isHeld ? [LOCK] : []);
    const peerWrites = () => {
        if (!peer.lane) return;
        const body = JSON.parse(files[FILE] ?? '{"lanes":[]}');
        files[FILE] = JSON.stringify({ lanes: [...body.lanes, peer.lane] });
        peer.lane = undefined;
    };
    const files: Record<string, string> = {
        [`/home/.claude/sessions/${PID}.json`]: JSON.stringify({
            name: '🦉 clio',
            pid: PID,
            sessionId: SID,
        }),
        [THREADS_FILE]: threadsFile([
            { pid: PID, sessionId: SID, ...recordOf('🦉 clio') },
        ]),
    };
    mock.clock(on, { now: new Date(2026, 10, 19, 14, 30).getTime() });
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
    on('session.id', () => ({ value: SID }));
    on('env.get', () => ({ value: '/home' }));
    on('ui.log', () => ({ value: undefined }));
    on('session.start', (_$, e) => ({ cwd: e.cwd }));
    on('session.repo', () => ({
        value: { internal: false, name: null, remote: null, root: '/tmp' },
    }));
    on('process.run', (_$, e) => {
        const [cmd, , , to] = e.argv;
        const dir = String(e.argv.at(-1));
        let exitCode = 0;
        if (cmd === 'mv' && to === FILE && !dirs.has(LOCK)) peerWrites();
        movedFile(files, e.argv);
        if (cmd === 'mkdir' && e.argv[1] !== '-p') {
            exitCode = dirs.has(dir) ? 1 : 0;
            dirs.add(dir);
        }
        if (cmd === 'rmdir' && dir === LOCK) {
            dirs.delete(dir);
            peerWrites();
        }
        return {
            value: {
                exitCode,
                isStderrTruncated: false,
                isStdoutTruncated: false,
                stderr: '',
                stdout: e.argv[0] === 'ps' ? `${PID}` : '',
            },
        };
    });
    on('fs.list', (_$, e) => ({
        value:
            e.path === '/home/.claude/sessions'
                ? [
                      {
                          isLink: false,
                          kind: 'file' as const,
                          mtimeMs: 0,
                          name: `${PID}.json`,
                          size: 1,
                      },
                  ]
                : [],
    }));
    on('fs.read', (_$, e) =>
        e.path in files
            ? { value: files[e.path] ?? '' }
            : { deny: 'no such file' },
    );
    on('fs.exists', (_$, e) => ({ value: e.path in files }));
    on('fs.write', (_$, e) => {
        files[e.path] = e.text;
        return { value: undefined };
    });
    on('tool.register', (_$, e) => ({
        value: { tool: `mcp__x-mod-stash__${e.name}` },
    }));
    on('tool.call', () => ({ result: {}, text: 'done' }));
    return files;
}

const glide = ($: Engine, input: Record<string, unknown>) =>
    $.tool.call({
        op: 'glide',
        tool: 'mcp__x-mod-stash__orbit',
        ...input,
    } as never);

const keysOf = (rows: object[]) => new Set(rows.flatMap((r) => Object.keys(r)));

test('every field the stash writes to lanes.json is in the shared fixture', async ($, on) => {
    const files = world(on);
    await $.session.start({
        cwd: '/tmp',
        isInteractive: true,
        surface: 'desktop',
    });
    await glide($, {
        act: 'create',
        items: [{ text: 'one', ticket: 'FRM-1' }, { text: 'two' }],
        // a title naming a ticket makes the lane's own ticket field
        title: 'herdr — FRM-1 kept',
    });
    await glide($, {
        act: 'link',
        id: 'l1',
        role: 'codie',
        session: 'bf1baf60-cda2-4d56-bde4-9b6a23b29840',
    });
    await glide($, { act: 'step', current: 1, id: 'l1' });
    await glide($, {
        act: 'create',
        items: [{ text: 'three' }],
        title: 'ended',
    });
    await glide($, { act: 'end', id: 'l2' });
    const written = (JSON.parse(files[FILE] ?? '{}') as typeof LANES_SHELF)
        .lanes;
    const shelf = LANES_SHELF.lanes;
    const sorted = (keys: Set<string>) => [...keys].sort();
    expect([
        written.length,
        sorted(keysOf(written)),
        sorted(keysOf(written.flatMap((l) => l.items))),
    ]).toEqual([
        2,
        sorted(keysOf(shelf)),
        sorted(keysOf(shelf.flatMap((l) => l.items))),
    ]);
});

const startClio = ($: Engine) =>
    $.session.start({ cwd: '/tmp', isInteractive: true, surface: 'desktop' });
const PEER_LANE = { ...LANES_SHELF.lanes[1], id: 'l9', title: 'the peer lane' };
const laneIds = (files: Record<string, string>) =>
    (JSON.parse(files[FILE] ?? '{"lanes":[]}') as typeof LANES_SHELF).lanes
        .map((l) => l.id)
        .sort();

test('a lane another session writes during this write stays in the file', async ($, on) => {
    const files = world(on, { lane: PEER_LANE });
    await startClio($);
    await glide($, { act: 'create', items: [{ text: 'one' }], title: 'mine' });
    expect(laneIds(files)).toEqual(['l1', 'l9']);
});

test('a lanes lock another session never gives back refuses the write, the file untouched', async ($, on) => {
    const files = world(on, { isHeld: true });
    await startClio($);
    const made = await glide($, {
        act: 'create',
        items: [{ text: 'one' }],
        title: 'mine',
    });
    expect([
        JSON.stringify(made).includes('another session holds its lock'),
        FILE in files,
    ]).toEqual([true, false]);
});
