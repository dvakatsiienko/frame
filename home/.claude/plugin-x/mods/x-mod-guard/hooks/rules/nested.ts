import type { Word } from '../shell.ts';
import { parse } from '../shell.ts';
import {
    type Command,
    basename,
    commands,
    herestrings,
    printed,
} from './command.ts';

// the scripts a line runs without showing them as commands, and every command of a line with them read in

export const SHELLS = new Set([
    'sh',
    'bash',
    'zsh',
    'dash',
    'ksh',
    'mksh',
    'fish',
]);
// a shell or `source` reads its script from stdin through these operands
const STDIN_PATHS = new Set([
    '-',
    '/dev/stdin',
    '/dev/fd/0',
    '/proc/self/fd/0',
]);
// a word as the shell would read it back as one argv entry
const quoted = (w: string) => `'${w.replaceAll("'", "'\\''")}'`;
// the scripts a command runs that the line does not show as commands: a shell's `-c` script, or what it reads on stdin
// (a heredoc, a `<<<` string, an echo piped in); an eval's words; `find -exec` and `fd -x` commands; a function's body
export function nestedScripts(c: Command): string[] {
    const texts = c.args.map((w) => w.text);
    const herdr = herdrStarted(c);
    if (herdr) return [herdr];
    const isSource = c.name === 'source' || c.name === '.';
    if (SHELLS.has(c.name) || isSource) {
        const dashC = texts.findIndex((t) => /^-[A-Za-z]*c[A-Za-z]*$/.test(t));
        if (dashC >= 0) {
            const script = texts.slice(dashC + 1).find((t) => t !== '--');
            if (script !== undefined) return [script];
            // `… | xargs bash -c`: each item xargs reads becomes the script
            return c.wrappers.includes('xargs')
                ? c.feeders.flatMap(printed)
                : [];
        }
        const args = c.args.filter(
            (w, i) =>
                w.text !== '<<<' &&
                c.args[i - 1]?.text !== '<<<' &&
                !w.text.startsWith('<<<'),
        );
        const isStdin =
            readsStdin(args) || STDIN_PATHS.has(shellOperands(args)[0] ?? '');
        if (!isStdin) return [];
        const piped = c.feeders.flatMap(printed);
        return [...herestrings(texts), ...c.bodies, ...piped];
    }
    if (c.name === 'eval') return [texts.join(' ')];
    const out: string[] = [];
    const runs = (from: number, end: (t: string) => boolean) => {
        const rest = texts.slice(from + 1);
        const stop = rest.findIndex(end);
        const words = stop < 0 ? rest : rest.slice(0, stop);
        if (words.length) out.push(words.map(quoted).join(' '));
    };
    if (c.name === 'find')
        texts.forEach((t, i) => {
            if (['-exec', '-execdir', '-ok', '-okdir'].includes(t))
                runs(i, (w) => w === ';' || w === '+');
        });
    if (c.name === 'fd')
        texts.forEach((t, i) => {
            if (['-x', '--exec', '-X', '--exec-batch'].includes(t))
                runs(i, () => false);
        });
    const brace = c.args.findIndex((w) => w.text === '{' && !w.hasQuote);
    if (brace >= 0) runs(brace, (w) => w === '}');
    return out;
}
// every command of a line, each nested script's commands included, so a lookup sees what a rule will
export function commandsDeep(
    command: string,
    cwd: string,
    depth = 0,
): Command[] {
    return commands(parse(command), cwd).flatMap((c) => [
        c,
        ...(depth < 8
            ? nestedScripts(c).flatMap((s) => commandsDeep(s, c.dir, depth + 1))
            : []),
    ]);
}
// a shell's operands: past its flags and the option names `-o`/`+o`/`-O`/`+O` take
function shellOperands(args: Word[]) {
    return args
        .filter((_, i) => !/^[-+][A-Za-z]*[oO]$/.test(args[i - 1]?.text ?? ''))
        .filter((w) => !/^[-+]/.test(w.text) || w.text === '-')
        .map((w) => w.text);
}
// a shell given no script, `-s` or a lone `-` reads its script on stdin, its operands only positional args; an `-s`
// past the script is the script's own arg
function readsStdin(args: Word[]) {
    const [first] = shellOperands(args);
    const at = args.findIndex(
        (w, i) =>
            !/^[-+][A-Za-z]*[oO]$/.test(args[i - 1]?.text ?? '') &&
            (!/^[-+]/.test(w.text) || w.text === '-'),
    );
    return (
        first === undefined ||
        first === '-' ||
        args.slice(0, at).some((w) => /^-[A-Za-z]*s[A-Za-z]*$/.test(w.text))
    );
}
// the command `hc exec` runs, or the program an `hc run` starts that is no claude: judged as
// the line it is, so `hc run -- hc kill <t>` meets herdr-close (sixth sense round 2 on a3cfd939); one word holding a space
// reads as the line it spells, the cautious side of a program name no shell splits
// as `hc exec --help` lists them; a missed one reads its value as the program (sixth sense round 3: `--timeout 30`)
const HC_EXEC_VALUED = new Set(['--cwd', '--env', '--on', '--timeout']);
// `hc run`'s own options that take the next word as their value
const HC_RUN_VALUED = new Set([
    '--cwd',
    '--label',
    '--name',
    '--on',
    '--parent',
    '--timeout',
]);
const shellQuote = (w: string) => `'${w.replaceAll("'", `'\\''`)}'`;
function herdrStarted(c: Command) {
    if (c.name !== 'hc') return undefined;
    const words = c.args.map((w) => w.text);
    const verb = words.findIndex((w) => !w.startsWith('-'));
    if (words[verb] !== 'exec' && words[verb] !== 'run') return undefined;
    const valued = words[verb] === 'exec' ? HC_EXEC_VALUED : HC_RUN_VALUED;
    let i = verb + 1;
    for (; i < words.length; i++) {
        const w = words[i] ?? '';
        if (w === '--') {
            i++;
            break;
        }
        if (!w.startsWith('-')) break;
        if (valued.has(w)) i++;
    }
    const argv = words.slice(i);
    if (!argv.length || basename(argv[0] ?? '') === 'claude') return undefined;
    return argv.length === 1 ? argv[0] : argv.map(shellQuote).join(' ');
}
