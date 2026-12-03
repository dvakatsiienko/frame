import type { Word } from '../shell.ts';
import {
    type Command,
    type Context,
    SD_VALUE,
    isFlag,
    resolve,
} from './command.ts';

// the paths a command may write over, for the caller to look up on disk
export const pythonWrites = (command: string, cwd: string, ctx: Context) =>
    [...command.matchAll(/open\(\s*['"]([^'"]+)['"]\s*,\s*['"][wax]/g)].flatMap(
        (m) => (m[1] ? [resolve(m[1], cwd, ctx)] : []),
    );
// the files a replacer writes: its redirects and sd's, `sed -i`'s and `perl -i`'s own files
export function commandWrites(c: Command, ctx: Context) {
    const dir = resolve(c.dir, '/', ctx);
    const named = [...c.writes, ...c.appends];
    if (c.name === 'perl' && c.args.some((w) => /^-\w*i/.test(w.text)))
        named.push(...perlFiles(c.args));
    if (c.name === 'sd') named.push(...sdFiles(c.args));
    if (c.name === 'sed') named.push(...sedFiles(c.args));
    return named
        .filter((n) => !!n && !n.startsWith('/dev/') && !n.includes('$'))
        .map((n) => resolve(n, dir, ctx));
}
// perl's files: every operand past its script, which is the first operand unless an `-e`/`-E` holds it
function perlFiles(args: Word[]) {
    const isExpr = (t = '') => /^-\w*[eE]$/.test(t);
    const ops = args
        .filter((w, i) => !isFlag(w.text) && !isExpr(args[i - 1]?.text))
        .map((w) => w.text);
    return args.some((w) => isExpr(w.text)) ? ops : ops.slice(1);
}
// sd's files follow its find and replace; a flag in SD_VALUE eats the word after it
function sdFiles(args: Word[]) {
    const out: string[] = [];
    let isRest = false;
    for (let i = 0; i < args.length; i++) {
        const t = args[i]?.text ?? '';
        if (isRest) out.push(t);
        else if (t === '--') isRest = true;
        else if (SD_VALUE.has(t)) i++;
        else if (!isFlag(t)) out.push(t);
    }
    return out.slice(2);
}
// sed edits in place only with -i; macOS spells it `-i ''`, and -e or -f carries the script
function sedFiles(args: Word[]) {
    if (!args.some((a) => /^(-i|--in-place)/.test(a.text))) return [];
    const kept = args.filter(
        (a, i) => !(a.text === '' && args[i - 1]?.text === '-i'),
    );
    const isScripted = kept.some((a) => /^-[ef]$/.test(a.text));
    const files: string[] = [];
    for (let i = 0; i < kept.length; i++) {
        const t = kept[i]?.text ?? '';
        if (/^-[ef]$/.test(t)) i++;
        else if (!isFlag(t)) files.push(t);
    }
    return isScripted ? files : files.slice(1);
}
