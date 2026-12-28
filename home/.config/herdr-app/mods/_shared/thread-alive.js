// «is a thread alive»: in any tab, space or window, or in the background with no tab. with none the mods rest: every repeating
// look of ours at a file or a process asks here first. x-herdr-fleet-stats alone finds it out (alive-watch.js)

import { agents, shared } from 'herdr';

export const ALIVE_KEY = 'x-herdr.thread-alive';

/** herdr's own list is there at once; what the watch has not said yet reads as alive */
export const isThreadAlive = () =>
  agents().length > 0 || shared(ALIVE_KEY) !== false;

/**
 * a timer that rests with the threads: one more run as the last one ends, so what it draws is right, then none
 * @param {import('gpui-kit').Context} cx @param {number} ms @param {(cx: import('gpui-kit').AsyncContext) => unknown} act
 */
export function everyWhileAlive(cx, ms, act) {
  let wasAlive = true;
  cx.timer.every(ms, (later) => {
    const isAlive = isThreadAlive();
    if (isAlive || wasAlive) act(later);
    wasAlive = isAlive;
  });
}
