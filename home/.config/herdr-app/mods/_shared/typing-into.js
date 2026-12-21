// the terminals our mods type keys into now, a pick's, a take-back's or a push's: any other keys sent there would land
// inside Claude Code's picker, so another mod's keys wait. each mod writes its own list, herdr's shared store the door
// (FRM-757)

/** @typedef {'chat' | 'orbit'} Typer */
/** @typedef {{ add: (address: string) => void, delete: (address: string) => void, has: (address: string) => boolean }} TypingInto */

/** @type {Record<Typer, string>} */
const KEYS = {
    chat: 'x-herdr-chat.typing-into',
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

/** that mod types into the terminal now @param {Typer} who @param {(key: string) => unknown} shared @param {string} address */
export function isTypedInto(who, shared, address) {
    const into = shared(KEYS[who]);
    return Array.isArray(into) && into.includes(address);
}
