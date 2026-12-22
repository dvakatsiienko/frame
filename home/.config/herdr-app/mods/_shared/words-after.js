// «ok» left and the box reads «okay then»: those are other words, never «ay then»
const IN_A_WORD = /^[\p{L}\p{N}]{2}$/u;

/** what a box holds after the words that left it, or null when it no longer starts with them @param {string} text @param {string} said */
export function wordsAfter(text, said) {
    const typed = text.trim();
    const at = said.length;
    return typed.startsWith(said) &&
        !IN_A_WORD.test(typed.slice(at - 1, at + 1))
        ? typed.slice(at).trimStart()
        : null;
}
