import type { Segment } from '../shell.ts';
import { parse } from '../shell.ts';
import { commands, hasFlag, peel, testSpan } from './command.ts';
import { nestedScripts, SHELLS } from './nested.ts';

// a `while`, an `until` or a counted `for` with a `break` that only looks at another job and sleeps: every command in it is on one of these lists, so a loop
// with work of its own, or a command this does not know, is no wait (FRM-804)
const IDLE = new Set([
  '',
  ':',
  '[',
  '[[',
  'awk',
  'break',
  'continue',
  'cut',
  'date',
  'done',
  'echo',
  'exit',
  'false',
  'fi',
  'printf',
  'sleep',
  'test',
  'tr',
  'true',
]);
const LOOKS = new Set([
  'cat',
  'grep',
  'head',
  'jq',
  'ls',
  'pgrep',
  'ps',
  'rg',
  'stat',
  'tail',
  'wc',
]);
const GH_READS = /^(pr (view|checks|list|status)|run (view|list))$/;
const FILE_TEST = /^-[defrsLN]$/;
type Peeled = ReturnType<typeof peel>;
function isLook(c: Peeled) {
  const [ first = '', second = '' ] = c.args.map((w) => w.text);
  if (c.name === '[' || c.name === '[[' || c.name === 'test')
    return c.args.some((w) => FILE_TEST.test(w.text));
  if (c.name === 'kill') return first === '-0';
  if (c.name === 'gh')
    return first === 'api'
      ? !hasFlag(
          c.args,
          [ '--method', '--field', '--raw-field', '--input' ],
          'XfF',
        )
      : GH_READS.test(`${ first } ${ second }`);
  if (/(^|\/)x$/.test(c.name)) return first === 'gh' && second === 'pr';

  return LOOKS.has(c.name);
}
// a loop's commands, each `$( … )` in them included; the words of a `[[ … ]]` split at its `&&` run nothing
function loopCommands(segments: readonly Segment[]) {
  let isInTest = false;

  return segments.flatMap((s) => {
    const isTest = isInTest;
    isInTest = testSpan(s.words, isInTest);

    return [ ...(isTest ? [] : [ s ]), ...s.subst ].map((x) => peel(x.words));
  });
}
const writesFile = (c: Peeled) =>
  [ ...c.writes, ...c.appends ].some((p) => p !== '/dev/null');
const LOOP_LEADS = new Set([ '!', '{', 'do', 'else', 'then', 'time' ]);
const loopHead = (s: Segment) =>
  s.words.find((w) => !LOOP_LEADS.has(w.text))?.text;
// `(( … ))` is arithmetic the parser reads as groups; one with a command in it keeps only what it compares, a clock
const ARITHMETIC = /(?<!\$)\(\((?:[^()]|\$\([^()]*\))*\)\)/g;
// a loop in a group sent to the background holds no session
const GROUP_BEHIND =
  /\((?:[^()]|\([^()]*\))*\b(?:while|until|for)\b(?:[^()]|\([^()]*\))*\)\s*&(?![&>])/;
function hasWaitLoop(script: string) {
  if (GROUP_BEHIND.test(script)) return false;
  const { segments } = parse(script.replace(ARITHMETIC, ':'));

  return segments.some((s, from) => {
    const head = loopHead(s);
    if (head !== 'while' && head !== 'until' && head !== 'for') return false;
    const end = segments.findIndex(
      (x, i) => i > from && x.words[ 0 ]?.text === 'done',
    );
    if (end < 0 || segments[ end ]?.sep === '&') return false;
    // a `for` names what it counts, no command
    const loop = loopCommands(
      segments.slice(head === 'for' ? from + 1 : from, end),
    );
    if (head === 'for' && !loop.some((c) => c.name === 'break')) return false;

    return (
      loop.some((c) => c.name === 'sleep') &&
      loop.some(isLook) &&
      loop.every((c) => (IDLE.has(c.name) || isLook(c)) && !writesFile(c))
    );
  });
}
// the line's own loops, and those of a script it hands to a shell; a script file run by its path is not read
export function waitsOnAnotherJob(command: string, cwd: string) {
  if (!/\bsleep\b/.test(command) || !/\b(while|until|for)\b/.test(command))
    return false;

  return [
    command,
    ...commands(parse(command), cwd)
      .filter((c) => SHELLS.has(c.name))
      .flatMap(nestedScripts),
  ].some(hasWaitLoop);
}
