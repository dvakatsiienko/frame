// 🎚️ the band's presses (FRM-662): a press on another surface's band — herdr, the desktop — read from the shared
// press log past this thread's own watermark, each taken once, a refused one told back

import type { EngineInterface } from 'claude-code';

import {
    AFK_KEY,
    type ViewDoors,
    WAKER_KEY,
    armHot,
    endAfkByTyping,
    setAfk,
    setHot,
    setWaker,
} from './keep-warm.ts';
import { PRESS_DIR, bandPressLines } from './orbit.ts';
import { takeOverridePress } from './override.ts';
import { registry } from './roster.ts';
import { currentId, homeDir } from './session-identity.ts';
import { markActive } from './turn.ts';
import { isWindWanted, setWind, windOf } from './wind.ts';

// how far this thread read the band presses: the `at` of the newest line taken, from the thread's start on
export const BAND_READ = 'band-read:';
// `band-refused:<sid>`: the times of lines this thread saw dated ahead of now
export const BAND_REFUSED = 'band-refused:';
const BAND_REFUSED_MS = 24 * 60 * 60 * 1000;
// a switch press, from the cc band or herdr's, through one write: 💨 and ⏰ fleet-wide, 🐦‍🔥 and 🔥 for this thread; a
// press with its time loses to a newer state, so the latest press wins whichever band it came from; 💨 gives back what
// it found, for the cc band's undo
export type SwitchPress = {
    button: 'afk' | 'waker' | 'wind' | 'hot';
    on: boolean;
    at?: number;
    hours?: number | null;
};
export async function pressBandSwitch(
    $: EngineInterface,
    sid: string,
    p: SwitchPress,
    view: ViewDoors,
) {
    if (p.button === 'wind') return void (await setWind($, sid, p.on));
    if (p.button === 'hot') {
        await setHot($, p.on, p.hours);
        await armHot($, view);
        return;
    }
    const key = p.button === 'waker' ? WAKER_KEY : AFK_KEY;
    const stored = (await $.store.get(key)) as { at?: number } | undefined;
    if (
        p.at !== undefined &&
        typeof stored?.at === 'number' &&
        stored.at >= p.at
    )
        return;
    if (p.button === 'waker') return void (await setWaker($, p.on, p.at));
    return setAfk($, p.on, p.at);
}
// what a cc band press on a flip asks for, read from the store: another session may have flipped it since the last poll
export async function flippedOn(
    $: EngineInterface,
    sid: string,
    button: 'afk' | 'wind',
) {
    if (button === 'wind') return isWindWanted((await windOf($, sid))?.state);
    return !((await $.store.get(AFK_KEY)) as { on?: boolean } | undefined)?.on;
}
// herdr's band presses reach this thread as its own band's would: wind and hot only for their sid, ⏰ and 💨 only when
// newer than the state they set, so the latest press wins whichever band it came from (FRM-568 slice 5)
export async function takeBandPresses($: EngineInterface, view: ViewDoors) {
    const sid = await currentId($);
    const home = await homeDir($).catch(() => undefined);
    if (!sid || !home) return;
    const now = await $.clock.now();
    const read = await $.store.get(BAND_READ + sid).catch(() => undefined);
    const after =
        typeof read === 'number'
            ? read
            : ((await registry($).catch(() => []))
                  .filter((r) => r.base.sid === sid)
                  .map((r) => r.startedAt)
                  .find((at) => typeof at === 'number') ?? now);
    const text = await $.fs
        .read(`${home}/.claude/shelf/${PRESS_DIR}/band.jsonl`)
        .catch(() => '');
    // a line dated ahead of now is refused for good, never taken once its time passes: its time is kept a day
    const refusedKey = BAND_REFUSED + sid;
    const kept = ((await $.store.get(refusedKey).catch(() => undefined)) ??
        []) as number[];
    const ahead = bandPressLines(text, after, Number.POSITIVE_INFINITY)
        .map((p) => p.at)
        .filter((at) => at > now);
    const refused = [...new Set([...kept, ...ahead])].filter(
        (at) => at > now - BAND_REFUSED_MS,
    );
    if (refused.join() !== kept.join()) await $.store.set(refusedKey, refused);
    const presses = bandPressLines(text, after, now).filter(
        (p) => !refused.includes(p.at),
    );
    // his press from herdr is an event: the bookkeeping jobs tick at 4 s again
    if (presses.length) await markActive($);
    for (const p of presses) {
        // judged by the typed rule, grace included: a letter inside the grace after his 💨 press keeps AFK on
        if (p.button === 'afk-typed') {
            await endAfkByTyping($, p.at);
            continue;
        }
        const isOwn = p.button === 'wind' || p.button === 'hot';
        if (p.button === 'override' || (isOwn && p.sid !== sid)) continue;
        await pressBandSwitch($, sid, { ...p, button: p.button }, view);
    }
    const override = presses.findLast((p) => p.button === 'override');
    if (override) await takeOverridePress($, home, override);
    const last = Math.max(after, ...presses.map((p) => p.at));
    if (last !== read) await $.store.set(BAND_READ + sid, last);
    if (presses.length) await view.load();
}

export async function forgetBandReads($: EngineInterface, sid: string) {
    await $.store.delete(BAND_READ + sid);
    await $.store.delete(BAND_REFUSED + sid);
}
