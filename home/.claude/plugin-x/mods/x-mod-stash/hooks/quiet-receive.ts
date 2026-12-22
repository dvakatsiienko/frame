// 🤫 quiet comms' receive side (FRM-662): a member's ping reaching clio — a delivery or a glued prompt — judged held,
// logged or passed, and the answer slot her question opens; held messages go through held.ts

import type { Args, EngineInterface, Next } from 'claude-code';

import type { QuietLogLine, QuietPing } from '../types/stash.d.ts';
import { isMobile } from './board-state.ts';
import { ledgerNote } from './delivery-books.ts';
import { holdAfterQuiet, holdSteer, isQuietHome, quietLocked } from './held.ts';
import type { ViewDoors } from './keep-warm.ts';
import { hasBuildStepsLeft } from './lanes-rules.ts';
import { readLanes } from './lanes-store.ts';
import { noticeOf } from './parse.ts';
import {
    QUIET_DELIVERY_TEST,
    QUIET_NOTICE,
    isAck,
    isAsking,
    isClioMove,
    isGreenEnd,
    isHandedOver,
    isOwnJob,
    isQuietAnswer,
    isRoundVerdict,
    peerPing,
    quietGlued,
    quietIdleNotices,
    quietLogged,
    quietPush,
    quietTag,
} from './quiet.ts';
import {
    bookKey,
    quietKeepTagged,
    quietLog,
    quietLogAll,
} from './quiet-books.ts';
import { isOnHisBoard, isOnLane, quietOf, saveQuiet } from './quiet-release.ts';
import { settleTask } from './reply-fix.ts';
import { bareTo, laneMember, memberOf, registry, rowOfTo } from './roster.ts';
import {
    MAIN_OWNER,
    MAIN_ROLE,
    TILDE_ROLE,
    WING_ROLE,
    ownerOf,
    selfRecord,
    threadRecords,
} from './session-identity.ts';
import { quietKindsOff, readSwitch } from './settings-store.ts';
import { REPLY, type Reply } from './store-keys.ts';
import { isTurnBusy, markActive } from './turn.ts';
import { errorText, memberKey } from './util.ts';

// mobile mode: mods draw nothing on the phone, so the session prints the open asks as the asks fence instead

// the members a coordinator asked a question, and when, each in its own slots (`bookKey`), so a word to tilde never
// answers main: the first message back inside QUIET_REPLY_MS pushes
const QUIET_ASKED = 'quiet-asked';
// why a message starts a turn; first, a push spends the slot too
export async function quietWhy(
    $: EngineInterface,
    from: string,
    body: string,
    isReport = false,
) {
    // a notice with no report says nothing, so it answers nothing: the member's real answer keeps the slot
    const isAnswer =
        body !== '' &&
        !QUIET_DELIVERY_TEST.test(body) &&
        (await quietAnswered($, from));
    const kindsOff = await quietKindsOff($);
    const why: QuietLogLine['why'] =
        quietPush(body, kindsOff, isReport) ??
        ((await isDonePushing($, body, from, kindsOff, isReport))
            ? 'tag'
            : undefined) ??
        (isAnswer ? 'answer' : undefined) ??
        ((await isLaneWork($, from, body)) ? 'lane' : undefined) ??
        ((await isToOwnCoordinator($, from, body, kindsOff))
            ? 'question'
            : undefined) ??
        (!isAck(body) && (await isFromLead($, from)) ? 'lead' : undefined);
    return why;
}
// lane work by its words (FRM-729:W22): a lane member's round verdict to its own coordinator, whatever its tag, and
// tilde's summon or close ask to main clio
async function isLaneWork($: EngineInterface, from: string, body: string) {
    const self = (await selfRecord($))?.role;
    const sid = memberOf(await registry($), from)?.base.sid;
    const sender = sid
        ? (await threadRecords($)).find((t) => t.sessionId === sid)
        : undefined;
    if (isRoundVerdict(body) && (await isOnLane($, from)))
        // a tilde-run member's verdict reaching main clio is a copy: tilde moves the lane
        return !(self === MAIN_ROLE && sender?.coordinator === TILDE_ROLE);
    return (
        isClioMove(body) && self === MAIN_ROLE && sender?.role === TILDE_ROLE
    );
}
// a member asking its own coordinator a question pushes, whatever its tag (FRM-727:W4: an [answer] asking tilde sat held,
// the lane parked); only to the coordinator its record names, so a tilde-run member's question reaching main clio is a
// copy, and crow or a member off every running card rides; a switched-off kind holds
async function isToOwnCoordinator(
    $: EngineInterface,
    from: string,
    body: string,
    kindsOff: readonly string[],
) {
    if (!isAsking(body) || kindsOff.includes(quietTag(body))) return false;
    const sid = memberOf(await registry($), from)?.base.sid;
    const sender = sid
        ? (await threadRecords($)).find((t) => t.sessionId === sid)
        : undefined;
    return (
        !!sender &&
        (sender.coordinator ?? MAIN_OWNER) === ownerOf(await selfRecord($)) &&
        (await isOnLane($, from))
    );
}
// tilde's own clio, main or a wing, always wakes it: two untagged gos held at tilde parked its lane (15 Dec, dima's o3)
async function isFromLead($: EngineInterface, from: string) {
    if ((await selfRecord($))?.role !== TILDE_ROLE) return false;
    const sid = memberOf(await registry($), from)?.base.sid;
    const role = sid
        ? (await threadRecords($)).find((t) => t.sessionId === sid)?.role
        : undefined;
    return role === MAIN_ROLE || role === WING_ROLE;
}
// a middle [done] waits: a lane codie's, while its chunk has build steps left, and anyone's whose next step already sits on
// dima's board (FRM-748); any other pushes, as one naming «final» does by its words (FRM-727)
export async function isDonePushing(
    $: EngineInterface,
    body: string,
    from: string | undefined,
    kindsOff: readonly string[],
    isReport = false,
) {
    if (quietTag(body, isReport) !== 'done' || kindsOff.includes('done'))
        return false;
    const seat = await laneSeat($, from);
    if (seat === 'sense' || isHandedOver('done', body)) return true;
    if (from && (await isOnHisBoard($, from, await $.clock.now(), body)))
        return false;
    return seat !== 'mid-chunk';
}
// the sender by the roster's lane member lookup, never by its name's words: a running glide card's sixth sense (its [done]
// is the lane's one report), or its codie while the chunk has build steps left
async function laneSeat($: EngineInterface, from: string | undefined) {
    if (!from) return undefined;
    const rows = await registry($);
    const sid = memberOf(rows, from)?.base.sid;
    if (!sid) return undefined;
    for (const card of await readLanes($)) {
        if (card.endedAt) continue;
        if ((await laneMember($, rows, card, 'sixth-sense')).sid === sid)
            return 'sense';
        if ((await laneMember($, rows, card, 'codie')).sid === sid)
            return hasBuildStepsLeft(card) ? 'mid-chunk' : undefined;
    }
    return undefined;
}
export async function askedOf($: EngineInterface, owner: string) {
    return ((await $.store
        .get(bookKey(QUIET_ASKED, owner))
        .catch(() => undefined)) ?? {}) as Record<string, number>;
}
// clio's side of a send: her question opens that member's one answer, keyed by its name without the mode emoji, the one
// form her write and its answer both reach
export async function quietAsked($: EngineInterface, to: string) {
    const now = await $.clock.now();
    const owner = ownerOf(await selfRecord($));
    const row = rowOfTo(await registry($), to);
    const kept = Object.entries(await askedOf($, owner)).filter(([, at]) =>
        isQuietAnswer(at, now),
    );
    await $.store.set(bookKey(QUIET_ASKED, owner), {
        ...Object.fromEntries(kept),
        [memberKey(row?.base.name ?? bareTo(to))]: now,
    });
}
// a «sw done» while clio's question to its sender is open may be the answer: held, and the slot left for a real one
async function isOpenAnswer(
    $: EngineInterface,
    from: string,
    logged: ReturnType<typeof quietLogged>,
) {
    if (logged !== 'sw-done') return false;
    const at = (await askedOf($, ownerOf(await selfRecord($))))[
        memberKey(from)
    ];
    return at !== undefined && isQuietAnswer(at, await $.clock.now());
}
// true when this message answers clio's question, and spends the slot
async function quietAnswered($: EngineInterface, from: string) {
    const owner = ownerOf(await selfRecord($));
    const asked = await askedOf($, owner);
    const key = memberKey(from);
    const at = asked[key];
    if (at === undefined) return false;
    const { [key]: _spent, ...rest } = asked;
    await $.store.set(bookKey(QUIET_ASKED, owner), rest);
    return isQuietAnswer(at, await $.clock.now());
}
// a glued message the parser could not read lets its prompt in whole; its failed-open log line names it
async function quietUnread($: EngineInterface, blocks: string[]) {
    if (!(await isQuietHome($))) return;
    const isOn = await readSwitch($, 'quiet').catch(() => true);
    const at = await $.clock.now();
    const members = await registry($);
    await quietLogAll(
        $,
        blocks.map((block) => {
            const { deliveryTest, from, tag } = peerPing(block);
            const sid = memberOf(members, from)?.base.sid;
            return {
                arm: isOn ? ('on' as const) : ('off' as const),
                ...(sid ? { sid } : {}),
                at,
                from,
                startedTurn: false,
                tag,
                verdict: 'failed-open' as const,
                ...(deliveryTest ? { deliveryTest } : {}),
            };
        }),
    );
}
// the desktop's one prompt in clio's thread, its «finished a turn» notes and glued member messages, or the engine's meta idle
// notices: each held or pushed by its own words. answers the drop's reason,
// empty since a reason draws as a blocked prompt (dima's tick, a probe), or the text left once the held blocks are out;
// undefined lets the prompt in as it came
export async function quietHoldPrompt(
    $: EngineInterface,
    prompt: string,
    isEngineNotice: boolean,
) {
    const glued = isEngineNotice
        ? quietIdleNotices(prompt)
        : quietGlued(prompt);
    if (!glued) return undefined;
    if (glued.unread) {
        await quietUnread($, [
            ...glued.messages.map((m) => m.block),
            ...glued.unread,
        ]);
        return undefined;
    }
    // messages first: an answer takes the slot before its sender's note can
    const items = [
        ...glued.messages.map(({ block, head }) => {
            const { body, deliveryTest, from, tag } = peerPing(block);
            const marks = deliveryTest ? { deliveryTest } : {};
            return {
                body,
                from,
                head,
                isTagged: true,
                kind: tag,
                marks,
                tag,
                text: body.trim(),
            };
        }),
        // a report opening a tag with its kind switched off waits with its words, its log line still a note's
        ...glued.notes.map(({ body, from, head }) => {
            const kind = quietTag(body, true);
            return {
                body,
                from,
                head,
                isTagged: kind !== 'none',
                kind,
                marks: {},
                tag: QUIET_NOTICE,
                text: body,
            };
        }),
    ];
    if (!items.length || !(await isQuietHome($))) return undefined;
    const at = await $.clock.now();
    let arm: QuietLogLine['arm'] = 'on';
    try {
        const isOn = await readSwitch($, 'quiet');
        arm = isOn ? 'on' : 'off';
        const isHolding = isOn && !(await isMobile($));
        const isBusyNow = await isTurnBusy($);
        const members = await registry($);
        const held: QuietPing[] = [];
        const lines: QuietLogLine[] = [];
        const cut = new Set<number>();
        const judged = [];
        for (const item of items) {
            const logged = isOn ? quietLogged(item.body) : undefined;
            judged.push({
                ...item,
                isLogged:
                    logged !== undefined &&
                    !(await isOpenAnswer($, item.from, logged)),
                sid: memberOf(members, item.from)?.base.sid,
                // a logged shape answers nothing, so the slot stays open
                why: logged
                    ? undefined
                    : await quietWhy(
                          $,
                          item.from,
                          item.body,
                          item.tag === QUIET_NOTICE,
                      ),
            });
        }
        // a meta prompt starting a turn takes no rewrite (the engine's isMeta docs): all of it holds, or none
        const canCut = !isEngineNotice || judged.every((j) => !j.why);
        for (const {
            from,
            head,
            isLogged,
            isTagged,
            kind,
            marks,
            sid,
            tag,
            text,
            why,
        } of judged) {
            const line = {
                arm,
                at,
                from,
                tag,
                ...(sid ? { sid } : {}),
                ...marks,
            };
            // a turn-end note is logged and goes no further, in every mode the switch is on: nobody acted on 10 of 13 in an
            // hour; a bare sw done and the mod's own line the same (FRM-686)
            const isNote = !isTagged && tag === QUIET_NOTICE && isOn && !why;
            if ((isLogged || isNote) && canCut) {
                cut.add(head);
                lines.push({ ...line, startedTurn: false, verdict: 'logged' });
            } else if (isHolding && canCut && !why) {
                held.push({ at, from, tag: kind, text, ...marks });
                cut.add(head);
                lines.push({ ...line, startedTurn: false, verdict: 'held' });
            } else
                lines.push({
                    ...line,
                    startedTurn: !isBusyNow,
                    verdict: 'passed',
                    ...(why ? { why } : {}),
                });
        }
        const q = await quietOf($);
        if (held.length) {
            const isSaved = await saveQuiet($, {
                ...q,
                held: [...q.held, ...held],
            });
            if (!isSaved) throw new Error('the held list did not save');
        }
        if (!(await quietLogAll($, lines))) {
            if (held.length) await saveQuiet($, q);
            throw new Error('the log lines did not save');
        }
        // a glued ping reaches the delivery ledger as a lone one does, or a held one would let a merge pass it
        await ledgerNote(
            $,
            lines.flatMap((l) =>
                l.verdict === 'held' ||
                l.verdict === 'logged' ||
                l.verdict === 'passed'
                    ? [{ ...ledgerOf(l), verdict: l.verdict }]
                    : [],
            ),
        );
        const isAllCut = items.every((item) => cut.has(item.head));
        if (glued.silentEvent !== undefined && isOn && canCut)
            cut.add(glued.silentEvent);
        if (!cut.size) return undefined;
        if (isAllCut && !glued.hasOther) return { drop: '' };
        return {
            text: glued.heads
                .filter((_, i) => !cut.has(i))
                .join('')
                .trimStart(),
        };
    } catch (err) {
        await quietLogAll(
            $,
            items.map(({ from, marks, tag }) => ({
                arm,
                at,
                from,
                startedTurn: false,
                tag,
                verdict: 'failed-open' as const,
                ...marks,
            })),
        );
        $.ui.log(
            `x-mod-stash: quiet comms failed open on a glued prompt: ${errorText(err)}`,
        );
        return undefined;
    }
}
// a quiet log line as the ledger keeps it: who sent it, when, its tag
const ledgerOf = (l: {
    at: number;
    from: string;
    sid?: string;
    tag: string;
}) => ({
    at: l.at,
    from: l.from,
    ...(l.sid ? { fromSid: l.sid } : {}),
    tag: l.tag,
});
const handedOverMark = (tag: string, body: string) =>
    isHandedOver(tag, body) ? { handedOver: true as const } : {};
// a wing holds nothing, yet its members' pings are booked as main's are, so one left open wakes it
async function bookWingPing(
    $: EngineInterface,
    from: string,
    tag: string,
    body: string,
) {
    const self = await selfRecord($);
    if (self?.role !== WING_ROLE || !(await readSwitch($, 'quiet'))) return;
    const sid = memberOf(await registry($), from)?.base.sid;
    if (!sid) return;
    const at = await $.clock.now();
    await quietLocked(() =>
        quietKeepTagged(
            $,
            [{ at, sid, tag, ...handedOverMark(tag, body) }],
            ownerOf(self),
        ),
    );
}
// the green end of a clio's own commit or push job rides her next turn with the held pings; a red, killed or stopped end,
// a watch, a busy turn or mobile mode wakes her as before (FRM-729: 139 such wakes in a week, none needed)
const JOB_FROM = 'your background job';
async function holdOwnJob($: EngineInterface, text: string) {
    const notice = noticeOf(text);
    if (notice?.state !== 'done' || !isGreenEnd(text)) return undefined;
    const role = (await selfRecord($))?.role;
    if (role !== MAIN_ROLE && role !== WING_ROLE) return undefined;
    if (
        !(await readSwitch($, 'quiet')) ||
        (await isMobile($)) ||
        (await isTurnBusy($))
    )
        return undefined;
    const sid = await $.session.id();
    const reply = (await $.store.get(REPLY + sid)) as Reply | undefined;
    const task = reply?.tasks?.find((t) => t.id === notice.id);
    if (!task || task.type === 'monitor' || !isOwnJob(task.command))
        return undefined;
    const summary =
        text.match(/<summary>([^<]+)<\/summary>/)?.[1]?.trim() ??
        task.description;
    return quietLocked(async () => {
        const q = await quietOf($);
        const at = await $.clock.now();
        const isSaved = await saveQuiet($, {
            ...q,
            held: [
                ...q.held,
                { at, from: JOB_FROM, tag: 'job', text: summary },
            ],
        });
        if (!isSaved) return undefined;
        const isLogged = await quietLog($, {
            arm: 'on',
            at,
            from: JOB_FROM,
            startedTurn: false,
            tag: 'job',
            verdict: 'held',
        });
        if (!isLogged) {
            await saveQuiet($, q);
            return undefined;
        }
        return {
            consumed: `quiet comms held the end of «${task.description}»`,
        };
    });
}
// a message from outside the turn: a task's notice settles its wait, a steer is held, and in clio's thread quiet
// comms holds a ping that does not push; every delivery is logged, and a broken hold fails open
export async function receiveMessage(
    $: EngineInterface,
    e: Args<'session.receive'>,
    next: Next<'session.receive'>,
    view: ViewDoors,
) {
    await markActive($).catch(() => undefined);
    const kind = e.origin.kind;
    if (kind === 'task-notification' && !e.agentId) {
        await settleTask($, e.text, view).catch(() => undefined);
        const held = await holdOwnJob($, e.text).catch((err) => {
            $.ui.log(
                `x-mod-stash: a job's end passed unheld: ${errorText(err)}`,
            );
            return undefined;
        });
        return held ?? next(e);
    }
    if ((kind !== 'peer' && kind !== 'peer-send-message') || e.agentId)
        return next(e);
    const steer = await holdSteer($, e.text, view).catch((err) => {
        $.ui.log(`x-mod-stash: a steer passed unheld: ${errorText(err)}`);
        return undefined;
    });
    if (steer && 'consumed' in steer) return steer;
    if (steer) return next({ ...e, text: steer.text });
    const { body, deliveryTest, from, tag } = peerPing(e.text);
    if (!(await isQuietHome($).catch(() => false))) {
        await bookWingPing($, from, tag, body).catch(() => undefined);
        const fromSid = memberOf(await registry($).catch(() => []), from)?.base
            .sid;
        await ledgerNote($, [
            {
                at: await $.clock.now(),
                from,
                ...(fromSid ? { fromSid } : {}),
                tag,
                verdict: 'passed',
            },
        ]);
        return next(e);
    }
    const marks = deliveryTest ? { deliveryTest } : {};
    let arm: QuietLogLine['arm'] = 'on';
    // what quiet comms let through, noted passed only once no compact held it
    let passed: ReturnType<typeof ledgerOf> | undefined;
    // fail open: a throw anywhere below passes the delivery unjudged and logs it, so a broken hold never loses a ping
    try {
        const verdict = await quietLocked(async () => {
            const now = await $.clock.now();
            const isOn = await readSwitch($, 'quiet');
            arm = isOn ? 'on' : 'off';
            const isOnMobile = await isMobile($);
            const isBusyNow = await isTurnBusy($);
            const sid = memberOf(await registry($), from)?.base.sid;
            const line = {
                arm,
                at: now,
                from,
                tag,
                ...(sid ? { sid } : {}),
                ...handedOverMark(tag, body),
                ...marks,
            } as const;
            // read before the answer slot, which a logged line leaves open
            const logged = isOn ? quietLogged(body) : undefined;
            if (logged && !(await isOpenAnswer($, from, logged))) {
                const isLogged = await quietLog($, {
                    ...line,
                    startedTurn: false,
                    verdict: 'logged',
                });
                if (!isLogged) throw new Error('the logged line did not log');
                await ledgerNote($, [{ ...ledgerOf(line), verdict: 'logged' }]);
                return { consumed: `quiet comms logged ${from}'s message` };
            }
            const why = logged ? undefined : await quietWhy($, from, body);
            if (isOn && !isOnMobile && !why) {
                const q = await quietOf($);
                // consumed only once both the held list and its log line landed: a ping no store holds is a lost one
                const isSaved = await saveQuiet($, {
                    ...q,
                    held: [
                        ...q.held,
                        {
                            at: now,
                            from,
                            tag,
                            text: body.trim(),
                            ...marks,
                        },
                    ],
                });
                if (!isSaved) throw new Error('the held list did not save');
                const isLogged = await quietLog($, {
                    ...line,
                    startedTurn: false,
                    verdict: 'held',
                });
                if (!isLogged) {
                    await saveQuiet($, q);
                    throw new Error('the held line did not log');
                }
                await ledgerNote($, [{ ...ledgerOf(line), verdict: 'held' }]);
                return {
                    consumed: `quiet comms held ${from}'s message`,
                };
            }
            await quietLog($, {
                ...line,
                startedTurn: !isBusyNow,
                verdict: 'passed',
                ...(why ? { why } : {}),
            });
            passed = ledgerOf(line);
            return undefined;
        });
        if (verdict) return verdict;
    } catch (err) {
        const at = await $.clock.now().catch(() => Date.now());
        await quietLocked(() =>
            quietLog($, {
                arm,
                at,
                from,
                startedTurn: false,
                tag,
                verdict: 'failed-open',
                ...marks,
            }),
        );
        $.ui.log(
            `x-mod-stash: quiet comms failed open on ${from}'s ping: ${errorText(err)}`,
        );
        passed = { at, from, tag };
    }
    const compact = await holdAfterQuiet($, e.text, view).catch((err) => {
        $.ui.log(`x-mod-stash: a steer passed unheld: ${errorText(err)}`);
        return undefined;
    });
    if (compact) return compact;
    if (passed) await ledgerNote($, [{ ...passed, verdict: 'passed' }]);
    return next(e);
}
