// a session's start, and every hot reload's: who it is, what `$.state` kept, its tool and commands, and the one poll
// that keeps the process's books between turns

import type { EngineInterface } from 'claude-code';

import { takeBandPresses } from './band-presses.ts';
import { relayCrowWake } from './crow-relay.ts';
import { loadEmoji } from './emoji.ts';
import { isTypedHere, retakeFields } from './fields.ts';
import { takeHangEvents } from './hang-heal.ts';
import { armHeldTells, armRelease, isQuietHome } from './held.ts';
import { takeHerdrRows } from './herdr-settings.ts';
import {
    HOT,
    POLL_MS,
    type ViewDoors,
    armHot,
    armWake,
    followHot,
    holdCap,
    holdHot,
    hotLate,
    hotOf,
    pacePoll,
    restoreHotClock,
    seatDefaults,
} from './keep-warm.ts';
import {
    followCodies,
    followPlans,
    openDispatchedLanes,
} from './lanes-follow.ts';
import { reshowLanes } from './lanes-store.ts';
import { tellStranded } from './orbit-presses.ts';
import {
    EMPTY_ORBIT,
    absorbMarks,
    keepState,
    orbitNow,
    saveOrbit,
    startOrbit,
} from './orbit-store.ts';
import { registerOrbitTool } from './orbit-tool.ts';
import { wakeForParkedLanes } from './parked-wake.ts';
import { quietBooks } from './quiet-ledger.ts';
import { quietIdle } from './quiet-release.ts';
import { registerReactTools } from './reaction-record.ts';
import { isOpen } from './roster.ts';
import { showClioAsks } from './rows.ts';
import { seeSeat } from './seat.ts';
import { pruneEnded } from './session-end.ts';
import { identity, refreshThreads, startIdentity } from './session-identity.ts';
import { pollShelf, writeFleet } from './session-record.ts';
import { mirrorGuardSilent } from './settings-store.ts';
import { refreshSpeaking } from './speak.ts';
import { tickBegin, tickEnd } from './tick-reads.ts';
import { bookkeep, markActive, restoreTurn, turn } from './turn.ts';
import { freshMeter, readWeek } from './usage.ts';
import { errorText } from './util.ts';
import {
    COMPACT_SETTLE_MS,
    seedTurnNo,
    syncWindStore,
    windAfterTurn,
} from './wind-run.ts';
import { copyYouShouldKnow } from './you-should-know.ts';

// the running turn, so a mid-turn reload still knows it is busy
const TURN = { key: 'turn', plugin: 'x-mod-stash' } as const;
// a reload keeps `$.state` and resets the module: what must outlive a mod save lives there (FRM-320)
// what the band and the board draw: renders read it, and a write redraws them, no invalidate

// 5 min past its last event, a session's bookkeeping jobs tick every 30 s; what dima pressed, typed or ticked, and the
// wakes, keep 4 s (FRM-555, dima o58, o59)
const IDLE_AFTER_MS = 5 * 60_000;
const IDLE_POLL_MS = 30_000;
// when the last main turn ended: 🔥 switched on while idle counts its 50 min from here, so the ping lands inside the cache's hour
const ENDED = { key: 'ended', plugin: 'x-mod-stash' } as const;
const CAP = { key: 'cap', plugin: 'x-mod-stash' } as const;
// 🪐 orbit: the session's asks to dima, ticked in the board instead of pasted back; the session writes them through
// its own tool, never a reply block
const ORBIT = { key: 'orbit', plugin: 'x-mod-stash' } as const;
// the running poll: a start takes over from the one before, whose next tick ends it
let poll: object | undefined;
// a start or a reload: who this session is, what `$.state` kept, the tool and commands, the poll
export async function startSession(
    $: EngineInterface,
    cwd: string,
    view: ViewDoors,
) {
    await startIdentity($, cwd);
    await loadEmoji($);
    await seedTurnNo($, identity.selfId).catch(() => undefined);
    await refreshThreads($);
    await seatDefaults($, view, true).catch(() => undefined);
    await seeSeat($).catch(() => undefined);
    await syncWindStore($).catch(() => undefined);
    await armHeldTells($, view).catch(() => undefined);
    // what a reload finds in `$.state`, read once: every get of one dispatch reads the moment it began
    const kept = {
        cap: (await $.state.get(CAP)).value,
        ended: (await $.state.get(ENDED)).value,
        orbit: (await $.state.get(ORBIT)).value,
        turn: (await $.state.get(TURN)).value,
    };
    await startOrbit($, kept.orbit);
    // a start is where a reload lands: it always takes the kept boxes back
    await retakeFields($);
    // a reload after the steer rename or the catch removal keeps a held text: the migrated orbit is written back once
    // through saveOrbit, so a resumed orbit's open asks reach the store every board counts from
    if (
        JSON.stringify(orbitNow()) !== JSON.stringify(kept.orbit ?? EMPTY_ORBIT)
    )
        await saveOrbit($, orbitNow());
    // every board reads the fleet's lanes from the shelf file: at a start, a reload, and on each poll
    await reshowLanes($);
    await registerOrbitTool($);
    await registerReactTools($);
    holdCap(kept.cap ?? undefined);
    await restoreHotClock($);
    // a mid-turn reload: the turn goes on, busy, and the band keeps what only it held
    restoreTurn(kept.ended ?? undefined, kept.turn ?? undefined);
    await pruneEnded($).catch(() => undefined);
    const stored = hotOf(await $.store.get(HOT + identity.selfId));
    holdHot(stored && { ...stored, since: turn.endedAt ?? stored.since });
    // a reload drops the release timer: a compact-held list waiting for it goes in once the session is idle; armed after
    // a mid-turn reload's busy flag is back, so it never submits into a running turn
    armRelease($, view, COMPACT_SETTLE_MS);
    await view.load();
    await armHot($, view);
    await armWake($, view);
    // a wind its turn end named but never ran: a reload in the beat after that end took its timer (flyway f62)
    if (!turn.isBusy) await windAfterTurn($, view).catch(() => undefined);
    await $.command
        .register({
            description:
                'open the fleet board: every live session, busy or idle, its last message',
            name: 'board',
        })
        .catch(() => $.ui.log('x-mod-stash: /board was not registered'));
    if (await isQuietHome($))
        await $.command
            .register({
                description:
                    "quiet comms: `/quiet on` holds members' messages off this thread unless they push, `off` passes them all; bare shows it",
                name: 'quiet',
            })
            .catch(() => $.ui.log('x-mod-stash: /quiet was not registered'));
    else
        await $.command
            .register({
                description:
                    'quiet comms delivery test: send clio a test ping, no model; `bun run mods:quiet-delivery-test` reads held → delivered',
                name: 'quiet-delivery-test',
            })
            .catch(() =>
                $.ui.log(
                    'x-mod-stash: /quiet-delivery-test was not registered',
                ),
            );
    // the guard's first calls read the knob too, not only those after the first tick; a /clear empties $.state
    await mirrorGuardSilent($).catch(() => undefined);
    await startPoll($, view);
}
// one poll per process: a start takes over from the one before
async function startPoll($: EngineInterface, view: ViewDoors) {
    const own = {};
    poll = own;
    // a test's seam: a slower poll, read once, so a test over hours of mock time crosses fewer ticks; never a faster one
    const asked = Number(
        await $.env.get('X_STASH_POLL_MS').catch(() => undefined),
    );
    const pollMs = asked >= POLL_MS ? asked : POLL_MS;
    await markActive($).catch(() => undefined);
    // every step runs whatever the one before it did, and the next tick is armed whatever any step threw: one failed store
    // read once stopped the poll for good, with no line (FRM-703 H5)
    const tick = () =>
        $.clock.after(pollMs, async () => {
            if (own !== poll) return;
            try {
                tickBegin();
                await pollOnce($, view);
                failingSteps.delete(TICK_STEP);
            } catch (err) {
                // the clock or the bookkeeping, outside any named step: once, like a named step, until a tick passes
                if (!failingSteps.has(TICK_STEP))
                    $.ui.log(
                        `x-mod-stash poll: the tick failed: ${errorText(err)}`,
                    );
                failingSteps.add(TICK_STEP);
            } finally {
                tickEnd();
                tick();
            }
        });
    tick();
}

async function pollOnce($: EngineInterface, view: ViewDoors) {
    const now = await $.clock.now();
    const isBookkept =
        turn.isBusy ||
        now - turn.activeAt < IDLE_AFTER_MS ||
        now - turn.bookkeptAt >= IDLE_POLL_MS;
    if (isBookkept) bookkeep(now);
    // a step that keeps failing logs once, and again only after it passed: one line every 4 s would fill the transcript
    const step = (name: string, run: () => Promise<unknown>) =>
        run().then(
            () => failingSteps.delete(name),
            (err: unknown) => {
                if (failingSteps.has(name)) return;
                failingSteps.add(name);
                $.ui.log(`x-mod-stash poll: ${name} failed: ${errorText(err)}`);
            },
        );
    await step('herdr rows', () => takeHerdrRows($));
    await step('wind store', () => syncWindStore($));
    // an open board's view carries the tick's clock, so its «ago» times move on their own
    await step('view load', () => view.load());
    await step('keep-hot follow', () => followHot($, view));
    if (isBookkept) await step('meter', () => freshMeter($));
    // the desktop app's weekly number, paced fleet-wide by its own store mark
    if (isBookkept) await step('week', () => readWeek($));
    await step('marks', () => absorbMarks($, isTypedHere));
    if (isBookkept) await step('stranded', () => tellStranded($, view));
    await step('band presses', () => takeBandPresses($, view));
    await step('hang-heal', () => takeHangEvents($, view));
    // pollShelf paces itself every third tick; a gate here would slow it twice over
    await step('shelf', () => pollShelf($));
    await step('quiet idle', () => quietIdle($, view));
    if (isBookkept) await step('quiet books', () => quietBooks($, view));
    await step('parked wake', () => wakeForParkedLanes($, view));
    await step('pace', () => pacePoll($, view));
    await step('keep-hot late', () => hotLate($, view));
    await step('crow relay', () => relayCrowWake($));
    if (isBookkept) await step('you should know', () => copyYouShouldKnow($));
    // 💨 and ⏰ moved by a herdr press or the pace poll above: the fleet file follows the same tick
    await step('fleet', () => writeFleet($));
    if (isBookkept) {
        await step('codies', () => followCodies($));
        await step('dispatched lanes', () => openDispatchedLanes($));
        await step('clio asks', () => showClioAsks($));
    }
    // a plan's tick reaches the card while main is idle too (FRM-527:W135): an unmoved file costs its mtime's read
    await step('plans', () => followPlans($));
    // a fold or mobile mode is kept within one poll of its change
    await step('state', () => keepState($));
    await step('guard silent', () => mirrorGuardSilent($));
    // speak's own controls move its play state: a press reads it fresh
    await step('speak', async () => {
        if (await isOpen($)) await refreshSpeaking($);
    });
}

const failingSteps = new Set<string>();
// the whole tick's own entry in it, apart from every named step's
const TICK_STEP = 'the tick';

export function resetSessionStart() {
    poll = undefined;
    failingSteps.clear();
}
