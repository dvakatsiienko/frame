// 🐦‍⬛ crow's relay: the adviser's wake line, parked in `relay.json` by her wake script, sent from clio's thread

import type { EngineInterface } from 'claude-code';

import {
    ADVISER_ROLE,
    homeDir,
    identity,
    isLaneOwner,
    threadRecords,
} from './session-identity.ts';
import { writeWhole } from './util.ts';

// crow's wake, parked by her wake script for a desktop tab: clio's thread sends the line itself, no tool call of
// hers (brief 8 item 2), then marks it sent so her prompt hook starts the harvester; a failed send stays parked for the
// next poll
export async function relayCrowWake($: EngineInterface) {
    if (!(await isLaneOwner($))) return;
    const path = `${await homeDir($)}/.local/state/crow/relay.json`;
    const raw = await $.fs.read(path).catch(() => undefined);
    if (!raw) return;
    let parked: Record<string, unknown> | null;
    try {
        parked = JSON.parse(raw) as Record<string, unknown> | null;
    } catch {
        return;
    }
    if (!parked || parked.isSent || typeof parked.line !== 'string') return;
    // crow by her record, so a session that only names itself crow never takes clio's wake line
    const crow = (await threadRecords($)).find(
        (t) => t.role === ADVISER_ROLE && t.pid !== undefined,
    );
    if (!crow) return;
    const r = await $.session
        .send({ text: parked.line, to: { sessionId: crow.sessionId } })
        .catch(() => undefined);
    if (!r?.isDelivered) return;
    // a newer wake parked while this one went out stays as it is
    if ((await $.fs.read(path).catch(() => undefined)) !== raw) return;
    await writeWhole(
        $,
        identity.proc?.pid ?? 0,
        path,
        JSON.stringify({ ...parked, isSent: true }),
    ).catch(() => undefined);
}
