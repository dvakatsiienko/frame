import type { EngineInterface } from 'claude-code';

import { herdrSafeOf } from './herdr-close.ts';
import type { Context } from './rules/command.ts';
import {
    branchDeletePlan,
    branchKey,
    checkoutKey,
    pathCheckout,
    removedTrees,
    tmpDirs,
} from './rules.ts';

// the disk facts a floor allow rests on, read before the verdict: a lookup that fails reads as unsafe, so the command asks

// a lookup that fails counts as unclean, so the remove asks
async function isCleanTree($: EngineInterface, tree: string) {
    if (await $.fs.exists(`${tree}/.scratch`)) return false;
    const orphans = await $.process
        .run(
            [
                'git',
                'rev-list',
                '-n',
                '1',
                'HEAD',
                '--not',
                '--branches',
                '--remotes',
            ],
            { cwd: tree },
        )
        .catch(() => null);
    return !!orphans && orphans.exitCode === 0 && orphans.stdout.trim() === '';
}

// paths with no uncommitted change, untracked and ignored files counted (a checkout writes over a local `.env` git
// ignores): `git status` exits 0, whole, and prints nothing. A lookup that
// fails or is cut short counts as dirty, so the checkout asks
async function isCleanPaths($: EngineInterface, dir: string, paths: string[]) {
    const status = await $.process
        .run([
            'git',
            '-C',
            dir,
            'status',
            '--porcelain',
            '--ignored',
            '--',
            ...paths,
        ])
        .catch(() => null);
    return (
        !!status &&
        status.exitCode === 0 &&
        !status.isStdoutTruncated &&
        status.stdout.trim() === ''
    );
}

// a local branch whose exact ref exists and whose every commit is on main by content: `git cherry` over the full ref names (a
// tag or `heads/x` can shadow a short one) exits 0, is not cut short and prints no `+` line. A lookup that fails, times out, or
// prints more than the read holds counts as not merged, so the delete asks
async function isMergedBranch($: EngineInterface, dir: string, branch: string) {
    const ref = `refs/heads/${branch}`;
    // for-each-ref matches names exactly, where a case-insensitive disk would resolve `MAIN` to `main`
    const named = await $.process
        .run(['git', '-C', dir, 'for-each-ref', '--format=%(refname)', ref])
        .catch(() => null);
    if (!named?.stdout.split('\n').includes(ref)) return false;
    const cherry = await $.process
        .run(['git', '-C', dir, 'cherry', 'refs/heads/main', ref])
        .catch(() => null);
    return (
        !!cherry &&
        cherry.exitCode === 0 &&
        !cherry.isStdoutTruncated &&
        !cherry.stdout.split('\n').some((line) => line.startsWith('+'))
    );
}

// a job-tmp dir whose real path, or whose repo's git dir, lies outside the real job tmp: a symlink at frame, a worktree
// of frame. A dir not yet made is judged by its nearest ancestor; a lookup that fails counts as outside
async function isTmpEscape($: EngineInterface, dir: string, jobDir: string) {
    const real = async (p: string) =>
        (await $.fs.stat(p, { resolve: true })).realPath ?? p;
    const isInside = (p: string, root: string) =>
        p === root || p.startsWith(`${root}/`);
    try {
        const root = await real(`${jobDir}/tmp`);
        let at = dir;
        while (at !== '/' && !(await $.fs.exists(at)))
            at = at.slice(0, at.lastIndexOf('/')) || '/';
        if (!isInside(await real(at), root)) return true;
        const git = await $.process.run(
            [
                'git',
                '-C',
                at,
                'rev-parse',
                '--path-format=absolute',
                '--git-common-dir',
            ],
            { cwd: at },
        );
        // no repo up from here yet: a `git init` in the tmp makes its own
        return (
            git.exitCode === 0 && !isInside(await real(git.stdout.trim()), root)
        );
    } catch {
        return true;
    }
}

// the disk facts the floor needs, looked up in one round
export async function lookUp(
    $: EngineInterface,
    command: string,
    cwd: string,
    ctx: Context,
): Promise<Context> {
    const cleanTrees = new Set<string>();
    for (const tree of removedTrees(command, cwd, ctx))
        if (await isCleanTree($, tree)) cleanTrees.add(tree);
    const mergedBranches = new Set<string>();
    const plan = branchDeletePlan(command, cwd);
    if (plan)
        for (const branch of plan.branches)
            if (await isMergedBranch($, plan.dir, branch))
                mergedBranches.add(branchKey(plan.dir, branch));
    const cleanCheckouts = new Set<string>();
    const checkout = pathCheckout(command, cwd, ctx);
    if (checkout && (await isCleanPaths($, checkout.dir, checkout.paths)))
        cleanCheckouts.add(checkoutKey(checkout.dir, checkout.paths));
    const unsafeTmp = new Set<string>();
    if (ctx.jobDir)
        for (const dir of new Set(tmpDirs(command, cwd, ctx)))
            if (await isTmpEscape($, dir, ctx.jobDir)) unsafeTmp.add(dir);
    return {
        cleanCheckouts,
        cleanTrees,
        herdrSafe: await herdrSafeOf($, command, cwd).catch(
            () => new Set<string>(),
        ),
        mergedBranches,
        unsafeTmp,
    };
}
