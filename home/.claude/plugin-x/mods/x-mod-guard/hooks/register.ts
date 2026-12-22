import type { EngineInterface, Register, ToolCallResult } from 'claude-code';

import { record, registryEntry, sessionName } from './events.ts';
import { archiveClosed, keepTabsMade, threadsClosedBy } from './herdr-close.ts';
import { bashHints, isSilent, newTurn, registerHints } from './hints.ts';
import { lookUp } from './lookups.ts';
import {
    brakeOf,
    masterOverride,
    overrideFlip,
    overrideLogPass,
} from './operator-override.ts';
import { CLIPBOARD, CLIPBOARD_TOOL, clipboardTool } from './rules/clipboard.ts';
import type { Context, Refusal } from './rules/command.ts';
import { TRASH, tickedRest } from './rules/command.ts';
import { overrideAsked } from './rules/operator-override.ts';
import {
    RELEASE_BRAKE,
    rawMergeRefused,
    rawMerges,
    releasesBrake,
} from './rules/raw-merge.ts';
import { rewrite } from './rules/rewrite.ts';
import { message, refusals } from './rules.ts';
import {
    type Tick,
    guardedOf,
    quotesCommand,
    resetSpent,
    tickFor,
    unspend,
} from './ticks.ts';

// x-mod-guard: every Bash call is read before it runs. only the floor refuses — rm, a discard, a rewrite, a skipped gate,
// a kill by pattern, a seat's close, a raw merge, a remote delete, a machine change — and his one
// tick on an ask quoting the whole command opens it once; plain rm never opens, trash is its door. each refusal and each
// pass is kept in $.store as one `event:` key, with per-day counts x-mod-stash's band reads

const isUnder = (path: string, dir: string) =>
    path === dir || path.startsWith(`${dir}/`);
const withContext = (result: ToolCallResult, lines: string[]) =>
    result.deny !== undefined || !lines.length
        ? result
        : { ...result, context: [...(result.context ?? []), ...lines] };

// a lane member by either sign: its thread record's role, or a member badge in its registry name; a record or a row
// that does not read is no sign
const MEMBER_ROLES = new Set(['codie', 'sixth-sense', 'probe']);
const MEMBER_NAME = /🔧|🔎|⭐|^\s*probe/i;
async function isMemberSession($: EngineInterface, home: string | undefined) {
    const sid = await $.session.id().catch(() => undefined);
    if (!sid) return false;
    const raw = await $.fs
        .read(`${home}/.claude/shelf/threads.json`)
        .catch(() => '');
    try {
        const { threads } = JSON.parse(raw) as { threads?: unknown };
        const own = Array.isArray(threads)
            ? threads.find((t: { sessionId?: unknown }) => t?.sessionId === sid)
            : undefined;
        if (
            MEMBER_ROLES.has((own as { role?: string } | undefined)?.role ?? '')
        )
            return true;
    } catch {}
    const name = await sessionName($, sid).catch(() => undefined);
    return name !== undefined && MEMBER_NAME.test(name);
}

// cc core refuses a worktree command naming git where it cannot prove the git stays in the tree — a heredoc body, a
// `gh api` path — and no hook may override it (dima's o26); its refusal leaves with the door (fleet-hazards § the bash sandbox)
const ISOLATED = /^This (session|agent) is isolated in the worktree /;
const ISOLATED_DOOR =
    'x-mod-guard: write the command into a scratch script ($CLAUDE_JOB_DIR/tmp or the session scratchpad) and run that script by path; git itself goes through `x lane <verb>`';

const TYPED_BY_DIMA = new Set(['composer', 'bridge']);
// a --bg session's spawn prompt arrives as `composer` and dima's typing there as `bridge` (measured 2026-10-09, FRM-358),
// so in a bg session only the bridge is his
const TYPED_BY_DIMA_IN_BG = new Set(['bridge']);

// what the floor says of one line, judged before anything runs
async function judge($: EngineInterface, typed: string) {
    const { command, notes } = rewrite(
        typed,
        await $.env.get('HC_TERMINAL_ID').catch(() => undefined),
    );
    const cwd = await $.session.cwd();
    const home = await $.env.get('HOME');
    // a failed root reads as no session's, never the cwd a `cd` moved
    const root = await $.session.root().catch(() => '');
    const base: Context = {
        home,
        isClio: isUnder(root, `${home}/frame/_clio`),
        jobDir: await $.env.get('CLAUDE_JOB_DIR'),
    };
    // the member lookup runs only for a line the clipboard rule would stop
    const isMember =
        refusals(command, cwd, { ...base, isMember: true }).some(
            (r) => r.rule === CLIPBOARD,
        ) && (await isMemberSession($, home));
    const ctx = {
        ...base,
        isMember,
        ...(await lookUp($, command, cwd, base)),
    };
    const merged = rawMergeRefused(rawMerges(typed, cwd));
    const stops = [
        ...refusals(command, cwd, ctx),
        ...(merged ? [merged] : []),
        ...(releasesBrake(typed, cwd) ? [RELEASE_BRAKE] : []),
    ];
    return { command, ctx, cwd, notes, root, stops };
}

const isRm = (r: Refusal) => r.rule === 'rm';
const isBrake = (r: Refusal) => r.targets.includes('merge-brake');
// a line the judge never finished is read again with no disk fact: plain rm, a raw merge, a brake release and a herdr close
// with no target it can read stay refused, whatever the switch says; a line even that read throws on is matched by its rm
// and merge words alone
const RM_WORD =
    /(^|[\s;&|(`$/\\'"])(rm|unlink)(['"]?)(\s|$)|\s-delete\b|-exec\s+\S*rm\b/;
const MERGE_WORD = /\bmerge\b|--release-brake|graphql/;
function unjudgedStop(typed: string): Refusal | undefined {
    try {
        const read = refusals(typed, '/', {});
        const rm = read.find(isRm);
        if (rm) return rm;
        const unreadable = read.find((r) => r.isUnreadable);
        if (unreadable) return unreadable;
        const merged = rawMergeRefused(rawMerges(typed, '/'));
        if (merged) return merged;
        return releasesBrake(typed, '/') ? RELEASE_BRAKE : undefined;
    } catch {
        if (RM_WORD.test(typed))
            return {
                door: TRASH,
                rule: 'rm',
                targets: ['rm'],
                why: 'rm deletes for good',
            };
        return MERGE_WORD.test(typed) ? RELEASE_BRAKE : undefined;
    }
}
const JUDGE_MS = 2000;
type Master = NonNullable<Awaited<ReturnType<typeof masterOverride>>>;

// one choice for every way the guard's own check breaks, a throw before or after its verdict, or past JUDGE_MS under the
// off switch: the command runs with a loud line, since the guard catches mistakes and a crash that refuses locks every
// session out (FRM-703 H2); a delete, a raw merge and a brake release stay refused by their words alone, switch on or off
// (dima's o4, 2 Dec 16:41), and nothing else is
async function unchecked(
    $: EngineInterface,
    typed: string,
    why: string,
    master: Master | undefined,
    ran: ToolCallResult | undefined,
    run: () => Promise<ToolCallResult>,
) {
    const stop = ran ? undefined : unjudgedStop(typed);
    const line = stop
        ? `x-mod-guard: its own check ${why}, and ${stop.rule === 'rm' ? 'a delete' : stop.isUnreadable ? 'a herdr close with no target it can read' : 'a merge, which the brake may hold,'} stays refused when the guard crashes`
        : `x-mod-guard: its own check ${why}, so this ran unchecked; tell clio`;
    try {
        $.ui.log(line);
    } catch {}
    if (stop)
        return {
            deny: `nothing in this command ran — x-mod-guard stopped this one command. instead: ${stop.door}. why: ${line.slice('x-mod-guard: '.length)}`,
        };
    if (master && !ran)
        await overrideLogPass(
            $,
            master,
            `let through unjudged: ${typed}`,
        ).catch(() => undefined);
    return withContext(ran ?? (await run()), [line]);
}

export const register: Register = (on) => {
    // a member's call of computer use's pasteboard writer: the clipboard rule by the tool's name, his tick on an ask
    // quoting that name and the off switch open it as they open the floor; no member sign, or one that does not read, runs
    on(
        'tool.call',
        { tool: new RegExp(`^${CLIPBOARD_TOOL}$`) },
        async ($, e, next) => {
            const home = await $.env.get('HOME').catch(() => undefined);
            if (!(await isMemberSession($, home).catch(() => false)))
                return next(e);
            const master = await masterOverride($).catch(() => undefined);
            const stop = clipboardTool();
            const spends: string[] = [];
            const tick = master
                ? undefined
                : await tickFor(
                      $,
                      CLIPBOARD_TOOL,
                      quotesCommand(CLIPBOARD_TOOL),
                      spends,
                  ).catch(() => undefined);
            const event = {
                command: CLIPBOARD_TOOL,
                rule: stop.rule,
                target: CLIPBOARD_TOOL,
            };
            if (!master && !tick) {
                await record($, {
                    ...event,
                    door: stop.door,
                    kind: 'refused',
                    why: stop.why,
                });
                return { deny: message(stop) };
            }
            await record($, {
                ...event,
                door: master
                    ? `operator-override ${master.scope}, by ${master.by} at ${master.at}`
                    : `dima's tick on ${tick?.id}`,
                kind: master ? 'warned' : 'escaped',
                why: master ? stop.why : (tick?.text ?? ''),
            });
            if (master)
                await overrideLogPass(
                    $,
                    master,
                    `let through: ${CLIPBOARD_TOOL}`,
                ).catch(() => undefined);
            const result = await next(e);
            if (result.deny !== undefined || result.isError)
                await unspend($, spends);
            return master
                ? withContext(result, [
                      `x-mod-guard: operator-override is on, so this ran past the floor (rule ${stop.rule}): ${stop.why}`,
                  ])
                : result;
        },
    );

    // a Monitor's command is a shell command too
    on('tool.call', { tool: /^(Bash|Monitor)$/ }, async ($, e, next) => {
        // the input is the model's: a command that is not a string is the tool's to refuse
        if (e.tool !== 'Bash' && e.tool !== 'Monitor') return next(e);
        const typed = e.command;
        if (typeof typed !== 'string') return next(e);
        // the switch, read first and bounded, so a rule that breaks, or its own read hanging, never locks him out
        let master: Master | undefined;
        // the run beneath: started, and its result, so a throw after it hands that back and never runs it twice
        let isRun = false;
        let ran: ToolCallResult | undefined;
        // the floor rules the verdict found: a throw past the verdict (a tick lookup, a spend) refuses with the first
        let found: Refusal[] = [];
        const spends: string[] = [];
        try {
            master = await Promise.race([
                masterOverride($).catch(() => undefined),
                $.clock.sleep(JUDGE_MS).then(() => undefined),
            ]);
            const judged = judge($, typed);
            const verdict = master
                ? await Promise.race([
                      judged,
                      $.clock.sleep(JUDGE_MS).then(() => undefined),
                  ])
                : await judged;
            if (!verdict)
                return unchecked(
                    $,
                    typed,
                    'ran out of time',
                    master,
                    undefined,
                    () => next(e),
                );
            const { command, ctx, cwd, notes, root, stops } = verdict;
            found = stops;
            // a worktree session whose shell `cd`ed out (`cd ~/frame && …`) reads its own tree's door beside the refusal
            const drift =
                root.includes('/.claude/worktrees/') &&
                cwd !== root &&
                !cwd.startsWith(`${root}/`)
                    ? `this worktree session's shell left its tree for ${cwd}: cd ${root}, or EnterWorktree(path: "${root}")`
                    : undefined;
            // a verdict reached stands: its record failing never turns it into a run
            const refuse = async (r: Refusal, text = message(r)) => {
                await unspend($, spends).catch(() => undefined);
                await record($, {
                    command,
                    door: r.door,
                    kind: 'refused',
                    rule: r.rule,
                    target: r.targets[0] ?? '',
                    why: r.why,
                });
                return { deny: drift ? `${text} — ${drift}` : text };
            };
            const warns: string[] = [];
            let run = command;
            if (stops.length) {
                const rm = stops.find(isRm);
                if (rm) return refuse(rm);
                // a close the guard cannot read fails closed under the switch too; his tick on it still opens it once
                const unreadable = stops.find((r) => r.isUnreadable);
                const opener = unreadable ? undefined : master;
                const whole = opener
                    ? undefined
                    : await tickFor(
                          $,
                          guardedOf(command),
                          // his tick quotes what the agent typed, which the rewrite may have quoted since
                          (t) =>
                              quotesCommand(command)(t) ||
                              quotesCommand(typed)(t),
                          spends,
                      );
                // his tick on one command of a longer line passes that one when the rest of the line meets no floor rule; a
                // pipe it feeds runs with pipefail, so a failed run reads as failed and keeps his tick (FRM-574 decided 2 and 7)
                const spanOf = (t: Tick) =>
                    t.targets.find((q) => tickedRest(command, q.trim()));
                // a brake release on the line is judged whole, never past a tick on another part of it
                const inLine =
                    opener || whole || stops.some(isBrake)
                        ? undefined
                        : await tickFor(
                              $,
                              (t) => guardedOf(spanOf(t) ?? ''),
                              (t) => {
                                  const q = spanOf(t);
                                  const swap =
                                      q && tickedRest(command, q.trim());
                                  return (
                                      !!swap &&
                                      !refusals(swap.rest, cwd, ctx).length &&
                                      !rawMerges(swap.rest, cwd).length
                                  );
                              },
                              spends,
                          );
                const tick = whole ?? inLine;
                if (
                    inLine &&
                    tickedRest(command, spanOf(inLine)?.trim() ?? '')?.isPiped
                ) {
                    run = `set -o pipefail; ${command}`;
                    notes.push(
                        "set -o pipefail first, so the ticked command's own exit is the one read and a failed run keeps dima's tick",
                    );
                }
                if (master && stops.some(isBrake))
                    return refuse(
                        stops.find(isBrake) ?? RELEASE_BRAKE,
                        `nothing in this command ran — x-mod-guard stopped this one command. instead: ${RELEASE_BRAKE.door}. why: ${RELEASE_BRAKE.why}, and operator-override never takes it off`,
                    );
                if (!opener && !tick) {
                    const [first] = unreadable ? [unreadable] : stops;
                    if (first) return refuse(first);
                }
                // his tick or the switch opens a raw merge, never past a brake that reads on
                if (stops.some((r) => r.rule === 'raw-merge' && !isBrake(r))) {
                    const brake = await brakeOf($);
                    if (brake)
                        return refuse(
                            RELEASE_BRAKE,
                            `nothing in this command ran — x-mod-guard stopped this one command. instead: ${RELEASE_BRAKE.door}. why: ${brake}`,
                        );
                }
                const rules = [...new Set(stops.map((r) => r.rule))].join(', ');
                const targets = stops.flatMap((r) => r.targets).join(', ');
                await record($, {
                    command,
                    door: opener
                        ? `operator-override ${opener.scope}, by ${opener.by} at ${opener.at}`
                        : `dima's tick on ${tick?.id}`,
                    kind: opener ? 'warned' : 'escaped',
                    rule: rules,
                    target: targets,
                    why: opener
                        ? stops.map((r) => r.why).join('; ')
                        : (tick?.text ?? ''),
                });
                if (opener) {
                    await overrideLogPass(
                        $,
                        opener,
                        `let through: ${command}`,
                    ).catch(() => undefined);
                    warns.push(
                        `x-mod-guard: operator-override is on, so this ran past the floor (rule ${rules}): ${stops.map((r) => r.why).join('; ')}`,
                    );
                } else
                    $.ui.log(
                        `x-mod-guard: ran on dima's tick ${tick?.id}: ${targets}`,
                    );
            }
            // read before the run: a killed terminal's program can no longer be told
            const closed = await threadsClosedBy($, typed, cwd).catch(() => []);
            isRun = true;
            const result = await next(
                run !== typed ? { ...e, command: run } : e,
            );
            ran = result;
            if (result.deny !== undefined || result.isError) {
                await unspend($, spends);
            }
            if (result.deny !== undefined)
                return {
                    deny: ISOLATED.test(result.deny)
                        ? `${result.deny} — ${ISOLATED_DOOR}`
                        : result.deny,
                };
            if (!result.isError)
                await keepTabsMade($, typed, cwd, result.text).catch(
                    () => undefined,
                );
            const unmarked = result.isError
                ? undefined
                : await archiveClosed($, closed).catch(() => undefined);
            const isQuiet = await isSilent($);
            return withContext(result, [
                ...(notes.length && !isQuiet
                    ? [
                          `x-mod-guard rewrote this call before it ran: ${notes.join('; ')}. it ran: ${run}`,
                      ]
                    : []),
                ...warns,
                ...(unmarked ? [unmarked] : []),
                ...(drift && result.isError ? [drift] : []),
                ...(await bashHints(
                    $,
                    command,
                    cwd,
                    e.tool === 'Bash' && e.run_in_background !== true,
                )),
            ]);
        } catch (err) {
            // the run beneath threw: its error is the call's, never a second run
            if (isRun && !ran) throw err;
            // a verdict already reached stands: a floor line whose tick lookup or spend broke is refused, never run unchecked
            if (!isRun) await unspend($, spends).catch(() => undefined);
            const [first] = found;
            if (!isRun && first) return { deny: message(first) };
            return unchecked($, typed, `failed: ${err}`, master, ran, () =>
                next(e),
            );
        }
    });

    // a command a skill runs as it loads meets the floor as a Bash call does: PreToolUse never fires for it (FRM-729). it
    // cannot be rewritten, only blocked; his tick on the whole command or the switch opens it, a delete and the brake never
    on('classic.PreSkillShellCommand', async ($, e, next) => {
        const typed = e.tool_input.command;
        if (e.tool_name !== 'Bash' || typeof typed !== 'string') return next(e);
        const master = await masterOverride($).catch(() => undefined);
        const verdict = await judge($, typed).catch(() => undefined);
        const stops =
            verdict?.stops ?? [unjudgedStop(typed)].filter((r) => !!r);
        const hard = stops.find((r) => isRm(r) || isBrake(r));
        const unreadable = stops.find((r) => r.isUnreadable);
        const opener = unreadable ? undefined : master;
        const spends: string[] = [];
        const tick =
            hard || opener || !stops.length
                ? undefined
                : await tickFor(
                      $,
                      guardedOf(typed),
                      quotesCommand(typed),
                      spends,
                  ).catch(() => undefined);
        const stop =
            hard ?? (opener || tick ? undefined : (unreadable ?? stops[0]));
        if (!stop) {
            if (opener && stops.length)
                await overrideLogPass($, opener, `let through: ${typed}`).catch(
                    () => undefined,
                );
            let result: Awaited<ReturnType<typeof next>> | undefined;
            try {
                result = await next(e);
                return result;
            } finally {
                // a hook below that blocked it, or broke, ran nothing: his tick stands
                if (!result || result.block !== undefined)
                    await unspend($, spends).catch(() => undefined);
            }
        }
        await record($, {
            command: typed,
            door: stop.door,
            kind: 'refused',
            rule: stop.rule,
            target: stop.targets[0] ?? '',
            why: stop.why,
        }).catch(() => undefined);
        return {
            block: `${message(stop)} — a command the skill ${e.command_name} runs as it loads`,
        };
    });

    on('session.end', (_$, e, next) => {
        resetSpent();
        return next(e);
    });

    on('prompt.submit', async ($, e, next) => {
        await newTurn($);
        const ask = overrideAsked(e.text);
        let note: string | undefined;
        if (ask && TYPED_BY_DIMA.has(e.origin.kind)) {
            const sid = await $.session.id().catch(() => undefined);
            const entry = sid
                ? await registryEntry($, sid).catch(() => undefined)
                : undefined;
            // a bg session's spawn prompt arrives as `composer`, so there only the bridge is his; no registry row reads
            // as not his, said out loud, since a word that moved nothing must not pass for one that did
            const isHis =
                entry &&
                (entry.isBg ? TYPED_BY_DIMA_IN_BG : TYPED_BY_DIMA).has(
                    e.origin.kind,
                );
            note = !entry
                ? "operator-override: this session's registry row did not read, so the switch did not move; type it in a session that reads"
                : isHis
                  ? await overrideFlip($, ask, {
                        origin: e.origin.kind,
                        pid: entry.pid,
                        sid: sid ?? '',
                    }).catch(
                        (err: unknown) =>
                            `operator-override: the switch did not move: ${String(err)}`,
                    )
                  : undefined;
        }
        const sent = await next(e);
        return note === undefined || sent.drop !== undefined
            ? sent
            : { ...sent, context: [...(sent.context ?? []), note] };
    });

    registerHints(on);
};
