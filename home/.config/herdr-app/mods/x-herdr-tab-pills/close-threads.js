// a confirmed close ends the Claude Code threads in the tab or pane before the tab goes. herdr's own close kills a
// terminal after about 1 s and leaves no archive mark, so the thread stayed listed in the Claude apps (PK-506); frame's
// `thread:stop` gives it time to leave and marks it

import { exec, hc, home, notify, panes, readTextFile, run } from 'herdr';

import { closeCommand } from './pills.js';

/** @typedef {import('./close-press.js').CloseTarget} CloseTarget */

// thread:stop waits up to 20 s for a thread to leave
const STOP_MS = 30 * 1000;

/**
 * closes the tab or pane named, its threads stopped first; the tab leaves his view at once and the stop runs behind it.
 * a stop that fails still closes, as he asked, and says so
 * @param {CloseTarget} target
 */
export async function closeEndingThreads(target) {
    const pids = await threadPids(target);
    if (pids.length > 0) {
        if ('tab' in target) run('tab.settle', { id: target.tab });
        const failed = (await Promise.all(pids.map(stopThread))).filter(
            Boolean,
        );
        for (const why of failed)
            notify({
                body: `${why}: archive it there by hand`,
                level: 'error',
                title: 'a closed thread may stay in the Claude app',
            });
    }
    // a program that exits takes its pane along, so the tab may be gone already
    if (panesOf(target).length > 0) run(...closeCommand(target));
}

/** @param {CloseTarget} target */
const panesOf = (target) =>
    panes().filter((p) =>
        'pane' in target ? p.pane === target.pane : p.tab === target.tab,
    );

/**
 * the pids of the threads that live in the target. Claude Code keeps a file per live thread by its pid, so a shell, another
 * program or a view attached to a background thread has none
 * @param {CloseTarget} target
 */
async function threadPids(target) {
    const found = await Promise.all(
        panesOf(target).map(async ({ terminal }) => {
            const got = terminal
                ? await hc(['get', terminal, '--json']).catch(() => null)
                : null;
            for (const pid of pidsIn(got?.stdout))
                if (await isThread(pid)) return pid;
            return null;
        }),
    );
    return found.filter((pid) => pid !== null);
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

/** @param {number} pid */
const isThread = async (pid) =>
    Boolean(
        await readTextFile(`${home()}/.claude/sessions/${pid}.json`).catch(
            () => null,
        ),
    );

/** why the stop failed, or null once the thread ended and is archived @param {number} pid */
async function stopThread(pid) {
    try {
        const out = await exec('bun', ['thread:stop', String(pid)], {
            cwd: `${home()}/frame`,
            timeout: STOP_MS,
        });
        return out.code === 0
            ? null
            : out.stdout.trim() || out.stderr.trim() || `pid ${pid}`;
    } catch (error) {
        return String(error);
    }
}
