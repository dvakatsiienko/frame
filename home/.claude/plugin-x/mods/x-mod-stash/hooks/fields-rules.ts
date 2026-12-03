// ✍️ the steer boxes' pure rules: which stored steer a box writes, what a field draws while typed into, and what an
// ask's box mounts with after a write; no $, so a test drives each with no session
import type { FieldDraft, OrbitAsk } from '../types/stash.d.ts';

// a box's target: an ask's own steer, the phases card's, or a lane card's; one parse of the key, for the draws and the
// replay alike
export type SteerTarget =
    | { kind: 'ask'; id: string }
    | { kind: 'plan' }
    | { kind: 'lane'; id: string };
export function steerKey(target: SteerTarget) {
    switch (target.kind) {
        case 'ask':
            return `orbit:steer:${target.id}`;
        case 'plan':
            return 'plan:steer';
        case 'lane':
            return `lane:${target.id}:steer`;
        default:
            return target satisfies never;
    }
}
export function steerTargetOf(key: string): SteerTarget | undefined {
    const ask = /^orbit:steer:(.+)$/.exec(key)?.[1];
    if (ask) return { id: ask, kind: 'ask' };
    if (key === 'plan:steer') return { kind: 'plan' };
    const lane = /^lane:([^:]+):steer$/.exec(key)?.[1];
    return lane ? { id: lane, kind: 'lane' } : undefined;
}

// a field never redraws because of its own typing: the surface runs a keystroke ahead of this module, so any changed
// `value` — the stored steer, or even the latest text this module heard — reset the field and threw the caret (dima,
// 16:15 and 16:22). while typing, the field keeps drawing the value it showed; once typing has been quiet for
// FIELD_QUIET_MS the stored text takes over. a change from outside (a steer cleared once it joined a turn) is drawn at
// once; when it equals what is already drawn the surface would keep the typed text, so the field remounts under a new key
// dima's o8, 17:14: «1-2 s at least» — a short pause no longer snaps a long field back to its start
export const FIELD_QUIET_MS = 3000;
// a field was typed into within the quiet window: the poll holds its redraw till it passes
export const isTypingAt = (typedAt: readonly number[], now: number) =>
    typedAt.some((at) => now - at < FIELD_QUIET_MS);
// a steer keeps its text as typed: a trimmed save was drawn back once typing went quiet, and the desktop field lost
// what the trim cut (dima's wisp, 10-13 15:42); only spaces is no steer, and the model reads it trimmed
export const steerOf = (value: string) => (value.trim() ? value : undefined);
export type FieldView =
    | { kind: 'held'; draft: FieldDraft }
    | { kind: 'saved' }
    | { kind: 'outside'; isRemount: boolean };
export function fieldView(
    draft: FieldDraft | undefined,
    saved: string,
    now: number,
    isNumber = false,
): FieldView {
    if (!draft) return { kind: 'saved' };
    const isOwn = draft.sent.includes(saved);
    const isLag = saved === draft.drawn && !draft.isLanded;
    if (!isOwn && !isLag)
        return { isRemount: saved === draft.drawn, kind: 'outside' };
    // a text field never swaps its value for the stored one: the surface scrolls a field back to its start on any value
    // change, equal text or not; a number is short, so it may snap back to the stored value
    if (isNumber && now - draft.at >= FIELD_QUIET_MS) return { kind: 'saved' };
    // a landed save drops the texts typed before it, since saves land in order: the history holds only what is in
    // flight, with no cap a long burst could overflow (FRM-492)
    return {
        draft: isOwn
            ? {
                  ...draft,
                  isLanded: true,
                  sent: draft.sent.slice(draft.sent.indexOf(saved)),
              }
            : draft,
        kind: 'held',
    };
}
export const typedInto = (
    draft: FieldDraft | undefined,
    drawn: string,
    text: string,
    now: number,
): FieldDraft => ({
    at: now,
    drawn: draft?.drawn ?? drawn,
    isLanded: draft?.isLanded ?? false,
    sent: [...(draft?.sent ?? []), text],
});

// what an ask's steer box mounts with after a write, always read off the stored ask: typing keeps what it showed; any
// other change to the steer shows the new one, under a new key when the box already shows that text, since the surface
// keeps typed text under an unchanged value; a write made from a read older than his last typed save keeps his steer
export function mounted(
    was: OrbitAsk | undefined,
    a: OrbitAsk,
    isTyped: boolean,
): OrbitAsk {
    if (!was) return a;
    const { gen: _gen, rev: _rev, shown: _shown, steer, ...rest } = a;
    const box = (
        shown: string | undefined,
        gen: number | undefined,
        rev = was.rev,
    ) => ({
        ...(shown === undefined ? {} : { shown }),
        ...(gen ? { gen } : {}),
        ...(rev ? { rev } : {}),
    });
    const withSteer = (s: string | undefined) =>
        s === undefined ? {} : { steer: s };
    const drew = was.shown ?? was.steer ?? '';
    if (isTyped)
        return steer === was.steer
            ? { ...rest, ...withSteer(steer), ...box(was.shown, was.gen) }
            : {
                  ...rest,
                  ...withSteer(steer),
                  ...box(drew, was.gen, (was.rev ?? 0) + 1),
              };
    if ((a.rev ?? 0) !== (was.rev ?? 0) || steer === was.steer)
        return { ...rest, ...withSteer(was.steer), ...box(was.shown, was.gen) };
    const shown = steer ?? '';
    return {
        ...rest,
        ...withSteer(steer),
        ...box(shown, shown === drew ? (was.gen ?? 0) + 1 : was.gen),
    };
}
