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
     * a message to a thread, as its Claude's next prompt; one herdr stopped at 30 s goes again once, only when the thread
     * neither has it nor holds it typed
     * @param {string} address @param {string} message @param {string | null} file the thread it went to
     * @param {() => void} [onStopped] herdr stopped the first call, whatever came of it
     * @param {() => boolean} [isWanted] false once a newer press of his replaced it: a stopped one then goes no second time
     * @returns {Promise<string | null>} why it did not go
     */
    return async function deliver(
        address,
        message,
        file,
        onStopped,
        isWanted = () => true,
    ) {
        // where its transcript ended at the send: whatever lands after is read whole, however much follows it
        const size = file
            ? await exec('stat', ['-f', '%z', file]).catch(() => null)
            : null;
        const sent = await sendOnce(address, message);
        if (sent.code === 0) return null;
        if (!isStopped(sent.stderr)) return notSent(sent);
        onStopped?.();
        if (!(await stoppedSendGone(address))) return notSent(sent);
        // a send that landed late reaches the transcript a beat after its process ends
        await sleep(1000);
        const screen = await hc(['read', address, '--lines', '40']).catch(
            () => null,
        );
        const start = Number(size?.code === 0 ? size.stdout.trim() : NaN);
        const added =
            file && Number.isInteger(start)
                ? await exec('tail', ['-c', `+${start + 1}`, file]).catch(
                      () => null,
                  )
                : null;
        const what = afterStop(
            message,
            screen?.code === 0 ? screen.stdout : null,
            added?.code === 0
                ? hasLanded(added.stdout.split('\n'), message)
                : null,
        );
        if (what === 'landed') return null;
        if (what === 'unknown') return notSent(sent);
        if (what === 'typed') {
            const enter = await hc(['keys', address, 'enter']).catch(
                () => null,
            );
            return enter?.code === 0 ? null : notSent(sent);
        }
        if (!isWanted()) return null;
        const again = await sendOnce(address, message);
        return again.code === 0 ? null : notSent(again);
    };
}
