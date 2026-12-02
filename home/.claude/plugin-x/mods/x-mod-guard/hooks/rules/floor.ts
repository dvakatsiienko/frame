import {
    ASK,
    type Command,
    NEVER,
    type Refusal,
    STASH,
    TRASH,
    gitParts,
    hasFlag,
    operands,
    or,
    peel,
} from './command.ts';

// what reads process ids by name
const FINDERS = new Set(['pgrep', 'ps', 'pidof', 'lsof', 'grep', 'rg', 'awk']);
const pgrepOps = (c: Command) =>
    operands(c.feeders.find((f) => f.name === 'pgrep')?.args ?? []);
const patternKill = (targets: string[], name: string): Refusal => ({
    door: 'claude stop <id>, or kill the pid you captured at spawn',
    rule: 'kill',
    targets: or(targets, name),
    why: 'a kill by pattern hits your own process too',
});
// what reads the process table itself: a loop fed by awk alone reads a pid file (the week's replay, FRM-703)
const PROCESS_READERS = new Set(['pgrep', 'ps', 'pidof', 'lsof']);
const isProcessFed = (c: Command) =>
    c.feeders.some((f) => PROCESS_READERS.has(f.name));
// the loop variables a process read fills on a line, each with its pattern: `pgrep x | while read p`, `for p in
// $(pgrep x)`, and a `while read p` whose `done < <(pgrep x)` the walker hands the feed to; held for the whole line, so a
// later reuse of the name stays refused, the cautious side
export function finderVars(list: Command[]) {
    const vars = new Map<string, string[]>();
    const done = list.find((c) => c.name === 'done' && isProcessFed(c));
    for (const c of list) {
        const fed = isProcessFed(c) ? c : c.name === 'read' ? done : undefined;
        if (!fed) continue;
        const names =
            c.name === 'read'
                ? operands(c.args)
                : c.name === 'for'
                  ? c.args.slice(0, 1).map((w) => w.text)
                  : [];
        for (const n of names) vars.set(n, pgrepOps(fed));
    }
    return vars;
}
// a kill of a pid a finder's loop variable holds is a kill by pattern too (FRM-703 H11, dima's o23)
export function loopKill(
    c: Command,
    vars: Map<string, string[]>,
): Refusal | undefined {
    if (c.name !== 'kill') return undefined;
    for (const w of c.args)
        for (const [, name = ''] of w.text.matchAll(/\$\{?(\w+)/g)) {
            const targets = vars.get(name);
            if (targets) return patternKill(targets, 'kill');
        }
    return undefined;
}

// `git checkout <ref> <path…>`: two operands or more, every one of them a path git may write over, the first too when it
// is no ref; a branch switch or a new branch names no path, and `--` and `-f` keep their own refusal above
const BRANCH_MAKERS = ['--orphan', '--detach', '--track'];
// a conflict's side picked for its paths: the merge's own step, never work thrown away (sixth sense's call, clio's o4 relay)
const CONFLICT_SIDES = ['--ours', '--theirs', '--merge'];
export function checkoutPaths(c: Command) {
    if (c.name !== 'git') return undefined;
    const { sub, subArgs } = gitParts(c.args);
    const ops = operands(subArgs);
    if (
        sub !== 'checkout' ||
        subArgs.some((w) => w.text === '--') ||
        hasFlag(
            subArgs,
            ['--force', ...BRANCH_MAKERS, ...CONFLICT_SIDES],
            'bBtfm',
        ) ||
        ops.length < 2
    )
        return undefined;
    return ops;
}
export function floor(c: Command): Refusal | undefined {
    const ops = operands(c.args);
    if (c.name === 'rm' || c.name === 'unlink')
        return {
            door: TRASH,
            rule: 'rm',
            targets: or(ops, 'rm'),
            why: 'rm deletes for good',
        };
    if (c.name === 'find') {
        const exec = c.args.findIndex((w) =>
            /^-(exec|execdir|ok)$/.test(w.text),
        );
        const execRm = exec >= 0 && peel(c.args.slice(exec + 1)).name === 'rm';
        if (execRm || hasFlag(c.args, ['-delete'])) {
            const roots = c.args.findIndex((w) => /^[-(!]/.test(w.text));
            const paths = c.args
                .slice(0, roots < 0 ? undefined : roots)
                .map((w) => w.text);
            return {
                door: TRASH,
                rule: 'rm',
                targets: or(paths, '.'),
                why: 'find deletes for good',
            };
        }
    }
    if (
        c.name === 'pkill' ||
        c.name === 'killall' ||
        (c.name === 'kill' && c.feeders.some((f) => FINDERS.has(f.name)))
    )
        return patternKill(c.name === 'kill' ? pgrepOps(c) : ops, c.name);
    const bypass = c.args.find(
        (w) => w.text === '--no-verify' || w.text === '--no-gpg-sign',
    );
    if (bypass && (c.name === 'git' || c.name === 'x'))
        return {
            door: NEVER,
            rule: 'bypass',
            targets: [bypass.text],
            why: `${bypass.text} skips a gate`,
        };
    if (c.name !== 'git') return undefined;

    const { configs, sub, subArgs } = gitParts(c.args);
    const subOps = operands(subArgs);
    const config = configs.find(
        (k) =>
            /^commit\.gpgsign=(?:false|no|off|0)$/i.test(k) ||
            /^user\.(name|email)=/i.test(k),
    );
    if (config) {
        const key = config.split('=')[0] ?? config;
        return {
            door: NEVER,
            rule: 'bypass',
            targets: [key],
            why: `-c ${key} overrides signing or identity`,
        };
    }
    const discard = (targets: string[], what: string): Refusal => ({
        door: STASH,
        rule: 'git-discard',
        targets,
        why: `${what} throws away uncommitted work`,
    });
    if (sub === 'commit' && hasFlag(subArgs, [], 'n'))
        return {
            door: NEVER,
            rule: 'bypass',
            targets: ['-n'],
            why: 'git commit -n skips the commit hooks',
        };
    if (
        sub === 'config' &&
        /^user\.(name|email)$/i.test(subOps[0] ?? '') &&
        subOps.length > 1
    )
        return {
            door: NEVER,
            rule: 'bypass',
            targets: [subOps[0] ?? ''],
            why: 'git config changes the commit identity',
        };
    if (sub === 'reset' && hasFlag(subArgs, ['--hard']))
        return discard(or(subOps, 'HEAD'), 'git reset --hard');
    if (
        sub === 'checkout' &&
        (subArgs.some((w) => w.text === '--') ||
            subOps.includes('.') ||
            hasFlag(subArgs, ['--force'], 'f'))
    )
        return discard(or(subOps, '.'), 'git checkout over files');
    const paths = checkoutPaths(c);
    if (paths) return discard(paths.slice(1), 'git checkout <ref> <paths>');
    if (
        sub === 'restore' &&
        !(
            hasFlag(subArgs, ['--staged'], 'S') &&
            !hasFlag(subArgs, ['--worktree'], 'W')
        )
    )
        return discard(or(subOps, '.'), 'git restore');
    if (sub === 'clean' && hasFlag(subArgs, ['--force'], 'f'))
        return discard(or(subOps, '.'), 'git clean');
    if (sub === 'stash' && (subOps[0] === 'drop' || subOps[0] === 'clear'))
        return {
            door: ASK,
            rule: 'git-discard',
            targets: or(
                subOps.slice(1),
                subOps[0] === 'drop' ? 'stash@{0}' : 'clear',
            ),
            why: `git stash ${subOps[0]} throws away set-aside work`,
        };
    const rewrite = (
        targets: string[],
        what: string,
        door: string = ASK,
    ): Refusal => ({
        door,
        rule: 'git-rewrite',
        targets,
        why: `${what} cannot be undone`,
    });
    const refspecs = subOps.slice(1);
    if (
        sub === 'push' &&
        (hasFlag(subArgs, ['--delete'], 'd') ||
            refspecs.some((o) => o.startsWith(':')))
    )
        return rewrite(or(subOps, 'push'), 'a remote branch delete');
    if (
        sub === 'push' &&
        (hasFlag(subArgs, ['--force', '--force-with-lease'], 'f') ||
            refspecs.some((o) => o.startsWith('+')))
    )
        return rewrite(
            or(subOps, 'push'),
            'a force-push',
            'x lane rebase-main — it rebases a codie/* branch and pushes it with a lease; any other force-push, ask clio',
        );
    // a mirror push makes every remote ref match the local ones: it rewrites and deletes like a force push
    if (sub === 'push' && hasFlag(subArgs, ['--mirror']))
        return rewrite(or(subOps.slice(0, 1), 'push'), 'a mirror push');
    if (
        sub === 'branch' &&
        (hasFlag(subArgs, [], 'D') ||
            (hasFlag(subArgs, ['--delete'], 'd') &&
                hasFlag(subArgs, ['--force'], 'f')))
    )
        return rewrite(
            subOps,
            'git branch -D',
            'x lane landed <ticket> --apply — it deletes a lane branch whose commits main or its merged pr carries, with its clean tree (x lane decamp --list-stale names them); any other branch, ask clio',
        );
    if (sub === 'filter-repo' || sub === 'filter-branch')
        return rewrite([sub], `git ${sub}`);
    if (sub === 'gc' && hasFlag(subArgs, ['--prune=now']))
        return rewrite(['--prune=now'], 'git gc --prune=now');
    // a dry run only prints what it would remove (FRM-519 item 17)
    if (
        sub === 'worktree' &&
        subOps[0] === 'prune' &&
        (!hasFlag(subArgs, ['--dry-run'], 'n') ||
            hasFlag(subArgs, ['--no-dry-run']))
    )
        return rewrite(['prune'], 'git worktree prune');
    if (sub === 'worktree' && subOps[0] === 'remove')
        return rewrite(or(subOps.slice(1), 'remove'), 'git worktree remove');
    return undefined;
}

// a `-c` or `--config-env` key, one `git config` persists, or one the environment hands git (`GIT_CONFIG_KEY_<n>`): each
// swaps out the hooks a commit or push runs
export function hooksBypass(c: Command): Refusal | undefined {
    // the environment git reads its config from: a prefix, or an export that lasts for the calls after it
    const env = [
        ...c.assigns,
        ...(['export', 'declare', 'typeset'].includes(c.name)
            ? operands(c.args)
            : []),
    ];
    const fromEnv = env.flatMap(
        (a) =>
            a.match(/^GIT_CONFIG_KEY_\d+=(.*)$/)?.[1] ??
            (/^GIT_CONFIG_PARAMETERS=.*core\.hookspath/is.test(a)
                ? 'core.hooksPath'
                : []),
    );
    if (c.name !== 'git' && !fromEnv.length) return undefined;
    const { configs, sub, subArgs } = gitParts(c.args);
    // `-f`/`--file`/`--blob` name where git config writes, never the key
    const ops = operands(
        subArgs.filter(
            (_, i) => !/^(-f|--file|--blob)$/.test(subArgs[i - 1]?.text ?? ''),
        ),
    );
    const [key, value] = ops[0] === 'set' ? ops.slice(1) : ops;
    // a read, a list or an unset swaps nothing; only a key given a value persists
    const isSet =
        value !== undefined &&
        !subArgs.some((w) => /^(--get|--unset|--list$|-l$)/.test(w.text));
    const hooks = [
        ...configs,
        ...(sub === 'config' && key && isSet ? [key] : []),
        ...fromEnv,
    ].find((k) => /^core\.hookspath(?:=|$)/i.test(k));
    if (!hooks) return undefined;
    return {
        door: 'fix what the hook refused, then run it without the override',
        rule: 'hooks-bypass',
        targets: [hooks.split('=')[0] ?? hooks],
        why: '-c core.hooksPath swaps out the hooks a commit or push runs',
    };
}
