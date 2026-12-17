// 🤫 quiet comms' books poll (FRM-662): once a minute in clio's thread, a silent member read and one native alarm
// for a held ping stuck past the idle wait

import type { EngineInterface } from 'claude-code';

import { heldStuckMs, isQuietHome } from './held.ts';
import type { ViewDoors } from './keep-warm.ts';
import { heldOf, isNeedingClio } from './quiet.ts';
import {
    LEDGER_EVERY_MS,
    quietAlarm,
    quietSilentMembers,
} from './quiet-books.ts';
import { quietOf } from './quiet-release.ts';
import { readSwitch } from './settings-store.ts';

// the poll runs once a minute in clio's thread; a held ping stuck past the idle wait + 2 min raises one native alarm, only
// a line that needs her: a riding line waits for her next turn by design (FRM-727 B)
let ledgerAt = 0;
export async function quietBooks($: EngineInterface, view: ViewDoors) {
    if (!(await isQuietHome($))) return;
    const now = await $.clock.now();
    if (now - ledgerAt < LEDGER_EVERY_MS) return;
    ledgerAt = now;
    if (await readSwitch($, 'quiet')) await quietSilentMembers($, now, view);
    const held = heldOf((await quietOf($)).held)?.filter((p) =>
        isNeedingClio(p.text, p.from),
    );
    if (!held?.length) return;
    const oldest = held.reduce((a, b) => (b.at < a.at ? b : a));
    if (now - oldest.at > (await heldStuckMs($)))
        await quietAlarm(
            $,
            `stuck:${oldest.at}`,
            `${held.length} held ping${held.length === 1 ? '' : 's'} stuck ${Math.round((now - oldest.at) / 60_000)} min, oldest from ${oldest.from}`,
        );
}

export function resetQuietLedger() {
    ledgerAt = 0;
}
