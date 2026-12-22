// a prompt's context: dima's marks and steers, the orbit and lane notes, held pings, herdr's
// joins, the fill and the wind, the clock; each told once and only while its 🎛️ switch is on

import type { Args, EngineInterface, Next } from 'claude-code';

import type { StashLane } from '../types/stash.d.ts';
import { isMobile, setMobile } from './board-state.ts';
import { emoji } from './emoji-names.ts';
import { carried, flushFields, isTypedHere } from './fields.ts';
import { hangNotesGivenBack, takeHangNotes } from './hang-heal.ts';
import {
    heldGivenBack,
    heldLanded,
    quietLocked,
    steerLines,
    takeSteers,
} from './held.ts';
import {
    joinsLocked,
    settleJoins,
    takeJoins,
    typedJoinAt,
    untakeJoins,
} from './joins.ts';
import { type Leftovers, settleFold, takeLeftovers } from './joins-send.ts';
import {
    type AfkOff,
    PING,
    type ViewDoors,
    afkInEffect,
    afkOffByTyping,
    afkOffGivenBack,
    prepareTurn,
    shiftBackNote,
    steerTypedAt,
} from './keep-warm.ts';
import { takeLaneMoves } from './lanes-follow.ts';
import { laneSeat, lanesRun } from './lanes-owner.ts';
import {
    LANE_STEER,
    type LaneSteer,
    type TakenSteer,
    laneMovesGivenBack,
    laneSteers,
    laneSteersGivenBack,
    lanesWrite,
    readLanes,
    showLanes,
} from './lanes-store.ts';
import { ORBIT_TOOL, isFresh, planText } from './orbit.ts';
import {
    freeRiding,
    giveBackMarks,
    giveBackRide,
    givePlanMarkBack,
    rideMarks,
    takeMarks,
    takePlanMark,
} from './orbit-presses.ts';
import { absorbMarks, currentOrbit, orbitNow } from './orbit-store.ts';
import { LANE_STALE, ticketNote } from './orbit-tool.ts';
import { isAppPrompt } from './quiet.ts';
import { quietFlushed } from './quiet-books.ts';
import { quietHoldPrompt } from './quiet-receive.ts';
import { quietNote, quietPutBack, quietTake } from './quiet-release.ts';
import { settleTask } from './reply-fix.ts';
import { isScriptLine } from './script-line.ts';
import { currentId, isLaneOwner } from './session-identity.ts';
import { keepShelf } from './session-record.ts';
import { turnParts } from './settings-store.ts';
import { slipstreamNotes } from './slipstream.ts';
import {
    idleTurn,
    markActive,
    oweBack,
    setPrimed,
    startTurn,
    takeBackOwed,
    turn,
} from './turn.ts';
import { notePrompt } from './turn-log.ts';
import {
    LANE_STALE_TEXT,
    filled,
    howNote,
    noBoardReminder,
    orbitReminder,
    orbitTexts,
    tickSentence,
    toldHow,
    toldHowAs,
    toldOrbit,
    toldOrbitAs,
    toldStaleAs,
    toldStaleLanes,
} from './turn-notes.ts';
import { CONTEXT } from './usage.ts';
import { errorText } from './util.ts';
import {
    fillGivenBack,
    nextTurnNo,
    takeFill,
    takeWind,
    windGivenBack,
} from './wind-run.ts';

// mobile mode: mods draw nothing on the phone, so the session prints the open asks as the asks fence instead

// every thread's one AFK line, a member's included (FRM-747): since when, what is the thread's own to do while he is
// away and what waits for his return (his o4 tick, 14 Dec); only his own press hands over a real-pointer click;
// the store's own key decides, so a process whose poll still holds afk on says nothing once he is back
export async function awayNote($: EngineInterface) {
    const away = await afkInEffect($);
    if (!away) return undefined;
    const when = new Date(away.since);
    const now = new Date(await $.clock.now());
    const day =
        when.toDateString() === now.toDateString()
            ? ''
            : `${when.toDateString().slice(4, 10)} `;
    const since = `dima is afk since ${day}${when.toTimeString().slice(0, 5)}`;
    const waits =
        'what he must see or decide waits for his return: a look or test card, a design call, anything irreversible. send no ping.';
    if (away.by === 'hand')
        return `${since}: run on your own. anything that waits only on his hands or on him being off the screen (a real-pointer click, a probe, a pick with a clear default) is yours: do it, log it with its undo. ${waits}`;
    return `${since}${away.by === 'clock' ? ', the clock turned it on' : ''}: run on your own. a pick with a clear default is yours: do it, log it with its undo. a real-pointer click still waits for his yes. ${waits}`;
}
// dima at the prompt, typing into a background job, on his phone or the web
const DIMA_ORIGINS = ['composer', 'sdk', 'bridge'] as const;
// the phases guard, no extra turn and no Stop block: one line at the first prompt, one nudge in a turn's tool results (dima's o14)
const PHASES_START = `phases are your live plan: set them with ${ORBIT_TOOL}'s plan op and keep them current as the work moves.`;
const BACK_AT_MAC = /\bback at the mac\b|\bmobile mode off\b/i;
// dima asking clio about cost: her context points at the price facts once, so she never answers from recall (o171; 10-13
// she quoted a cache read at 1/10 of input, the file says 1/20)
export const COST_WORDS =
    /\b(?:tokens?|cach(?:e|ed|ing)|(?:ctx|context) costs?|pricing|mtok)\b/i;
const COST_HINT =
    "💵 a cost question: read ~/frame/home/.claude/plugin-x/skills/crew-lead/references/model-cards.md before answering (each model's price line, and the «cache reads are where agents spend» bullet), never from recall.";
// the steers dima took with 🛎️ on the lanes this thread runs; each leaves the lane once read, and a dropped prompt puts it
// back (`laneSteersGivenBack`). read and taken under the lanes lock, so the step a steer names is the one the file holds
// as it goes; none pressed costs no lock, and a lock held past its wait takes them without it, his words never stuck
export async function takeLaneSteers($: EngineInterface) {
    const isPressed = Object.values(await laneSteers($)).some((s) => s.isTaken);
    if (!isPressed) return { lines: [], taken: [] };
    // a steer counts as taken once its key is deleted, and the read is kept: a throw after a delete (the lock's rmdir)
    // retries onto what was taken, never onto a store the take already emptied, and an undeleted steer stays pressed
    let read:
        | {
              lanes: StashLane[];
              steers: Record<string, LaneSteer>;
              taken: StashLane[];
          }
        | undefined;
    const take = async () => {
        if (read) return read;
        const lanes = await readLanes($);
        const steers = await laneSteers($);
        read = { lanes, steers, taken: [] };
        // a registry that would not read names no runner: the steer stays pressed for the next read
        for (const l of await lanesRun(
            $,
            lanes.filter((l) => !l.endedAt && steers[l.id]?.isTaken),
        ).catch(() => [])) {
            await $.store.delete(LANE_STEER + l.id);
            read.taken.push(l);
        }
        return read;
    };
    const { lanes, steers, taken } = await lanesWrite($, take).catch(take);
    if (!taken.length) return { lines: [], taken: [] };
    carried(
        $,
        taken.map((l) => `lane:${l.id}:steer`),
    );
    await showLanes($, lanes);
    const lines = taken.map((l) => {
        const step = `${l.id} «${l.items[l.current]?.text ?? l.title}»`;
        const steer = steers[l.id]?.steer?.trim();
        return steer
            ? `lane steer from dima on ${step}: «${steer}»`
            : `lane tick from dima on ${step}: ${emoji('tick')} good to go`;
    });
    return {
        lines,
        taken: taken.flatMap((l): TakenSteer[] => {
            const steer = steers[l.id];
            return steer
                ? [{ id: l.id, steer, step: l.items[l.current]?.text }]
                : [];
        }),
    };
}
// the clock rides every prompt, so a reply's 📄 stamp copies it instead of guessing
async function clockLine($: EngineInterface) {
    const at = new Date(await $.clock.now());
    const offset = -at.getTimezoneOffset() / 60;
    return `now ${at.toTimeString().slice(0, 5)} UTC${offset >= 0 ? '+' : ''}${offset}`;
}
export const CATCH_UP_HEAD =
    'x-mod-stash keep-hot: dima left these for this idle thread, and its keep-hot ping carries them in; take them as his prompt.';
// a due keep-hot ping's catch-up (FRM-729:W10): his ticks and his ready herdr rows (a quill message, an annotation, a
// reaction) taken as a prompt would take them, put in the text, since the mod's own prompt skips its prompt.submit hook;
// nothing waiting, nothing taken
export async function pingCatchUp($: EngineInterface) {
    await absorbMarks($, isTypedHere);
    const isOn = await turnParts($);
    const marked = isOn('stash.orbit')
        ? await takeMarks($, (o) => o.asks.filter(isFresh))
        : [];
    const joins = await joinsLocked(() => takeJoins($)).catch(() => []);
    // oxlint-disable-next-line prefer-const -- `giveBack` reads it before it is set
    let afkOff: AfkOff | undefined;
    const giveBack = async () => {
        const backs = await Promise.allSettled([
            afkOff && afkOffGivenBack($, afkOff),
            marked.length && giveBackMarks($, marked),
            joins.length &&
                joinsLocked(() =>
                    untakeJoins(
                        $,
                        joins.map((r) => r.id),
                    ),
                ),
        ]);
        for (const b of backs)
            if (b.status === 'rejected')
                $.ui.log(
                    `x-mod-stash keep-hot: a catch-up's take was not given back: ${errorText(b.reason)}`,
                );
    };
    if (!marked.length && !joins.length) return undefined;
    afkOff = await afkOffByTyping(
        $,
        steerTypedAt(marked),
        await typedJoinAt($, joins),
    );
    // «afk off» says he is back, so the turn's first step owes it no more
    if (afkOff) takeBackOwed();
    const away = isOn('stash.afk') ? await awayNote($) : undefined;
    // a throw past the take would leave them taken for a plain ping's end to mark done unread: they go back first
    try {
        const notes = slipstreamNotes({
            asks: marked,
            rows: joins,
            tickSentence: tickSentence(await orbitTexts($), marked.length),
        });
        return {
            giveBack,
            text: [
                CATCH_UP_HEAD,
                await clockLine($),
                ...(afkOff ? [afkOff.line] : []),
                ...(away ? [away] : []),
                ...notes,
            ].join('\n\n'),
        };
    } catch (err) {
        await giveBack();
        throw err;
    }
}
// everything a prompt carries: dima's marks and steers, the orbit and lane notes, held pings, joins, the wind
export async function composePrompt(
    $: EngineInterface,
    e: Args<'prompt.submit'>,
    next: Next<'prompt.submit'>,
    view: ViewDoors,
) {
    await markActive($).catch(() => undefined);
    await flushFields($, view);
    // the app sends no attachment, and a drop would lose his image with the prompt
    const isAppShaped = e.origin?.kind === 'sdk' && !e.attachments?.length;
    // the engine's own idle notice is meta; its parser takes nothing but that notice's whole shape
    const isEngineNotice = e.isMeta === true && !e.attachments?.length;
    const hold =
        isAppShaped || isEngineNotice
            ? await quietLocked(() =>
                  quietHoldPrompt($, e.text, isEngineNotice),
              ).catch(() => undefined)
            : undefined;
    if (hold?.drop !== undefined) return { drop: hold.drop };
    // a background task's notice may reach the session as a prompt, dequeued when it went idle (the origin's docs)
    if (e.origin?.kind === 'task-notification')
        await settleTask($, e.text, view).catch(() => undefined);
    const isScript = await isScriptLine($, e.text, e.origin?.kind);
    const isUser =
        !e.isMeta &&
        !isScript &&
        !(isAppShaped && isAppPrompt(e.text)) &&
        e.text.trim().length > 0 &&
        (DIMA_ORIGINS as readonly string[]).includes(e.origin?.kind ?? '');
    if (isUser && BACK_AT_MAC.test(e.text)) await setMobile($, false);
    // his keyboard at the mac ends afk (FRM-751); a phone or web prompt leaves it on, he is away from the mac then
    const typedNow =
        isUser && e.origin?.kind === 'composer'
            ? await $.clock.now()
            : undefined;
    // prompt.submit fires when a prompt is queued (engine.md): one queued behind a running turn is no turn of its own yet, and
    // he may take it back with no word to this hook, so it takes nothing that leaves a store: the running turn's steps or
    // the next prompt do
    const isQueued = turn.isBusy;
    // 📊 who starts the turn this prompt becomes, or the one it joins (turn-log.ts)
    notePrompt(
        isScript ? 'peer' : e.origin?.kind,
        isUser,
        e.turnId !== undefined,
        e.command?.name,
    );
    await startTurn($, isUser, e.text === PING, () => prepareTurn($, view));
    // herdr's spinner and antenna's dot read working from the state file, so a turn's start writes it at once
    await keepShelf($);
    const clock = await clockLine($);
    // only dima's own prompt carries his marks; each joins once and locks until the turn ends. one queued behind a running
    // turn carries them as riders, locked only once it lands, so an Esc on that turn never hands them in twice; a prompt
    // that starts a turn finds the queue empty, so riders left over were on one he took back
    if (!isQueued) await freeRiding($);
    await absorbMarks($, isTypedHere);
    await currentOrbit($);
    const isOn = await turnParts($);
    const isMarkable = turn.isUserTurn && isOn('stash.orbit');
    const isRider = isQueued && isMarkable;
    const words = hold?.text ?? e.text;
    const marked = isMarkable
        ? isRider
            ? await rideMarks($, words)
            : await takeMarks($, (o) => o.asks.filter(isFresh))
        : [];
    const tickets = turn.isUserTurn ? await ticketNote($, e.text) : undefined;
    const texts = await orbitTexts($);
    // with no board the whole reply shape rides every prompt; the board's return then prints the state once
    const isNoBoard = (await isMobile($)) || !isOn('stash.orbit');
    const told = isNoBoard
        ? undefined
        : orbitReminder(orbitNow(), isOn, toldOrbit, texts.plan);
    const reminder = isNoBoard ? noBoardReminder(orbitNow(), isOn) : told?.line;
    const how = isOn('stash.orbit') ? howNote(texts) : undefined;
    const isFirst =
        orbitNow().turns === 0 && !orbitNow().plan && !turn.isPrimed;
    setPrimed(true);
    // a lane speaks only in the thread that runs it: dima's steer on a current step riding its next prompt once, from any
    // board, and in main a card of her own stale after LANE_STALE of her turns, a count no other thread's moves share
    const isOwner = await isLaneOwner($);
    const isSeat = Boolean(await laneSeat($)) && isOn('stash.glide');
    const laneMoves = isSeat && !isQueued ? await takeLaneMoves($) : [];
    const live = isSeat
        ? await lanesRun(
              $,
              (await readLanes($)).filter((l) => !l.endedAt),
          ).catch(() => [])
        : [];
    const staleNow = live.filter(
        (l) =>
            isOwner && !l.runner && orbitNow().turns - l.movedAt >= LANE_STALE,
    );
    // a lane is told stale once, and again only after it moved and went stale anew: the move is in the key, since a
    // turn the mod started itself grows the count with no prompt to clear an id
    const staleKey = (l: { id: string; movedAt: number }) =>
        `${l.id}@${l.movedAt}`;
    const laneStale = staleNow
        .filter((l) => !toldStaleLanes.has(staleKey(l)))
        .map((l) =>
            filled(texts.lane ?? LANE_STALE_TEXT, {
                id: l.id,
                n: orbitNow().turns - l.movedAt,
                title: l.title,
            }),
        );
    // only the thread that runs a lane takes its steer: a member's prompt never carries one
    const laneSteers =
        turn.isUserTurn && isSeat && !isQueued
            ? await takeLaneSteers($)
            : { lines: [], taken: [] };
    // dima's own prompt carries his phases mark
    const planMark =
        turn.isUserTurn && !isQueued && isOn('stash.phases')
            ? await takePlanMark($)
            : undefined;
    // held member pings ride the next prompt of any origin, once (quiet comms)
    const quiet = isQueued
        ? { held: [] }
        : await quietLocked(() => quietTake($));
    // herdr's joins ride any turn but the keep-hot ping, in the order written (FRM-584); a prompt queued behind a
    // running turn takes none, since that turn's end would stamp them before the prompt runs: its tool steps take them
    const none: Leftovers = { context: [], fold: [], fresh: [], ids: [] };
    const joins =
        turn.pinged || isQueued
            ? none
            : await joinsLocked(() =>
                  takeLeftovers($, isUser ? words : undefined),
              ).catch(() => none);
    const afkOff = await afkOffByTyping(
        $,
        typedNow,
        steerTypedAt(marked),
        await typedJoinAt($, joins.fresh),
    );
    // 🐦‍🔥 a board asked this session for a second wind: the note rides this turn, whatever started it
    const costHint =
        isUser && isOwner && isOn('stash.cost') && COST_WORDS.test(e.text)
            ? COST_HINT
            : undefined;
    const taken = isQueued
        ? undefined
        : await takeSteers($, isOn).catch(() => undefined);
    const steers = taken?.messages ?? [];
    nextTurnNo();
    const isWinding = !isQueued && isOn('stash.second-wind');
    const fill = isWinding
        ? await takeFill(
              $,
              (await $.store
                  .get(CONTEXT + (await currentId($)))
                  .catch(() => undefined)) as number | undefined,
          ).catch(() => undefined)
        : undefined;
    const wind = isWinding
        ? await takeWind($, isOwner).catch(() => undefined)
        : undefined;
    const hang = isQueued ? undefined : await takeHangNotes($);
    // what the take emptied goes back if the prompt never went in: a hook below dropped it, or threw; one failed give-back
    // never keeps the others from theirs
    const isBackOwed = takeBackOwed();
    const giveBack = async () => {
        if (isBackOwed) oweBack();
        const backs = await Promise.allSettled([
            afkOff && afkOffGivenBack($, afkOff),
            isRider
                ? giveBackRide($, words)
                : marked.length && giveBackMarks($, marked),
            laneMovesGivenBack($, laneMoves),
            laneSteersGivenBack($, laneSteers.taken),
            planMark && givePlanMarkBack($, planMark),
            quiet.held.length && quietLocked(() => quietPutBack($, quiet.held)),
            joins.ids.length &&
                joinsLocked(() => settleFold($, joins.ids, false)),
            joins.context.length && joinsLocked(() => settleJoins($, false)),
            taken && heldGivenBack($, taken),
            wind && windGivenBack($, wind.was),
            fill && fillGivenBack($, fill.was),
            hang && hangNotesGivenBack($, hang),
        ]);
        for (const b of backs)
            if (b.status === 'rejected')
                $.ui.log(
                    `x-mod-stash: a dropped prompt's take was not given back: ${errorText(b.reason)}`,
                );
    };
    const away = isOn('stash.afk') ? await awayNote($) : undefined;
    const back =
        isBackOwed && !afkOff && isOn('stash.afk')
            ? await shiftBackNote($)
            : undefined;
    const sent = await next({
        ...e,
        context: [
            ...(e.context ?? []),
            clock,
            ...(afkOff ? [afkOff.line] : []),
            ...(away ? [away] : []),
            ...(back ? [back] : []),
            ...slipstreamNotes({
                asks: marked,
                tickSentence: tickSentence(texts, marked.length),
            }),
            ...(isFirst && isOn('stash.phases') ? [PHASES_START] : []),
            ...(reminder ? [reminder] : []),
            ...(how && how !== toldHow ? [how] : []),
            ...laneStale,
            ...laneMoves,
            ...laneSteers.lines,
            ...(planMark ? [planText(planMark)] : []),
            ...(quiet.held.length ? [quietNote(quiet.held)] : []),
            ...slipstreamNotes({ rows: joins.context }),
            ...(tickets ? [tickets] : []),
            ...(fill ? [fill.line] : []),
            ...(wind ? [wind.line] : []),
            ...steerLines(steers),
            ...(costHint ? [costHint] : []),
            ...(hang?.lines ?? []),
        ],
        text: [...joins.fold, words].join('\n\n'),
    }).catch(async (err: unknown) => {
        await giveBack();
        if (!isQueued) await idleTurn($);
        throw err;
    });
    // told only once the prompt went on: one another hook dropped leaves the state to tell again
    if (sent.drop !== undefined) {
        await giveBack();
        if (!isQueued) await idleTurn($);
        return sent;
    }
    if (joins.ids.length)
        await joinsLocked(() => settleFold($, joins.ids, true)).catch(
            () => undefined,
        );
    toldOrbitAs(told?.key);
    toldHowAs(how);
    if (isSeat) toldStaleAs(staleNow.map(staleKey));
    if (quiet.held.length)
        await quietLocked(() => quietFlushed($, quiet.held)).catch(
            () => undefined,
        );
    await heldLanded($, steers);
    return sent;
}
