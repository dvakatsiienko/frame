// the session's phases as its state file holds them, and one line of them as drawn

/**
 * the session's phases, as its state file holds them
 * @param {any} state
 * @returns {string[]}
 */
export function phasesOf(state) {
    const lines = state?.plan?.lines;
    return Array.isArray(lines)
        ? lines.filter((l) => typeof l === 'string')
        : [];
}

// the stash board's moons (board-phases.tsx): the nearest step full, a siesta a pause in place of its moon
const PHASE_MOONS = ['🌕', '🌔', '🌓', '🌒', '🌑'];
const PHASE_LEAD = /^[a-z]{2,10}:/i;

/**
 * one phases line as drawn: its moon by place, its lead word (`now:`) apart for the bold
 * @param {string} line @param {number} i its place in the plan
 */
export function phaseParts(line, i) {
    const lead = line.match(PHASE_LEAD)?.[0] ?? '';
    return {
        lead,
        moon: /^siesta:/i.test(line)
            ? '🌤️'
            : (PHASE_MOONS[Math.min(i, PHASE_MOONS.length - 1)] ?? '🌑'),
        text: line
            .slice(lead.length)
            .replace(/\*\*|`/g, '')
            .trim(),
    };
}
