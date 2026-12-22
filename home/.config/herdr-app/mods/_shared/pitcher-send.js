// a message to a thread as its Claude's next prompt, the one way the quill and orbit push (FRM-758)

import { exec, hc } from 'herdr';

import { sendArgs } from './queued.js';
import { afterStop, isSendRunning, isStopped } from './send-retry.js';

/** @param {string} address @param {string} message */
const sendOnce = (address, message) =>
    hc(sendArgs(address, message)).catch((/** @type {unknown} */ error) => ({
        code: 1,
        stderr: String(error),
    }));

/** @param {{ stderr: string }} sent */
const notSent = (sent) =>
    `Not sent: ${sent.stderr.trim() || 'herdr refused it'}`;

/**
 * where a transcript ends now, null when it cannot be read: what a thread writes later is read whole from here
 * @param {string | null} file
 */
export async function endOf(file) {
    if (!file) return null;
    const size = await exec('stat', ['-f', '%z', file]).catch(() => null);
    const at = Number(size?.code === 0 ? size.stdout.trim() || NaN : NaN);
    return Number.isInteger(at) ? at : null;
}

/** the lines a thread wrote since `start`, null when they cannot be read @param {string} file @param {number} start */
export async function linesSince(file, start) {
    const added = await exec('tail', ['-c', `+${start + 1}`, file]).catch(
        () => null,
    );
    return added?.code === 0 ? added.stdout.split('\n') : null;
}

/**
 * @param {{ hasLanded: (lines: readonly string[], message: string) => boolean | null, sleep: (ms: number) => Promise<void> }} deps
 *   whether lines a thread wrote since the send hold the message (null: no words to match by)
 */
export function createDeliver({ hasLanded, sleep }) {
    /** the stopped send's process is gone, read a beat apart, 10 s at most @param {string} address */
    async function stoppedSendGone(address) {
        for (let i = 0; i < 20; i++) {
            // ww: an unwidened line cuts the address off a long hc path
            const ps = await exec('ps', ['-axwwo', 'command=']).catch(
                () => null,
            );
            if (ps?.code === 0 && !isSendRunning(ps.stdout, address))
                return true;
            await sleep(500);
        }
        return false;
    }

    /**
     * what came of a send nobody waits on any more: `running` past 10 s, else afterStop's answer; words left typed in
     * Claude's box get their Enter and count as landed
     * @param {string} address @param {string} message @param {string | null} file
     * @param {number | null} start where the transcript ended at the send
     * @returns {Promise<'landed' | 'lost' | 'unknown' | 'running'>}
     */
    async function cameOf(address, message, file, start) {
        if (!(await stoppedSendGone(address))) return 'running';
        // a send that landed late reaches the transcript a beat after its process ends
        await sleep(1000);
        const screen = await hc(['read', address, '--lines', '40']).catch(
            () => null,
        );
        const lines =
            file && start !== null ? await linesSince(file, start) : null;
        const what = afterStop(
            message,
            screen?.code === 0 ? screen.stdout : null,
            lines && hasLanded(lines, message),
        );
        if (what !== 'typed') return what;
        const enter = await hc(['keys', address, 'enter']).catch(() => null);
        return enter?.code === 0 ? 'landed' : 'unknown';
    }

    /**
     * a message to a thread, as its Claude's next prompt; one herdr stopped at 30 s goes again once, only when the thread
     * neither has it nor holds it typed
     * @param {string} address @param {string} message @param {string | null} file the thread it went to
     * @param {object} [on]
     * @param {(start: number | null) => void} [on.started] told right before it goes, with where the transcript ends
     * @param {() => void} [on.stopped] herdr stopped the first call, whatever came of it
     * @param {() => boolean} [on.isWanted] false once a newer press of his or a reload replaced it: asked right before each
     *   call, which then never goes
     * @returns {Promise<string | null>} why it did not go
     */
    async function deliver(
        address,
        message,
        file,
        { isWanted = () => true, started, stopped } = {},
    ) {
        const start = await endOf(file);
        if (!isWanted()) return null;
        started?.(start);
        const sent = await sendOnce(address, message);
        if (sent.code === 0) return null;
        if (!isStopped(sent.stderr)) return notSent(sent);
        stopped?.();
        const what = await cameOf(address, message, file, start);
        if (what === 'landed') return null;
        if (what !== 'lost') return notSent(sent);
        if (!isWanted()) return null;
        const again = await sendOnce(address, message);
        return again.code === 0 ? null : notSent(again);
    }

    return { cameOf, deliver };
}
