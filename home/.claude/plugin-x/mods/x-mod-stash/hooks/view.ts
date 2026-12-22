// 🖼️ the view (FRM-662): what the band and the board draw, made from every owner's state and written to `$.state` only
// when it changed; load re-reads the store into it, a press shows its change at once; viewDoors hands load and publish
// to the owners below, the one door upward

import type { EngineInterface } from 'claude-code';

import type { StashView, StashWind } from '../types/stash.d.ts';
import {
    flushFields,
    forgetMountedText,
    keptSteers,
    typedAts,
} from './fields.ts';
import { isTypingAt } from './fields-rules.ts';
import { watcherDownMin } from './hang-heal.ts';
import { armRelease, isWindAhead } from './held.ts';
import {
    AFK_KEY,
    type Afk,
    type ViewDoors,
    WAKER,
    armHot,
    holdAfk,
    isAutoWind,
    isWatchOn,
    pressBegin,
    pressEnd,
    warm,
} from './keep-warm.ts';
import { readLanes, showLanes } from './lanes-store.ts';
import { span } from './look.ts';
import { isOverrideOn, readOverrideOn } from './override.ts';
import { isOpen, staleProbes } from './roster.ts';
import { members } from './rows.ts';
import {
    SUCC,
    clearedNow,
    continueFromCleared,
    currentId,
    identity,
    isLaneOwner,
    refreshSelfId,
} from './session-identity.ts';
import {
    partsShown,
    readSwitch,
    refreshShown,
    settings,
} from './settings-store.ts';
import { REPLY, type Reply } from './store-keys.ts';
import { kindEmojiOf, orbitTexts } from './turn-notes.ts';
import { errorText, resetObject } from './util.ts';
import { windShown } from './wind.ts';

// a reload keeps `$.state` and resets the module: what must outlive a mod save lives there (FRM-320)
// what the band and the board draw: renders read it, and a write redraws them, no invalidate
const VIEW = { key: 'view', plugin: 'x-mod-stash' } as const;
// what only the board pane draws, its clock included: the band never reads it, so a tick never redraws the band
const BOARD_VIEW = { key: 'board', plugin: 'x-mod-stash' } as const;

// the band's own reads between two loads: load refreshes them, a press shows its change at once; this session's own
// second wind as the store holds it, 🍃 auto wind, 🔋 waker, and what its last reply waits on, its 🔭 line; `held` is the
// one record of what a band press shows while its write lands, by view field, over every owner's value
const loaded = () => ({
    held: {} as Partial<StashView>,
    isAutoWindOn: true,
    isWatched: false,
    isWindOn: undefined as boolean | undefined,
    selfWind: undefined as StashWind['state'] | undefined,
    wait: undefined as string | undefined,
    watcherDown: undefined as number | undefined,
});
const shown = loaded();
export const band: Readonly<typeof shown> = shown;
export async function load($: EngineInterface) {
    if (warm.pressing) return;
    await readOverrideOn($).catch(() => undefined);
    const flag = (await $.store.get(AFK_KEY)) as Afk | undefined;
    const { afk: wasAfk, afkBy: wasBy } = warm;
    holdAfk(flag?.on === true, flag?.by);
    // afk flipped from any board re-arms keep-hot here, since afk warms a remote-controlled session
    if (warm.afk !== wasAfk || warm.afkBy !== wasBy)
        await armHot($, viewDoors($));
    await refreshShown($);
    // after a /clear the process goes on under a new id, and no session.start fires
    await refreshSelfId($);
    shown.isWatched = isWatchOn(
        await $.store.get(WAKER + (identity.selfId ?? '')),
    );
    const wasWind = shown.selfWind;
    shown.selfWind = identity.selfId
        ? (await windShown($, identity.selfId))?.state
        : undefined;
    const wasOn = shown.isWindOn;
    shown.isWindOn = (await partsShown($))('stash.second-wind');
    // a wind he took back, from any band or board, or 🐦‍🔥 switched off over one still ahead: what it held goes in now, with
    // no turn end ahead to carry it
    if (
        ((wasWind === 'asked' || wasWind === 'writing') &&
            !isWindAhead(shown.selfWind)) ||
        (wasOn && !shown.isWindOn && isWindAhead(shown.selfWind))
    )
        armRelease($, viewDoors($), 0);
    shown.isAutoWindOn = await isAutoWind($).catch(() => shown.isAutoWindOn);
    const cleared = clearedNow();
    if (cleared) {
        await $.store
            .set(SUCC + cleared, {
                at: await $.clock.now(),
                sid: identity.selfId,
            })
            .catch(() => undefined);
        continueFromCleared();
    }
    // the band's 🔭 line: what this session's last reply said it waits on
    const reply = identity.selfId
        ? ((await $.store
              .get(REPLY + identity.selfId)
              .catch(() => undefined)) as Partial<Reply> | undefined)
        : undefined;
    shown.wait = reply?.wait;
    shown.watcherDown = await watcherDownMin($).catch(() => undefined);
    await publish($);
}
// the band's view the module's values make
export function viewOf(isBoardOpen: boolean): StashView {
    return {
        afk: warm.afk,
        isAutoWind: shown.isAutoWindOn,
        isBoardOpen,
        isHot: Boolean(warm.hot),
        isOverrideOn: isOverrideOn(),
        isSettingsOpen: settings.isSettingsOpen,
        isWatched: shown.isWatched,
        selfId: identity.selfId,
        shown: settings.shown,
        wait: shown.wait,
        watcherDown: shown.watcherDown,
        wind: shown.selfWind,
        ...shown.held,
    };
}
// the view's two doors, built per call for a module that must reach up: the one upward door (clio, 19:27)
export function viewDoors($: EngineInterface): ViewDoors {
    return { load: () => load($), publish: () => publish($) };
}
let published = '';
let boardPublished = '';
// writes the view to $.state when it changed; every site that reads it while drawing redraws
export async function publish($: EngineInterface) {
    const isBoardOpen = await isOpen($);
    // a closed board unmounts its fields: the next open draws the stored text, not a held one; a board typed into
    // within the quiet window is on screen, whatever the read said (FRM-492)
    if (
        isBoardOpen === false &&
        // clock-ok: compared with the fields' own Date.now() stamps, so both sides read one clock
        !isTypingAt(typedAts(), Date.now())
    ) {
        await flushFields($, viewDoors($));
        await forgetMountedText($);
    }
    // a lane clio moved shows on this board at its next poll
    if (isBoardOpen) await showLanes($, await readLanes($));
    if (isBoardOpen) {
        // each board write redraws the pane, and the desktop then rebuilds the bars' svg in the band (a blink and a
        // restarted breath, FRM-354): it writes only when what the board shows changes — a row's facts, or a span such as
        // `busy 3m` turning its minute — never for the clock alone
        const now = await $.clock.now();
        const kept = keptSteers();
        const board = {
            at: now,
            isColour: await readSwitch($, 'colour'),
            isRing: await readSwitch($, 'ring'),
            kindEmoji: kindEmojiOf(await orbitTexts($)),
            members: await members($).catch(() => undefined),
            ...(Object.keys(kept).length ? { keptSteers: kept } : {}),
            ...((await isLaneOwner($))
                ? {
                      staleProbes: await staleProbes($, now).catch(
                          () => undefined,
                      ),
                  }
                : {}),
        };
        const boardText = JSON.stringify({
            ...board,
            at: board.members?.map((m) =>
                m.statusSince === undefined ? null : span(now - m.statusSince),
            ),
        });
        // the poll's board redraw waits while a steer is typed into: a redraw scrolled the field back to its start
        // (dima's o8, 16:54: «far less often» after the save delay; the poll was what was left)
        if (
            boardText !== boardPublished &&
            !isTypingAt(
                typedAts(),
                // clock-ok: compared with the drafts' own Date.now() stamps, so both sides read one clock
                Date.now(),
            )
        ) {
            boardPublished = boardText;
            await $.state.set(BOARD_VIEW, board).catch(() => undefined);
        }
    }
    const view = viewOf(isBoardOpen === true);
    const text = JSON.stringify(view);
    if (text === published) return;
    published = text;
    await $.state
        .set(VIEW, view)
        .catch((err) =>
            $.ui.log(`x-mod-stash: the view was not kept: ${errorText(err)}`),
        );
}
// a press answers at once: only the pressed chip is drawn here, and the publish after the write settles the rest
export async function drawBand($: EngineInterface, patch: Partial<StashView>) {
    const view = {
        ...((await $.state.get(VIEW)).value ?? viewOf(false)),
        ...patch,
    };
    published = JSON.stringify(view);
    await $.state
        .set(VIEW, view)
        .catch((err) =>
            $.ui.log(`x-mod-stash: the view was not kept: ${errorText(err)}`),
        );
}
// a press shows its flip at once through `held`, writes, and drops the hold; the load after reads what the owners
// kept, so a failed write shows the old value again with no rollback of its own
export async function pressSwitch(
    $: EngineInterface,
    name: string,
    patch: Partial<StashView>,
    write: () => Promise<unknown>,
    undo?: () => Promise<unknown>,
) {
    pressBegin();
    shown.held = { ...shown.held, ...patch };
    try {
        await drawBand($, patch);
        await write();
    } catch (err) {
        await undo?.();
        await $.ui.log(`x-mod-stash: ${name} was not kept: ${errorText(err)}`);
    } finally {
        pressEnd();
        // a press still landing keeps the load below away, so every hold stays until the last press's load reads the owners
        if (!warm.pressing) shown.held = {};
    }
    // a refused read keeps the owners' values, and the next poll loads again
    await load($).catch(() => undefined);
    await publish($);
}

export async function pressPace($: EngineInterface) {
    const sid = await currentId($);
    if (!sid) return;
    await pressSwitch($, '🔋', { isWatched: !band.isWatched }, async () =>
        $.store.set(
            WAKER + sid,
            isWatchOn(await $.store.get(WAKER + sid))
                ? { off: true }
                : { on: true },
        ),
    );
    $.ui.invalidate('ui.render');
}

export function resetView() {
    resetObject(shown, loaded());
    published = '';
    boardPublished = '';
}
