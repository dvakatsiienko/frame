// cc's session registry and its peer messages store a zero-width joiner as a space: «🐦‍⬛ crow» comes back as
// «🐦 ⬛ crow», two glyphs. herdr loads no module from outside a mod's folder, so every mod that draws a thread's name
// carries this same file (joined.test.ts in x-herdr-chat holds the copies equal)
const JOINED = [ '🐦‍⬛', '🐦‍🔥', '🙋‍♂️', '🧞‍♂️' ];

/** @param {string} name */
export const rejoin = (name) =>
  JOINED.reduce((n, j) => n.replaceAll(j.replace('‍', ' '), j), name);

/**
 * a thread's name as every part of herdr draws it: the one x draws from its record, which a dispatch writes at once;
 * cc's own name moves only once the thread is between turns
 * @param {{ name?: string, display?: string } | null} session
 */
export const threadName = (session) =>
  session?.display && session.display !== 'unknown'
    ? session.display
    : session?.name
      ? rejoin(session.name)
      : null;
