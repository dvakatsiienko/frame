// the name of a thread a message went to by its address, when no message here ever came from it: a fresh thread, or one
// whose messages quiet comms holds (dima, 23 Dec 13:32: clio's to me read «to another thread»). the session file of that
// address's process tells it, once: the name stays with the message, so a rename or a pid used again never changes an old row

import { rejoin } from './joined.js';
import { UNKNOWN_THREAD } from './relay.js';

/** @typedef {import('./row-model.js').Row} Row */

const KEY = 'relay:names';
/** the names kept, the newest: past these an old message says «another thread» again */
const KEPT_MAX = 500;
const SOCKET = /\/(\d+)\.sock$/;

/**
 * @param {{
 *   readSession: (pid: string) => Promise<string | null>,
 *   store: { getItem: (key: string) => string | null, setItem: (key: string, text: string) => void },
 * }} doors `readSession`: Claude Code's session file of a process, null with none
 */
export function createRelayNames({ readSession, store }) {
  /** @type {Map<string, string>} */
  let names = new Map();
  /** messages whose thread is gone: their file is read once @type {Set<string>} */
  const unknown = new Set();
  try {
    names = new Map(JSON.parse(store.getItem(KEY) ?? '[]'));
  } catch {
    // names that cannot be read are asked for again
  }

  /**
   * @param {string} address @param {number} at when the message went
   * @returns {Promise<string | null | undefined>} null when no file will ever tell; undefined for one caught mid-write or a
   *   session with no name yet, asked again
   */
  async function nameAt(address, at) {
    const pid = SOCKET.exec(address)?.[ 1 ];
    const text = pid && (await readSession(pid).catch(() => null));
    if (typeof text !== 'string') return null;
    try {
      const { name, startedAt } = JSON.parse(text);
      // a session younger than the message took a pid used before it
      if (startedAt > at) return null;

      return typeof name === 'string' && name ? rejoin(name) : undefined;
    } catch {
      return undefined;
    }
  }

  return {
    /** the messages sent to an address nobody wrote from get its name @param {readonly Row[]} rows @returns {Promise<boolean>} whether one did */
    async learn(rows) {
      const asked = rows.filter(
        ({ relay }) =>
          relay?.dir === 'out' &&
          relay.to === UNKNOWN_THREAD &&
          !unknown.has(relay.key),
      );
      const found = await Promise.all(
        asked.map(
          async ({ at, relay }) =>
            names.get(relay?.key ?? '') ??
            (await nameAt(relay?.address ?? '', Date.parse(at ?? '') || 0)),
        ),
      );
      let isNew = false;

      for (const [ i, row ] of asked.entries()) {
        const to = found[ i ];
        if (!row.relay) continue;
        if (!to) {
          if (to === null) unknown.add(row.relay.key);
          continue;
        }
        names.set(row.relay.key, to);
        // a message from that address came meanwhile: its name stands
        if (row.relay.dir !== 'out' || row.relay.to !== UNKNOWN_THREAD)
          continue;
        row.relay = { ...row.relay, to };
        row.version += 1;
        isNew = true;
      }
      if (isNew)
        try {
          store.setItem(KEY, JSON.stringify([ ...names ].slice(-KEPT_MAX)));
        } catch {
          // a store that refuses loses the names across a reload, never now
        }

      return isNew;
    },
  };
}
