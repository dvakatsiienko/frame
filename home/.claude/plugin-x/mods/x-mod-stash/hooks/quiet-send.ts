// 🤫 quiet comms' send side (FRM-662): a SendMessage to clio, read before it goes out and after it lands — the answer it
// spends, the line its sender reads, the hold clio's gate made of it

import type { EngineInterface } from 'claude-code';

import { quietLocked } from './held.ts';
import {
    MESSAGE_KINDS,
    QUIET_LOGGED_LINE,
    QUIET_NOTICE,
    QUIET_RECEIVER,
    isAsking,
    isDefaultHolds,
    isNeedingClio,
    isQuietAnswer,
    isQuietPause,
    isQuietQuestion,
    isQuietRefusal,
    quietHeldLine,
    quietKindHeld,
    quietLogged,
    quietPush,
    quietSenderLine,
    quietTag,
} from './quiet.ts';
import {
    QUIET_PARK_MS,
    QUIET_SENT,
    bookKey,
    quietLogDay,
} from './quiet-books.ts';
import { askedOf, isDonePushing, quietAsked } from './quiet-receive.ts';
import { isToCoordinator, registry, rowOfTo } from './roster.ts';
import {
    TILDE_ROLE,
    WING_ROLE,
    currentId,
    isLaneOwner,
    ownerOf,
    runnerOf,
    selfRecord,
    sessionName,
    threadRecords,
} from './session-identity.ts';
import { quietKindsOff, readSwitch } from './settings-store.ts';
import { memberKey, text } from './util.ts';

export const SEND_TOOL = 'SendMessage';
type QuietSend =
    | { isOwner: true; isAsking: boolean; isPause: boolean; to: string }
    | {
          at: number;
          isAnswer: boolean;
          isOwner: false;
          message: string;
          receiver: string;
      };
// read before the send goes out: clio's gate spends the open answer the moment it lands
export async function quietSendStart(
    $: EngineInterface,
    e: Record<string, unknown>,
): Promise<QuietSend | undefined> {
    const to = text(e.to);
    const message = text(e.message) ?? '';
    // a bare subscribe (`notify_when_idle`, no words) says nothing, so it answers no ping and sends none
    if (
        !to ||
        !String(e.message ?? '').trim() ||
        !(await readSwitch($, 'quiet'))
    )
        return undefined;
    if ((await isLaneOwner($)) || (await selfRecord($))?.role === TILDE_ROLE)
        return {
            isAsking: isQuietQuestion(message),
            isOwner: true,
            isPause: isQuietPause(message),
            to,
        };
    if (!(await isToCoordinator($, to)))
        // a wing's send closes its member's open ping; it opens no answer slot, main's alone
        return (await selfRecord($))?.role === WING_ROLE
            ? {
                  isAsking: false,
                  isOwner: true,
                  isPause: isQuietPause(message),
                  to,
              }
            : undefined;
    const at = await $.clock.now();
    const name = await sessionName($);
    const receiver = await receiverRecord($, to);
    // the slot of the coordinator it writes to: main's question is no question of tilde's
    const asked = name
        ? (await askedOf($, ownerOf(receiver)))[memberKey(name)]
        : undefined;
    const isAnswer = asked !== undefined && isQuietAnswer(asked, at);
    return {
        at,
        isAnswer,
        isOwner: false,
        message,
        receiver: (receiver && runnerOf(receiver)) || QUIET_RECEIVER,
    };
}
// what a finished send adds: clio's question opens its slot; a member reads the line, and a hold reads as a hold
export async function quietSendEnd(
    $: EngineInterface,
    send: QuietSend,
    result: unknown,
): Promise<{ line?: string; held?: Record<string, unknown> }> {
    const answer = result as Record<string, unknown> | undefined;
    if (send.isOwner) {
        if (answer?.success === false) return {};
        await quietLocked(async () => {
            if (send.isAsking) await quietAsked($, send.to);
            if (!send.isPause) await quietSentTo($, send.to);
        });
        return {};
    }
    const isHeld =
        isQuietRefusal(answer?.message) && (await isHeldSince($, send.at));
    // a send that went nowhere joins no turn, so the line would lie
    if (answer?.success === false && !isHeld) return {};
    // the kinds as they stand now, what a gate that ran during the send judged by; one that judges later, a send queued
    // behind her turn, can still read otherwise after a flip
    const kindsOff = await quietKindsOff($);
    const tag = quietTag(send.message);
    const logged = quietLogged(send.message);
    const isPush =
        (send.isAnswer && !logged) ||
        quietPush(send.message, kindsOff) !== undefined ||
        (isAsking(send.message) && !kindsOff.includes(tag)) ||
        (await isDonePushing($, send.message, await sessionName($), kindsOff));
    const rows = MESSAGE_KINDS.filter((r) => !kindsOff.includes(r.kind));
    if (logged && !send.isAnswer) {
        const line = quietSenderLine('logged', rows, undefined, send.receiver);
        return isHeld
            ? {
                  held: {
                      ...answer,
                      message: QUIET_LOGGED_LINE,
                      success: true,
                  },
                  line,
              }
            : { line };
    }
    const line =
        isPush && !isHeld
            ? quietSenderLine('pushed', rows, undefined, send.receiver)
            : kindsOff.includes(tag)
              ? quietKindHeld(tag, send.receiver)
              : quietSenderLine(
                    isNeedingClio(send.message) ? 'heldSoon' : 'held',
                    rows,
                    isDefaultHolds(send.message) ? 'progress' : tag,
                    send.receiver,
                );
    return isHeld
        ? {
              held: {
                  ...answer,
                  message: quietHeldLine(send.receiver),
                  success: true,
              },
              line,
          }
        : { line };
}
// the coordinator a sender's line names: its role's display, which a title rename leaves alone, so a member of tilde's
// lane reads tilde (FRM-729 C); only a coordinator with a record gets here, so the fallback is never read in practice
async function receiverRecord($: EngineInterface, to: string) {
    const sid = rowOfTo(await registry($), to)?.base.sid;
    return sid
        ? (await threadRecords($)).find((t) => t.sessionId === sid)
        : undefined;
}
async function quietSentTo($: EngineInterface, to: string) {
    const sid = rowOfTo(await registry($), to)?.base.sid;
    if (!sid) return;
    const now = await $.clock.now();
    const key = bookKey(QUIET_SENT, ownerOf(await selfRecord($)));
    const was = ((await $.store.get(key).catch(() => undefined)) ??
        {}) as Record<string, number>;
    await $.store.set(key, {
        ...Object.fromEntries(
            Object.entries(was).filter(([, at]) => now - at < QUIET_PARK_MS),
        ),
        [sid]: now,
    });
}
// did clio's gate hold what this session just sent: her log line, at or after the send; the send may cross midnight
async function isHeldSince($: EngineInterface, since: number) {
    const now = await $.clock.now();
    const me = await currentId($);
    const name = await sessionName($);
    for (const at of [since, now]) {
        const isOurs = (await quietLogDay($, at)).some(
            (l) =>
                (l.verdict === 'held' || l.verdict === 'logged') &&
                l.tag !== QUIET_NOTICE &&
                l.at >= since &&
                (l.sid
                    ? l.sid === me
                    : name !== undefined &&
                      memberKey(l.from) === memberKey(name)),
        );
        if (isOurs) return true;
    }
    return false;
}
