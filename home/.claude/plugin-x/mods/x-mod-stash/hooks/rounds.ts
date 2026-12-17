// the round count (FRM-504, FRM-656, FRM-662): which key a round lands on and what that key holds after it, pure; and
// its `$` side, the one writer of `~/.claude/shelf/lane-rounds.json`, which reads, locks and writes it per round line

import type { EngineInterface } from 'claude-code';

import { whileLocked } from './joins.ts';
import { readPlanSteps } from './lanes-reads.ts';
import type { PlanRead } from './lanes-rules.ts';
import { readLanes } from './lanes-store.ts';
import {
    ROUND_CAP,
    type RoundScope,
    TICKET_ROUND_CAP,
    TICKET_SCOPE,
    capLine,
    roundChunkOf,
    roundLine,
    roundOf,
    severeOf,
} from './parse.ts';
import { isToCoordinator, laneMember, registry } from './roster.ts';
import {
    MAIN_ROLE,
    TILDE_ROLE,
    type ThreadRecord,
    WING_ROLE,
    homeDir,
    identity,
    runnerOf,
    selfRecord,
    sessionName,
    threadRecords,
} from './session-identity.ts';
import { bare, errorText, memberKey, text, writeWhole } from './util.ts';

// clean: the rounds whose line named «P0/P1: 0», unknown: those that named no «P0/P1: n», each written only once one
// did; count − clean is what the cap reads, the unknown ones among it. severe: the rounds that named a P0 or P1 past 0,
// counted apart, since a number skipped in the sending («round 5» after 2) leaves count − clean − unknown no round; a
// key with no field, at its next round, takes count − clean − unknown: one written before the field, whose rounds can
// only have been those, or one past a skipped number, which then pushes an escalate it could have ridden
export type LaneRounds = {
    at?: number;
    clean?: number;
    count: number;
    severe?: number;
    shas: string[];
    unknown?: number;
};

// an array is the first build's shape; anything else unreadable counts from 0
export function roundsOf(kept: unknown): LaneRounds {
    if (Array.isArray(kept))
        return {
            count: kept.length,
            shas: kept.filter((s) => typeof s === 'string'),
        };
    const v = kept as Partial<LaneRounds> | undefined;
    return {
        ...(typeof v?.at === 'number' ? { at: v.at } : {}),
        ...(typeof v?.clean === 'number' && v.clean > 0
            ? { clean: v.clean }
            : {}),
        count: typeof v?.count === 'number' ? v.count : 0,
        ...(typeof v?.severe === 'number' && v.severe > 0
            ? { severe: v.severe }
            : {}),
        shas: Array.isArray(v?.shas) ? v.shas : [],
        ...(typeof v?.unknown === 'number' && v.unknown > 0
            ? { unknown: v.unknown }
            : {}),
    };
}

// `<lane> | <ticket>[ slice <n>]`; a lone slice joins the lane's latest key of that slice, whichever ticket a fuller
// line gave it
export function roundKeyOf(
    rounds: Record<string, LaneRounds>,
    lane: string,
    ticket: string,
    chunk: { slice?: string; ticket?: string },
) {
    const named = `${lane} | ${ticket}${chunk.slice ? ` slice ${chunk.slice}` : ''}`;
    if (!chunk.slice || chunk.ticket) return named;
    return (
        Object.entries(rounds)
            .filter(
                ([k]) =>
                    k.startsWith(`${lane} | `) &&
                    k.endsWith(` slice ${chunk.slice}`),
            )
            .sort(([, a], [, b]) => (b.at ?? 0) - (a.at ?? 0))[0]?.[0] ?? named
    );
}

// the key a round counts on: the one its line names, else, for a round past 1 naming neither ticket nor slice, the
// lane's key counted last since the dispatch, else the record's ticket; the record keeps its dispatch ticket while a
// codie walks on, so a «round 3 on <sha>» after a «round 2 on <sha> (FRM-582)» counted on the record's FRM-654 (herdr
// lane 3, 3 Dec 18:06); a bare round 1 opens a chunk, so it stays on the record
export function roundKeyFor(
    rounds: Record<string, LaneRounds>,
    lane: string,
    line: {
        chunk: { slice?: string; ticket?: string };
        isFinal?: boolean;
        n: number;
    },
    record: { dispatchedAt?: number; ticket?: string },
) {
    const isNamed = line.chunk.ticket || line.chunk.slice;
    const last =
        isNamed ||
        (line.n === 1 && !line.isFinal) ||
        record.dispatchedAt === undefined
            ? undefined
            : Object.entries(rounds)
                  .filter(
                      ([k, v]) =>
                          k.startsWith(`${lane} | `) &&
                          (v.at ?? 0) > (record.dispatchedAt ?? 0),
                  )
                  .sort(([, a], [, b]) => (b.at ?? 0) - (a.at ?? 0))[0]?.[0];
    const ticket = line.chunk.ticket ?? record.ticket;
    return (
        last ??
        (ticket ? roundKeyOf(rounds, lane, ticket, line.chunk) : undefined)
    );
}

// FRM-727 A: a round line naming no slice counts on the slice its lane plan is on: the first open, greenlit step of the
// key's ticket, numbered by its place in the plan, so each step opens a fresh count; a step of another ticket is an old
// chunk's leftover (FRM-649); undefined when no step is open for the ticket
export function planSliceKey(
    key: string,
    steps: Extract<PlanRead, { steps: unknown }>['steps'],
) {
    const ticket = key
        .slice(key.lastIndexOf(' | ') + 3)
        .replace(/ slice \S+$/, '');
    const i = steps.findIndex((s) => !s.done && !s.held && s.ticket === ticket);
    return i < 0
        ? undefined
        : `${key.replace(/ slice \S+$/, '')} slice ${i + 1}`;
}

// a key last counted before the codie's dispatch is an earlier chunk's: a ticket that comes back opens its count fresh,
// its shas kept so a resend still says nothing («final on 15e92d66 (FRM-727, …)» read «round 3» off FRM-727's 1 Dec
// rounds, sixth sense round 1 on 15e92d66)
export const roundsSince = (kept: LaneRounds, dispatchedAt?: number) =>
    dispatchedAt !== undefined && (kept.at ?? 0) < dispatchedAt
        ? { count: 0, shas: kept.shas }
        : kept;

// the key after one round, `severe` the P0 and P1 count its line named; undefined for a resend, its sha long or short
export function roundTaken(
    kept: LaneRounds,
    round: { isFinal?: boolean; n: number; sha: string },
    severe: number | undefined,
    at: number,
): LaneRounds | undefined {
    if (
        kept.shas.some(
            (s) => s.startsWith(round.sha) || round.sha.startsWith(s),
        )
    )
        return undefined;
    // a «round 1» opens a key fresh only past the cap, a count left from before (the herdr lane's 8 of 18 Nov): under
    // it a codie numbering every round 1 counts on, so it still reaches the cap (clio's rule, sixth sense round 1 on
    // cf12f156); a bare «final on <sha>» reads as 1 yet may follow rounds, so it never resets (wisphunter on 25430ab6);
    // a lane may open past round 1, and a number sent is never read back as less
    const was: Omit<LaneRounds, 'shas'> =
        round.n === 1 && !round.isFinal && kept.count > ROUND_CAP
            ? { count: 0 }
            : kept;
    const count = Math.max(round.n, was.count + 1);
    const clean = (was.clean ?? 0) + (severe === 0 ? 1 : 0);
    const unknown = (was.unknown ?? 0) + (severe === undefined ? 1 : 0);
    const named =
        (was.severe ??
            Math.max(0, was.count - (was.clean ?? 0) - (was.unknown ?? 0))) +
        (severe ? 1 : 0);
    return {
        at,
        ...(clean ? { clean } : {}),
        count,
        ...(named ? { severe: named } : {}),
        shas: [...kept.shas, round.sha],
        ...(unknown ? { unknown } : {}),
    };
}

// the rounds the cap reads, the unknown ones among them, and those that named a P0 or P1
export const roundOpen = (r: LaneRounds) => ({
    open: r.count - (r.clean ?? 0),
    severe: r.severe ?? 0,
    unknown: r.unknown ?? 0,
});

// every slice of the key's ticket together, over the lane's life: each slice comes with its own dispatch, so a count since
// the latest one would drop the slices before it; undefined while the ticket holds one key, whose own count is the
// ticket's (FRM-748: FRM-591's slices A–C and E summed under one key to a false «round 8»)
export function ticketOpen(rounds: Record<string, LaneRounds>, key: string) {
    const ticket = key.replace(/ slice \S+$/, '');
    const keys = Object.entries(rounds).filter(
        ([k]) => k === ticket || k.startsWith(`${ticket} slice `),
    );
    if (keys.length < 2) return undefined;
    return {
        ticket,
        ...keys
            .map(([, v]) => roundOpen(v))
            .reduce((a, b) => ({
                open: a.open + b.open,
                severe: a.severe + b.severe,
                unknown: a.unknown + b.unknown,
            })),
    };
}

type RoundsOpen = ReturnType<typeof roundOpen>;
// what a round's line counts against: the chunk's own cap first; under it, its ticket's slices together, so a ticket
// looping across slices still reaches dima
export function roundAlarm(
    taken: RoundsOpen & {
        lane: string;
        total?: RoundsOpen & { ticket: string };
    },
): { counted: RoundsOpen; key: string; scope?: RoundScope } {
    const { total } = taken;
    return taken.open <= ROUND_CAP && total && total.open >= TICKET_ROUND_CAP
        ? { counted: total, key: total.ticket, scope: TICKET_SCOPE }
        : { counted: taken, key: taken.lane };
}

// the one round store (FRM-504:W49): `~/.claude/shelf/lane-rounds.json`, `<lane> | <ticket>` → the shas codie sent as
// rounds; only this mod writes it, clio's compact-carry and the board read it, so a compact or a reload loses no count.
// a resend adds nothing; the private `lane-rounds:` keys of the build before seed a key the file lacks (clio's call 9)
const LANE_ROUNDS = 'lane-rounds:';
const NO_TICKET = 'no ticket';
const roundsPath = (home: string) => `${home}/.claude/shelf/lane-rounds.json`;
// a file that does not parse moves aside to `lane-rounds.json.bad`, kept for a look, and the count starts over: one torn
// write never stops every lane's count
async function readRounds($: EngineInterface, home: string) {
    const raw = await $.fs.read(roundsPath(home)).catch(() => undefined);
    // only a file that is not there starts empty: a write over one that would not read loses every other lane
    if (raw === undefined) {
        if (await $.fs.exists(roundsPath(home)).catch(() => true))
            throw new Error('the round file would not read');
        return {};
    }
    try {
        const { rounds } = JSON.parse(raw) as { rounds?: unknown };
        if (rounds && typeof rounds === 'object' && !Array.isArray(rounds))
            return Object.fromEntries(
                Object.entries(rounds).map(([k, v]) => [k, roundsOf(v)]),
            );
    } catch {}
    await $.process.run([
        'mv',
        '-f',
        roundsPath(home),
        `${roundsPath(home)}.bad`,
    ]);
    return {};
}
export async function laneRoundLine(
    $: EngineInterface,
    e: Record<string, unknown>,
    result: unknown,
) {
    const round = roundOf(text(e.message) ?? '');
    const to = text(e.to);
    if (!round || !to || (result as { success?: boolean })?.success === false)
        return undefined;
    const self = await selfRecord($);
    if (self?.role !== 'codie' || !self.lane) return undefined;
    if (await isToCoordinator($, to)) return undefined;
    const home = (await homeDir($)) ?? '';
    // the lane record's ticket, as the card reads it: each chunk opens with clio's dispatch, which moves it (FRM-617 exit
    // 4), where a plan's first open step could be an old chunk's leftover (a false «round 9» on FRM-605, FRM-649)
    const chunk = roundChunkOf(text(e.message) ?? '');
    const severe = severeOf(text(e.message) ?? '');
    const now = await $.clock.now();
    const plan =
        chunk.slice || !/^[\w.-]+$/.test(self.lane)
            ? undefined
            : await readPlanSteps(
                  $,
                  `${home}/.local/state/x/lanes/${self.lane}/lane-plan.md`,
              );
    // a count that could not be taken says so: a silent miss is a cap nobody hears
    // several codies write the one file
    const taken = await whileLocked($, `${roundsPath(home)}.lock`, async () => {
        const rounds = await readRounds($, home);
        const named = roundKeyFor(
            rounds,
            self.lane ?? '',
            { ...round, chunk },
            self,
        );
        if (!named) return NO_TICKET;
        const sliced =
            plan && 'steps' in plan
                ? planSliceKey(named, plan.steps)
                : undefined;
        const lane = sliced ?? named;
        // a resend after the step ticked: its sha sits on the ticket's earlier slice key, so it counts nothing
        const ticketKey = named.replace(/ slice \S+$/, '');
        if (
            sliced &&
            Object.entries(rounds).some(
                ([k, v]) =>
                    (k === ticketKey || k.startsWith(`${ticketKey} slice `)) &&
                    v.shas.some(
                        (s) =>
                            s.startsWith(round.sha) || round.sha.startsWith(s),
                    ),
            )
        )
            return undefined;
        const kept = roundsSince(
            rounds[lane] ??
                roundsOf(
                    await $.store
                        .get(LANE_ROUNDS + lane)
                        .catch(() => undefined),
                ),
            self.dispatchedAt,
        );
        // a sixth sense numbers its rounds across the lane, so a plan's slice counts its own rounds from 1
        const after = roundTaken(
            kept,
            sliced ? { ...round, n: kept.count + 1 } : round,
            severe,
            now,
        );
        if (!after) return undefined;
        const written = { ...rounds, [lane]: after };
        await writeWhole(
            $,
            identity.proc?.pid ?? 0,
            roundsPath(home),
            `${JSON.stringify({ rounds: written, v: 1 }, null, 2)}\n`,
        );
        return {
            lane,
            ...roundOpen(after),
            total: ticketOpen(written, lane),
        };
    }).catch((err: unknown) => errorText(err));
    if (taken === NO_TICKET)
        return `round ${round.n} on ${round.sha} not counted (x's record names no ticket): resend the same line once clio's dispatch writes one`;
    if (typeof taken === 'string')
        return `round ${round.n} on ${round.sha} not counted (${taken}): resend the same line to count it`;
    // a resend changes nothing and says nothing: its first send's line stands
    // a clean round moves no cap: only the rounds with a P0 or P1 count toward it (crew-dna § the loop)
    if (!taken || severe === 0) return undefined;
    const { counted, key, scope } = roundAlarm(taken);
    const { open, unknown } = counted;
    const cap = scope?.cap ?? ROUND_CAP;
    if (open <= cap) return roundLine(open, unknown, undefined, false, scope);
    // rides only while no round of the chunk named a P0 or P1: one that did always pushes (FRM-727)
    const isUncounted = severe === undefined && counted.severe === 0;
    const told = await capTold(
        $,
        self,
        capLine(
            scope ? `${key}, all its slices` : key,
            open,
            (await sessionName($)) ?? self.sessionId,
            unknown,
            isUncounted,
            cap,
        ),
    );
    return roundLine(open, unknown, told, isUncounted, scope);
}
// past the cap, each new round: one line to the lane's coordinator, the live tilde when this codie's record names it,
// else the live wing whose glide card links this codie, else main clio; the reason it did not go, else undefined
async function capTold(
    $: EngineInterface,
    { coordinator, sessionId: sid }: ThreadRecord,
    text: string,
) {
    const threads = (await threadRecords($)).filter(
        (t) => t.pid !== undefined && t.sessionId !== sid,
    );
    const name = await sessionName($);
    const rows = await registry($).catch(() => []);
    let wing: ThreadRecord | undefined;
    for (const card of await readLanes($)) {
        const { runner } = card;
        const codie = card.members.codie;
        if (card.endedAt || !runner || !codie) continue;
        // the card's codie as every reader finds it, else by name: a resume under a new id leaves the linked one behind
        const isMine =
            (await laneMember($, rows, card, 'codie')).sid === sid ||
            memberKey(codie) === memberKey(name ?? '');
        if (!isMine) continue;
        wing ??= threads.find(
            (t) => t.role === WING_ROLE && bare(runnerOf(t)) === bare(runner),
        );
    }
    const lead =
        (coordinator === TILDE_ROLE
            ? threads.find((t) => t.role === TILDE_ROLE)
            : undefined) ??
        wing ??
        threads.find((t) => t.role === MAIN_ROLE);
    if (!lead?.sessionId) return 'no live coordinator';
    const sent = await $.session
        .send({
            text,
            to: { sessionId: lead.sessionId },
        })
        .catch((err) => ({
            isDelivered: false as const,
            reason: errorText(err),
        }));
    return sent.isDelivered ? undefined : (sent.reason ?? 'not delivered');
}
