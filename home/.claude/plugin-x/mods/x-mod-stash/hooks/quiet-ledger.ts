// 🤫 quiet comms' books poll (FRM-662): once a minute in clio's thread, a silent member read and one native alarm
// for a held ping that needs her, stuck past the idle wait

import type { EngineInterface } from 'claude-code';

import { heldStuckMs, isQuietHome } from './held.ts';
import type { ViewDoors } from './keep-warm.ts';
import {
  LEDGER_EVERY_MS,
  quietAlarm,
  quietSilentMembers,
} from './quiet-books.ts';
import { quietOf } from './quiet-release.ts';
import { heldOf, rideWaitMs } from './quiet.ts';
import { quietKindsOff, readSwitch } from './settings-store.ts';

// the poll runs once a minute in clio's thread; a held ping stuck past the idle wait + 2 min raises one native
// alarm, only one that needs her or whose push failed: any other waits for her next turn by design, a long one included
let ledgerAt = 0;
export async function quietBooks($: EngineInterface, view: ViewDoors) {
  if (!(await isQuietHome($))) return;
  const now = await $.clock.now();
  if (now - ledgerAt < LEDGER_EVERY_MS) return;
  ledgerAt = now;
  if (await readSwitch($, 'quiet')) await quietSilentMembers($, now, view);
  const kindsOff = await quietKindsOff($);
  const held = heldOf((await quietOf($)).held)?.filter(
    (p) => p.isPushed || rideWaitMs(p, kindsOff) !== undefined,
  );
  if (!held?.length) return;
  const oldest = held.reduce((a, b) => (b.at < a.at ? b : a));
  if (now - oldest.at > (await heldStuckMs($)))
    await quietAlarm(
      $,
      `stuck:${ oldest.at }`,
      `${ held.length } held ping${ held.length === 1 ? '' : 's' } stuck ${ Math.round((now - oldest.at) / 60_000) } min, oldest from ${ oldest.from }`,
    );
}

export function resetQuietLedger() {
  ledgerAt = 0;
}
