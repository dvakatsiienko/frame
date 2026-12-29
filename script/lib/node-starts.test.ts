/**
 * ? our commands run on bun: one that quietly starts node or npx pays node's start on every call, and nobody sees it (FRM-763).
 * ? this reads the text of every tracked file that can start a program, so a start built from parts at run time slips by
 */

/* Core */
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from 'vitest';

import { trackedFiles } from './git-fixture.ts';

const root = path.resolve(import.meta.dirname, '../..');

// node stays here, each line known by a part of its text; a row whose line is gone is red too
const kept: readonly Kept[] = [
  {
    at:  'script/test-vm-go.sh',
    has: 'node --version',
    why: 'installs node in the test vm and reports it',
  },
  {
    at:  'import/cloud-env/cc-cloud-env.sh',
    has: 'node --version',
    why: 'installs node on a cloud machine and reports it',
  },
  {
    at:  'home/.claude/sline/model.go',
    has: 'runCommand("node", "--version")',
    why: 'shows the version',
  },
  {
    at:  'x/go/brief_summon.go',
    has: 'script/apps-essentials.ts',
    why: 'bytes’ script, bytes runs on node',
  },
  {
    at:  '_clio/.claude/hooks/boot-prefetch.sh',
    has: 'node "$ESS"',
    why: 'bytes’ script, bytes runs on node',
  },
  {
    at:  'home/.claude/plugin-x/skills/firelink/scripts/fl-trophy-sys-cli.sh',
    has: 'src/server/cli.ts',
    why: 'bytes’ script, bytes runs on node',
  },
  {
    at:  '.github/workflows/ci.yml',
    has: 'renovate-config-validator',
    why: 're2, a native module renovate loads, crashes bun 1.5.0',
  },
  {
    at:  'schedule/jobs/x-atelier-live/com.dima.x-atelier-live.plist',
    has: 'aliases/default/bin/node',
    why: 'bytes’ script, bytes runs on node',
  },
  {
    at:  'schedule/jobs/x-vellum-live/com.dima.x-vellum-live.plist',
    has: 'aliases/default/bin/node',
    why: 'bytes’ script, bytes runs on node',
  },
  {
    at:  'schedule/jobs/x-speak-admin/com.dima.x-speak-admin.plist',
    has: 'aliases/default/bin/node',
    why: 'bytes’ script, bytes runs on node',
  },
  {
    at:  'schedule/jobs/x-mcp-duet-mac-door/com.dima.x-mcp-duet-mac-door.plist',
    has: '/opt/homebrew/bin/npx',
    why: 'Duet’s live door: a try on bun means restarting it',
  },
];

// dated records, a drawing kit with its own packages, and links to files listed under their own path
const skipped =
  /^(docs|_clio\/(blueprints|gazette|pocket|shifts))\/|^cc$|^home\/\.claude\/(x-plugin-duet|shelf\/(flawlog|handoffs))\/|\.d\.ts$/;

const word = String.raw`(?:[\w$~{}./-]*\/)?(?:node|npx)`;
const variables = String.raw`(?:\w+=\S*\s+)*`;
// what follows node when it is run: a flag, a path or a variable, so a sentence that opens on the word is none
const runArgument = String.raw`(?=\s+(?:-|["']?[$~]|["']?[\w.-]*[/.]))`;
// where a shell reads a program's name: a line's start, past a separator, a keyword, a wrapper with its flags, a variable's
// default, or an opening quote
const shellStart = new RegExp(
  String.raw`(?:^|[;&|(!{\x60>]|\b(?:then|do|else|exec|command(?:\s+-v)?|nohup|time|if|while)\s|\b(?:timeout|env|xargs)\s[^;&|"'\x60]*?|\.sh\s+(?:-\S+\s+)*|--\s|:-)\s*${ variables }(?<![\w.]|(?<!:)-)${ word }(?=\s+[^\s=:,;)|])|["']\s*${ variables }${ word }${ runArgument }`,
);
// the program itself in quotes, by its path
const shellQuotedPath = new RegExp(
  String.raw`(["'])[\w$~{}./-]*\/(?:node|npx)\1\s+["']?[\w$~./-]`,
);
// a shell line inside code: node, then a script's path or a shell variable
const shellInCode = new RegExp(
  String.raw`(?<![\w./@-])${ word }\s+(?:-\S+\s+)*(?:"\$|\$[\w@*]|[\w.~/<-]*[\w>]\.[cm]?[jt]s\b)|["'\x60]npx\s+[\w@-]`,
);
// a line handed to a shell: after its -c, or an exec's own text past a separator
const handed = String.raw`(?:-[a-z]*c["'],\s*["'\x60]|\bexec(?:Sync)?\(\s*["'\x60])(?:[^"'\x60]*(?:[;&|]|\bexec\s)\s*)?${ variables }${ word }\s`;
const shellHanded = new RegExp(handed);
// a test's table holds such lines as data: there the call itself stands before it
const shellHandedInTest = new RegExp(
  String.raw`\b(?:spawn|spawnSync|execFile|execFileSync|Command|CommandContext)\(.*${ handed }`,
);
// a program named past the spawn's first word: a cmd or interpreter field, or behind a wrapper
const argvInTs = new RegExp(
  String.raw`\bcmd:\s*\[\s*["']${ word }["']|\binterpreter:\s*["']${ word }["']|["'](?:timeout|env|xargs|[^"']*gate-queue\.sh)["']\s*\)?,\s*\[[^\]]*["']${ word }["']`,
);
const spawners = 'spawn|spawnSync|exec|execSync|execFile|execFileSync|fork';
const spawnBy = (names: string) =>
  new RegExp(
    String.raw`\b(?:${ names })\(\s*\[?\s*['"\x60]${ word }(?:['"\x60]|\s)|\$\x60\s*${ word }\s`,
  );
const spawnInTest = spawnBy(spawners);
// our own wrappers; a test's fixture text holds the same names
const spawnInTs = spawnBy(`${ spawners }|run|runOrThrow`);
// a helper that takes its argv apart
const helperInTs = new RegExp(String.raw`\w\(["']${ word }["'],\s*\[`);
const spawnInPython = new RegExp(String.raw`\[\s*["']${ word }["']\s*,`);
const spawnInGo = new RegExp(
  String.raw`\b(?:Command|CommandContext|LookPath|runCommand|runCmd|cmdIn|run)\((?:(?:[\w.]+|"[^"]*"),\s*)*"${ word }"|\[\]string\{(?:[\w.]+,\s*)*"${ word }",\s*(?:[a-zA-Z]|"[^"]*\.[cm]?[jt]s")`,
);
// oxc-polish opens with a bun shebang; every other shim we install opens with node's. 📌 the oxfmt it starts names node: its two
// callers here, x lane commit and the edit hook, say `bun x --bun`
const launcher =
  /(?<!bun (?:--bun )?(?:\S*\/)?)node_modules\/\.bin\/(?!oxc-polish\b)[\w-]+/;
// `bun x` starts that shim on node too, `run.bun` or not: only its own --bun keeps it on bun
const packageRun = /\bbun(?:x| x)\s+(?!(?:-\S+\s+)*--bun\b)[\w@$"'-]/;
// a pattern that knows a command by the word node alone misses it once it says bun
const recogniser = /^(?!.*\bbun\b).*(?:\\b|\\s|[(|^])node(?:\\s|\\b|\|)/;
const shebang = /^#!.*\b(?:node|npx|tsx)\b/;

const isTest = (file: string) =>
  /\.test\.[jt]sx?$|_test\.go$|\/tests?\//.test(file);

// the lines a program could read as a command; a comment never starts one
const codeLines = (text: string, comment: RegExp) =>
  text
    .split('\n')
    .map((line, i) =>
      !(i === 0 && line.startsWith('#!')) && comment.test(line) ? '' : line,
    );

function rulesOf(
  file: string,
  first: string,
): { comment: RegExp; rules: RegExp[] } | null {
  const slashes = /^\s*(?:\/\/|\/?\*)/;
  // a step's name is a sentence, no command
  const hash = /^\s*(?:#|(?:- )?name:\s)/;
  if (/\.(?:[cm]?[jt]sx?)$/.test(file) || /^#!.*\bbun\b/.test(first))
    return {
      comment: slashes,
      rules:   isTest(file)
        ? [ spawnInTest, argvInTs, shellHandedInTest ]
        : [
            spawnInTs,
            helperInTs,
            argvInTs,
            shellHanded,
            shellInCode,
            launcher,
            recogniser,
          ],
    };
  if (file.endsWith('.go'))
    return {
      comment: slashes,
      rules:   isTest(file)
        ? [ spawnInGo, shellHandedInTest ]
        : [ spawnInGo, shellHanded, shellInCode, launcher, recogniser ],
    };
  if (/\.(?:json|jsonc)$/.test(file))
    return /(?:^|\/)(?:package|settings[\w.-]*|hooks|programs|keys|\.?mcp)\.json$/.test(
      file,
    )
      ? {
          comment: slashes,
          rules:   [ /"(?:command|[\w:.-]+)":\s*".*/, launcher, packageRun ],
        }
      : null;
  if (file.endsWith('.py'))
    return { comment: hash, rules: [ spawnInPython, launcher, recogniser ] };
  if (file.endsWith('.plist'))
    return {
      comment: /^\s*<!--.*-->\s*$/,
      rules:   [
        new RegExp(String.raw`<string>${ word }<\/string>`),
        new RegExp(
          String.raw`<string>(?:[^<]*(?:&amp;|[;|]|\bexec\s|\benv\s)\s*)?${ variables }${ word }\s`,
        ),
        launcher,
      ],
    };
  if (
    /\.(?:sh|bash|zsh|ya?ml)$/.test(file) ||
    !/\.[\w-]+$/.test(path.basename(file))
  )
    return {
      comment: hash,
      rules:   [
        shellStart,
        shellQuotedPath,
        /:\s+(?:['"])?(?:\S*\/)?(?:node|npx)\s+\S/,
        launcher,
        packageRun,
        recogniser,
      ],
    };

  return null;
}

// a json value is a shell line when its key runs one
function jsonStarts(line: string) {
  const value = /^\s*"[^"]+":\s*"((?:[^"\\]|\\.)*)"/.exec(line)?.[ 1 ];

  return (
    /^\s*"command":\s*"(?:\S*\/)?(?:node|npx)"/.test(line) ||
    (value !== undefined && shellStart.test(value))
  );
}

export function nodeStarts(file: string, text: string): string[] {
  if (/\0/.test(text)) return [];
  const [ first = '' ] = text.split('\n', 1);
  const found = shebang.test(first) ? [ first ] : [];
  const read = rulesOf(file, first);
  if (!read) return found;
  const lines = codeLines(text, read.comment);
  const isJson = file.endsWith('.json');

  lines.forEach((line, i) => {
    // a call's first word may sit on its next line or two
    const call = /[([{]\s*$/.test(line)
      ? `${ line } ${ (lines[ i + 1 ] ?? '').trim() } ${ (lines[ i + 2 ] ?? '').trim() }`
      : line;
    if (
      isJson
        ? jsonStarts(line) || launcher.test(line) || packageRun.test(line)
        : read.rules.some((rule) => rule.test(call))
    )
      found.push(call.trim());
  });

  return found;
}

// a call written whole here reads as a real spawn with no timeout to git-fixture.test.ts
const callOf = (name: string) => `${ name }Sync(`;

const planted: readonly (readonly [
  what: string,
  file: string,
  line: string,
])[] = [
  [
    'a package script',
    'package.json',
    '    "mods:live": "node ./mods/live.ts",',
  ],
  [
    'a package script past another command',
    'package.json',
    '    "a": "cd x && npx tsc",',
  ],
  [
    'a shell hook',
    'a/hooks/a.sh',
    '\thit=$(node "$(dirname "$0")/check.ts" <<<"$input" 2>/dev/null)',
  ],
  [ 'a shell hook, behind a variable', 'a.sh', 'if X=1 node "$cover"; then' ],
  [ 'a shell line under a timeout', 'a.sh', 'timeout 20 node a.ts' ],
  [ 'node by its path', 'a.sh', '/opt/homebrew/bin/node a.ts' ],
  [ 'node by its path in quotes', 'a.sh', '"$HOME/bin/node" a.ts' ],
  [
    'a settings hook',
    '.claude/settings.json',
    '            "command": "node /Users/dima/frame/a.ts --hook",',
  ],
  [
    'a settings hook behind a wrapper',
    '.claude/settings.json',
    `  "command": "/f/fork-guard.sh main-only -- 'node /f/a.ts'",`,
  ],
  [ 'a ts spawn', 'a.ts', `  const r = ${ callOf('spawn') }'node', [ script ]);` ],
  [
    'a ts spawn, its program on the next line',
    'a.ts',
    `  const r = ${ callOf('spawn') }\n    'node',\n    [ script ],\n  );`,
  ],
  [ 'a bun spawn', 'a.ts', `  Bun.${ callOf('spawn') }[ 'npx', 'tsc' ]);` ],
  [
    'a ts spawn in a test',
    'a.test.ts',
    `  ${ callOf('execFile') }'node', [ script ]);`,
  ],
  [
    'a shell line inside ts',
    'a.ts',
    '  \'mkdir "$2" || exit 0; timeout 20 node "$1" --flyway\';',
  ],
  [
    'a line a script prints for an agent',
    'a.ts',
    '  `run it: node script/a.ts ${ id }`',
  ],
  [ 'a go spawn', 'a.go', '\tcmd := exec.CommandContext(ctx, "node", args...)' ],
  [ 'a go lookup', 'a.go', '\tbin, err := exec.LookPath("node")' ],
  [
    'a go argv',
    'a.go',
    '\targs := append([]string{gateCopyRun, "node", suite}, rest...)',
  ],
  [ 'a plist', 'a.plist', '        <string>/opt/homebrew/bin/node</string>' ],
  [
    'a plist, one string',
    'a.plist',
    '        <string>/opt/homebrew/bin/npx -y a@1</string>',
  ],
  [ 'a ci step', '.github/workflows/ci.yml', '        run: node script/a.ts' ],
  [ 'a ci step’s own line', '.github/workflows/ci.yml', '          npx --yes a' ],
  [
    'a commit hook',
    'lefthook.yaml',
    '      run: test -f a || exit 0; script/index-run.sh node a.ts',
  ],
  [
    'a launcher in a script',
    'a.sh',
    'exec "$dir/node_modules/.bin/turbo" "$@"',
  ],
  [ 'a launcher in go', 'a.go', '\tbin := "node_modules/.bin/eslint"' ],
  [
    'a package run with no --bun',
    'lefthook.yaml',
    '      run: bun x --no-install oxlint --quiet {staged_files}',
  ],
  [
    'a package with a bun shebang, run with no --bun',
    'lefthook.yaml',
    '      run: bun x --no-install oxc-polish --check {staged_files}',
  ],
  [ 'a package run by a variable', 'a.sh', 'bunx "$tool" --fix' ],
  [ 'a variable’s default', 'a.sh', 'cmd=${RUN:-node a.ts}' ],
  [ 'a wrapper with flags', 'a.sh', 'timeout -k 5 20 node a.ts' ],
  [ 'env with a flag', 'a.sh', 'env -u X node a.ts' ],
  [
    'a wrapper script with a flag',
    'lefthook.yaml',
    '      run: script/gate-queue.sh --checkout node a.ts',
  ],
  [
    'a plist’s shell line',
    'a.plist',
    '    <string>exec node /Users/dima/frame/shelf-ledger/clean.ts --daily</string>',
  ],
  [ 'a cmd field', 'a.ts', "  Bun.spawn({ cmd: [ 'node', script ] });" ],
  [
    'a ts spawn behind a wrapper',
    'a.test.ts',
    `  ${ callOf('spawn') }'timeout', [ '20', 'node', script ]);`,
  ],
  [
    'a ts spawn through the test queue',
    'a.ts',
    `  ${ callOf('spawn') }\n    join(script, 'gate-queue.sh'),\n    [ '--long', 'node', suite ],\n  );`,
  ],
  [
    'a shell line handed over in a test',
    'a.test.ts',
    `  ${ callOf('spawn') }'zsh', [ '-fc', \`exec node \${ script }\` ]);`,
  ],
  [
    'an exec’s second command',
    'a.ts',
    `  ${ callOf('exec') }\`cd x && node \${ script }\`);`,
  ],
  [
    'a shell line in go',
    'a_test.go',
    '\texec.Command("sh", "-c", "node a.ts")',
  ],
  [
    'a go helper’s argv',
    'a.go',
    '\tcleared, _ := run(from, nil, "", "node", recorder, head)',
  ],
  [
    'a helper that spawns',
    'a.ts',
    "  const ended = spawnRun('node', [ script ]);",
  ],
  [
    'a pm2 interpreter',
    'ecosystem.config.cjs',
    "  interpreter: '/opt/homebrew/bin/node',",
  ],
  [ 'a look for node', 'a.sh', 'command -v node >/dev/null || exit 0' ],
  [ 'an mcp server', '.mcp.json', '      "command": "npx",' ],
  [ 'a python spawn', 'a.py', 'subprocess.run(["node", script])' ],
  [
    'a pattern that knows only node',
    'a.ts',
    '  /\\bnode\\s+\\S*pocket-add\\.ts/',
  ],
  [ 'a shebang', 'bin/tool', '#!/usr/bin/env node' ],
  [ 'a shebang in ts', 'a.ts', '#!/usr/bin/env node' ],
];

test.each(planted)('%s that starts node is found', (_what, file, line) => {
  expect(nodeStarts(file, line)).toHaveLength(1);
});

test.each([
  [ 'a comment', 'a.sh', 'x=1\n# node a.ts once ran here' ],
  [ 'an import', 'a.ts', "import { join } from 'node:path';" ],
  [ 'a variable', 'a.ts', 'const under = node.type ? [ node ] : [];' ],
  [ 'types', 'a.ts', '/// <reference types="node" />' ],
  [ 'a word in a list', 'a.ts', "  'node'," ],
  [
    'a version word',
    'a.ts',
    '  console.log(`in sync (node ${ major }, bun ${ version })`);',
  ],
  [ 'the engines field', 'package.json', '    "node": ">=26.15.0"' ],
  [ 'bun', 'package.json', '    "a": "bun ./a.ts",' ],
  [
    'a package run under bun',
    'lefthook.yaml',
    '      run: bun x --bun --no-install oxlint --quiet {staged_files}',
  ],
  [ 'its flags the other way', 'a.sh', 'bun x --no-install --bun oxlint' ],
  [ 'a launcher under bun', 'a.sh', 'bun --bun node_modules/.bin/turbo run' ],
  [
    'a launcher with a bun shebang',
    'a.sh',
    'node_modules/.bin/oxc-polish a.ts',
  ],
  [ 'a seed’s report line', 'a.sh', '        line node "done" "v26 via fnm"' ],
  [ 'a case word', 'a.sh', '    node) echo suite ;;' ],
  [ 'a sentence in quotes', 'a.sh', '  say "node is missing"' ],
  [
    'a step’s name',
    '.github/workflows/ci.yml',
    '      - name: node setup here',
  ],
  [ 'a case list', 'a.sh', '        python3 | node | *.py) return 0 ;;' ],
  [
    'a pattern that knows both',
    'a.py',
    'TRIED = re.compile(r"(?:x|bun|node)\\s")',
  ],
  [ 'a list of words', 'a.go', '\theads = []string{"node", "go", "git"}' ],
  [
    'a comment in a bun tool',
    'bin/tool',
    '#!/usr/bin/env bun\n * no build on purpose: node 24 reads it',
  ],
  [ 'a go variable', 'a.go', '\tfor _, node := range nodes {' ],
  [
    'a test’s fixture text',
    'a.test.ts',
    "    [ 'an sdk script', 'node paid.ts' ],",
  ],
])('%s is no start', (_what, file, line) => {
  expect(nodeStarts(file, line)).toEqual([]);
});

test('no command of ours starts node or npx, outside the kept list', () => {
  const found = trackedFiles(root)
    .filter(
      (file) =>
        !skipped.test(file) && file !== 'script/lib/node-starts.test.ts',
    )
    .flatMap((file) => {
      const at = path.join(root, file);
      if (!statSync(at, { throwIfNoEntry: false })?.isFile()) return [];

      return nodeStarts(file, readFileSync(at, 'utf8')).map((line) => ({
        file,
        line,
      }));
    });
  const isKept = (row: Kept, start: { file: string; line: string }) =>
    row.at === start.file && start.line.includes(row.has);

  expect(
    found
      .filter((start) => !kept.some((row) => isKept(row, start)))
      .map((start) => `${ start.file }: ${ start.line }`),
    'start it with bun, or give it a row in kept with its reason',
  ).toEqual([]);
  expect(
    kept
      .filter((row) => !found.some((start) => isKept(row, start)))
      .map((row) => `${ row.at }: ${ row.has }`),
    'a kept row whose line is gone',
  ).toEqual([]);
});

/* Types */
type Kept = { at: string; has: string; why: string };
