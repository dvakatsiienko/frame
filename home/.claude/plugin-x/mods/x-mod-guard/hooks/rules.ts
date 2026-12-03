import { clipboard } from './rules/clipboard.ts';
import {
    type Command,
    type Context,
    type Refusal,
    TICK_DOOR,
    actsIn,
    commands,
    gitDir,
    gitParts,
    hasFlag,
    isFlag,
    isJobTmp,
    operands,
    resolve,
} from './rules/command.ts';
import {
    checkoutPaths,
    finderVars,
    floor,
    hooksBypass,
    loopKill,
} from './rules/floor.ts';
import { hazard } from './rules/hazard.ts';
import { herdrClose } from './rules/herdr-close.ts';
import { identity, isPlainScript } from './rules/identity.ts';
import {
    aliasRun,
    commandsDeep,
    nestedScripts,
    persistedAlias,
} from './rules/nested.ts';
import { parse } from './shell.ts';

const once = <T>(f: () => T) => {
    let kept: { value: T } | undefined;
    return () => {
        kept ??= { value: f() };
        return kept.value;
    };
};

// the os temp roots: a throwaway repo from `mktemp -d` lands under /var/folders, a hand-made fixture under /tmp
const TEMP_ROOTS = [
    '/tmp/',
    '/private/tmp/',
    '/var/folders/',
    '/private/var/folders/',
];
// a scratch clone under the job's own tmp or an os temp root: everything its local git does stays there; a push or a
// skipped hook does not
const LOCAL_GIT = new Set(['git-discard', 'git-rewrite']);
function isScratchGit(c: Command, r: Refusal, ctx: Context) {
    if (c.name !== 'git' || !LOCAL_GIT.has(r.rule)) return false;
    const { sub, subArgs } = gitParts(c.args);
    if (sub === 'push' || actsIn(c, ctx) === undefined) return false;
    const dir = gitDir(c, ctx);
    const { at } = gitParts(c.args);
    if (/[`$~]/.test(dir) || /(?:^|\/)\.\.(?:\/|$)/.test(at ?? ''))
        return false;
    // a job tmp that is frame underneath (a symlink, a worktree) is no scratch
    if (ctx.unsafeTmp?.has(actsIn(c, ctx) ?? dir)) return false;
    const paths = [dir, ...operands(subArgs).map((o) => resolve(o, dir, ctx))];
    return paths.every(
        (p) =>
            isJobTmp(p, ctx) || TEMP_ROOTS.some((root) => p.startsWith(root)),
    );
}
// clio removes a scratch tree (a clean one: --force still asks) and deletes a scratch/* branch without dima's word;
// a merged branch's `git branch -d` already runs for everyone, since git itself refuses an unmerged one
const SCRATCH_TREE = /\/\.claude\/(worktrees\/[^/]+|jobs\/[^/]+\/tmp\/.+)$/;
// the scratch trees a clio `git worktree remove` names, for the caller to look up; a tree elsewhere asks anyway
export function removedTrees(command: string, cwd: string, ctx: Context = {}) {
    if (!ctx.isClio) return [];
    return commandsDeep(command, cwd).flatMap((c) => {
        if (c.name !== 'git') return [];
        const { sub, subArgs } = gitParts(c.args);
        const ops = operands(subArgs);
        if (sub !== 'worktree' || ops[0] !== 'remove') return [];
        const dir = gitDir(c, ctx);
        return ops
            .slice(1)
            .map((t) => resolve(t, dir, ctx))
            .filter((t) => SCRATCH_TREE.test(t));
    });
}
// a plain local branch name: letters, digits, `.`, `_`, `/`, `-`, led by a letter or digit; main and master are never one
const PLAIN_BRANCH = /^[A-Za-z0-9][A-Za-z0-9._/-]*$/;
// compared in lower case: on a case-insensitive disk `MAIN` is the trunk
const TRUNKS = new Set(['main', 'master']);
// the only flags a delete with no tick may carry: `-d`, `-D`, `-f` and their long spellings
const DELETE_FLAGS = /^(?:-[dDf]+|--delete|--force)$/;
// a `-C` dir is spelled out in full, so the lookup and the delete run in the same repo
const ABSOLUTE_DIR = /^\/[A-Za-z0-9._/-]+$/;
// the key a looked-up branch sits under in `ctx.mergedBranches`
export const branchKey = (dir: string, branch: string) => `${dir}\0${branch}`;
// the one line a branch delete may run on with no tick: nothing but `git [-C /abs/dir] branch <delete flags> <plain names>`, in
// the session's own dir or a spelled-out one (the walker splits a substitution into a second segment, so one segment is one
// plain command; `env` or an assignment ahead of `git` leaves a word other than `branch` where `branch` must stand). A chain, a
// pipe, a subshell, a `cd`, an assignment, an `env`, a `GIT_DIR` or a `--git-dir`, a substitution, a name a shell expands and a trunk name are not it, so a lookup made for this line is the delete
// that runs: nothing earlier on the line can move the dir or write the ref. The lookup and the allow both read this
export function branchDeletePlan(command: string, cwd: string) {
    const [seg, ...more] = parse(command).segments;
    if (!seg || more.length || seg.sep !== ';') return;
    const text = seg.words.map((w) => w.text);
    if (text[0] !== 'git') return;
    let at = 1;
    let dir = cwd;
    if (text[at] === '-C') {
        dir = text[at + 1] ?? '';
        if (!ABSOLUTE_DIR.test(dir)) return;
        at += 2;
    }
    if (text[at] !== 'branch') return;
    const rest = text.slice(at + 1);
    const flags = rest.filter(isFlag);
    const branches = rest.filter((w) => !isFlag(w));
    if (
        !flags.length ||
        !flags.every((f) => DELETE_FLAGS.test(f)) ||
        !branches.length ||
        !branches.every(
            (b) => PLAIN_BRANCH.test(b) && !TRUNKS.has(b.toLowerCase()),
        )
    )
        return;
    return { branches, dir };
}
// a branch delete whose every branch the caller found on main by content (`git cherry` printing no `+`), on a line that is
// nothing else
function isMergedDelete(
    command: string,
    cwd: string,
    c: Command,
    r: Refusal,
    ctx: Context,
) {
    if (c.name !== 'git' || r.rule !== 'git-rewrite') return false;
    const plan = branchDeletePlan(command, cwd);
    return (
        !!plan &&
        plan.branches.every((b) =>
            ctx.mergedBranches?.has(branchKey(plan.dir, b)),
        )
    );
}
function isCleanup(c: Command, r: Refusal, ctx: Context) {
    if (!ctx.isClio || c.name !== 'git' || r.rule !== 'git-rewrite')
        return false;
    const { sub, subArgs } = gitParts(c.args);
    const ops = operands(subArgs);
    if (sub === 'branch')
        return ops.length > 0 && ops.every((o) => o.startsWith('scratch/'));
    if (sub !== 'worktree' || ops[0] !== 'remove') return false;
    if (hasFlag(subArgs, ['--force'], 'f')) return false;
    const dir = gitDir(c, ctx);
    const trees = ops.slice(1).map((t) => resolve(t, dir, ctx));
    // a tree never looked up, or holding a `.scratch/` plan or commits only its HEAD reaches, asks
    return (
        trees.length > 0 &&
        trees.every((t) => SCRATCH_TREE.test(t) && ctx.cleanTrees?.has(t))
    );
}
// the key a looked-up checkout sits under in `ctx.cleanCheckouts`: its git dir and its paths
export const checkoutKey = (dir: string, paths: string[]) =>
    [dir, ...paths].join('\0');
// the `git checkout <ref> <paths>` a line is, for the caller to ask git whether those paths hold uncommitted work; only
// a line that is that one command, so nothing on it writes those paths between the lookup and the checkout
// a work tree moved by a flag or the env, or a path the shell expands, is never looked up: the lookup would read
// another file than the one the checkout writes
const MOVED_TREE = /^(?:--work-tree|--git-dir|GIT_WORK_TREE=|GIT_DIR=)/;
const SHELL_BUILT = /^~|[$`*?[]/;
export function pathCheckout(command: string, cwd: string, ctx: Context = {}) {
    const [c, ...more] = commandsDeep(command, cwd);
    const paths = c && !more.length ? checkoutPaths(c) : undefined;
    if (
        !c ||
        !paths ||
        [...c.args.map((w) => w.text), ...c.assigns, ...c.envArgs].some((w) =>
            MOVED_TREE.test(w),
        ) ||
        paths.some((p) => SHELL_BUILT.test(p))
    )
        return undefined;
    return { dir: gitDir(c, ctx), paths };
}
// a checkout over paths git found clean loses nothing; a lookup that failed, or never ran, keeps the refusal
function isCleanCheckout(c: Command, ctx: Context) {
    const paths = checkoutPaths(c);
    return (
        !!paths && !!ctx.cleanCheckouts?.has(checkoutKey(gitDir(c, ctx), paths))
    );
}
// the job-tmp dirs a throwaway lift would rest on, for the caller to look up on disk: a symlink or a worktree already
// there reaches out of the tmp; a nested shell's script and an eval count too
export function tmpDirs(
    command: string,
    cwd: string,
    ctx: Context = {},
): string[] {
    return commandsDeep(command, cwd).flatMap((c) => {
        const dir = actsIn(c, ctx);
        return dir !== undefined && isJobTmp(dir, ctx) ? [dir] : [];
    });
}
// the floor: what deletes, discards, rewrites, skips a gate, kills by pattern, ends a seat or reaches production for
// good; the commit identity beside it. isPlain: the whole command, a nested shell's script included, is on the identity
// lift's lists, read once and only when asked; a nested call carries its parent's
export function refusals(
    command: string,
    cwd: string,
    ctx: Context = {},
    isPlain = once(() => isPlainScript(command, cwd, ctx)),
): Refusal[] {
    const list = commands(parse(command), cwd);
    const out: Refusal[] = [];
    // the git aliases the line has persisted so far, by name
    const aliases = new Map<string, string>();
    // the loop variables a process read fills on this line, each with its pattern
    const pids = finderVars(list);
    for (const c of list) {
        const { sub, subArgs } = gitParts(c.args);
        const alias =
            c.name === 'git' ? aliases.get(sub.toLowerCase()) : undefined;
        if (alias !== undefined)
            out.push(
                ...refusals(aliasRun(alias, subArgs), c.dir, ctx, isPlain),
            );
        const persisted = persistedAlias(c);
        if (persisted) aliases.set(...persisted);
        const judge = (cmd: Command) =>
            floor(cmd) ??
            loopKill(cmd, pids) ??
            herdrClose(cmd, ctx) ??
            hazard(cmd, ctx) ??
            clipboard(cmd, ctx);
        const found = judge(c);
        if (
            found &&
            !isScratchGit(c, found, ctx) &&
            !isCleanup(c, found, ctx) &&
            !(found.rule === 'git-discard' && isCleanCheckout(c, ctx)) &&
            !isMergedDelete(command, cwd, c, found, ctx)
        )
            out.push(found);
        const hooks = hooksBypass(c);
        if (hooks) out.push(hooks);
        const who = identity(c, ctx, isPlain);
        if (who) out.push(who);
        // a nested script is commands too: a shell's, an eval's, env -S's, find -exec's, a function body (command.ts)
        for (const script of nestedScripts(c))
            out.push(...refusals(script, c.dir, ctx, isPlain));
    }
    // one line per rule and target: a rule seen on every command of a pipeline is one finding
    return out.filter(
        (r, i) =>
            out.findIndex(
                (o) =>
                    o.rule === r.rule && o.targets.join() === r.targets.join(),
            ) === i,
    );
}
// plain rm never opens, so its refusal names only its door
export function message(r: Refusal) {
    const said = `nothing in this command ran — x-mod-guard stopped this one command. instead: ${r.door}. why: ${r.why}`;
    return r.rule === 'rm'
        ? `${said}.`
        : `${said}. only on dima's word: ${TICK_DOOR}`;
}
// twin tick-spans — a copy lives in x-mod-stash; the twins lint keeps them equal
// a bare word («`main` stays») is a name; a path, `pbcopy` and an `mcp__` tool are one-word commands
const isCommand = (q: string) => /[\s/]|^(?:pbcopy$|mcp__)/.test(q.trim());
// a span never crosses a line, so a stray backtick in a title opens none into the body
const quoted = (s: string) =>
    [...s.matchAll(/`([^`\n]+)`/g)].map((m) => m[1] as string);
// twin end
// his presses in a ticks file as ticks: the newest press per ask decides, a ↩️ replay after a 🛎 taking it back; a press
// carries the ask text and pick he pressed on, so a tick covers what those quote and nothing else: the pick's commands alone, of any
// length (FRM-661), so one its body turns down is no word of his (FRM-695, his o9 tick); a pick with no
// command leaves what both quote
export function pressTicks(text: string) {
    const newest = new Map<
        string,
        { at: number; pick?: string; text?: string; verdict: string }
    >();
    for (const line of text.split('\n')) {
        let press: unknown;
        try {
            press = JSON.parse(line);
        } catch {
            continue;
        }
        if (typeof press !== 'object' || !press) continue;
        const {
            at,
            id,
            pick,
            text: asked,
            verdict,
        } = press as Record<string, unknown>;
        if (typeof id !== 'string' || typeof at !== 'number') continue;
        // an untick takes a tick back like a ↩️ (FRM-574, PK-363:W934)
        if (verdict !== 'tick' && verdict !== 'replay' && verdict !== 'untick')
            continue;
        if ((newest.get(id)?.at ?? -1) > at) continue;
        newest.set(id, {
            at,
            ...(typeof pick === 'string' ? { pick } : {}),
            text: typeof asked === 'string' ? asked : undefined,
            verdict,
        });
    }
    return [...newest].flatMap(([id, p]) =>
        p.verdict === 'tick' && p.text !== undefined
            ? [
                  {
                      at: p.at,
                      id: `herdr:${id}`,
                      ...(p.pick !== undefined ? { pick: p.pick } : {}),
                      targets: quoted(p.pick ?? '').some(isCommand)
                          ? quoted(p.pick ?? '')
                          : [p.text, p.pick ?? ''].flatMap(quoted),
                      text: p.text,
                  },
              ]
            : [],
    );
}
