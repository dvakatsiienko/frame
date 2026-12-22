// ✍️ the steer boxes (FRM-492, FRM-531, FRM-662): what dima types into an ask's or a lane's box, kept through a reload,
// a thread switch and the store's refusals; saved after a pause, flushed before a press, a prompt or a tool call reads it

import type { EngineInterface } from 'claude-code';

import type { FieldDraft, OrbitAsk, StashField } from '../types/stash.d.ts';
import {
    type SteerTarget,
    fieldView,
    isTypingAt,
    steerKey,
    steerOf,
    steerTargetOf,
    typedInto,
} from './fields-rules.ts';
import type { ViewDoors } from './keep-warm.ts';
import { changeLaneSteer, laneSteers } from './lanes-store.ts';
import {
    absorbMarks,
    currentOrbit,
    inMarking,
    markAsks,
    putOrbit,
    saveOrbit,
} from './orbit-store.ts';
import { isOpen } from './roster.ts';
import { keepShelfIfMoved } from './session-record.ts';
import { errorText } from './util.ts';

const FIELD_SAVE_MS = 1500;
// a replay the store refuses this many flushes in a row is tried no more: its text is kept by its box's key and the board
// offers it back beside the box, never dropped (dima's o123)
const REPLAY_TRIES = 3;
// where a box's unsaved text is: typed and waiting on a pause, in its save, or held, typed and not in the store (a reload
// dropped its timer, or its save did not land); a box with none has nothing unsaved
type BoxSave =
    | {
          phase: 'waiting';
          text: string;
          save: () => unknown;
          timer: { cancel: () => void };
      }
    | { phase: 'saving'; text: string }
    | { phase: 'held'; text: string };
// one record per box, by its key: every fact a steer box keeps lives here and only this module writes it
type SteerBox = {
    save?: BoxSave;
    // what a field draws while typed into, and its remount count
    draft?: FieldDraft;
    gen?: number;
    // what a remounted box draws while the store still refuses its text: a save that never landed has no stored steer to draw
    remountText?: string;
    // the stored steer its unsaved text was typed over, so a replay after a reload knows a newer one came in; and the base
    // before its own last save: a keystroke drawn from a render older than that save still reads it
    base?: string;
    before?: string;
    // replays the store refused in a row, and his texts the board offers back once they ran out
    tries?: number;
    kept?: string[];
    // what the store held of his typing as the view left: another board's steer that replaces it while he is away offers it back
    left?: string;
    // an ask's own box's last keystroke
    typedAt?: number;
};
const boxes = new Map<string, SteerBox>();
function boxOf(key: string) {
    const was = boxes.get(key);
    if (was) return was;
    const box: SteerBox = {};
    boxes.set(key, box);
    return box;
}
// a save that ran for this text and is still the box's: it lands, or it is held for the next flush
const isOwnSave = (box: SteerBox, text: string) =>
    (box.save?.phase === 'saving' || box.save?.phase === 'held') &&
    box.save.text === text;
const heldOver = (key: string) => {
    const box = boxes.get(key);
    return box?.save ? box.remountText : undefined;
};
const sameSteer = (a: string | undefined, b: string | undefined) =>
    (steerOf(a ?? '') ?? '') === (steerOf(b ?? '') ?? '');
function landed(key: string, text: string) {
    const box = boxOf(key);
    box.before = box.base ?? '';
    box.base = text;
}
function keep(key: string, text: string) {
    const box = boxOf(key);
    box.kept = [...(box.kept ?? []), text];
}
// his texts the board offers back, by box
export const keptSteers = () =>
    Object.fromEntries(
        [...boxes].flatMap(([key, box]) =>
            box.kept?.length ? [[key, box.kept]] : [],
        ),
    );
// every save still waiting on a pause runs now: before a press, a prompt or a tool call reads what was typed; a text a
// reload dropped with its timer is saved by its box's key
export async function flushFields($: EngineInterface, view: ViewDoors) {
    await takeFieldsOnce($);
    const due: { key: string; save: () => unknown; text: string }[] = [];
    const lost: { key: string; text: string }[] = [];
    for (const [key, box] of boxes) {
        if (box.save?.phase === 'held') lost.push({ key, text: box.save.text });
        if (box.save?.phase !== 'waiting') continue;
        box.save.timer.cancel();
        due.push({ key, save: box.save.save, text: box.save.text });
        box.save = { phase: 'saving', text: box.save.text };
    }
    await Promise.all(
        due.map(async ({ key, save, text }) => {
            try {
                await save();
            } catch (err) {
                $.ui.log(
                    `x-mod-stash: a steer was not saved (${key}): ${errorText(err)}`,
                );
            } finally {
                const box = boxOf(key);
                if (isOwnSave(box, text)) box.save = { phase: 'held', text };
            }
        }),
    );
    const failed = new Set<string>();
    const replayed = new Set<string>();
    let isOffered = false;
    for (const { key, text } of lost)
        await saveTyped($, key, text, boxes.get(key)?.base)
            .then(async (isSaved) => {
                if (isSaved && !(await holdsSteer($, key, text)))
                    throw new Error('the store does not hold it');
                if (isSaved) replayed.add(key);
            })
            .catch((err) => {
                const box = boxOf(key);
                const tries = (box.tries ?? 0) + 1;
                box.tries = tries;
                failed.add(key);
                if (tries >= REPLAY_TRIES) {
                    // a second give-up on the same box stacks: the board offers the newest, then the one before
                    keep(key, text);
                    box.tries = undefined;
                    box.remountText = undefined;
                    if (isOwnSave(box, text)) box.save = undefined;
                    isOffered = true;
                }
                $.ui.log(
                    `x-mod-stash: a kept steer was not saved (try ${tries} of ${REPLAY_TRIES}${tries >= REPLAY_TRIES ? ', kept for the board to offer back' : ''}): ${errorText(err)}`,
                );
            });
    if (!due.length && !lost.length) return;
    // only what this flush saved: a box typed into while it waited keeps its text
    for (const { key, text } of due) {
        if (!(await holdsSteer($, key, text))) continue;
        await settleHeld($, key);
        landed(key, text);
        const box = boxOf(key);
        if (isOwnSave(box, text)) box.save = undefined;
    }
    for (const { key, text } of lost) {
        const box = boxOf(key);
        if (failed.has(key) || !isOwnSave(box, text)) continue;
        if (replayed.has(key)) await settleHeld($, key);
        else {
            // it yielded, or its box is gone: a newer steer draws, and his words stay on offer
            box.remountText = undefined;
            const now = await storedSteer($, key);
            if (now?.trim() && !sameSteer(now, text)) {
                keep(key, text);
                isOffered = true;
            }
        }
        landed(key, text);
        box.tries = undefined;
        box.save = undefined;
    }
    keepFields($);
    // publish only redraws an open board: on a closed one it would flush again and spend the other replays' tries
    if (isOffered && (await isOpen($))) await view.publish();
}
const FIELDS = { key: 'fields', plugin: 'x-mod-stash' } as const;
// a hot reload starts a fresh module, and render may not write $.state: a keystroke, a save and an unmount keep the
// boxes here, in order, since a keystroke lands in a sync handler where no write can be awaited (FRM-492)
let fieldsWrite: Promise<unknown> = Promise.resolve();
let fieldsKept = '';
// only a box being typed into, holding a draft or a kept steer is kept, so the key never grows with every box ever drawn; a hook that
// runs before a reloaded module's start takes the kept boxes back first, or it would write the fresh module's empty boxes
function keepFields($: EngineInterface) {
    fieldsWrite = fieldsWrite
        .then(async () => {
            await takeFieldsOnce($);
            const kept: Record<string, StashField> = {};
            for (const [key, box] of boxes) {
                const pending = box.save?.text;
                if (
                    !box.draft &&
                    pending === undefined &&
                    !box.kept?.length &&
                    box.left === undefined
                )
                    continue;
                kept[key] = {
                    ...(box.draft ? { draft: box.draft } : {}),
                    ...(box.gen ? { gen: box.gen } : {}),
                    ...(pending === undefined ? {} : { pending }),
                    ...(pending === undefined || box.base === undefined
                        ? {}
                        : { base: box.base }),
                    ...(box.kept?.length ? { keptSteers: box.kept } : {}),
                    ...(box.left === undefined ? {} : { left: box.left }),
                };
            }
            const text = JSON.stringify(kept);
            if (text === fieldsKept) return;
            fieldsKept = text;
            await $.state.set(FIELDS, kept);
        })
        .catch((err) =>
            $.ui.log(`x-mod-stash: steer boxes not kept: ${errorText(err)}`),
        );
}
// one take per module: a draw, a flush or a write that runs before the start waits on the same read
let fieldsTaken: Promise<void> | undefined;
// a start always takes the kept boxes back, whatever an earlier draw took
export function retakeFields($: EngineInterface) {
    fieldsTaken = takeFields($);
    return fieldsTaken;
}
export function takeFieldsOnce($: EngineInterface) {
    fieldsTaken ??= takeFields($);
    return fieldsTaken;
}
// a reload's start takes the boxes back, so each draws on as it mounted
async function takeFields($: EngineInterface) {
    const kept = (await $.state.get(FIELDS)).value ?? {};
    for (const [key, f] of Object.entries(kept)) {
        const box = boxOf(key);
        box.draft ??= f.draft;
        box.gen ??= f.gen;
        if (f.pending !== undefined && !box.save) {
            box.save = { phase: 'held', text: f.pending };
            if (f.base !== undefined) box.base = f.base;
        }
        if (f.keptSteers?.length && !box.kept?.length) box.kept = f.keptSteers;
        box.left ??= f.left;
    }
}
// a press on a kept steer saves it over whatever the box holds now: his own pick, so no base to yield to
export async function offerBack(
    $: EngineInterface,
    key: string,
    view: ViewDoors,
) {
    const text = boxes.get(key)?.kept?.at(-1);
    if (text === undefined) return;
    const isSaved = await saveTyped($, key, text, undefined, false).catch(
        (err) => {
            $.ui.log(
                `x-mod-stash: a kept steer was not saved: ${errorText(err)}`,
            );
            return false;
        },
    );
    // a yield, a gone target or a locked ask wrote nothing: the offer stays
    if (!isSaved) return;
    dropNewest(key);
    landed(key, text);
    keepFields($);
    await view.publish();
}
// ✕ on a kept steer with no box: drops the newest, his choice, so a gone box's text has a way out
export async function dropKept(
    $: EngineInterface,
    key: string,
    view: ViewDoors,
) {
    dropNewest(key);
    keepFields($);
    await view.publish();
}
function dropNewest(key: string) {
    const box = boxOf(key);
    box.kept = box.kept?.slice(0, -1);
}
// the steer the store holds for a box, read the way its save writes it; undefined for none or a box that is gone
async function storedSteer($: EngineInterface, key: string) {
    const target = steerTargetOf(key);
    if (target?.kind === 'ask')
        return (await currentOrbit($)).asks.find((a) => a.id === target.id)
            ?.steer;
    if (target?.kind === 'plan') return (await currentOrbit($)).plan?.steer;
    return target ? (await laneSteers($))[target.id]?.steer : undefined;
}
async function holdsSteer($: EngineInterface, key: string, text: string) {
    return sameSteer(await storedSteer($, key), text);
}
// a held text reached the store: the ask's box keeps drawing it as what it mounted with, since a changed value resets the field
async function settleHeld($: EngineInterface, key: string) {
    const box = boxOf(key);
    const held = box.remountText;
    box.remountText = undefined;
    const target = steerTargetOf(key);
    if (held === undefined || target?.kind !== 'ask') return;
    await inMarking(async () => {
        const o = await currentOrbit($);
        await putOrbit($, {
            ...o,
            asks: o.asks.map((a) =>
                a.id === target.id ? { ...a, shown: held } : a,
            ),
        });
    });
}
// a dropped view's boxes mount again with the stored steer, or a text the store refused; a fold, a closed board and a
// thread switch all come through here
export async function forgetMountedText($: EngineInterface) {
    await takeFieldsOnce($);
    holdUnsaved();
    await unmountSteers($);
}
function holdUnsaved() {
    for (const box of boxes.values()) {
        box.draft = undefined;
        box.remountText = box.save?.text;
    }
}
// a sent steer is the turn's, so a later clear and a newer steer offer nothing back
async function isSentSteer($: EngineInterface, key: string) {
    const target = steerTargetOf(key);
    if (target?.kind !== 'ask') return false;
    return !!(await currentOrbit($)).asks.find((a) => a.id === target.id)
        ?.isLocked;
}
// a turn carried these boxes' text while he was away: it is sent, so a newer steer at his return offers nothing back
export function carried($: EngineInterface, keys: string[]) {
    const left = keys.flatMap((key) => {
        const box = boxes.get(key);
        return box?.left === undefined ? [] : [box];
    });
    for (const box of left) box.left = undefined;
    if (left.length) keepFields($);
}
// a thread switch on the desktop drops the board's view: every word goes to the store as he leaves, however soon after
// the last keystroke, and a remote steer is no longer held off by his typing; the boxes forget what they mounted with
// here, not at the return, since the return's first draw can overtake the attach hook (FRM-531 sixth sense)
export async function leaveBoxes($: EngineInterface, view: ViewDoors) {
    // before the first wait: a slow save must not leave the return's first draw reading the old text
    holdUnsaved();
    try {
        await flushFields($, view);
    } finally {
        await forgetMountedText($);
    }
    for (const box of boxes.values()) box.left = undefined;
    for (const [key, box] of boxes)
        if (
            box.base?.trim() &&
            !box.save &&
            (await holdsSteer($, key, box.base)) &&
            !(await isSentSteer($, key))
        )
            box.left = box.base;
    keepFields($);
}
// a steer another board wrote while he was away wins, and his text is offered
export async function returnToBoxes($: EngineInterface, view: ViewDoors) {
    // a steer another board wrote may still wait as a mark the poll has not read
    await absorbMarks($, isTypedHere);
    let isOffered = false;
    const left = [...boxes].flatMap(([key, box]) =>
        box.left === undefined ? [] : [{ key, text: box.left }],
    );
    for (const box of boxes.values()) box.left = undefined;
    for (const { key, text } of left) {
        const now = await storedSteer($, key);
        if (sameSteer(now, text) || !now?.trim()) continue;
        keep(key, text);
        isOffered = true;
    }
    keepFields($);
    if (isOffered) await view.publish();
}
// a box's one write, for the draws and the replay alike: `gone` for a locked or resolved ask or no plan, `yielded` for a
// plan steer whose base moved; `typedId` names the ask whose own box typed it, so its box keeps what it mounted with;
// `isBase`, when given, lets a plan steer land only over the one it was typed over, read inside the plan's lock
export async function writeSteer(
    $: EngineInterface,
    target: SteerTarget,
    value: string,
    typedId?: string,
    isBase?: (now: string | undefined) => boolean,
): Promise<'written' | 'gone' | 'yielded'> {
    const steer = steerOf(value);
    switch (target.kind) {
        case 'ask': {
            const o = await currentOrbit($);
            // a locked or resolved ask takes no steer: markAsks skips it without a word
            const ask = o.asks.find((a) => a.id === target.id);
            if (!ask || ask.isLocked || ask.isResolved) return 'gone';
            const now = await $.clock.now();
            await markAsks(
                $,
                (x) =>
                    x.id !== target.id
                        ? x
                        : x.mark && !sameSteer(x.steer, steer)
                          ? { ...x, steer, steeredAt: now }
                          : { ...x, steer },
                false,
                typedId,
            );
            return 'written';
        }
        case 'plan':
            return inMarking(async () => {
                const o = await currentOrbit($);
                if (!o.plan) return 'gone';
                if (isBase && !isBase(o.plan.steer)) return 'yielded';
                await saveOrbit($, { ...o, plan: { ...o.plan, steer } });
                return 'written';
            });
        case 'lane':
            await changeLaneSteer($, target.id, (n) => ({ ...n, steer }));
            return 'written';
        default:
            return target satisfies never;
    }
}
// the save a box's closure ran, rebuilt from its key: the closure went with the old module. it lands only while the
// stored steer is still the one the text was typed over or none at all, so a newer steer from another board wins; a text kept with no
// base came from a module before the base was kept, and lands as it did there; true only once the steer was written, so
// a yield, a target gone or a locked ask reads false; `isTyped` false (an offer pressed back) remounts an ask's box
async function saveTyped(
    $: EngineInterface,
    key: string,
    text: string,
    base?: string,
    isTyped = true,
): Promise<boolean> {
    const target = steerTargetOf(key);
    if (!target) return false;
    const isBase = (now: string | undefined) =>
        base === undefined || !now?.trim() || sameSteer(now, base);
    const yielded = () => {
        $.ui.log(`x-mod-stash: a kept steer yielded to a newer one (${key})`);
        return false;
    };
    if (target.kind !== 'plan' && !isBase(await storedSteer($, key)))
        return yielded();
    const written = await writeSteer(
        $,
        target,
        text,
        isTyped && target.kind === 'ask' ? target.id : undefined,
        target.kind === 'plan' ? isBase : undefined,
    );
    if (written === 'yielded') return yielded();
    return written === 'written';
}
// a steer field remounts on a clear it cannot otherwise show; a number field keeps its typed text beside its refusal line
const isNumberField = (key: string) =>
    key.startsWith('knob:') || key === 'compact-at';
export function field($: EngineInterface, key: string, saved: string) {
    const isNumber = isNumberField(key);
    const box = boxes.get(key);
    const view = fieldView(
        box?.draft,
        saved,
        // clock-ok: a field draws in a sync render, where $.clock.now() cannot be awaited
        Date.now(),
        isNumber,
    );
    if (view.kind === 'held') boxOf(key).draft = view.draft;
    else if (box) box.draft = undefined;
    if (view.kind === 'outside' && view.isRemount && !isNumber)
        boxOf(key).gen = (box?.gen ?? 0) + 1;
    const value =
        view.kind === 'held' ? view.draft.drawn : (heldOver(key) ?? saved);
    const gen = boxes.get(key)?.gen;
    return {
        key: gen ? `${key}#${gen}` : key,
        // the save waits for a pause: each save redraws the board, and a redraw mid-typing scrolled the field back to its
        // start (dima's video, 16:40); a press, a prompt or a tool call flushes it first
        type: (text: string, save: () => unknown) => {
            const typedBox = boxOf(key);
            // clock-ok: a keystroke lands in a sync handler, where $.clock.now() cannot be awaited
            typedBox.draft = typedInto(typedBox.draft, value, text, Date.now());
            // a number is a few characters and never scrolls: it saves on each keystroke, as its refusal line needs
            if (isNumberField(key)) return void save();
            typed($, key, text, saved, save);
        },
        value,
    };
}
// every field's last keystroke, for the holds that wait out typing
export const typedAts = () =>
    [...boxes.values()].flatMap((box) => [
        ...(box.draft ? [box.draft.at] : []),
        ...(box.typedAt === undefined ? [] : [box.typedAt]),
    ]);
function typed(
    $: EngineInterface,
    key: string,
    text: string,
    saved: string,
    save: () => unknown,
) {
    const box = boxOf(key);
    if (box.save?.phase === 'waiting') box.save.timer.cancel();
    // a burst's first keystroke records the steer it types over; right after his own save the render may still show the
    // steer before it, and that one is his own save too
    if (
        !box.save &&
        !(
            box.base !== undefined &&
            (sameSteer(saved, box.base) || sameSteer(saved, box.before))
        )
    )
        box.base = saved;
    box.save = {
        phase: 'waiting',
        save,
        text,
        timer: $.clock.after(FIELD_SAVE_MS, async () => {
            const own = boxOf(key);
            own.save = { phase: 'saving', text };
            try {
                await save();
            } finally {
                if (isOwnSave(own, text)) own.save = { phase: 'held', text };
            }
            if (await holdsSteer($, key, text)) {
                await settleHeld($, key);
                landed(key, text);
                if (isOwnSave(own, text)) own.save = undefined;
            }
            keepFields($);
            await keepShelfIfMoved($);
        }),
    };
    keepFields($);
}
// an ask's own steer box draws the text it mounted with, under its remount count, both kept on the ask in $.state: no
// history to cap, and a reload, a poll or another session's redraw never changes its value; only a write that
// replaces the steer does (FRM-492)
export function askBox($: EngineInterface, a: OrbitAsk) {
    const key = steerKey({ id: a.id, kind: 'ask' });
    return {
        key: a.gen ? `${key}#${a.gen}` : key,
        type: (text: string, save: () => unknown) => {
            // clock-ok: a keystroke lands in a sync handler, where $.clock.now() cannot be awaited
            boxOf(key).typedAt = Date.now();
            typed($, key, text, a.steer ?? '', save);
        },
        value: heldOver(key) ?? a.shown ?? a.steer ?? '',
    };
}
// a steer typed into this session's own box a moment ago is newer than a card's edit that lands now
export const isTypedHere = (askId: string) =>
    isTypingAt(
        [boxes.get(steerKey({ id: askId, kind: 'ask' }))?.typedAt ?? 0],
        // clock-ok: compared with the drafts' own Date.now() stamps, so both sides read one clock
        Date.now(),
    );
// an unmounted box mounts again with the stored steer: a fold or a closed board drops what each box mounted with
async function unmountSteers($: EngineInterface) {
    for (const box of boxes.values()) box.typedAt = undefined;
    keepFields($);
    await inMarking(async () => {
        const o = await currentOrbit($);
        if (!o.asks.some((a) => a.shown !== undefined)) return;
        await putOrbit($, {
            ...o,
            asks: o.asks.map(({ shown: _, ...a }) => a),
        });
    });
}

export function resetFields() {
    boxes.clear();
    fieldsWrite = Promise.resolve();
    fieldsKept = '';
    fieldsTaken = undefined;
}
