// the ticks file the deck alone writes for a session (`~/.claude/shelf/orbit-ticks/<sid>.jsonl`, one press per line), as pure steps

/** @typedef {{ id: string, verdict: 'tick' | 'replay' | 'untick', steer?: string, text?: string, pick?: string, at: number }} Press */

/**
 * one press line for an ask: its text, and its pick when it has one, so the stash acts on the pick he ticked (FRM-661);
 * an empty steer clears the one an earlier press of his brought
 * @param {{ id: string, text: string, pick: string | null }} ask @param {Press['verdict']} verdict @param {number} at @param {string} [steer]
 * @returns {Press}
 */
export const pressOf = (ask, verdict, at, steer) => ({
    at,
    id: ask.id,
    text: ask.text,
    verdict,
    ...(ask.pick ? { pick: ask.pick } : {}),
    ...(steer === undefined ? {} : { steer }),
});

/**
 * the phases' tick (rider 4d): one press naming the whole plan, in the ticks file an ask's press goes to
 * @param {string[]} phases @param {'tick' | 'untick'} verdict @param {number} at @param {string} [steer]
 */
export const planPress = (phases, verdict, at, steer) => ({
    at,
    id: 'plan',
    text: phases.join('\n'),
    verdict,
    ...(verdict === 'tick' && steer ? { steer } : {}),
});

/**
 * the ticks file after one more press: the lines the stash has not taken yet (`at` past its `herdr-read:<sid>`), then
 * the press, its `at` above every line in the file, since the stash reads only presses past the newest `at` it took;
 * JSON.stringify keeps a steer holding quotes or a newline on one line
 * @param {string | null} text
 * @param {Press} press
 * @param {number} taken
 */
export function withPress(text, press, taken) {
    let last = 0;
    const kept = (text ?? '').split('\n').filter((line) => {
        try {
            const { at, id } = JSON.parse(line);
            if (typeof at === 'number') last = Math.max(last, at);
            return typeof at === 'number' && at > taken && Boolean(id);
        } catch {
            return false;
        }
    });
    const stamped = { ...press, at: Math.max(press.at, last + 1) };
    return [...kept, JSON.stringify(stamped)]
        .map((line) => `${line}\n`)
        .join('');
}

/**
 * the presses in the ticks file the stash has not taken yet, by ask id: the deck draws them as pressed from the file
 * itself, so a press waiting on an idle thread's next turn stays ✅ however long it waits
 * @param {string | null} text
 * @param {number} taken
 * @returns {Map<string, Press['verdict']>}
 */
export function pendingPresses(text, taken) {
    /** @type {Map<string, Press['verdict']>} */
    const pending = new Map();
    for (const line of (text ?? '').split('\n')) {
        try {
            const { at, id, verdict } = JSON.parse(line);
            if (typeof at === 'number' && at > taken && id)
                pending.set(id, verdict);
        } catch {}
    }
    return pending;
}

/**
 * the rows with their presses from the ticks files, read before any of them draws: a row drawn before its file was read
 * showed a ticked ask open, and a key on it ticked again (FRM-628); new rows, never a write into the ones it is handed,
 * which may be the rows the deck draws
 * @template {{ sid: string, asks: unknown[], phases: unknown[], taken: number, pending: Map<string, Press['verdict']> }} R
 * @param {R[]} rows
 * @param {(sid: string) => Promise<string | null>} readTicks
 * @returns {Promise<R[]>}
 */
export async function withPending(rows, readTicks) {
    /** @type {R[]} */
    const read = [];
    for (const row of rows)
        read.push(
            row.asks.length || row.phases.length
                ? {
                      ...row,
                      pending: pendingPresses(
                          await readTicks(row.sid),
                          row.taken,
                      ),
                  }
                : row,
        );
    return read;
}

/**
 * the ticks file with an untaken press of the ask taken back: his second click on a ticked plain ask, before the stash
 * read it; lines the stash took are pruned as `withPress` prunes them
 * @param {string | null} text
 * @param {string} id
 * @param {number} taken
 */
export function withoutPress(text, id, taken) {
    return (text ?? '')
        .split('\n')
        .filter((line) => {
            try {
                const press = JSON.parse(line);
                return (
                    typeof press.at === 'number' &&
                    press.at > taken &&
                    Boolean(press.id) &&
                    press.id !== id
                );
            } catch {
                return false;
            }
        })
        .map((line) => `${line}\n`)
        .join('');
}

/** @typedef {{ read: (path: string) => Promise<string | null>, write: (path: string, text: string, expected: string | null) => Promise<unknown> }} TicksIo */

/**
 * rewrites the ticks file with herdr's compare-and-swap write: a file changed since the read is refused, read again and
 * rewritten from its fresh text, so no other press is lost; a second refusal is thrown
 * @param {TicksIo} io
 * @param {string} path
 * @param {(text: string | null) => string} edit
 */
export async function rewrite(io, path, edit) {
    for (let tries = 2; ; tries--) {
        const text = await io.read(path);
        try {
            return await io.write(path, edit(text), text);
        } catch (err) {
            if (tries <= 1) throw err;
        }
    }
}

/** @param {TicksIo} io @param {string} path @param {Press} press @param {number} taken */
export const savePress = (io, path, press, taken) =>
    rewrite(io, path, (text) => withPress(text, press, taken));

/** @param {TicksIo} io @param {string} path @param {string} id @param {number} taken */
export const dropPress = (io, path, id, taken) =>
    rewrite(io, path, (text) => withoutPress(text, id, taken));

/**
 * the ticks files are written one at a time: two presses in flight would each read the file before the other's write,
 * and herdr refuses the second (it writes only over the text it read), so the press flipped back. one retry covers a
 * write the stash slipped in between; a failed write never stops the next
 */
export function createTurns() {
    /** @type {Promise<unknown>} */
    let writing = Promise.resolve();
    /** @template T @param {() => Promise<T>} write @returns {Promise<T>} */
    return (write) => {
        const run = writing
            .catch(() => {})
            .then(() => write().catch(() => write()));
        writing = run;
        return run;
    };
}
