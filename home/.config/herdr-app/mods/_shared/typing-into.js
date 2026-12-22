// the terminals our mods type keys into now, a pick's, a take-back's or a push's: any other keys sent there would land
// inside Claude Code's picker, so another mod's keys wait. each mod writes its own list, herdr's shared store the door
// (FRM-757)

/** @typedef {'chat' | 'chatSends' | 'orbit'} Typer `chatSends`: his own words on their way, which another mod's line waits for */
/** @typedef {{ add: (address: string) => void, delete: (address: string) => void, has: (address: string) => boolean }} TypingInto */

/** @type {Record<Typer, string>} */
const KEYS = {
    chat: 'x-herdr-chat.typing-into',
    chatSends: 'x-herdr-chat.sending-into',
    orbit: 'x-herdr-orbit.typing-into',
};

/** @param {Typer} who @param {(key: string, value: unknown) => unknown} setShared @returns {TypingInto & { publish: () => void }} */
export function createTypingInto(who, setShared) {
    /** @type {Set<string>} */
    const into = new Set();
    const publish = () => {
        setShared(KEYS[who], [...into]);
    };
    return {
        add(address) {
            into.add(address);
            publish();
        },
        delete(address) {
            into.delete(address);
            publish();
        },
        has: (address) => into.has(address),
        /** a mod that reloaded mid-send left its terminal in the store: a new one says what it types into, nothing */
        publish,
    };
}

/**
 * who types into the terminal now, or null: every key a mod sends asks here first, whichever list the other is on
 * @param {(key: string) => unknown} shared @param {string} address @returns {Typer | null}
 */
export function typerOf(shared, address) {
    for (const who of /** @type {Typer[]} */ (Object.keys(KEYS))) {
        const into = shared(KEYS[who]);
        if (Array.isArray(into) && into.includes(address)) return who;
    }
    return null;
}

const TURN_WAIT_MS = 45_000;
const TURN_READ_MS = 250;

/**
 * one line at a time into a prompt: waits until the other mod's is out, then takes the terminal in the same step, so
 * two sends never type into one prompt
 * @param {{ isBusy: () => boolean, take: () => void, sleep: (ms: number) => Promise<unknown> }} deps
 * @returns {Promise<boolean>} false: still busy past 45 s, a dialog holds the other's send
 */
export async function takeTurn({ isBusy, take, sleep }) {
    for (let waited = 0; isBusy(); waited += TURN_READ_MS) {
        if (waited >= TURN_WAIT_MS) return false;
        await sleep(TURN_READ_MS);
    }
    take();
    return true;
}
