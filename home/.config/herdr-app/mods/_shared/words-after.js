// the words that left end where his next ones begin: at a space, a line break, or punctuation with nothing glued to it.
// «ok» left and the box reads «okay then», «wait 3» and it reads «wait 3.5 s»: those are other words
const ENDS_A_WORD = /^(?:$|\s|[.,;:!?)]+(?:\s|$))/u;

/** what a box holds after the words that left it, or null when it no longer starts with them @param {string} text @param {string} said */
export function wordsAfter(text, said) {
    const typed = text.trim();
    const rest = typed.slice(said.length);
    return typed.startsWith(said) && ENDS_A_WORD.test(rest)
        ? rest.trimStart()
        : null;
}
