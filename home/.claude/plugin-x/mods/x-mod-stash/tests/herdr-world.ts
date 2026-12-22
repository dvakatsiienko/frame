import type { On } from 'claude-code';

import { AGENT_LINE, SENT_LINES } from '../hooks/his-messages.ts';
import { QUEUED, SKILL_LISTINGS } from '../hooks/joins-send.ts';
import { HIS_LINES } from '../hooks/reaction-record.ts';
import { TOUCH_READ } from '../hooks/script-line.ts';
import { BREAK_LOCK } from '../hooks/shelf-lock.ts';
import { storeRead } from './emoji-store.ts';
import { fileRow, hostStore, processAnswer } from './fake-host.ts';
import { heldReader } from './held-reader.ts';
import { type Engine, mock } from './shared-boot.ts';

// one thread's world for herdr's shelf files: its state file, its join file, its turns (FRM-568, FRM-584)
export const TOOL = 'mcp__x-mod-stash__orbit';
export const DIR = '/home/.claude/shelf/herdr-state';
export const A = 'a1a1a1a1-0000';
export const B = 'b2b2b2b2-0000';
const START = 'Sun Oct  4 21:00:00 2026';

// one session, pid 100, with a disk the test reads back: `write` lands in two halves, as a big write can, and a reader
// looks at A's file between them, so it meets half a file unless the writer renames a whole one into place
// `now`: when the test starts, in place of hours of polls; `pollMs`: a slower poll for a row that must cross them
export async function session(
    $: Engine,
    on: On,
    { now = 0, pollMs }: { now?: number; pollMs?: number } = {},
) {
    const clock = mock.clock(on, { now });
    const store = new Map<string, unknown>();
    const files = new Map<string, string>();
    const mtimes = new Map<string, number>();
    const alive = new Set([100]);
    const midway: string[] = [];
    const dirs = new Set<string>();
    // his last touch of the Mac, as its device log names it; none unless a row sets it
    const mac = { touchedAt: undefined as number | undefined };
    // destinations a rename fails on, as a full or read-only shelf would
    const failMv = new Set<string>();
    // each prompt's model-only context, and each tool result's
    const contexts: string[][] = [];
    const logs: string[] = [];
    const state = new Map<string, unknown>();
    // the mod's own prompts' texts, a ping's included, in order
    const sent: string[] = [];
    // his prompts as they went on, a fold on top
    const typed: string[] = [];
    // the prompts a hook below drops, by how their text opens
    const dropped = new Set<string>();
    // his messages the mod sent as his own prompts, by their words, in order; `sends.isHeld` keeps each in the queue until the
    // test answers it
    const sends = {
        answers: [] as ((isDropped: boolean) => void)[],
        isHeld: false,
        // the engine refuses each
        isRefused: false,
        // a tool call that runs until the test ends it
        onCall: undefined as undefined | (() => Promise<void>),
        // what happens while the mod waits for the queue, which a promise makes longer
        onQueue: undefined as undefined | (() => Promise<void> | undefined),
        // 1: the transcript never showed them queued
        queueCode: 0,
        // 1: the search for the skills he may run failed
        skillsCode: 0,
        texts: [] as string[],
    };
    on('prompt.submit', async (_$, e) => {
        if (e.origin?.kind === 'plugin' && e.origin.asUser) {
            if (sends.isRefused) throw new Error('refused');
            sends.texts.push(e.text);
            if (!sends.isHeld) return { text: e.text };
            const isDropped = await new Promise<boolean>((resolve) => {
                sends.answers.push(resolve);
            });
            return isDropped
                ? { drop: 'removed from the queue before it ran' }
                : { text: e.text };
        }
        if ([...dropped].some((head) => e.text.startsWith(head)))
            return { drop: 'a hook below' };
        if (e.origin?.kind === 'plugin') sent.push(e.text);
        contexts.push([...(e.context ?? [])]);
        typed.push(e.text);
        return { text: e.text };
    });
    on('tool.call', async () => {
        await sends.onCall?.();
        return { result: {}, text: 'done' };
    });
    on('turn.complete', () => ({ text: '' }));
    on('turn.start', (_$, e) => ({ turnId: e.turnId }));
    on('classic.Stop', () => ({}));
    on('skill.prompt', (_$, e) => ({ text: e.text }));
    on('state.get', (_$, e) => ({
        value: { value: state.get(e.key), version: state.has(e.key) ? 1 : 0 },
    }));
    on('state.set', (_$, e) => {
        state.set(e.key, e.value);
        return { value: { isSet: true, version: 2 } };
    });
    // each key the mod read, in order
    const reads: string[] = [];
    // a full or read-only store refuses a delete, or a read or write of a key under this prefix
    const refused = { getPrefix: '', isDelete: false, setPrefix: '' };
    hostStore(on, store, (op, key) => {
        if (op === 'get') reads.push(key);
        const { getPrefix, isDelete, setPrefix } = refused;
        if (op === 'get' && getPrefix && key.startsWith(getPrefix))
            return 'the store is busy';
        return (op === 'delete' && isDelete) ||
            (op === 'set' && setPrefix && key.startsWith(setPrefix))
            ? 'the store is read-only'
            : undefined;
    });
    on('env.get', (_$, e) => ({
        value:
            pollMs !== undefined && e.name === 'X_STASH_POLL_MS'
                ? String(pollMs)
                : '/home',
    }));
    on('fs.write', async (_$, e) => {
        files.set(e.path, e.text.slice(0, e.text.length >> 1));
        const seen = files.get(`${DIR}/${A}.json`);
        if (seen !== undefined) midway.push(seen);
        files.set(e.path, e.text);
        mtimes.set(e.path, clock.now());
        return { value: undefined };
    });
    // a folder exists while a file or a dir sits under it
    on('fs.exists', (_$, e) => ({
        value:
            files.has(e.path) ||
            dirs.has(e.path) ||
            [...files.keys(), ...dirs].some((p) => p.startsWith(`${e.path}/`)),
    }));
    on('fs.stat', (_$, e) =>
        dirs.has(e.path)
            ? {
                  value: {
                      isLink: false,
                      kind: 'dir' as const,
                      mtimeMs: mtimes.get(e.path) ?? clock.now(),
                      size: 1,
                  },
              }
            : files.has(e.path)
              ? {
                    value: {
                        isLink: false,
                        kind: 'file' as const,
                        mtimeMs: mtimes.get(e.path) ?? 0,
                        size: 1,
                    },
                }
              : { deny: 'ENOENT' },
    );
    on('fs.read', (_$, e) =>
        files.has(e.path)
            ? { value: files.get(e.path) ?? '' }
            : storeRead(e.path),
    );
    on('fs.list', (_$, e) => ({
        value: [...files.keys()]
            .filter((f) => f.startsWith(`${e.path}/`))
            .map((f) => fileRow(f.slice(e.path.length + 1))),
    }));
    // a test's tap before each command, to land a peer's move between two of this session's
    const taps: { run?: (argv: readonly string[]) => void } = {};
    heldReader(on, (argv) =>
        (argv.at(-1) ?? '')
            .split(',')
            .filter((p) => alive.has(Number(p)))
            .join('\n'),
    );
    on('process.run', (_$, e) => {
        taps.run?.(e.argv);
        const [cmd, ...args] = e.argv;
        // the transcript a reaction reads his messages from: the newest of this id under the projects dir, whole
        if (cmd === 'sh' && args[1] === HIS_LINES) {
            const path = [...files.keys()].find(
                (f) =>
                    f.startsWith('/home/.claude/projects/') &&
                    f.endsWith(`/${String(args.at(-1))}.jsonl`),
            );
            return processAnswer(path ? (files.get(path) ?? '') : '');
        }
        if (cmd === 'sh' && args[1] === TOUCH_READ) {
            if (mac.touchedAt === undefined) return processAnswer('');
            const t = new Date(mac.touchedAt);
            const day = [t.getFullYear(), t.getMonth() + 1, t.getDate()];
            const time = [t.getHours(), t.getMinutes(), t.getSeconds()];
            return processAnswer(
                `1 6 ${day.join('-')} ${time.join(':')}.000000\n`,
            );
        }
        // the queue holds what the loop sent; the transcript's own lines are the test's to write
        if (cmd === 'sh' && args[1] === QUEUED) {
            const answer = processAnswer('', sends.queueCode);
            const held = sends.onQueue?.();
            return held ? held.then(() => answer) : answer;
        }
        if (
            cmd === 'sh' &&
            (args[1] === SENT_LINES || args[1] === SKILL_LISTINGS)
        ) {
            if (args[1] === SKILL_LISTINGS && sends.skillsCode)
                return processAnswer('', sends.skillsCode);
            return processAnswer(
                files.get(
                    `/home/.claude/projects/p/${String(args.at(-1))}.jsonl`,
                ) ?? '',
            );
        }
        // the agent's reply a yes lands on: its transcript line by uuid
        if (cmd === 'sh' && args[1] === AGENT_LINE) {
            const [sid, uuid] = [String(args[4]), String(args[5])];
            const path = [...files.keys()].find(
                (f) =>
                    f.startsWith('/home/.claude/projects/') &&
                    f.endsWith(`/${sid}.jsonl`),
            );
            const lines = (path ? (files.get(path) ?? '') : '')
                .split('\n')
                .filter(
                    (l) =>
                        l.includes(`"uuid":"${uuid}"`) &&
                        l.includes('"type":"assistant"'),
                );
            return processAnswer(lines[0] ?? '');
        }
        // a stale lock dir broken and taken, its age read again as the real one does
        if (cmd === 'sh' && args[1] === BREAK_LOCK) {
            const lock = String(args[3]);
            const age = Number(args[4]) - (mtimes.get(lock) ?? 0) / 1000;
            if (!dirs.has(lock) || age < Number(args[5]))
                return processAnswer('', 1);
            mtimes.set(lock, clock.now());
            return processAnswer('');
        }
        if (cmd === 'sh') return processAnswer(`100\n${START}\n`);
        if (cmd === 'id')
            return processAnswer('dima:*:501:20::0:0:Dima:/home:/bin/zsh\n');
        if (cmd === 'mv' && dirs.has(String(args[0]))) {
            dirs.delete(String(args[0]));
            dirs.add(String(args.at(-1)));
            return processAnswer('');
        }
        if (cmd === 'mv') {
            const [from, to] = args.slice(1);
            const text = files.get(String(from));
            if (text === undefined || !to || failMv.has(to))
                return processAnswer('', 1);
            files.delete(String(from));
            files.set(to, text);
            return processAnswer('');
        }
        if (cmd === 'rm') {
            files.delete(String(args.at(-1)));
            return processAnswer('');
        }
        // a lock dir: a plain mkdir fails on one that exists, as herdr's held lock would
        if (cmd === 'mkdir') {
            const dir = String(args.at(-1));
            if (args[0] !== '-p' && dirs.has(dir)) return processAnswer('', 1);
            dirs.add(dir);
            mtimes.set(dir, clock.now());
            return processAnswer('');
        }
        if (cmd === 'rmdir') {
            dirs.delete(String(args.at(-1)));
            return processAnswer('');
        }
        if (cmd === 'ps')
            return processAnswer('', alive.has(Number(args.at(-1))) ? 0 : 1);
        return processAnswer('', 1);
    });
    let sid = A;
    on('session.id', () => ({ value: sid }));
    on('session.repo', () => ({ value: null }));
    on('session.start', (_$, e) => ({ cwd: e.cwd }));
    // each tool's description as it last registered
    const tools = new Map<string, string>();
    on('tool.register', (_$, e) => {
        tools.set(e.name, e.description);
        return { value: { tool: `mcp__x-mod-stash__${e.name}` } };
    });
    on('ui.render', ($, e) => $.ui.resolve(e).Box({}));
    on('ui.log', (_$, e) => {
        logs.push(e.text);
        return { value: undefined };
    });
    on('session.end', (_$, e) => e);
    await $.session.start({
        cwd: '/tmp',
        isInteractive: true,
        surface: 'terminal',
    });
    return {
        alive,
        clock,
        contexts,
        dirs,
        dropped,
        failMv,
        files,
        logs,
        mac,
        midway,
        mtimes,
        read: (id: string) => {
            const text = files.get(`${DIR}/${id}.json`);
            return text === undefined ? undefined : JSON.parse(text);
        },
        reads,
        refused,
        sends,
        sent,
        setSid: (next: string) => {
            sid = next;
        },
        state,
        store,
        taps,
        tools,
        typed,
    };
}

// FRM-584: herdr's chatter appends the messages dima joins to a thread, one row a line; the thread hands them into its
// next turn and herdr reads `joined` only once that turn completed
export const JOINS = `/home/.claude/shelf/herdr-joins/${A}.jsonl`;
export const BACK = `/home/.claude/shelf/herdr-joins/back/${A}.jsonl`;
export const row = (id: string, text: string) =>
    `${JSON.stringify({ id, text })}\n`;
export const say = ($: Engine, text = 'go') =>
    $.prompt.submit({ origin: { kind: 'composer' }, text, wait: false });
export const step = async ($: Engine) =>
    ((await $.tool.call({ command: 'ls', tool: 'Bash' })).context ?? []).join(
        '\n',
    );
export const endTurn = ($: Engine, isAborted = false) =>
    $.turn.complete({
        answer: '',
        durationMs: 1,
        isAborted,
        reason: isAborted ? 'aborted' : 'answer',
        turnId: 't',
    });
export const said = (s: { contexts: string[][] }) =>
    s.contexts.flat().filter((l) => /^(?:🍕 dima wrote|🎚️)/u.test(l));
