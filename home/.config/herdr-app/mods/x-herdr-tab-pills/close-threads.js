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

/** @typedef {import('./close-press.js').CloseTarget} CloseTarget */

// thread:stop waits up to 20 s for a thread to leave
const STOP_MS = 30 * 1000;
// the closes whose threads still leave: herdr drops a bar's pending work with the bar, so the next one takes them up
const CLOSING_KEY = 'x-herdr-tab-pills.closing';

/** @typedef {{ pid: number, sid: string }} Thread a live Claude Code thread and the session its archive mark goes by */
/** @typedef {CloseTarget & { threads: Thread[] }} Closing */

/** @returns {Closing[]} */
const closing = () => /** @type {any} */ (shared(CLOSING_KEY)) ?? [];
/** @param {CloseTarget} a @param {CloseTarget} b */
const isSame = (a, b) =>
    'pane' in a
        ? 'pane' in b && a.pane === b.pane
        : 'tab' in b && a.tab === b.tab;
/** a tab he closed whose threads still leave: out of the strip already @param {string} id */
export const isClosing = (id) => closing().some((c) => isSame(c, { tab: id }));

/**
 * finishes the closes a bar that is gone left half done: a layout switch or a reload during a stop. their threads were
 * told to end already, so each is only waited for and marked, never told twice
 */
export const resumeCloses = () =>
    Promise.all(
        closing().map((half) =>
            endThenClose(half, ({ sid }) => ['--leaving', sid]),
        ),
    );

/**
 * closes the tab or pane named, its threads stopped first; the tab leaves his view at once and the stop runs behind it.
 * a stop that fails still closes, as he asked, and says so
 * @param {CloseTarget} target
 */
export async function closeEndingThreads(target) {
    const threads = await liveThreads(target);
    /** @type {Closing} */
    const half =
        'pane' in target
            ? { pane: target.pane, threads }
            : { tab: target.tab, threads };
    if (threads.length > 0) {
        setShared(CLOSING_KEY, [
            ...closing().filter((c) => !isSame(c, half)),
            half,
        ]);
        if ('tab' in half) run('tab.settle', { id: half.tab });
    }
    await endThenClose(half, ({ pid }) => [String(pid)]);
}

/** @param {Closing} half @param {(thread: Thread) => string[]} argsOf what `thread:stop` is asked for each thread */
async function endThenClose(half, argsOf) {
    const failed = await Promise.all(
        half.threads.map((thread) => stopThread(argsOf(thread))),
    );
    for (const why of failed) if (why) sayUnmarked(why);
    // a program that exits takes its pane along, so the tab may be gone already
    if (panesOf(half).length > 0) run(...closeCommand(half));
    if (closing().some((c) => isSame(c, half)))
        setShared(
            CLOSING_KEY,
            closing().filter((c) => !isSame(c, half)),
        );
}

/** @param {string} why */
const sayUnmarked = (why) =>
    notify({
        body: `${why}: archive it there by hand`,
        level: 'error',
        title: 'a closed thread may stay in the Claude app',
    });

/** @param {CloseTarget} target */
const panesOf = (target) =>
    panes().filter((p) =>
        'pane' in target ? p.pane === target.pane : p.tab === target.tab,
    );

/**
 * the threads that live in the target. Claude Code keeps a file per live thread by its pid, so a shell, another
 * program or a view attached to a background thread has none; a terminal on another machine (`machine/t7`) is not ours to
 * stop, its pid means nothing here
 * @param {CloseTarget} target
 */
async function liveThreads(target) {
    const found = await Promise.all(
        panesOf(target).map(async ({ program, terminal, title }) => {
            if (!terminal || terminal.includes('/')) return null;
            const got = await hc(['get', terminal, '--json']).catch(() => null);
            if (got?.code !== 0 && program?.agent)
                sayUnmarked(`${title}: herdr did not tell its process`);
            for (const pid of pidsIn(got?.stdout)) {
                const sid = await sessionOf(pid);
                if (sid) return { pid, sid };
            }
            return null;
        }),
    );
    return found.filter((thread) => thread !== null);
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
        const file = `${home()}/.claude/sessions/${pid}.json`;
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
