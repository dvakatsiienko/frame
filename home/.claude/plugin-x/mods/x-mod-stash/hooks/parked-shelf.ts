import type { EngineInterface } from 'claude-code';

import { QUIET_LOG_APPEND } from './parse.ts';
import { homeDir, identity } from './session-identity.ts';
import { writeWhole } from './util.ts';

// what a clio's parked alarm finds at each whole read, written for hang-heal's watcher (FRM-696), which reads the shelf
// and never this mod's store: the rule stays here, the watcher tells each hold once and routes it
const holdsDir = (home: string) => `${home}/.claude/shelf/parked-holds`;

export type ParkedHold = { reason: string; sids: string[]; text: string };

// today's alarm doors, a parked or dialog turn and a quiet alarm, a line each, so hang-heal's 3-day shadow diffs them
// against its own events; it goes with them at the cutover
const alarmsFile = (home: string) => `${holdsDir(home)}/alarms.jsonl`;
export async function logAlarmShadow(
    $: EngineInterface,
    door: 'quiet' | 'turn',
    text: string,
) {
    const home = await homeDir($);
    if (!home || (await $.env.get('X_MODS_TEST_CHILD')) === '1') return;
    const at = await $.clock.now();
    await $.process
        .run([
            'sh',
            '-c',
            QUIET_LOG_APPEND,
            'sh',
            alarmsFile(home),
            JSON.stringify({ at, door, text }),
        ])
        .catch(() => undefined);
}

export async function writeParkedHolds(
    $: EngineInterface,
    owner: string,
    now: number,
    holds: ParkedHold[],
) {
    const home = await homeDir($);
    if (!home) return;
    await $.process.run(['mkdir', '-p', holdsDir(home)]);
    await writeWhole(
        $,
        identity.proc?.pid ?? 0,
        `${holdsDir(home)}/${owner}.json`,
        `${JSON.stringify({ at: now, holds, owner })}\n`,
    );
}
