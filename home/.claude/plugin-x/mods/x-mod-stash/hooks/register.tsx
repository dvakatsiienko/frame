/* @jsx h */
import type { EngineInterface, Register } from 'claude-code';

import { renderBand } from './band.tsx';
import { boardCommand, drawBoard } from './board.tsx';
import { setMobile } from './board-state.ts';
import { openBoot } from './boot.ts';
import { needEmoji } from './emoji.ts';
import { flushFields, leaveBoxes, returnToBoxes } from './fields.ts';
import { WIND_DELAY_MS, armRelease, moveClearedHeld } from './held.ts';
import { joinsLocked, settleJoins } from './joins.ts';
import { startSendLoop } from './joins-send.ts';
import {
    holdCatchUp,
    hotAtTurnEnd,
    limitAtTurnEnd,
    restartHot,
    seatDefaults,
} from './keep-warm.ts';
import { turnEnded } from './orbit.ts';
import { landRiding, noteQueueMove } from './orbit-presses.ts';
import {
    EMPTY_ORBIT,
    currentOrbit,
    inMarking,
    leaveOrbit,
    marksRead,
    resumeOrbit,
    saveOrbit,
} from './orbit-store.ts';
import { composePrompt, pingCatchUp } from './prompt-notes.ts';
import { quietCommand, quietDeliveryTest } from './quiet-commands.ts';
import { receiveMessage } from './quiet-receive.ts';
import {
    fixDrawnReply,
    fixStoredReply,
    settleReply,
    stampTurn,
} from './reply-fix.ts';
import { isHcLine } from './script-line.ts';
import { followSeatName } from './seat.ts';
import { endSession, forget } from './session-end.ts';
import { currentId, refreshThreads } from './session-identity.ts';
import { keepShelf, keepShelfIfMoved, noteModel } from './session-record.ts';
import { resetModules } from './session-reset.ts';
import { startSession } from './session-start.ts';
import { drawSettingsPane } from './settings-pane.tsx';
import { partsShown, setSettingsOpen } from './settings-store.ts';
import { onToolCall } from './step-notes.ts';
import { beginQueuedTurn, endBusy, endStop, markActive } from './turn.ts';
import {
    endRow,
    noteCard,
    noteDelivery,
    noteTool,
    pruneTurnLog,
    restoreRow,
    startRow,
    starterOf,
} from './turn-log.ts';
import { measureUsage, noteStep } from './usage.ts';
import { errorText } from './util.ts';
import { load, publish, viewDoors } from './view.ts';
import { compactSession, windAfterTurn } from './wind-run.ts';

// x-mod-stash: dima's command center above the prompt, one row; FTR.md lists every feature.
// orbit: the session's asks to dima and its plan, written through its own tool, ticked in the board; its open asks are
// mirrored into $.store (one key per session), so the board counts every session's.
// afk: one switch every session polls; while it is on, every prompt carries an away note, and a flip reaches a running turn.
// keep-hot: while on and idle, one ping 50 min after the last turn ended keeps the prompt cache warm; the switch lives in $.store, so a reload keeps it

// the fleet board: cc's registry gives each session's state; each session's stash adds its 🔭 wait and context fill
// 🎛️ is a pane of its own, which the surface tabs beside 🚦: the band is capped by cc, the list outgrew it (dima's pick a of
// four homes, 16:20); a tab row inside a pane was proven too, kept as an idea in api-map.md
// mobile mode: mods draw nothing on the phone, so the session prints the open asks as the asks fence instead
// a render matcher's requestId is a literal at the call site: the validator reads an imported const as unknown, so the
// two pane ids stay spelled here beside the roster's own
const BOARD = 'x-cc-deck';
const SETTINGS_PANE = 'stash-settings';
const MOBILE_SKILL = /(^|:)mobile-mode$/;
const MOBILE_OFF = /ARGUMENTS:\s*off\b/i;

// 📊 the turn log's 🎛️ switch: off, no row and no open stamp is written
async function isLogOn($: EngineInterface) {
    return (await partsShown($))('stash.events');
}

export const register: Register = (on) => {
    // session.start fires at startup and again on every hot reload; the classic event only at startup
    on('session.start', async ($, e, next) => {
        void startSendLoop($);
        holdCatchUp(() => pingCatchUp($));
        await startSession($, e.cwd, viewDoors($));
        await keepShelf($);
        await restoreRow($);
        await pruneTurnLog($, await isLogOn($)).catch(() => undefined);
        return next(e);
    });

    // `/mobile-mode` turns the asks fence on, `/mobile-mode off` turns it off
    on('skill.prompt', async ($, e, next) => {
        await openBoot($, e.skill);
        if (MOBILE_SKILL.test(e.skill))
            await setMobile($, !MOBILE_OFF.test(e.text));
        return next(e);
    });

    // only dima's own hands make his turn; a reply to any other origin may drop the block
    // a press reads what was typed: a steer still waiting for its pause saves first
    on('ui.press', async ($, e, next) => {
        await markActive($).catch(() => undefined);
        await flushFields($, viewDoors($));
        const r = await next(e);
        await keepShelf($);
        return r;
    });

    // a prompt takes his marks, or gives them back when it drops: herdr shows them locked or open at once
    on('prompt.submit', async ($, e, next) => {
        await needEmoji($);
        const r = await composePrompt($, e, next, viewDoors($));
        await keepShelfIfMoved($);
        return r;
    });

    // a long turn outruns the prompt's clock: the stored reply's 📄 stamp is the time it was written
    on('session.append', { door: 'response' }, ($, e, next) =>
        fixStoredReply($, e, next),
    );

    // the drawing: the reply's ·-list shows as bullets while it streams, before the stored row exists
    on('ui.render', { component: 'AssistantMessage' }, ($, e, next) =>
        fixDrawnReply($, e, next),
    );

    on('classic.Stop', async ($, e, next) => {
        await needEmoji($);
        return settleReply($, e, next, viewDoors($));
    });

    on('turn.start', async ($, e, next) => {
        if (!e.agentId) {
            const isQueuedTurn = await beginQueuedTurn($).catch(() => false);
            if (isQueuedTurn) await keepShelf($);
        }
        if (!e.agentId)
            await startRow($, e.turnId, await isLogOn($)).catch(
                () => undefined,
            );
        return next(e);
    });

    // 📊 a card the engine spawned; a denied or a resumed one is no new card
    on('agent.spawn', async ($, e, next) => {
        const r = await next(e);
        if (r.deny === undefined && !e.resume)
            await noteCard($, e.subagentType).catch(() => undefined);
        return r;
    });

    // 📊 a prompt or ping queued under the running turn and delivered into it (probed 26 Nov: door `delivery`)
    on('session.append', { door: 'delivery' }, async ($, e, next) => {
        const r = await next(e);
        if (!e.agentId) {
            await noteDelivery(
                $,
                isHcLine(wordsOf(e)) ? { kind: 'peer' } : e.origin,
            ).catch(() => undefined);
            await landTyped($, e, 'delivery');
        }
        return r;
    });

    // prompts queued behind a turn start the next one together, each filed as its own row before that turn's start, which
    // names the last alone (probed 21 Dec, cc 2.1.353)
    on('session.append', { door: 'prompt' }, async ($, e, next) => {
        const r = await next(e);
        if (!e.agentId) await landTyped($, e, 'prompt');
        return r;
    });
    on('session.append', { door: 'queue' }, async ($, e, next) => {
        const r = await next(e);
        if (!e.agentId)
            await noteQueueMove($, wordsOf(e)).catch(() => undefined);
        return r;
    });

    on('turn.complete', async ($, e, next) => {
        await needEmoji($);
        await markActive($).catch(() => undefined);
        const r = await next(e);
        // a subagent's turn ending is not the session going idle
        if (e.agentId) return r;
        endBusy();
        const isLanded = !e.isAborted && e.reason !== 'error';
        await joinsLocked(() => settleJoins($, isLanded)).catch(
            () => undefined,
        );
        // the herdr joins settle above, so the row counts what this turn kept
        await endRow($, e, await isLogOn($)).catch(() => undefined);
        await refreshThreads($);
        await inMarking(async () =>
            saveOrbit($, turnEnded(await currentOrbit($), isLanded)),
        );
        await keepShelf($);
        await windAfterTurn($, viewDoors($)).catch(() => undefined);
        armRelease($, viewDoors($), WIND_DELAY_MS);
        const endedAt = await $.clock.now();
        await endStop($, endedAt);
        const ownId = await currentId($);
        if (ownId) await stampTurn($, ownId, endedAt).catch(() => undefined);
        await seatDefaults($, viewDoors($)).catch(() => undefined);
        await followSeatName($).catch(() => undefined);
        await limitAtTurnEnd($).catch(() => undefined);
        await hotAtTurnEnd($, viewDoors($));
        await load($);
        return r;
    });

    on('session.compact', async ($, e, next) => {
        await needEmoji($);
        const r = await compactSession($, e, next, viewDoors($));
        await keepShelf($);
        return r;
    });

    // the context fill the board shows
    on('session.measure', async ($, e, next) => {
        await measureUsage($, e);
        return next(e);
    });

    // the board shows each session's model and effort as its main loop's last request named them; a subagent's step never counts
    on('turn.step', async function* ($, e, next) {
        if (!e.agentId) {
            marksRead();
            await noteModel($, e.model, e.effort);
        }
        const askedAt = await $.clock.now();
        const answer = yield* next(e);
        // a step that got no response stops for no reason
        noteStep(askedAt, answer.stopReason !== null);
        return answer;
    });

    on('session.receive', async ($, e, next) => {
        await needEmoji($);
        return receiveMessage($, e, next, viewDoors($));
    });

    on('command.run', { command: 'quiet-delivery-test' }, ($, e) =>
        quietDeliveryTest($, e.args),
    );

    on('command.run', { command: 'quiet' }, ($, e) => quietCommand($, e.args));

    on('command.run', { command: 'board' }, ($) => boardCommand($));

    // the row's 🚦 shows whether the board is open
    on('ui.close', async ($, e, next) => {
        const r = await next(e);
        if (e.id === BOARD) await publish($);
        if (e.id === SETTINGS_PANE) {
            setSettingsOpen(false);
            await publish($);
        }
        return r;
    });

    // a thread switch reaches a mod only as this client leaving and coming back (the desktop log, FRM-531); a phone's
    // comings and goings leave the desktop's view alone
    on('session.detach', async ($, e, next) => {
        if (e.surface === 'desktop' && e.reason === 'detach')
            await leaveBoxes($, viewDoors($)).catch((err) =>
                $.ui.log(
                    `x-mod-stash: steer boxes not left: ${errorText(err)}`,
                ),
            );
        return next(e);
    });
    on('session.attach', async ($, e, next) => {
        await markActive($).catch(() => undefined);
        if (e.surface === 'desktop')
            await returnToBoxes($, viewDoors($)).catch((err) =>
                $.ui.log(
                    `x-mod-stash: steer boxes not taken back: ${errorText(err)}`,
                ),
            );
        return next(e);
    });

    // 🎛️: the switch list, then the auto-compact point, in a pane of its own (dima's pick a, 16:20)
    on('ui.render', { component: 'Pane', requestId: SETTINGS_PANE }, ($, e) =>
        drawSettingsPane($, e),
    );

    on('ui.render', { component: 'Pane', requestId: BOARD }, ($, e) =>
        drawBoard($, e),
    );

    on('session.end', async ($, e, next) => {
        const isLeft = e.reason === 'clear' || e.reason === 'resume';
        try {
            await endSession($, e.sessionId, isLeft);
        } finally {
            if (!isLeft) resetModules();
        }
        return next(e);
    });

    // `/clear` and `/resume` leave the conversation: its asks and holds go now, not at the next poll
    on('command.run', async ($, e, next) => {
        await markActive($).catch(() => undefined);
        if (e.command !== 'clear' && e.command !== 'resume') return next(e);
        const left = await currentId($);
        leaveOrbit(left);
        let r: Awaited<ReturnType<typeof next>>;
        try {
            r = await next(e);
            if (left) await forget($, left).catch(() => undefined);
            await moveClearedHeld($);
            if (e.command === 'resume') await resumeOrbit($);
            else await saveOrbit($, EMPTY_ORBIT);
        } finally {
            leaveOrbit(undefined);
        }
        await keepShelf($);
        await load($);
        await seatDefaults($, viewDoors($), true).catch(() => undefined);
        await restartHot($, viewDoors($));
        return r;
    });

    // orbit's write door, where the session adds, resolves and follows up its asks and sets its plan; and afk flipped
    // mid-turn: the next tool result carries the new state once
    on('tool.call', async ($, e, next) => {
        await needEmoji($);
        if (!e.agentId) await noteTool($).catch(() => undefined);
        const r = await onToolCall($, e, next, viewDoors($));
        // an op, a mark heard or a plan mark taken moves what the state file carries
        if (!e.agentId) await keepShelfIfMoved($);
        return r;
    });

    // the band: one row — the meters' readings, the 🔭 mark, the switches — then the bars
    // and a refused threshold's one line
    on('ui.render', { component: 'AbovePrompt' }, ($, e, next) =>
        renderBand($, e, next),
    );
};

// a prompt of his reached a turn: the marks it carries lock to it
async function landTyped(
    $: EngineInterface,
    e: Row & { origin: { kind: string } },
    door: 'delivery' | 'prompt',
) {
    if (starterOf(e.origin.kind, false) !== 'typed' || isHcLine(wordsOf(e)))
        return;
    await landRiding($, wordsOf(e), door).catch(() => undefined);
}
type Row = {
    message: { content: readonly { type: string; text?: unknown }[] };
};
const wordsOf = (e: Row) =>
    e.message.content.map((b) => (b.type === 'text' ? b.text : '')).join('\n');
