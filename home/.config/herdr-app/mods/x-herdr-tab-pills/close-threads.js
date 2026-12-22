// a confirmed close ends the Claude Code threads in the tab or pane before the tab goes. herdr's own close kills a
// terminal after about 1 s and leaves no archive mark, so the thread stayed listed in the Claude apps (PK-506); frame's
// `thread:stop` gives it time to leave and marks it

import {
    exec,
    hc,
    home,
    notify,
    panes,
    readTextFile,
    run,
    setShared,
    shared,
} from 'herdr';

import { closeCommand } from './pills.js';
import { SESSIONS_DIR } from './shelf-paths.js';

/** @typedef {import('./close-press.js').CloseTarget} CloseTarget */

// thread:stop waits up to 20 s for a thread to leave
const STOP_MS = 30 * 1000;
// the closes whose threads still leave: herdr drops a bar's pending work with the bar, so the next one takes them up
const CLOSING_KEY = 'x-herdr-tab-pills.closing';

/** @typedef {{ pid: number, sid: string }} Thread a live Claude Code thread and the session its archive mark goes by */
/**
 * @typedef {CloseTarget & { at: number, pids: number[], terminals: string[], threads: Thread[] }} Closing what he closed
 *   and when, every terminal and program in it then, and its threads
 */

/** @returns {Closing[]} */
const closing = () => /** @type {any} */ (shared(CLOSING_KEY)) ?? [];
/** @param {CloseTarget} a @param {CloseTarget} b */
const isSame = (a, b) =>
    'pane' in a
        ? 'pane' in b && a.pane === b.pane
        : 'tab' in b && a.tab === b.tab;
/** a tab or pane he closed whose threads still leave; a tab is out of the strip already @param {CloseTarget} target */
export const isClosing = (target) => closing().some((c) => isSame(c, target));
/** @param {Closing} half */
const forget = (half) =>
    setShared(
        CLOSING_KEY,
        closing().filter((c) => !isSame(c, half)),
    );
/** `thread:stop` for a thread told to end already: it is waited for and marked @param {Thread} thread */
const leaving = ({ pid, sid }) => ['--leaving', `${pid}:${sid}`];

/** finishes the closes a bar that is gone left half done: a layout switch or a reload during a stop */
export const resumeCloses = () => Promise.all(closing().map(resumeClose));

/**
 * a layout with no bar may have stood here for hours, the tab in reach of the picker all the while: whatever he started
 * in it since his close, or a thread that never left, keeps it open
 * @param {Closing} half
 */
async function resumeClose(half) {
    if (Date.now() - half.at > STOP_MS) {
        // asked of the threads themselves, wherever their panes are by now
        const still = await Promise.all(
            half.threads.map(async (t) => (await sessionOf(t.pid)) === t.sid),
        );
        if (still.includes(true)) return forget(half);
    }
    await stopAll(half, leaving);
    if (await hasNewcomer(half)) forget(half);
    else closeNow(half);
}

/**
 * a terminal or a program that was not there at his close, or one herdr does not tell, twice a second apart: a prompt's
 * own helper is gone by then
 * @param {Closing} half
 */
async function hasNewcomer(half) {
    const since = async () => {
        const { pids, terminals, unread } = await runningIn(half);
        return [
            ...unread,
            ...terminals.filter((t) => !half.terminals.includes(t)),
            ...pids.filter((pid) => !half.pids.includes(pid)),
        ];
    };
    const seen = await since();
    if (seen.length === 0) return false;
    await exec('sleep', ['1']);
    const still = await since();
    return seen.some((one) => still.includes(one));
}

/**
 * closes the tab or pane named, its threads stopped first; the tab leaves his view at once and the stop runs behind it.
 * a stop that fails still closes, as he asked, and says so
 * @param {CloseTarget} target
 */
export async function closeEndingThreads(target) {
    if (isClosing(target)) return;
    const { pids, terminals, threads: live } = await runningIn(target);
    // a split's pane closed a moment ago: its thread left Claude Code's list as it began to leave, and still does
    const told = closing()
        .filter((c) => 'pane' in c && panesOf(target).some(isIn(c)))
        .flatMap((c) => c.threads);
    const isTold = (/** @type {Thread} */ { pid }) =>
        told.some((t) => t.pid === pid);
    const threads = [...live.filter((t) => !isTold(t)), ...told];
    const at = Date.now();
    /** @type {Closing} */
    const half =
        'pane' in target
            ? { at, pane: target.pane, pids, terminals, threads }
            : { at, pids, tab: target.tab, terminals, threads };
    if (threads.length > 0) {
        setShared(CLOSING_KEY, [
            ...closing().filter((c) => !isSame(c, half)),
            half,
        ]);
        if ('tab' in half) run('tab.settle', { id: half.tab });
    }
    await stopAll(half, (t) => (isTold(t) ? leaving(t) : [String(t.pid)]));
    closeNow(half);
}

/** @param {Closing} half @param {(thread: Thread) => string[]} argsOf what `thread:stop` is asked for each thread */
async function stopAll(half, argsOf) {
    const failed = await Promise.all(
        half.threads.map((thread) => stopThread(argsOf(thread))),
    );
    for (const why of failed) if (why) sayUnmarked(why);
}

/** @param {Closing} half */
function closeNow(half) {
    // a program that exits takes its pane along, so the tab may be gone already
    if (panesOf(half).length > 0) run(...closeCommand(half));
    if (isClosing(half)) forget(half);
}

/** @param {string} why */
const sayUnmarked = (why) =>
    notify({
        body: `${why}: archive it there by hand`,
        level: 'error',
        title: 'a closed thread may stay in the Claude app',
    });

/** @param {CloseTarget} target @returns {(p: { pane: string, tab: string }) => boolean} */
const isIn = (target) => (p) =>
    'pane' in target ? p.pane === target.pane : p.tab === target.tab;
/** @param {CloseTarget} target */
const panesOf = (target) => panes().filter(isIn(target));

/**
 * the programs that run in the target, and the threads among them. Claude Code keeps a file per live thread by its pid, so a shell, another
 * program or a view attached to a background thread has none; a terminal on another machine (`machine/t7`) is not ours to
 * stop, its pid means nothing here
 * @param {CloseTarget} target
 */
async function runningIn(target) {
    const found = await Promise.all(
        panesOf(target).map(async ({ program, terminal, title }) => {
            if (!terminal) return {};
            if (terminal.includes('/')) return { terminal };
            const got = await hc(['get', terminal, '--json']).catch(() => null);
            if (got?.code !== 0 && program?.agent)
                sayUnmarked(`${title}: herdr did not tell its process`);
            const pids = pidsIn(got?.stdout);
            for (const pid of pids) {
                const sid = await sessionOf(pid);
                if (sid) return { pids, terminal, thread: { pid, sid } };
            }
            return { isUnread: pids.length === 0, pids, terminal };
        }),
    );
    return {
        pids: found.flatMap(({ pids = [] }) => pids),
        terminals: found.flatMap(({ terminal }) => terminal ?? []),
        threads: found.flatMap(({ thread }) => thread ?? []),
        unread: found.flatMap(({ isUnread, terminal }) =>
            isUnread && terminal ? [terminal] : [],
        ),
    };
}

/** the program in front first, then the one the terminal started with @param {string | undefined} text */
function pidsIn(text) {
    try {
        const { foreground, pid } = JSON.parse(text ?? '');
        return [...new Set([foreground?.pid, pid])].filter(Number.isInteger);
    } catch {
        return [];
    }
}

/** @param {number} pid @returns {Promise<string | null>} */
async function sessionOf(pid) {
    try {
        const file = `${home()}/${SESSIONS_DIR}/${pid}.json`;
        return JSON.parse((await readTextFile(file)) ?? '').sessionId ?? null;
    } catch {
        return null;
    }
}

/** why the stop failed, or null once the thread ended and is archived @param {string[]} args */
async function stopThread(args) {
    try {
        const out = await exec('bun', ['thread:stop', ...args], {
            cwd: `${home()}/frame`,
            timeout: STOP_MS,
        });
        return out.code === 0
            ? null
            : out.stdout.trim() || out.stderr.trim() || args.join(' ');
    } catch (error) {
        return String(error);
    }
}
