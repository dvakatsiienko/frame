// what a tool step carries back into the running turn: afk flipped, a tick or a lane steer dima took, the fill and the
// wind, the phases nudge, the pace rung, herdr's joins; orbit's own calls go to orbit-tool.ts first

import type { Args, EngineInterface, Next } from 'claude-code';

import { bootNote } from './boot.ts';
import { flushFields, isTypedHere } from './fields.ts';
import { joinsLocked, takeJoins, typedJoinAt } from './joins.ts';
import {
    AFK_OFF,
    type ViewDoors,
    afkOffByTyping,
    afkSince,
    backNote,
    paceStep,
    shiftBackNote,
    steerTypedAt,
} from './keep-warm.ts';
import { takeLaneMoves } from './lanes-follow.ts';
import { ORBIT_TOOL, isFresh, planText } from './orbit.ts';
import { giveBackMarks, takeMarks, takePlanMark } from './orbit-presses.ts';
import { absorbMarks, currentOrbit, unreadAs } from './orbit-store.ts';
import { orbitToolCall } from './orbit-tool.ts';
import { awayNote, takeLaneSteers } from './prompt-notes.ts';
import { SEND_TOOL, quietSendEnd, quietSendStart } from './quiet-send.ts';
import { REACT_TOOL, UNREACT_TOOL, reactToolCall } from './reaction-record.ts';
import { WRAP_UP_TOOL } from './reply-fix.ts';
import { laneRoundLine } from './rounds.ts';
import { markSeatTold, seatNoteStep } from './seat.ts';
import { isLaneOwner } from './session-identity.ts';
import { type IsPartOn, turnParts } from './settings-store.ts';
import { slipstreamNotes } from './slipstream.ts';
import {
    countTool,
    markNudged,
    markWork,
    markWrapAsked,
    setTurnAfk,
    takeBackOwed,
    takeQueuedPrompt,
    turn,
} from './turn.ts';
import { orbitTexts, tickSentence } from './turn-notes.ts';
import { errorText, oneLine } from './util.ts';
import { noteTaskStop, takeFill, takeWind, windBlock } from './wind-run.ts';

// the running turn, so a mid-turn reload still knows it is busy
const TURN = { key: 'turn', plugin: 'x-mod-stash' } as const;
const NUDGE_AT = 3;
// a plan set in either of the last 2 turns still holds: a turn that did not move it gets no nudge (clio's brief 8)
const PLAN_QUIET_TURNS = 2;
const WORK_TOOLS: ReadonlySet<string> = new Set([
    'Edit',
    'Write',
    'NotebookEdit',
    'MultiEdit',
    'Agent',
]);
const WORK_BASH =
    /\b(claude\s+(--bg|-n\s+\S+.*--bg|stop|respawn)|git\s+commit|x\s+lane\s+(commit|push|pr-open|merge-main|seed)|x\s+mods\s+edit\s+push)\b/;
export const isWork = (tool: string, command?: string) =>
    WORK_TOOLS.has(tool) || (tool === 'Bash' && WORK_BASH.test(command ?? ''));
// the turn is read from $.state, which a mid-turn reload keeps
async function isPingTurn($: EngineInterface) {
    return (await $.state.get(TURN)).value?.isPinged ?? turn.pinged;
}
const isWindCall = ({ op, ops }: Record<string, unknown>) =>
    op === 'second-wind' ||
    (Array.isArray(ops) && ops.some((x) => x?.op === 'second-wind'));
// a mark dima made while any turn of this session runs joins it at its next tool call, model-only, and locks — a peer's
// or a task's turn too, only the keep-hot ping never takes one (dima's o10, 2026-10-11)
async function hearMarks(
    $: EngineInterface,
    isOn: IsPartOn,
    isDeaf = false,
): Promise<string[]> {
    await absorbMarks($, isTypedHere);
    if (isDeaf || !isOn('stash.orbit') || (await isPingTurn($))) return [];
    const fresh = await takeMarks($, (o) => {
        const asks = o.asks.filter(isFresh);
        unreadAs(asks);
        return asks;
    });
    const afkOff = await afkOffByTyping($, steerTypedAt(fresh));
    return fresh.length
        ? [
              ...(afkOff ? [afkOff.line] : []),
              ...slipstreamNotes({
                  asks: fresh,
                  tickSentence: tickSentence(await orbitTexts($), fresh.length),
              }),
          ]
        : [];
}
// a prompt of his queued behind the turn that just ended took no marks (composePrompt), and its own turn gets no second
// prompt.submit: the marks no step took go as a row that turn's first request carries, or one with no tool step never
// reads them (FRM-757). at the turn's end, since a row appended at `turn.start` misses the first request (probed 21 Dec,
// cc 2.1.353); a queued prompt he took back leaves the row for the next turn, whichever starts it
export async function marksToQueuedTurn($: EngineInterface) {
    if (!takeQueuedPrompt()) return;
    const isOn = await turnParts($);
    if (!isOn('stash.orbit')) return;
    await absorbMarks($, isTypedHere);
    const marked = await takeMarks($, (o) => o.asks.filter(isFresh));
    if (!marked.length) return;
    try {
        const afkOff = await afkOffByTyping($, steerTypedAt(marked));
        const text = [
            ...(afkOff ? [afkOff.line] : []),
            ...slipstreamNotes({
                asks: marked,
                tickSentence: tickSentence(await orbitTexts($), marked.length),
            }),
        ].join('\n\n');
        const kept = await $.session.append({
            message: { content: [{ text, type: 'text' }], type: 'user' },
        });
        if (kept.deny !== undefined) throw new Error(kept.deny);
    } catch (err) {
        await giveBackMarks($, marked);
        throw err;
    }
}
// every tool call: orbit's own ops, then the notes a step carries back — afk flipped, a tick, a lane steer, the
// fill, the phases nudge, the pace, herdr's joins
export async function onToolCall(
    $: EngineInterface,
    e: Args<'tool.call'>,
    next: Next<'tool.call'>,
    view: ViewDoors,
) {
    await flushFields($, view);
    // a seat switch reaches a busy thread at its next step, whatever that step comes to: its prompt hook waits for a
    // prompt (FRM-596 done test line 2); marked told only on the answer that carries it
    const seatNote = e.agentId
        ? undefined
        : await seatNoteStep($).catch(() => undefined);
    const seat = seatNote ? [seatNote.line] : [];
    if (
        (e.tool as string) === REACT_TOOL ||
        (e.tool as string) === UNREACT_TOOL
    )
        return (
            e.agentId
                ? {
                      deny: 'react: a subagent reacts on nothing; the main session does',
                  }
                : await reactToolCall(
                      $,
                      e.tool as string,
                      e as Record<string, unknown>,
                  ).catch((err: unknown) => ({
                      deny: `react: ${errorText(err)}`,
                  }))
        ) as never;
    if ((e.tool as string) === ORBIT_TOOL) {
        const input = e as Record<string, unknown>;
        // his marks first, whatever the op comes to; a refusal is a result then, since a deny reason is capped at 4,096
        // chars. a subagent hears none, and a second wind ends the turn, so its marks wait for the next
        const heard = await hearMarks(
            $,
            await turnParts($),
            e.agentId !== undefined || isWindCall(input),
        );
        const r = await orbitToolCall($, input).catch((err: unknown) => ({
            deny: `orbit: ${errorText(err)}`,
        }));
        if (!heard.length && !seat.length) return r as never;
        await markSeatTold($, seatNote).catch(() => undefined);
        return {
            context: [...heard, ...seat],
            result: 'deny' in r ? `refused — ${r.deny}` : r.result,
        } as never;
    }
    // a wind blocks on work that STARTS after «pending: none», so the check runs before the call does
    if (!e.agentId)
        await windBlock($, e as Record<string, unknown>).catch(() => undefined);
    const send =
        (e.tool as string) === SEND_TOOL && !e.agentId
            ? await quietSendStart($, e as Record<string, unknown>).catch(
                  () => undefined,
              )
            : undefined;
    const r = await next(e);
    // a refusal carries no context: the seat line rides its reason
    if (r.deny !== undefined && seatNote) {
        await markSeatTold($, seatNote).catch(() => undefined);
        return { ...r, deny: `${r.deny}\n${seatNote.line}` };
    }
    if (r.deny !== undefined || e.agentId) return r;
    if (e.tool === 'TaskStop') noteTaskStop(e.task_id);
    if (
        (e.tool as string) === WRAP_UP_TOOL &&
        oneLine((e as Record<string, unknown>).ask)
    )
        markWrapAsked();
    if (
        isWork(
            e.tool as string,
            (e as { command?: unknown }).command as string | undefined,
        )
    )
        markWork();
    const notes: string[] = [];
    const sent = send
        ? await quietSendEnd($, send, r.result).catch(() => undefined)
        : undefined;
    if (sent?.line) notes.push(sent.line);
    // a fresh answer: core's `text` and `ref` still name the refusal
    const answer = sent?.held ? ({ result: sent.held } as never) : r;
    const isOn = await turnParts($);
    if ((e.tool as string) === SEND_TOOL && isOn('stash.rounds')) {
        const round = await laneRoundLine(
            $,
            e as Record<string, unknown>,
            r.result,
        ).catch(() => undefined);
        if (round) notes.push(round);
    }
    // afk in effect, its grace passed: a press inside a turn reaches it once the grace ends
    let back: string | undefined;
    if (turn.turnAfk !== undefined) {
        const isAfk = (await afkSince($).catch(() => undefined)) !== undefined;
        if (turn.turnAfk !== isAfk) {
            setTurnAfk(isAfk);
            if (isOn('stash.afk')) {
                const away = await awayNote($);
                back = away ? undefined : await backNote($);
                const told = away ?? back;
                if (told) notes.push(told);
            }
        }
    }
    if (takeBackOwed() && !back && isOn('stash.afk')) {
        back = await shiftBackNote($);
        if (back) notes.push(back);
    }
    const boot = await bootNote($, e.tool as string, isOn);
    if (boot) notes.push(boot);
    notes.push(...(await hearMarks($, isOn)));
    const isPing = await isPingTurn($);
    // a lane steer dima took while clio's turn runs joins it here too, as an orbit mark does
    if (!isPing && isOn('stash.glide') && (await isLaneOwner($))) {
        notes.push(...(await takeLaneMoves($)));
        notes.push(...(await takeLaneSteers($)).lines);
    }
    // 🐦‍🔥 a press while this session works slipstreams into its next tool step, as a tick does; an idle one waits
    // for its next turn, never woken (dima, 19:14)
    if (isOn('stash.second-wind')) {
        // a long turn crosses the lines with no prompt: the step reads its fill live (probed, 2.1.322)
        const fill = await $.session
            .usage()
            .then((u) => u.context.percent)
            .catch(() => undefined);
        const fillLine = await takeFill($, fill).catch(() => undefined);
        if (fillLine) notes.push(fillLine.line);
        const wind = await takeWind($, await isLaneOwner($)).catch(
            () => undefined,
        );
        if (wind) notes.push(wind.line);
    }
    // dima's phases mark joins the running turn at its next tool call
    const p =
        !isPing && isOn('stash.phases') ? await takePlanMark($) : undefined;
    if (p) notes.push(planText(p));
    const o = await currentOrbit($);
    if (
        !turn.isNudged &&
        isOn('stash.phases') &&
        countTool() >= NUDGE_AT &&
        turn.isWorkTurn &&
        !(o.plan && o.plan.at >= o.turns + 1 - PLAN_QUIET_TURNS)
    ) {
        markNudged();
        notes.push(
            o.plan
                ? `phases not set for ${PLAN_QUIET_TURNS + 1} turns — update them with ${ORBIT_TOOL} plan`
                : `no phases yet — set them with ${ORBIT_TOOL} plan`,
        );
    }
    // last: the rung moves here, and everything above may still throw
    if (!isPing) {
        const pace = await paceStep($).catch(() => undefined);
        if (pace) notes.push(pace);
    }
    // a join herdr wrote mid-turn lands at the next tool step, as a tick does; taken after every step that could
    // throw, since a taken row is stamped joined at the turn's end
    const joins = isPing
        ? []
        : await joinsLocked(() => takeJoins($)).catch(() => []);
    const afkOff = await afkOffByTyping($, await typedJoinAt($, joins));
    if (afkOff) notes.push(afkOff.line);
    notes.push(...slipstreamNotes({ rows: joins }), ...seat);
    // «afk off» says it already
    if (back && notes.some((n) => n.startsWith(AFK_OFF)))
        notes.splice(notes.indexOf(back), 1);
    if (!notes.length) return answer;
    await markSeatTold($, seatNote).catch(() => undefined);
    return { ...answer, context: [...(r.context ?? []), ...notes] };
}
