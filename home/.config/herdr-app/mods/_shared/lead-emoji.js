// a name's leading emoji, a joined one whole, and the space after it
const LEAD_EMOJI =
    /^(\p{Extended_Pictographic}\uFE0F?(?:\u200D\p{Extended_Pictographic}\uFE0F?)*)\s*/u;

/** a name or a title split at its leading emoji; null when it has none @param {string} label @returns {{ emoji: string, words: string } | null} */
export function leadEmoji(label) {
    const lead = LEAD_EMOJI.exec(label);
    return lead?.[1]
        ? { emoji: lead[1], words: label.slice(lead[0].length) }
        : null;
}
