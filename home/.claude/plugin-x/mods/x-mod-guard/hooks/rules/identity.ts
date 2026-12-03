import { type Parsed, parse } from '../shell.ts';
import {
    type Command,
    type Context,
    NEVER,
    type Refusal,
    basename,
    commands,
    gitParts,
    isFlag,
    isJobTmp,
    isThrowaway,
    operands,
    peel,
    resolve,
} from './command.ts';
import { SHELLS } from './nested.ts';

// the commit identity: a `-c user.*` or a `git config user.*` that writes one. It loses no work, so it sits beside the
// floor, never in it; a throwaway repo under the job's own tmp may set one (FRM-467)

const IDENTITY = /^user\.(?:name|email)$/i;
// a chain lifts only when every command of it is on the plain lists below and every dir it enters is the job tmp
const PLAIN_NAMES = new Set([
    'cat',
    'cd',
    'echo',
    'git',
    'grep',
    'head',
    'ls',
    'mkdir',
    'mktemp',
    'pnpm',
    'tail',
    'wc',
]);
const PLAIN_GIT = new Set([
    'add',
    'branch',
    'checkout',
    'commit',
    'config',
    'diff',
    'init',
    'log',
    'ls-files',
    'merge',
    'reset',
    'restore',
    'rev-parse',
    'rm',
    'show',
    'stash',
    'status',
    'switch',
    'tag',
]);
const PLAIN_PNPM = new Set([
    'build',
    'check',
    'install',
    'lint',
    'run',
    'test',
    'typecheck',
]);
const GIT_REDIRECTS =
    /^--(?:git-dir|work-tree|separate-git-dir|exec-path|namespace|super-prefix)(?:=|$)/;
const PNPM_REDIRECTS =
    /^(?:-[CFrw]|--(?:dir|filter|recursive|workspace-root|prefix))/;
// an env name that moves git or a shell (GIT_*, XDG_*, BASH_ENV, LD_*) has an underscore; these five do without
const ENV_MOVERS = new Set(['CDPATH', 'ENV', 'IFS', 'PATH', 'SHELL']);
// what runs or writes where the parse does not look: a backtick, a process substitution, `$((`, a heredoc, `>|`, and `>&` into a file
const HIDDEN = /`|[<>]\(|\$\(\(|(?<!<)<<(?!<)|>\||>&(?!\d|-)/;
const isTmpPath = (path: string, dir: string, ctx: Context) => {
    const p = resolve(path, dir, ctx);
    // a `~` left after the home is filled in is `~user` or `~-`, which the shell expands; a typed `..` may climb a symlink
    return (
        !/[`$*?[{\\~]/.test(p) &&
        !/(?:^|\/)\.\.(?:\/|$)/.test(path) &&
        isJobTmp(p, ctx)
    );
};
type Plain = ReturnType<typeof peel>;
// dir: where the command runs; undefined for one inside a `$( … )`, which then takes no git
function isPlainCommand(c: Plain, dir: string | undefined, ctx: Context) {
    const where = dir === undefined ? '/' : resolve(dir, '/', ctx);
    const isEnvOk = c.assigns.every((a) => {
        const name = a.slice(0, a.indexOf('='));
        return /^[A-Za-z][A-Za-z0-9]*$/.test(name) && !ENV_MOVERS.has(name);
    });
    const isRedirectOk = [...c.writes, ...c.appends, ...c.stdouts].every(
        (to) =>
            to === '/dev/null' ||
            (isTmpPath(to, where, ctx) &&
                !resolve(to, where, ctx)
                    .split('/')
                    .some((s) => /^\.git(?!ignore$)/.test(s)) &&
                !/^\.(?!gitignore$)/.test(basename(to))),
    );
    if (c.wrappers.length > 0 || !isEnvOk || !isRedirectOk) return false;
    // a bare assignment, `R=<path>`: its substitution is judged as a command of its own
    if (!c.name) return true;
    if (SHELLS.has(c.name))
        return c.args.length === 2 && c.args[0]?.text === '-c';
    if (!PLAIN_NAMES.has(c.name)) return false;
    if (c.name === 'cd')
        return (
            dir !== undefined &&
            c.args.length === 1 &&
            !isFlag(c.args[0]?.text ?? '') &&
            isTmpPath(dir, '/', ctx)
        );
    if (c.name === 'mktemp')
        return (
            c.args.length === 2 &&
            ['-d', '--directory'].includes(c.args[0]?.text ?? '') &&
            isTmpPath(c.args[1]?.text ?? '', where, ctx)
        );
    if (c.name === 'mkdir')
        return c.args.every(
            (w) => w.text === '-p' || isTmpPath(w.text, where, ctx),
        );
    if (c.name === 'pnpm')
        return (
            PLAIN_PNPM.has(c.args[0]?.text ?? '') &&
            !c.args.some((w) => PNPM_REDIRECTS.test(w.text))
        );
    if (c.name === 'git') return dir !== undefined && isPlainGit(c, where, ctx);
    return true;
}
function isPlainGit(c: Plain, where: string, ctx: Context) {
    const { at, configs, sub, subArgs } = gitParts(c.args);
    const ops = operands(subArgs);
    // before the subcommand only `-c <key=value>`, `-C <dir>` and `--no-pager`: `-ckey=value` hides a config from the parse
    const prefix = c.args.slice(0, c.args.length - subArgs.length - 1);
    const isPrefixOk = prefix.every(
        (w, i) =>
            ['-c', '-C'].includes(prefix[i - 1]?.text ?? '') ||
            ['-c', '-C', '--no-pager'].includes(w.text),
    );
    if (
        !isPrefixOk ||
        c.args.some((w) => GIT_REDIRECTS.test(w.text)) ||
        c.args.filter((w) => w.text === '-C').length > 1 ||
        (at !== undefined && !isTmpPath(at, where, ctx)) ||
        !configs.every((k) => IDENTITY.test(k.split('=')[0] ?? '')) ||
        !PLAIN_GIT.has(sub)
    )
        return false;
    if (sub === 'config')
        return (
            !subArgs.some((w) => isFlag(w.text)) && IDENTITY.test(ops[0] ?? '')
        );
    if (sub === 'init') return ops.every((o) => isTmpPath(o, where, ctx));
    return true;
}
// the whole line, a nested shell's script included, is on the lift's lists
export function isPlainScript(
    script: string,
    cwd: string,
    ctx: Context,
): boolean {
    if (HIDDEN.test(script)) return false;
    const parsed = parse(script);
    const isSubstPlain = (s: Parsed['segments'][number]): boolean =>
        s.subst.every(
            (x) =>
                isPlainCommand(peel(x.words), undefined, ctx) &&
                isSubstPlain(x),
        );
    return (
        parsed.segments.every(isSubstPlain) &&
        commands(parsed, cwd).every(
            (c) =>
                isPlainCommand(c, c.dir, ctx) &&
                (!SHELLS.has(c.name) ||
                    isPlainScript(c.args[1]?.text ?? '', c.dir, ctx)),
        )
    );
}
// isPlain: asked only when a refusal would stand, since it parses the whole line again
export function identity(
    c: Command,
    ctx: Context,
    isPlain: () => boolean,
): Refusal | undefined {
    if (c.name !== 'git') return undefined;
    const { configs, sub, subArgs } = gitParts(c.args);
    const key = configs
        .map((k) => k.split('=')[0] ?? k)
        .find((k) => IDENTITY.test(k));
    const ops = operands(subArgs);
    const set =
        sub === 'config' && IDENTITY.test(ops[0] ?? '') && ops.length > 1
            ? ops[0]
            : undefined;
    if (key === undefined && set === undefined) return undefined;
    if (isThrowaway(c, ctx) && isPlain()) return undefined;
    return key !== undefined
        ? {
              door: NEVER,
              rule: 'bypass',
              targets: [key],
              why: `-c ${key} overrides signing or identity`,
          }
        : {
              door: NEVER,
              rule: 'bypass',
              targets: [set ?? ''],
              why: 'git config changes the commit identity',
          };
}
