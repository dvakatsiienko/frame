import type { Segment } from '../shell.ts';
import { parse } from '../shell.ts';
import { type Command, peel, testSpan } from './command.ts';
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
  if (c.name === 'sed')
    return !c.args.some((w) => /^(-[A-Za-z]*i|--in-place)/.test(w.text));
  if (c.name === 'gh')
    return first === 'api'
      ? !c.args.some((w) =>
          /^(-[XfF]|--(method|field|raw-field|input)\b)/.test(w.text),
        )
      : GH_READS.test(`${ first } ${ second }`);
  if (/(^|\/)x$/.test(c.name)) return first === 'gh' && second === 'pr';

  return LOOKS.has(c.name);
}
// a loop's commands, each `$( … )` in them included; what a `[[ … ]]` holds past its `&&` is still that test
function loopCommands(segments: readonly Segment[]) {
  let isInTest = false;

  return segments.flatMap((s) => {
    const isTest = isInTest;
    isInTest = testSpan(s.words, isInTest);

    return [
      isTest ? { ...peel([]), args: s.words, name: '[[' } : peel(s.words),
      ...s.subst.map((x) => peel(x.words)),
    ];
  });
}
const writesFile = (c: Peeled) =>
  [ ...c.writes, ...c.appends ].some((p) => p !== '/dev/null');
// the words a compound command opens and ends with, and those that may stand before one
const OPENS = new Set([ '{', 'for', 'if', 'until', 'while' ]);
const CLOSES = new Set([ '}', 'done', 'fi' ]);
const LEADS = new Set([ '!', 'do', 'else', 'then', 'time' ]);
function leadsOf({ words }: Segment) {
  const end = words.findIndex(
    ({ hasQuote, text }) =>
      hasQuote || !(OPENS.has(text) || CLOSES.has(text) || LEADS.has(text)),
  );

  return words.slice(0, end < 0 ? undefined : end).map((w) => w.text);
}
// the segment that ends the innermost compound still open after `from`, -1 when none is
function closeAfter(segments: readonly Segment[], from: number) {
  let depth = 0;

  for (let i = from + 1; i < segments.length; i++)
    for (const lead of leadsOf(segments[ i ] as Segment)) {
      if (OPENS.has(lead)) depth++;
      if (CLOSES.has(lead) && --depth < 0) return i;
    }

  return -1;
}
// `(( … ))` is arithmetic the parser reads as groups: only the `$( … )` in it run
const ARITHMETIC = /(?<!\$)\(\((?:[^()]|\$\([^()]*\))*\)\)/g;
const ranIn = (arithmetic: string) =>
  `: ${ (arithmetic.match(/\$\([^()]*\)/g) ?? []).join(' ') }`;
// the parser cuts a `case` at each `)`: its word and its branches run, its patterns name nothing
const withoutPatterns = (script: string) =>
  script
    .replace(/\bcase\s+([^\n;]{1,200}?)\s+in\s+\(?[^();]*\)/g, ': $1;')
    .replace(/;;&?\s*\(?[^();]*\)/g, ';')
    .replace(/;;&?/g, ';')
    .replace(/\besac\b/g, ':');
// an `&` anywhere past a point may send that point to the background with it: no hint is better than a wrong one
const hasBehind = (rest: readonly Segment[]) => rest.some((x) => x.sep === '&');
function hasWaitLoop(script: string) {
  const { segments } = parse(
    withoutPatterns(script.replace(ARITHMETIC, ranIn)),
  );

  return segments.some((s, from) => {
    const head = leadsOf(s).findLast((w) => OPENS.has(w));
    if (head !== 'while' && head !== 'until' && head !== 'for') return false;
    const end = closeAfter(segments, from);
    if (end < 0 || hasBehind(segments.slice(end))) return false;
    // a `for` names what it counts, no command
    const loop = loopCommands(
      segments.slice(head === 'for' ? from + 1 : from, end),
    );
    if (
      head === 'for' &&
      !loop.some((c) => c.name === 'break' || c.name === 'exit')
    )
      return false;

    return (
      loop.some((c) => c.name === 'sleep') &&
      loop.some(isLook) &&
      loop.every((c) => (IDLE.has(c.name) || isLook(c)) && !writesFile(c))
    );
  });
}
// the line's own loops, and those of a script it hands to a shell; a script file run by its path is not read
export function waitsOnAnotherJob(command: string, all: readonly Command[]) {
  if (!/\bsleep\b/.test(command) || !/\b(while|until|for)\b/.test(command))
    return false;

  // a line that sends anything behind keeps the scripts it hands to a shell unread
  const nested = hasBehind(parse(command).segments)
    ? []
    : all.filter((c) => SHELLS.has(c.name)).flatMap(nestedScripts);

  return [ command, ...nested ].some(hasWaitLoop);
}
