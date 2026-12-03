// 🗂️ the board's own state in $.state: which cards are folded and whether dima is on mobile; its setters are the only
// writers, and orbit-store's kept copy reads it back here at a new process's start
import type { EngineInterface } from 'claude-code';

import { LANE_ROLES } from './lanes-rules.ts';

const FOLDS = { key: 'folds', plugin: 'x-mod-stash' } as const;
const MOBILE = { key: 'mobile', plugin: 'x-mod-stash' } as const;
// a glide card's member subcard or a quiet card, folded by default
const FOLDED_CARD = new RegExp(
    `^(lane:[^:]+:(${LANE_ROLES.join('|')})|quiet:.+)$`,
);
// one fold rule for every card: open until folded, but a glide card's member subcard starts folded to its count
export const foldedOf = (kept: Record<string, boolean>, card: string) =>
    kept[card] ?? FOLDED_CARD.test(card);
// a draw's read subscribes it: a fold redraws the board
export async function readFolds($: EngineInterface) {
    return (await $.state.get(FOLDS)).value ?? {};
}
export async function toggleFold($: EngineInterface, card: string) {
    const was = await readFolds($);
    await $.state.set(FOLDS, { ...was, [card]: !foldedOf(was, card) });
}
export async function isMobile($: EngineInterface) {
    return (await $.state.get(MOBILE)).value === true;
}
export async function setMobile($: EngineInterface, isOn: boolean) {
    await $.state.set(MOBILE, isOn).catch(() => undefined);
}
// a new process with an empty $.state takes back the folds and mobile mode its conversation kept
export async function resumeBoard(
    $: EngineInterface,
    kept: { folds?: Record<string, boolean>; mobile?: boolean },
) {
    if (kept.folds) await $.state.set(FOLDS, kept.folds);
    if (kept.mobile) await setMobile($, true);
}
