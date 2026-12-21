// herdr's 🎛️ rows taken into the store: a row changed in herdr's settings file is written through the owners' writers,
// so herdr is a second editor, never a second store

import type { EngineInterface } from 'claude-code';

import { homeDir } from './session-identity.ts';
import {
    herdrRows,
    knobNumberOf,
    readNumber,
    saveKnobNumber,
    setPartShown,
} from './settings-store.ts';
import { markActive } from './turn.ts';
import { windPairRefusal } from './waker.ts';
import { WIND_ROWS, WIND_TEXT_EDITS, windEditsOf } from './wind-store.ts';

// herdr is a second editor of the 🎛️ store, never a second store (FRM-634 exit 3, FRM-625:W10): a row herdr changed since
// the last poll is written into the store, so the last edit wins on either side and a deleted herdr changes nothing. with
// no `herdr-seen` yet (a first poll, a reset store) the rows are only noted: nothing says they are newer than the 🎛️
// values. the two lines are judged as the pair herdr shows, and a refused pair is seen too, so it never lands later
// over a 🎛️ edit
const HERDR_SEEN = 'herdr-seen';
const HERDR_SWITCH_ROWS = [
    'stash.second-wind',
    'stash.second-wind-auto',
] as const;
const HERDR_NUMBER_ROWS = [
    ['stash.wind.must', 'wind-at'],
    ['stash.wind.notice', 'wind-notice'],
] as const;
// numbers that stand alone, no pair to judge: 🔥's cool-off default (FRM-729:W16), 💨's quiet grace (FRM-751:W4)
const HERDR_SOLO_ROWS = [
    ['stash.hot.hours', 'hot-hours'],
    ['stash.afk.grace', 'afk-grace'],
] as const;
export async function takeHerdrRows($: EngineInterface) {
    const home = (await homeDir($).catch(() => undefined)) ?? '';
    const rows = await herdrRows($, home);
    const was = (await $.store.get(HERDR_SEEN).catch(() => undefined)) as
        | Record<string, unknown>
        | undefined;
    const seen = { ...was };
    for (const part of HERDR_SWITCH_ROWS) {
        const isOn = rows[part];
        if (typeof isOn !== 'boolean' || isOn === seen[part]) continue;
        seen[part] = isOn;
        if (!was) continue;
        await setPartShown($, part, isOn);
    }
    const lines = {
        'wind-at': await readNumber($, 'wind-at'),
        'wind-notice': await readNumber($, 'wind-notice'),
    };
    const fresh = HERDR_NUMBER_ROWS.flatMap(([row, name]) => {
        const n = knobNumberOf(name, rows[row]);
        return n === undefined || n === seen[row] ? [] : [{ n, name, row }];
    });
    for (const { n, name, row } of fresh) {
        seen[row] = n;
        lines[name] = n;
    }
    if (was && !windPairRefusal(lines, 'wind-at', lines['wind-at']))
        for (const { n, name } of fresh) await saveKnobNumber($, name, n);
    for (const [row, name] of HERDR_SOLO_ROWS) {
        const n = knobNumberOf(name, rows[row]);
        if (n === undefined || n === seen[row]) continue;
        seen[row] = n;
        if (was) await saveKnobNumber($, name, n);
    }
    // a wind text typed in herdr is an edit of the second-wind store, as the door's is; one typed before the store
    // existed is taken once, a blank first read is only noted
    const texts: Record<string, string> = {};
    for (const row of WIND_ROWS) {
        const text = rows[row];
        if (typeof text !== 'string' || text === seen[row]) continue;
        if (seen[row] !== undefined || text.trim()) texts[row] = text;
        seen[row] = text;
    }
    if (Object.keys(texts).length)
        await $.store.set(WIND_TEXT_EDITS, {
            ...windEditsOf(await $.store.get(WIND_TEXT_EDITS)),
            ...texts,
        });
    // a row he typed in herdr is an event: the bookkeeping jobs tick at 4 s again
    if (was && JSON.stringify(seen) !== JSON.stringify(was))
        await markActive($);
    // an empty first read is a baseline too: the first row herdr writes after it is an edit
    if (!was || JSON.stringify(seen) !== JSON.stringify(was))
        await $.store.set(HERDR_SEEN, seen);
}
