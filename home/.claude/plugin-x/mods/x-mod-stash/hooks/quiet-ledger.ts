// 🤫 quiet comms' books poll (FRM-662): once a minute in clio's thread, the ledger's gaps kept for her next prompt, a
// silent member read, and one native alarm for a new gap or a held ping stuck past the idle wait

import type { EngineInterface } from 'claude-code';

import { heldStuckMs, isQuietHome } from './held.ts';
import type { ViewDoors } from './keep-warm.ts';
import { heldOf } from './quiet.ts';
import {
    LEDGER_EVERY_MS,
    QUIET_ALARMED,
    QUIET_GAP,
    quietAlarm,
    quietLedger,
    quietSilentMembers,
} from './quiet-books.ts';
import { quietOf } from './quiet-release.ts';
import { readSwitch } from './settings-store.ts';

// the ledger runs once a minute in clio's thread; its gaps sit in the store for her next prompt, and each
// new gap or a held ping stuck past the idle wait + 2 min raises one native alarm
let ledgerAt = 0;
export async function quietBooks($: EngineInterface, view: ViewDoors) {
    if (!(await isQuietHome($))) return;
    const now = await $.clock.now();
    if (now - ledgerAt < LEDGER_EVERY_MS) return;
    ledgerAt = now;
    const gaps = await quietLedger($, now);
    await $.store.set(QUIET_GAP, { at: now, gaps });
    // a member's gap alarms once while it stays open; once it closes, its next gap alarms again
    const raised =
        ((await $.store.get(QUIET_ALARMED)) as string[] | undefined) ?? [];
    const open = new Set(gaps.map((g) => `gap:${g.from}`));
    const kept = raised.filter((k) => !k.startsWith('gap:') || open.has(k));
    if (kept.length !== raised.length) await $.store.set(QUIET_ALARMED, kept);
    for (const g of gaps)
        await quietAlarm(
            $,
            `gap:${g.from}`,
            `${g.from} sent clio ${g.sent}, her quiet log holds ${g.logged}`,
        );
    if (await readSwitch($, 'quiet')) await quietSilentMembers($, now, view);
    const held = heldOf((await quietOf($)).held);
    if (!held) return;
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
