import type { EngineInterface, On } from 'claude-code';

import type { Context } from './rules/command.ts';
import {
    PR_HINT,
    bareHelps,
    helpScripts,
    hints,
    stashDirs,
    verbHelps,
} from './rules/hint.ts';

// the hints and clio's coaching: lines a call that already ran carries, never a verdict. They run after the command,
// so no lookup of theirs sits on the path that decides a refusal (FRM-703 H11)

const isUnder = (path: string, dir: string) =>
    path === dir || path.startsWith(`${dir}/`);

// stash's 🎛️ «guard verdicts» knob, as stash mirrors it into its $.state: silent drops the rewrite, hint and delegate notes,
// never a refusal or a would-refuse (FRM-391 slice 06, dima's o11); one key, never stash's whole store file (FRM-703 H10)
const GUARD_SILENT = { key: 'guard-silent', plugin: 'x-mod-stash' } as const;
export async function isSilent($: EngineInterface) {
    return (
        (await $.state.get(GUARD_SILENT).catch(() => undefined))?.value === true
    );
}

const HELPED = { key: 'helped', plugin: 'x-mod-guard' } as const;
async function rememberHelps($: EngineInterface, clis: string[]) {
    if (!clis.length) return;
    const { value = [] } = await $.state
        .get(HELPED)
        .catch(() => ({ value: [] }));
    const fresh = clis.filter((c) => !value.includes(c));
    if (fresh.length)
        await $.state.set(HELPED, [...value, ...fresh]).catch(() => undefined);
}

// the pr-read hint once a session: it fired 187 times in one (FRM-519 item 11); a /clear's new id hears it again. kept in
// the session's own $.state, so nothing piles up in the shared store (A4-14)
const PR_HINTED = { key: 'prHinted', plugin: 'x-mod-guard' } as const;
async function oncePrHint($: EngineInterface, found: string[]) {
    if (!found.includes(PR_HINT)) return found;
    const sid = await $.session.id().catch(() => undefined);
    if (!sid) return found;
    const { value } = await $.state
        .get(PR_HINTED)
        .catch(() => ({ value: undefined }));
    if (value === sid) return found.filter((h) => h !== PR_HINT);
    await $.state.set(PR_HINTED, sid).catch(() => undefined);
    return found;
}

// the frame scripts a `--help` run names whose source parses no help flag, and the clis whose bare `--help` ran
async function hintFacts(
    $: EngineInterface,
    command: string,
    cwd: string,
    ctx: Context,
): Promise<Context> {
    const helpless = new Set<string>();
    for (const path of helpScripts(command, cwd, ctx)) {
        const source = await $.fs.read(path).catch(() => undefined);
        if (source !== undefined && !/--help|['"]-h['"]/.test(source))
            helpless.add(path);
    }
    const { value: helped = [] } = await $.state
        .get(HELPED)
        .catch(() => ({ value: [] }));
    return {
        ...ctx,
        helped: new Set(helped),
        helpless,
        sharedCheckouts: await sharedCheckouts($, command, cwd, ctx),
    };
}

// a stash's checkout is shared when another live session's registry record (`~/.claude/sessions/<pid>.json`, its `cwd`)
// sits in the same checkout, by `git rev-parse --show-toplevel`: a worktree inside it is a checkout of its own
async function sharedCheckouts(
    $: EngineInterface,
    command: string,
    cwd: string,
    ctx: Context,
) {
    const shared = new Set<string>();
    const dirs = stashDirs(command, cwd, ctx);
    if (!dirs.length || !ctx.home) return shared;
    const others = await otherCwds($, `${ctx.home}/.claude/sessions`);
    const tops = new Map<string, string | undefined>();
    for (const dir of dirs) {
        const top = await topOf($, tops, dir);
        if (!top) continue;
        // only a cwd inside the checkout is asked of git, which tells a worktree nested in it apart
        for (const other of others)
            if (
                (other === top || other.startsWith(`${top}/`)) &&
                (await topOf($, tops, other)) === top
            ) {
                shared.add(dir);
                break;
            }
    }
    return shared;
}
// the cwds of the other sessions whose process still runs
async function otherCwds($: EngineInterface, dir: string) {
    const me = await $.session.id().catch(() => '');
    const byPid = new Map<number, string>();
    for (const f of (await $.fs.list(dir).catch(() => [])).slice(0, 64)) {
        if (!f.name.endsWith('.json')) continue;
        const row = await $.fs
            .read(`${dir}/${f.name}`)
            .then((t) => JSON.parse(t) as Record<string, unknown>)
            .catch(() => undefined);
        if (
            typeof row?.cwd === 'string' &&
            typeof row.pid === 'number' &&
            row.sessionId !== me
        )
            byPid.set(row.pid, row.cwd);
    }
    if (!byPid.size) return [];
    const ps = await $.process
        .run(['ps', '-o', 'pid=', '-p', [...byPid.keys()].join(',')])
        .catch(() => null);
    const live = new Set(
        (ps?.stdout ?? '').split('\n').map((l) => Number(l.trim())),
    );
    return [...byPid].filter(([pid]) => live.has(pid)).map(([, c]) => c);
}
// a dir's checkout root, read once a call; a dir git cannot read has none
async function topOf(
    $: EngineInterface,
    tops: Map<string, string | undefined>,
    dir: string,
) {
    if (!tops.has(dir)) {
        const run = await $.process
            .run(['git', '-C', dir, 'rev-parse', '--show-toplevel'])
            .catch(() => null);
        tops.set(
            dir,
            run?.exitCode === 0 ? run.stdout.trim() || undefined : undefined,
        );
    }
    return tops.get(dir);
}

// a clio session's own code edits: the 8th gets one note that a bigger job belongs to a helper
const CODE_FILE = /\.(ts|tsx|go|sh|py|swift)$/;
const EDITS = { key: 'edits', plugin: 'x-mod-guard' } as const;
const EDIT_LIMIT = 8;
const DELEGATE_NOTE =
    "x-mod-guard: 8 code edits in this clio session — a bigger job goes to a helper (~137k base) instead of this thread's context";
const IMAGES = { key: 'images', plugin: 'x-mod-guard' } as const;
const IMAGE_FILE = /\.(png|jpe?g|gif|webp|heic|bmp|tiff?)$/i;
const IMAGE_LIMIT = 3;
// screenshots read for their data go to helper-lite (PK-148); clio reads them herself and pays for each
const IMAGE_NOTE = `x-mod-guard: ${IMAGE_LIMIT} image Reads this turn — screenshots read for their data go to \`helper-lite\` cards, ≤20 a batch, transcribed to text (\`rules/fleet-tooling.md\`)`;

// the session's root, never its cwd: a clio cd'd into ~/frame is still clio, codie cd'd into clio is not
async function isClioSession($: EngineInterface) {
    const home = await $.env.get('HOME');
    const root = await $.session.root().catch(() => '');
    return isUnder(root, `${home}/frame/_clio`);
}

// the hint lines a Bash or Monitor call that ran carries; a quiet session gets none and spends no verb hint. `cwd` is
// the one read before the run: the session's cwd follows the line's own `cd`, which the hints replay
export async function bashHints(
    $: EngineInterface,
    command: string,
    cwd: string,
    isForeground: boolean,
): Promise<string[]> {
    try {
        const base: Context = {
            home: await $.env.get('HOME'),
            jobDir: await $.env.get('CLAUDE_JOB_DIR'),
        };
        const isQuiet = await isSilent($);
        const ctx = await hintFacts($, command, cwd, base);
        await rememberHelps($, [
            ...bareHelps(command, cwd),
            ...(isQuiet ? [] : verbHelps(command, cwd, ctx)),
        ]);
        if (isQuiet) return [];
        return await oncePrHint(
            $,
            hints(command, cwd, { ...ctx, isForeground }),
        );
    } catch {
        return [];
    }
}

// a new prompt starts the image count over
export async function newTurn($: EngineInterface) {
    await $.state.set(IMAGES, 0).catch(() => undefined);
}

export const registerHints = (on: On) => {
    on(
        'tool.call',
        { tool: /^(Edit|Write|MultiEdit)$/ },
        async ($, e, next) => {
            const result = await next(e);
            const path = 'file_path' in e ? e.file_path : undefined;
            if (
                result.deny !== undefined ||
                typeof path !== 'string' ||
                !CODE_FILE.test(path)
            )
                return result;
            try {
                if (!(await isClioSession($))) return result;
                const n = ((await $.state.get(EDITS)).value ?? 0) + 1;
                await $.state.set(EDITS, n);
                if (n !== EDIT_LIMIT || (await isSilent($))) return result;
                return {
                    ...result,
                    context: [...(result.context ?? []), DELEGATE_NOTE],
                };
            } catch {
                return result;
            }
        },
    );

    on('tool.call', { tool: 'Read' }, async ($, e, next) => {
        const result = await next(e);
        const path = 'file_path' in e ? e.file_path : undefined;
        if (
            result.deny !== undefined ||
            e.agentId !== undefined ||
            typeof path !== 'string' ||
            !IMAGE_FILE.test(path)
        )
            return result;
        try {
            if (!(await isClioSession($))) return result;
            const n = ((await $.state.get(IMAGES)).value ?? 0) + 1;
            await $.state.set(IMAGES, n);
            if (n !== IMAGE_LIMIT || (await isSilent($))) return result;
            return {
                ...result,
                context: [...(result.context ?? []), IMAGE_NOTE],
            };
        } catch {
            return result;
        }
    });
};
