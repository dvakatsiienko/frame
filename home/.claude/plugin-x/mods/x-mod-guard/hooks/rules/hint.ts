import { parse } from '../shell.ts';
import {
  asMember,
  type Command,
  commands,
  type Context,
  gitDir,
  gitParts,
  hasFlag,
  isFlag,
  operands,
  PIPE_READ,
  resolve,
} from './command.ts';
import { isOwnRepo } from './hazard.ts';
import { commandsDeep } from './nested.ts';
import { waitsOnAnotherJob } from './wait-loop.ts';
import { commandWrites, pythonWrites } from './writes.ts';

export const PR_HINT =
  'x-mod-guard hint: `x gh pr <n>` reads a pr — its checks and all three comment feeds, newest first — in one call';
const LANE_HINT =
  'x-mod-guard hint: `x lane commit <msg file> -- <paths>` formats and stages exactly those paths, then commits them';
// gh's --jq runs gojq built into gh, not the system jq: a program proven with jq can read differently inside gh
// (BYT-95/96 retros, FRM-394; was a fleet-hazards line)
const JQ_HINT =
  'x-mod-guard hint: `gh --jq` runs gojq, not jq — prove the program through gh itself, or pipe `gh --json …` into `jq`';
// PK-67 (the 10-11 halt flush): a scripted replace into a repo file skips the format and hold hooks Edit fires (5 slips
// on 10-11); zsh's echo reads backslash escapes inside json (two sixth senses); `claude -p` in a `while read` loop eats the
// loop's stdin (the 15:41 dima-caught)
const EDIT_HINT =
  'x-mod-guard hint: a hand edit to a repo file goes through `Edit` — it fires the format and hold hooks a scripted replace skips; a bulk change across many files may stay one script';
const ECHO_JSON_HINT =
  "x-mod-guard hint: zsh's `echo` reads `\\n` and other escapes inside json — print it with `printf '%s\\n'` or build it with `jq -n`";
const LOOP_HINT =
  "x-mod-guard hint: `claude -p` inside `while read` eats the loop's stdin — end it with `</dev/null`";
// a commit or push chain held a coder 71 of 371 minutes on mods lane 4, a steer waiting behind it (FRM-470, dima's o72)
const CHAIN_HINT =
  'x-mod-guard hint: `x lane commit` and `x lane push` run hooks for minutes — run them with run_in_background: true, alone in their message, and wait on the notification; a real need ends the line with `# fg-ok: <why>`';
// coders and reviewers sat for minutes in front of a loop that only watched another job's file (FRM-804)
const WAIT_HINT =
  'x-mod-guard hint: this loop holds the session on another job — a job started with `run_in_background: true` notifies when it ends, and `Monitor` watches a file or a process; go on with your next step, a real need ends the line with `# fg-ok: <why>`';
// rg skips dot dirs: a «0 left» proof over frame missed 4 live pointers under home/.claude (PK-139, 2026-10-14)
const RG_HINT =
  'x-mod-guard hint: `rg` skips dot dirs like `home/.claude` — add `--hidden` when the search must reach them';
// a pipe's exit is its last stage's: `gh api … | jq … && next` runs `next` after a failed gh api (PK-188)
const PIPESTATUS_HINT =
  "x-mod-guard hint: the `&&` after `| jq` reads jq's exit, not the producer's — check `$pipestatus[1]` (zsh) or start with `set -o pipefail`";
// two failed commits of 17 Dec sat behind a `tail` (FRM-729:W29)
const LANE_PIPE_HINT =
  'x-mod-guard hint: piped into `tail` or `head`, `x lane commit` and `x lane push` lose their exit and their error — run it alone as `… > <file> 2>&1; echo "exit $?"`, then read the file\'s tail';
// true when a chain of pipes from this command reaches `tail` or `head`
function isCutShort(all: readonly Command[], from: number) {
  for (let i = from; all[ i ]?.sep === '|'; i++)
    if (/^(tail|head)$/.test(all[ i + 1 ]?.name ?? '')) return true;

  return false;
}
// curl -s exits 0 on a 404 and pipes its error page on as data (PK-188)
const CURL_FAIL_HINT =
  'x-mod-guard hint: `curl -s` exits 0 on an http error and pipes the error page on — add `curl -f` (or `--fail-with-body`)';
// a script that parses no help flag runs on `--help` (PK-208); some clis run the verb under `<cli> <verb> --help`
// (obsidian deleted a note, fleet-hazards § the bash tool)
// the package runners hand --help to the package they run, never to themselves
const RUNNERS = new Set([
  'node',
  'tsx',
  'bun',
  'deno',
  'ts-node',
  'npx',
  'bunx',
  'pnpx',
]);
const SCRIPT = /\.(ts|mts|js|mjs)$/;
const scriptHint = (path: string) =>
  `x-mod-guard hint: \`${ path.split('/').at(-1) }\`'s source names no help flag — \`--help\` runs it; read its header instead`;
const verbHint = (cli: string) =>
  `x-mod-guard hint: \`${ cli } --help\`, bare, lists its verbs — some clis run the verb under \`<verb> --help\``;
const isHelp = (args: Command[ 'args' ]) =>
  args.some((w) => w.text === '--help' || w.text === '-h');
// the frame or clio scripts a command runs with `--help` or `-h`, by real path
export function helpScripts(command: string, cwd: string, ctx: Context) {
  const out: string[] = [];

  for (const c of commands(parse(command), cwd)) {
    if (!isHelp(c.args)) continue;
    const script = RUNNERS.has(c.name)
      ? operands(c.args).find((o) => SCRIPT.test(o))
      : SCRIPT.test(c.name)
        ? c.name
        : undefined;
    if (!script) continue;
    const path = resolve(script, c.dir, ctx);
    if (ctx.home && path.startsWith(`${ ctx.home }/frame/`)) out.push(path);
  }

  return out;
}
// cobra, commander or our own: every verb parses --help and only prints
const HELP_SAFE = new Set([ 'x', 'gh', 'git', 'claude' ]);
const SHELL_WORDS = new Set([ 'for', 'case', 'select', 'function', 'in' ]);
// a package runner hands the words after the package to the package's own cli, so that cli is the one a hint names
// (FRM-426: `pnpm dlx eslint check --help` hinted `pnpm --help`)
const PKG_RUNNERS = new Set([ 'npx', 'bunx', 'pnpx' ]);
function ranCli(c: Command) {
  const ops = operands(c.args);
  if (PKG_RUNNERS.has(c.name)) return { cli: ops[ 0 ], verbs: ops.slice(1) };
  if (c.name === 'pnpm' && (ops[ 0 ] === 'dlx' || ops[ 0 ] === 'exec'))
    return { cli: ops[ 1 ], verbs: ops.slice(2) };

  return undefined;
}
// the clis a command runs as `<cli> <verb> --help` that this session has not met yet: their hint fires once
export function verbHelps(command: string, cwd: string, ctx: Context) {
  const clis = new Set<string>();

  for (const c of commands(parse(command), cwd)) {
    const ran = ranCli(c);
    const cli = ran ? ran.cli : c.name;
    const verbs = ran ? ran.verbs : operands(c.args);
    if (
      cli &&
      /^[A-Za-z][\w.-]*$/.test(cli) &&
      !SHELL_WORDS.has(cli) &&
      !HELP_SAFE.has(cli) &&
      !RUNNERS.has(cli) &&
      !SCRIPT.test(cli) &&
      !ctx.helped?.has(cli) &&
      c.args.some((w) => w.text === '--help') &&
      verbs.length
    )
      clis.add(cli);
  }

  return [ ...clis ];
}
// the clis a command runs with a bare `--help`, nothing else
export function bareHelps(command: string, cwd: string) {
  return commands(parse(command), cwd)
    .filter(
      (c) =>
        c.name &&
        c.args.length === 1 &&
        (c.args[ 0 ]?.text === '--help' || c.args[ 0 ]?.text === '-h'),
    )
    .map((c) => c.name);
}
// rg's options that take the next word, and the ones that carry the pattern so no positional one comes first
const RG_VALUE = new Set([
  '-e',
  '--regexp',
  '-f',
  '--file',
  '-g',
  '--glob',
  '--iglob',
  '-t',
  '--type',
  '-T',
  '--type-not',
  '-A',
  '-B',
  '-C',
  '--after-context',
  '--before-context',
  '--context',
  '-m',
  '--max-count',
  '--max-depth',
  '-d',
  '-r',
  '--replace',
  '-M',
  '--max-columns',
  '-j',
  '--threads',
  '--sort',
  '--sortr',
  '--encoding',
  '-E',
]);
const RG_PATTERN = new Set([ '-e', '--regexp', '-f', '--file' ]);
function rgPaths(args: Command[ 'args' ]) {
  const words: string[] = [];
  let isPatternGiven = false;
  let isRest = false;

  for (let i = 0; i < args.length; i++) {
    const t = args[ i ]?.text ?? '';
    if (isRest || !t.startsWith('-')) words.push(t);
    else if (t === '--') isRest = true;
    else if (RG_VALUE.has(t)) {
      isPatternGiven ||= RG_PATTERN.has(t);
      i++;
    } else if (/^--(regexp|file)=/.test(t)) isPatternGiven = true;
  }

  return isPatternGiven ? words : words.slice(1);
}
// an rg rooted where dot dirs live below it (frame, frame/home, ~): a path naming a dot dir outright is searched
function rgMissesDots(c: Command, ctx: Context) {
  if (
    hasFlag(c.args, [ '--hidden' ], '.') ||
    c.args.some((w) => /^-u{2,}$/.test(w.text))
  )
    return false;
  const dir = resolve(c.dir, '/', ctx);
  const paths = rgPaths(c.args);
  // no path and a pipe or a $( ) feeding it: rg reads stdin and searches no folder
  if (!paths.length && c.feeders.length) return false;
  const roots = paths.length ? paths.map((p) => resolve(p, dir, ctx)) : [ dir ];
  const frame = `${ ctx.home }/frame`;

  return roots.some(
    (r) => r === frame || r === `${ frame }/home` || r === ctx.home,
  );
}
const REPLACERS = new Set([ 'sd', 'sed', 'perl', 'python', 'python3' ]);
const isJsonish = (text: string) => /^\s*[[{].*["\\]/s.test(text);
const isGhJq = (args: Command[ 'args' ]) =>
  args.some(
    (w) => w.text === '--jq' || w.text.startsWith('--jq=') || w.text === '-q',
  );
const PULLS = /(^|\/)pulls(\/|$|\?)/;
// a gh api call with a body or a method other than GET writes, and x gh pr covers only reads
function isPullsRead(args: Command[ 'args' ]) {
  const method = args.findIndex(
    (w) => w.text === '-X' || w.text === '--method',
  );
  const isGet = method < 0 || args[ method + 1 ]?.text.toUpperCase() === 'GET';

  return (
    isGet &&
    !hasFlag(args, [ '--field', '--raw-field', '--input' ], 'fF') &&
    operands(args).some((o) => PULLS.test(o))
  );
}
// `# fg-ok: <why>` keeps a slow call in the foreground for a real need
export function isForegroundOk(command: string) {
  return parse(command).comments.some((c) => /^\s*fg-ok:\s*\S/.test(c));
}

// FRM-729:W23 (codie's 11:02 stash in ~/frame, dima's o13 pick a): a stash that sets the whole tree aside in a checkout
// another live session works in takes that session's uncommitted work too; a hint, nothing refused
export const STASH_HINT =
  'x-mod-guard hint: another live session works in this checkout, so `git stash` sets its uncommitted work aside too; `git stash push -- <your paths>` takes only yours';
const STASH_OPS = new Set([
  'apply',
  'branch',
  'clear',
  'create',
  'drop',
  'list',
  'pop',
  'push',
  'save',
  'show',
  'store',
]);
// the stash flags that take the next word, and the ones that set only part of the tree aside
const STASH_VALUED = new Set([ '-m', '--message', '--pathspec-from-file' ]);
const STASH_PART = new Set([ '--staged', '-S', '--patch', '-p', '--' ]);
// a `git stash` that sets the whole tree aside: bare, `push` or `save`, flags allowed; a pathspec, `--staged` or
// `--patch` takes only part
function isStashSet(c: Command) {
  if (c.name !== 'git') return false;
  const { sub, subArgs } = gitParts(c.args);
  if (sub !== 'stash') return false;
  const words: string[] = [];

  for (let i = 0; i < subArgs.length; i++) {
    const t = subArgs[ i ]?.text ?? '';
    if (STASH_PART.has(t)) return false;
    if (STASH_VALUED.has(t)) i++;
    else if (!isFlag(t)) words.push(t);
  }
  const [ op = '', ...rest ] = STASH_OPS.has(words[ 0 ] ?? '')
    ? words
    : [ '', ...words ];
  if (op === 'save') return true;

  return (op === '' || op === 'push') && !rest.length;
}
// the dirs a command's whole-tree stashes act in, for the shared-checkout lookup
export function stashDirs(command: string, cwd: string, ctx: Context) {
  return commands(parse(command), cwd)
    .filter(isStashSet)
    .map((c) => gitDir(c, ctx));
}
// the hints a session hears once
// on 28 Dec 11 commands used the search and 439 opened a thread's file by hand (FRM-812)
const SEARCH_HINT =
  "x-mod-guard hint: `x thread search <id> '<words>'` finds what a thread said, did or was told, a stopped one too; `--since 2h` reads a time, `--who dima` his words alone";
const TRANSCRIPT = /\/\.claude\/projects\/.+\.jsonl$/;
const SEARCHERS = new Set([ 'jq', 'rg', 'grep' ]);
const READERS = new Set([ 'cat', 'head', 'tail' ]);
// a jq program that prints a thread's words; one that adds up or reads the usage counts
const JQ_WORDS = /\.(message|content|text|input)\b|\btostring\b/;
const JQ_COUNTS = /\b(length|add|group_by|unique_by|usage|model)\b/;
function countsOnly(c: Command) {
  const text = c.args.map((w) => w.text).join(' ');
  if (c.name === 'jq') return JQ_COUNTS.test(text) || !JQ_WORDS.test(text);

  return hasFlag(
    c.args,
    [ '--count', '--count-matches', '--files-with-matches', '--quiet' ],
    'clq',
  );
}
// a hand search of a thread's own file: its words read by jq or grep, straight or past a `cat` or `tail`, and not counted after
function isTranscriptSearch(all: readonly Command[], from: number) {
  const readsIt = (args: Command[ 'args' ]) =>
    args.some((w) => TRANSCRIPT.test(w.text));
  const c = all[ from ];
  if (!c || !SEARCHERS.has(c.name) || countsOnly(c)) return false;
  // the first operand is the pattern or the program, which may name such a path in a search of code
  const pattern = hasFlag(c.args, [ '--regexp', '--file', '--from-file' ], 'ef')
    ? null
    : c.args.find((w) => !w.text.startsWith('-'));
  const before = all[ from - 1 ];
  const isFed =
    before?.sep === '|' && READERS.has(before.name) && readsIt(before.args);
  if (!readsIt(c.args.filter((w) => w !== pattern)) && !isFed) return false;

  for (let i = from; all[ i ]?.sep === '|'; i++) {
    const next = all[ i + 1 ];
    if (
      next?.name === 'wc' ||
      (next?.name === 'jq' && next.args.some((w) => JQ_COUNTS.test(w.text))) ||
      ((next?.name === 'grep' || next?.name === 'rg') && countsOnly(next)) ||
      (next?.name === 'uniq' && hasFlag(next.args, [ '--count' ], 'c'))
    )
      return false;
  }

  return true;
}
export const ONCE_HINTS: readonly string[] = [
  PR_HINT,
  EDIT_HINT,
  CHAIN_HINT,
  JQ_HINT,
  WAIT_HINT,
  SEARCH_HINT,
];
// a hint, never a rewrite: the raw command runs as typed, one context line names the x verb that covers it
export function hints(command: string, cwd: string, ctx: Context) {
  const found = new Set<string>();
  const all = commands(parse(command), cwd);
  // what the replacers write themselves, never a file another command on the line writes
  const replaced = commandsDeep(command, cwd)
    .filter((c) => REPLACERS.has(c.name))
    .flatMap((c) =>
      c.name.startsWith('python')
        ? pythonWrites(command, cwd, ctx)
        : commandWrites(c, ctx),
    );
  if (replaced.some((p) => isOwnRepo(p, ctx))) found.add(EDIT_HINT);
  if (
    /\bwhile\b[^;\n]*\bread\b/.test(command) &&
    all.some(
      (c) =>
        c.name === 'claude' &&
        c.args.some((w) => w.text === '-p' || w.text === '--print'),
    ) &&
    !/<\s*\/dev\/null/.test(command)
  )
    found.add(LOOP_HINT);
  if (
    ctx.isForeground &&
    !ctx.isCard &&
    waitsOnAnotherJob(command, all) &&
    !isForegroundOk(command)
  )
    found.add(WAIT_HINT);
  const isPipefail = PIPE_READ.test(command);

  for (const [ i, c ] of all.entries()) {
    if (
      !isPipefail &&
      c.name === 'jq' &&
      c.sep === '&&' &&
      all[ i - 1 ]?.sep === '|'
    )
      found.add(PIPESTATUS_HINT);
    if (
      c.name === 'curl' &&
      c.sep === '|' &&
      hasFlag(c.args, [ '--silent' ], 's') &&
      !hasFlag(c.args, [ '--fail', '--fail-with-body' ], 'f') &&
      !hasFlag(c.args, [ '--write-out' ], 'w')
    )
      found.add(CURL_FAIL_HINT);
    if (c.name === 'echo' && operands(c.args).some(isJsonish))
      found.add(ECHO_JSON_HINT);
    const [ sub, verb ] = c.args.map((w) => w.text);
    if (
      c.name === 'gh' &&
      asMember(c) === undefined &&
      ((sub === 'pr' &&
        (verb === 'view' || verb === 'checks') &&
        !c.args.some((w) => /^--json(=|$)/.test(w.text))) ||
        (sub === 'api' && isPullsRead(c.args.slice(1))))
    )
      found.add(PR_HINT);
    if (
      /(^|\/)x$/.test(c.name) &&
      c.args[ 0 ]?.text === 'lane' &&
      (c.args[ 1 ]?.text === 'commit' || c.args[ 1 ]?.text === 'push') &&
      !isHelp(c.args)
    ) {
      if (!isPipefail && isCutShort(all, i)) found.add(LANE_PIPE_HINT);
      else if (ctx.isForeground && !isForegroundOk(command))
        found.add(CHAIN_HINT);
    }
    if (c.name === 'gh' && isGhJq(c.args)) found.add(JQ_HINT);
    if (isTranscriptSearch(all, i)) found.add(SEARCH_HINT);
    if (c.name === 'rg' && ctx.home && rgMissesDots(c, ctx)) found.add(RG_HINT);
    if (isStashSet(c) && ctx.sharedCheckouts?.has(gitDir(c, ctx)))
      found.add(STASH_HINT);
    if (c.name === 'git') {
      const git = gitParts(c.args).sub;
      if ((git === 'add' || git === 'commit') && isOwnRepo(gitDir(c, ctx), ctx))
        found.add(LANE_HINT);
    }
  }

  // one line about a lane call: the lost exit first
  if (found.has(LANE_PIPE_HINT)) found.delete(CHAIN_HINT);

  for (const cli of verbHelps(command, cwd, ctx)) found.add(verbHint(cli));

  for (const path of helpScripts(command, cwd, ctx))
    if (ctx.helpless?.has(path)) found.add(scriptHint(path));

  return [ ...found ];
}
