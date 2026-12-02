// the deck's parts: antenna lists the threads, glide and phases draw in blocks of their own, so the deck scrolls orbit
// alone under its header

/**
 * orbit's header, drawn at every count so nothing below it moves when the last ask goes (rider 4c); at zero a calm
 * «no asks» line sits under the bare name
 * @param {number} asks
 */
export const orbitHeader = (asks) =>
    asks > 0 ? `🪐 orbit: ${asks} ${asks === 1 ? 'ask' : 'asks'}` : '🪐 orbit';
