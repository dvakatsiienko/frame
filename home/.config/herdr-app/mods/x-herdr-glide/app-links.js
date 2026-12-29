// the app each lane's member serves, for the link on its card (FRM-784): `x lane app-link` writes it to the member's
// thread record, and a link stands only while the pid it names still listens on its port. the port is read, never the page:
// a request every ten seconds would fill the server's log and build its page again

/** @typedef {{ lane: string, name: string, pid: number, port: number, role: string, sid: string, url: string }} AppLink */

export const APPS_BEAT_MS = 10_000;

const LSOF_TIMEOUT_MS = 5000;

/** @typedef {(program: string, args: string[], options: { timeout: number }) => Promise<{ code: number, stdout: string }>} Exec */

/**
 * the apps still served, a codie's before another member's
 * @param {any} store x's thread store, parsed; null when it would not read @param {Exec} exec
 * @returns {Promise<AppLink[] | null>} null: no answer, which says nothing of who stopped
 */
export async function runningApps(store, exec) {
  if (!Array.isArray(store?.threads)) return null;
  /** @type {AppLink[]} */
  const linked = store.threads
    .filter((/** @type {any} */ t) => t?.app?.pid && t.app.port)
    .map((/** @type {any} */ t) => ({
      ...t.app,
      lane: t.lane ?? '',
      role: t.role ?? '',
      sid:  t.sessionId,
    }))
    .sort(
      (/** @type {AppLink} */ a, /** @type {AppLink} */ b) =>
        Number(b.role === 'codie') - Number(a.role === 'codie'),
    );

  return linked.length === 0 ? [] : stillServed(linked, exec);
}

/**
 * those of the apps whose pid still listens on its port
 * @param {AppLink[]} apps @param {Exec} exec
 * @returns {Promise<AppLink[] | null>}
 */
export async function stillServed(apps, exec) {
  const found = await exec(
    '/usr/sbin/lsof',
    [
      '-nP',
      '-a',
      '-p',
      apps.map((app) => app.pid).join(','),
      `-iTCP:${ apps.map((app) => app.port).join(',') }`,
      '-sTCP:LISTEN',
      '-Fpn',
    ],
    { timeout: LSOF_TIMEOUT_MS },
  ).catch(() => null);
  // it exits 1 when one of them is gone, its stdout still naming the rest; any other end is no answer
  if (found?.code !== 0 && found?.code !== 1) return null;
  const served = listeners(found.stdout);

  return apps.filter((app) => served.has(`${ app.pid } ${ app.port }`));
}

/** lsof's field lines, `p<pid>` then `n<address>:<port>` for each it listens on, as «pid port» @param {string} out */
function listeners(out) {
  /** @type {Set<string>} */
  const pairs = new Set();
  let pid = '';

  for (const line of out.split('\n')) {
    if (line.startsWith('p')) pid = line.slice(1);
    if (line.startsWith('n'))
      pairs.add(`${ pid } ${ line.slice(line.lastIndexOf(':') + 1) }`);
  }

  return pairs;
}

/**
 * the app on a card: one its lane's members serve, the lane read off the plan's folder, so a member's /clear keeps it and a
 * member that works in another lane too brings nothing over; a card with no plan goes by its linked members
 * @param {import('./lanes.js').Lane} card @param {AppLink[]} apps
 * @returns {AppLink | null}
 */
export function cardApp(card, apps) {
  const lane = /\/lanes\/([^/]+)\/lane-plan\.md$/.exec(card.plan ?? '')?.[ 1 ];
  const linked = Object.values(card.linkedIds ?? {});

  return (
    apps.find((app) => (lane ? app.lane === lane : linked.includes(app.sid))) ??
    null
  );
}
