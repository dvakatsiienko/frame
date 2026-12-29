import type { EngineInterface } from 'claude-code';

import type { StashTurn, TurnModReason } from '../types/stash.d.ts';
import { dropSelfSubmit, noteSelfSubmit } from './turn-log.ts';
import { errorText, resetObject } from './util.ts';

// the turn as this session runs it: busy or not, whose turn, what it did, when it ended; one owner, read through
// `turn`, changed through the functions below; `$.state` turn mirrors the band's part so a reload keeps it
const TURN = { key: 'turn', plugin: 'x-mod-stash' } as const;
type TurnState = {
  // the turn clock: the last press or keystroke, and the poll's last bookkeeping pass (FRM-555)
  activeAt:    number;
  bookkeptAt:  number;
  // how many main turns completed: a tool call outliving its own turn is told from one of the turn that runs now
  endedTurns:  number;
  endedAt?:    number;
  // this turn's wrap_up carried an ask: the Stop check reads it (FRM-427)
  isBusy:      boolean;
  isNudged:    boolean;
  isPrimed:    boolean;
  isUserTurn:  boolean;
  // the phases nudge fires only on a turn that did real work: an edit, a spawn or a stop, a commit, a lane move — a q&a
  // turn keeps quiet and the 3-turn stale mark covers it (PK-70: 235 plan calls in a session, the nudge on every turn)
  isWorkTurn:  boolean;
  isWrapAsked: boolean;
  pinged:      boolean;
  isBackOwed:  boolean;
  turnAfk?:    boolean;
  // the «afk off» this session took itself, by when he typed: its own line says it
  offHeardAt:  number;
  afkBy?:      StashTurn[ 'afkBy' ];
  awayBy?:     StashTurn[ 'awayBy' ];
  turnTools:   number;
};
const loaded = (): TurnState => ({
  activeAt:    0,
  afkBy:       undefined,
  awayBy:      undefined,
  bookkeptAt:  0,
  endedAt:     undefined,
  endedTurns:  0,
  isBackOwed:  false,
  isBusy:      false,
  isNudged:    false,
  isPrimed:    false,
  isUserTurn:  false,
  isWorkTurn:  false,
  isWrapAsked: false,
  offHeardAt:  0,
  pinged:      false,
  turnAfk:     undefined,
  turnTools:   0,
});
const state = loaded();
export const turn: Readonly<TurnState> = state;
export function resetTurn() {
  resetObject(state, loaded());
}

// when the last main turn ended: 🔥 switched on while idle counts its 50 min from here, so the ping lands inside the cache's hour
const ENDED = { key: 'ended', plugin: 'x-mod-stash' } as const;

// a start or a reload takes back what `$.state` kept: the last end, and a turn a mid-turn reload found running
export function restoreTurn(endedAt: number | undefined, kept?: StashTurn) {
  state.endedAt = endedAt;
  if (!kept) return;
  Object.assign(state, {
    afkBy:      kept.afkBy,
    awayBy:     kept.awayBy,
    isBackOwed: kept.isBackOwed === true,
    isBusy:     kept.isBusy,
    isUserTurn: kept.isUserTurn,
    pinged:     kept.isPinged,
    turnAfk:    kept.afk,
  });
}
export const bookkeep = (now: number) => {
  state.bookkeptAt = now;
};
export const setPrimed = (isPrimed: boolean) => {
  state.isPrimed = isPrimed;
};
// what the turn knows of 💨 from now on. his own press is remembered until this session hears he is back, whatever the
// clock pressed since (FRM-767)
export const setTurnAfk = (away: Away) => {
  const isUntold = state.turnAfk === true || state.isBackOwed;
  state.turnAfk = away !== undefined;
  state.afkBy = away?.by;
  if (!isUntold || state.awayBy !== 'hand') state.awayBy = away?.by;
};
// the «he is back» a turn's start could not say, taken once
export function takeBackOwed() {
  const isOwed = state.isBackOwed;
  state.isBackOwed = false;

  return isOwed;
}
// a turn that took it and never ran owes it again
export const oweBack = () => {
  state.isBackOwed = true;
};
export const hearOff = (at: number) => {
  state.offHeardAt = at;
};
export const markWork = () => {
  state.isWorkTurn = true;
};
export const markWrapAsked = () => {
  state.isWrapAsked = true;
};
export const markNudged = () => {
  state.isNudged = true;
};
// a stop hook reads the wrap_up marks once: the next stop starts clean
export const clearWrap = () => {
  state.isWrapAsked = false;
};
// the main turn completed: idle at once, its end stamped once the bookkeeping after it is done
export const endBusy = () => {
  // told he is back: whose press that was is spent
  if (!state.turnAfk && !state.isBackOwed) state.awayBy = undefined;
  state.isBusy = false;
  state.endedTurns += 1;
};
export async function endStop($: EngineInterface, endedAt: number) {
  state.endedAt = endedAt;
  await $.state.set(ENDED, endedAt).catch(() => undefined);
  await keepTurn($);
}
// a submit that never became a turn: the session is idle again
export async function idleTurn($: EngineInterface) {
  state.isBusy = false;
  await keepTurn($);
}
export async function endUserTurn($: EngineInterface) {
  state.isUserTurn = false;
  await keepTurn($);
}

// a turn starts: dima's, a peer's or the mod's own; every per-turn mark resets
function beginTurn(isUser: boolean, isPing: boolean) {
  Object.assign(state, {
    isBusy:      true,
    isNudged:    false,
    isUserTurn:  isUser,
    isWorkTurn:  false,
    isWrapAsked: false,
    pinged:      isPing,
    turnTools:   0,
  });
}

// a turn that began with no prompt.submit of its own: one queued behind a running turn is dequeued with no second event,
// so its start marks it busy; answers whether it was the first to
export async function beginQueuedTurn($: EngineInterface) {
  if (state.isBusy) return false;
  state.isBusy = true;
  await keepTurn($);

  return true;
}

// one more tool call this turn, the count after it
export function countTool() {
  state.turnTools += 1;

  return state.turnTools;
}

export async function markActive($: EngineInterface) {
  state.activeAt = await $.clock.now();
}

async function keepTurn($: EngineInterface) {
  await $.state
    .set(TURN, {
      afk:        state.turnAfk,
      afkBy:      state.afkBy,
      awayBy:     state.awayBy,
      isBackOwed: state.isBackOwed,
      isBusy:     state.isBusy,
      isPinged:   state.pinged,
      isUserTurn: state.isUserTurn,
    })
    .catch(() => undefined);
}

export async function isTurnBusy($: EngineInterface) {
  return (
    (await $.state.get(TURN).catch(() => undefined))?.value?.isBusy ??
    state.isBusy
  );
}

// every turn starts here: dima's and a peer's through prompt.submit, the mod's own through selfSubmit; `prepare` is the
// wiring's share, answering who holds 💨 when dima is afk, or when it went off
export async function startTurn(
  $: EngineInterface,
  isUser: boolean,
  isPing: boolean,
  prepare: () => Promise<Presence>,
) {
  // a seat that ran no turn while he was away knew nothing of it: 💨 went off after its last end
  const idleSince = state.isBusy ? undefined : state.endedAt;
  beginTurn(isUser, isPing);
  const { away, offAt } = await prepare();
  const isUntold =
    state.turnAfk === true ||
    state.isBackOwed ||
    (idleSince !== undefined &&
      offAt !== undefined &&
      offAt > Math.max(idleSince, state.offHeardAt));
  setTurnAfk(away);
  // 💨 went off between turns: owed until a prompt or a tool step can say so, since the mod's own turns carry no note
  state.isBackOwed = !away && isUntold;
  await keepTurn($);
}

// the mod's own prompt (the keep-hot ping, a waker line) skips this plugin's prompt.submit hook
// (mods AGENTS, probe (d)), so its turn starts here. the engine answers a drop as a value and a refusal as a throw; both
// never became a turn, so either leaves the session idle and its slot goes, or the next turn would be named for it
export async function selfSubmit(
  $: EngineInterface,
  reason: TurnModReason,
  text: string,
  isPing: boolean,
  prepare: () => Promise<Presence>,
): Promise<SubmitOutcome> {
  // a throw in the turn's start (a store read past its lock) is a refusal too: the turn it marked busy goes idle
  try {
    await startTurn($, false, isPing, prepare);
  } catch (err) {
    $.ui.log(
      `x-mod-stash ${ reason }: the turn did not start: ${ errorText(err) }`,
    );
    await idleTurn($);

    return 'refused';
  }
  noteSelfSubmit(reason);
  const outcome = await $.prompt.submit({ text }).then(
    (r): SubmitOutcome => (r.drop === undefined ? 'landed' : 'dropped'),
    (err: unknown): SubmitOutcome => {
      $.ui.log(
        `x-mod-stash ${ reason }: the submit was refused: ${ errorText(err) }`,
      );

      return 'refused';
    },
  );
  if (outcome === 'landed') return outcome;
  dropSelfSubmit(reason);
  await idleTurn($);

  return outcome;
}

type Away = { by?: StashTurn[ 'awayBy' ] } | undefined;
type Presence = { away: Away; offAt?: number };
export type SubmitOutcome = 'landed' | 'dropped' | 'refused';
