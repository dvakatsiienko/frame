// the terminals the chat types keys into now, a pick's or a take-back's: any other keys sent there would land inside
// Claude Code's picker, so a send from any mod waits. the chat is the one writer, herdr's shared store the door
// (FRM-757)

const TYPING_KEY = 'x-herdr-chat.typing-into';

/** @typedef {{ add: (address: string) => void, delete: (address: string) => void, has: (address: string) => boolean }} TypingInto */

/** @param {(key: string, value: unknown) => unknown} setShared @returns {TypingInto & { publish: () => void }} */
export function createTypingInto(setShared) {
    /** @type {Set<string>} */
    const into = new Set();
    const publish = () => {
        setShared(TYPING_KEY, [...into]);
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
        /** a chat that reloaded mid-pick left its terminal in the store: a new one says what it types into, nothing */
        publish,
    };
}

/** @param {(key: string) => unknown} shared @param {string} address */
export function isTypedInto(shared, address) {
    const into = shared(TYPING_KEY);
    return Array.isArray(into) && into.includes(address);
}
