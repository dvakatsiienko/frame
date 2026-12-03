// 🛼 the glide op (FRM-385): who may write a card — main clio, a wing on a card it created — a plan file's steps taken at
// create, and the op run on the lanes file as its lock holds it; the orbit tool and the dispatch poll both call it

import type { EngineInterface } from 'claude-code';

import type { StashLane } from '../types/stash.d.ts';
import { readPlanSteps } from './lanes-reads.ts';
import { LANE_OWNER, LANE_TEXT_MAX, glideOp } from './lanes-rules.ts';
import { LANES_UNREAD, changeLanes, laneStore } from './lanes-store.ts';
import { currentOrbit } from './orbit-store.ts';
import { memberOf, registry } from './roster.ts';
import {
    MAIN_ROLE,
    WING_ROLE,
    homeDir,
    runnerOf,
    selfRecord,
} from './session-identity.ts';
import { markWork } from './turn.ts';
import { bare, expandHome, oneLine } from './util.ts';

export async function laneCall(
    $: EngineInterface,
    input: Record<string, unknown>,
): Promise<{ result: string } | { deny: string }> {
    // main clio or a wing by its record; a wing's cards carry its display, drawn from that record
    const self = await selfRecord($);
    const isOwner = self?.role === MAIN_ROLE;
    const side = self?.role === WING_ROLE ? runnerOf(self) : undefined;
    if (!isOwner && !side)
        return {
            deny: `orbit glide: only ${LANE_OWNER} writes the lanes; every board shows them`,
        };
    const before = await laneStore($);
    if (!before) return { deny: `orbit glide: ${LANES_UNREAD}` };
    const home = (await homeDir($).catch(() => undefined)) ?? '';
    // a wing writes only a card it created, and an edit never links a plan: asked of the read above, and again of the
    // file as the lock holds it, where a card made or moved since would otherwise skip it
    const refusalOn = (lanes: StashLane[]) => {
        const card = lanes.find((l) => l.id === oneLine(input.id));
        if (
            side &&
            input.act !== 'create' &&
            card &&
            bare(card.runner ?? '') !== bare(side)
        )
            return `orbit glide: lane ${card.id} is not this wing's; it writes only a card it created, ${LANE_OWNER} the rest`;
        if (
            input.act === 'edit' &&
            typeof input.plan === 'string' &&
            expandHome(card?.plan, home) !== expandHome(input.plan, home)
        )
            return `orbit glide: edit cannot link a plan; lane ${oneLine(input.id)} takes one at create`;
        return undefined;
    };
    // a link keeps the member's registry name, so the card finds its asks after a /clear or by a desktop id, and the
    // session id that name resolved to, so a rename after the link keeps the member (FRM-605)
    const linkTo =
        input.act === 'link' && typeof input.session === 'string'
            ? memberOf(await registry($), input.session.trim())?.base
            : undefined;
    // a create that names its lane plan takes its first steps from that file, so the card is never drawn from a guess
    let given = linkTo
        ? { ...input, linkedId: linkTo.sid, session: linkTo.name }
        : input;
    if (
        (input.act === 'create' || input.act === 'edit') &&
        typeof input.plan === 'string'
    ) {
        if (!/^(?:\/|~\/)/.test(input.plan))
            return {
                deny: 'orbit glide: plan is an absolute or ~/ path to the lane plan file',
            };
        const read = await readPlanSteps($, expandHome(input.plan, home));
        if ('state' in read)
            return {
                deny:
                    read.state === 'gone'
                        ? `orbit glide: plan file ${input.plan} cannot be read`
                        : `orbit glide: x lane plan-steps could not read ${input.plan}; run it by hand to see why`,
            };
        // the op's own input shape, `done`, which laneItems reads as a hand step's
        const steps = read.steps.map((s) => ({
            done: s.done,
            text: [...s.text].slice(0, LANE_TEXT_MAX).join(''),
            ...(s.ticket ? { ticket: s.ticket } : {}),
        }));
        if (!steps.length)
            return {
                deny: `orbit glide: ${input.plan} holds no numbered step line («- [ ] 01 · FRM-1 text»)`,
            };
        const unticketed = steps.find((s) => !s.ticket);
        if (unticketed)
            return {
                deny: `orbit glide: ${input.plan} has a step with no ticket id, «${unticketed.text}»: every line reads «- [ ] NN · FRM-N text»`,
            };
        if (input.act === 'create')
            given = { ...given, items: steps, planHome: home };
    }
    const early = refusalOn(before);
    if (early) return { deny: early };
    const turns = (await currentOrbit($)).turns;
    const now = await $.clock.now();
    // the op runs on the file as the lock holds it, so a peer's card written since the read above is never lost
    let refused: string | undefined;
    const done = await changeLanes($, (fresh) => {
        refused = refusalOn(fresh);
        if (refused) return undefined;
        const op = glideOp(fresh, given, turns, now);
        if ('deny' in op) {
            refused = op.deny;
            return undefined;
        }
        const known = new Set(fresh.map((l) => l.id));
        return {
            lanes: side
                ? op.lanes.map((l) =>
                      known.has(l.id) ? l : { ...l, runner: side },
                  )
                : op.lanes,
            out: op.result,
        };
    });
    if (refused) return { deny: refused };
    if ('why' in done) return { deny: `orbit glide: ${done.why}` };
    markWork();
    return { result: done.out ?? '' };
}
