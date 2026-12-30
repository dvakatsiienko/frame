import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  lutimesSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, expect, test } from 'vitest';

import { gitEnv } from '../script/lib/git-fixture.ts';
import { LAST_CLEAN, SHELF_IN_FRAME } from './table.ts';

const CLEAN = join(import.meta.dirname, 'clean.ts');
let base = '';
let home = '';
const at = (path: string) => join(home, path);
const put = (path: string, text = 'x', days = 0) => {
  mkdirSync(join(at(path), '..'), { recursive: true });
  writeFileSync(at(path), text);
  const then = new Date(Date.now() - days * 86_400_000 - 60_000);
  utimesSync(at(path), then, then);
  utimesSync(join(at(path), '..'), then, then);
};
const git = (dir: string, ...args: string[]) => {
  const run = spawnSync('git', args, {
    cwd:      at(dir),
    encoding: 'utf8',
    env:      gitEnv(),
    timeout:  10_000,
  });
  if (run.status !== 0) throw new Error(run.stderr);
};
// a program of the same name, first on PATH: no test reaches the real Trash, linear or process list
const fake = (name: string, body: string) => {
  mkdirSync(join(base, 'bin'), { recursive: true });
  writeFileSync(join(base, 'bin', name), `#!/bin/bash\n${ body }\n`);
  chmodSync(join(base, 'bin', name), 0o755);
};
const env = () => ({
  ...gitEnv(),
  PATH:               `${ base }/bin:${ process.env.PATH }`,
  SHELF_LEDGER_FRAME: at('frame'),
  SHELF_LEDGER_HOME:  home,
});
const clean = (...args: string[]) => {
  const run = spawnSync('bun', [ CLEAN, ...args ], {
    encoding: 'utf8',
    env:      env(),
    timeout:  20_000,
  });

  return { code: run.status, out: run.stdout + run.stderr };
};
const trashed = () =>
  existsSync(join(base, 'trash'))
    ? readdirSync(join(base, 'trash')).sort()
    : [];
const lane = (name: string, text: string, days = 15) =>
  put(`.local/state/x/lanes/${ name }/lane-plan.md`, text, days);
const SHELF = `frame/${ SHELF_IN_FRAME }`;
const LOOKS = '.local/state/looks';
const TEMP = 'private/tmp/claude-501/s';
const LANES = '.local/state/x/lanes';
// a whole tree, as untouched for `days`
const aged = (path: string, days: number) => {
  const then = new Date(Date.now() - days * 86_400_000 - 60_000);

  for (const name of [
    '.',
    ...readdirSync(at(path), { encoding: 'utf8', recursive: true }),
  ])
    lutimesSync(join(at(path), name), then, then);
};

beforeEach(() => {
  // lsof names real paths, and this mac's temp folder is behind a link
  base = realpathSync(mkdtempSync(join(tmpdir(), 'shelf-ledger-clean.')));
  home = join(base, 'home');
  mkdirSync(at(SHELF), { recursive: true });
  mkdirSync(at('.claude'), { recursive: true });
  symlinkSync(at(SHELF), at('.claude/shelf'));
  git('frame', 'init', '-q');
  fake('trash', `mkdir -p ${ base }/trash && mv "$@" ${ base }/trash/`);
  fake(
    'lsof',
    `echo n/dev/null; ${ [
      `${ LOOKS }/held/shot.png`,
      `${ TEMP }/105/a`,
      `${ LANES }/half-open/his-data-held/a`,
    ]
      .map((path) => `echo n${ at(path) }`)
      .join('; ') }; exit 1`,
  );
  // FRM-1 is closed, FRM-2 open, no other is answered for
  fake(
    'x',
    'echo \'{"data":{"tickets":[{"id":"FRM-1","stateType":"completed"},{"id":"FRM-2","stateType":"unstarted"}]}}\'',
  );
  put(
    `${ SHELF }/threads.json`,
    JSON.stringify({
      threads: [
        {
          cwd:       '/nowhere',
          lane:      'parked',
          name:      'parked thread',
          sessionId: 'sid-parked',
        },
      ],
    }),
  );
  put(
    `${ SHELF }/lanes.json`,
    JSON.stringify({
      lanes: [
        {
          plan:  '~/.local/state/x/lanes/running/lane-plan.md',
          title: 'running lane',
        },
        {
          endedAt: 1,
          plan:    '~/.local/state/x/lanes/closed/lane-plan.md',
          title:   'ended',
        },
      ],
    }),
  );

  put(`${ LOOKS }/old/shot.png`, 'x', 15);
  put(`${ LOOKS }/young/shot.png`, 'x', 13);
  put(`${ LOOKS }/held/shot.png`, 'x', 40);
  put(`${ LOOKS }/of-sid-parked/shot.png`, 'x', 40);
  put(`${ SHELF }/events/2026-01-01/row.json`, 'x', 31);
  put(`${ SHELF }/handoffs/old.md`, 'x', 90);
  put(`${ SHELF }/flawlog/old.md`, 'x', 31);
  put('frame/docs/research/old.md', 'x', 400);
  git('frame', 'add', '-A', '--', `${ SHELF_IN_FRAME }/flawlog`, 'docs');
  put('.local/state/fnm_multishells/old/link', 'x', 90);

  lane('closed', 'FRM-1');
  lane('running', 'FRM-1');
  lane('parked', 'FRM-1');
  lane('unread', 'FRM-3');
  lane('half-open', 'FRM-1, then FRM-2');
  lane('no-ticket', 'a plan with no id');
  put('.local/state/x/lanes/retro-only/retro.md', 'on FRM-1', 15);
  lane('open-in-spec', 'FRM-1, spec ~/frame/.scratch/spec-of-it/spec.md');
  put('frame/.scratch/spec-of-it/spec.md', 'FRM-1 FRM-2', 15);
  lane('spec-gone', 'FRM-1, spec .scratch/gone/spec.md');

  lane('touched', 'FRM-1', 3);
  lane('lower-case', 'FRM-1, then frm-2');
  lane('open-in-issue', 'FRM-1');
  put('.local/state/x/lanes/open-in-issue/issues/02.md', 'FRM-2', 15);
  lane('with-patch', 'FRM-1');
  put('.local/state/x/lanes/with-patch/WIP.PATCH.gz', 'x', 15);
  lane('named-by-running', 'FRM-1');
  put(
    '.local/state/x/lanes/running/notes.md',
    'the measures sit in ~/.local/state/x/lanes/named-by-running.',
    15,
  );
  lane('named-by-loose', 'FRM-1');
  put(
    'frame/.scratch/look-card.md',
    'see ~/.local/state/x/lanes/named-by-loose/a.tsv',
    15,
  );
  symlinkSync('/nowhere.md', at('frame/.scratch/dangling.md'));
  lane('named-in-git', 'FRM-1');
  put('frame/x/AGENTS.md', 'see ~/.local/state/x/lanes/named-in-git/notes.md');
  put(
    'frame/docs/research/history.md',
    'once in ~/.local/state/x/lanes/closed/lane-plan.md',
  );
  git('frame', 'add', '--', 'x', 'docs');
  lane('with-tree', 'FRM-1');
  lane('with-bare', 'FRM-1');

  for (const [ path, ...flags ] of [
    [ 'with-tree/tree' ],
    [ 'with-bare/repo.git', '--bare' ],
  ] as const) {
    mkdirSync(at(`.local/state/x/lanes/${ path }`));
    git(`.local/state/x/lanes/${ path }`, 'init', '-q', ...flags);
  }
});

test('without its flag it lists the aged look, the closed lane and the halt’s flawlog, and moves nothing', () => {
  const { code, out } = clean();
  expect(code).toBe(0);
  expect(
    out.match(/^.* would go: .*$/gm)?.map((line) => line.split(' ')[ 1 ]),
  ).toEqual([ '~/.local/state/looks/old', '~/.local/state/x/lanes/closed' ]);
  expect(out).toMatch(/flawlog\/old\.md is the halt’s to delete/);
  expect(trashed()).toEqual([]);
});

test('with its flag only those two are in the Trash; each thing kept is named with why', () => {
  const { code, out } = clean('--apply');
  expect(code).toBe(0);
  expect(trashed()).toEqual([ 'closed', 'old' ]);

  for (const [ name, why ] of [
    [ 'held', /a program holds it open/ ],
    [ 'of-sid-parked', /parked thread is live/ ],
    [ 'running', /running lane/ ],
    [ 'parked', /parked thread is on it/ ],
    [ 'unread', /FRM-3 could not be read/ ],
    [ 'half-open', /FRM-2 is open/ ],
    [ 'no-ticket', /no ticket claims it/ ],
    [ 'retro-only', /no ticket claims it/ ],
    [ 'open-in-spec', /FRM-2 is open/ ],
    [ 'spec-gone', /a spec that is not there/ ],
    [ 'touched', /touched 3 days ago/ ],
    [ 'lower-case', /FRM-2 is open/ ],
    [ 'open-in-issue', /FRM-2 is open/ ],
    [ 'with-patch', /WIP\.PATCH\.gz may hold work/ ],
    [ 'named-by-running', /lanes\/running points at it/ ],
    [ 'named-by-loose', /look-card\.md points at it/ ],
    [ 'named-in-git', /x\/AGENTS\.md points at it/ ],
    [ 'with-tree', /a checkout is in it/ ],
    [ 'with-bare', /a git repo is in it/ ],
  ] as const) {
    const line = out.split('\n').find((l) => l.includes(`/${ name } stays`));
    expect(line, name).toMatch(why);
  }

  for (const path of [
    `${ SHELF }/events/2026-01-01`,
    `${ SHELF }/handoffs/old.md`,
    `${ SHELF }/flawlog/old.md`,
    'frame/docs/research/old.md',
    '.local/state/fnm_multishells/old',
    `${ LOOKS }/young`,
  ])
    expect(existsSync(at(path)), path).toBe(true);
});

test('a temp folder goes after 3 days, unless something in it is new, held, a live thread’s or unsaved', () => {
  put(
    '.claude/projects/p/sid-parked.jsonl',
    'Scratchpad: /private/tmp/claude-501/s/104/scratchpad',
  );
  git('frame', 'commit', '-q', '--allow-empty', '-m', 'saved');

  for (const id of [ '101', '102', '103', '104', '105' ]) put(`${ TEMP }/${ id }/a`);
  put(`${ TEMP }/102/scratchpad/deep/er/a`);
  put(`${ TEMP }/103/scratchpad/loose.diff`);

  for (const id of [ '106', '107', '108' ])
    git('.', 'clone', '-q', 'frame', `${ TEMP }/${ id }/repo`);
  git(`${ TEMP }/107/repo`, 'commit', '-q', '--allow-empty', '-m', 'only here');
  put(`${ TEMP }/108/repo/new.txt`);

  for (const id of [ '101', '102', '103', '104', '105', '106', '107', '108' ])
    aged(`${ TEMP }/${ id }`, 3);
  put(`${ TEMP }/102/scratchpad/deep/er/a`, 'new', 2);
  const { out } = clean();

  expect(
    out
      .match(/claude-501\/s\/\d+(?= would go)/g)
      ?.map((m) => m.slice(-3))
      .sort(),
  ).toEqual([ '101', '103', '106' ]);
  expect(out).not.toMatch(/s\/102/);
  expect(out).toMatch(/s\/104 stays: parked thread is live and uses it/);
  expect(out).toMatch(/s\/105 stays: a program holds it open/);
  expect(out).toMatch(/s\/107 stays: repo holds a commit neither/);
  expect(out).toMatch(/s\/108 stays: repo has uncommitted changes/);
});

test('in a temp repo a commit is saved only if a real repo’s ref reaches it; a bundle and a helper’s naming keep too', () => {
  put('.claude/projects/p/sid-parked.jsonl');
  put(
    '.claude/projects/p/sid-parked/subagents/agent-1.jsonl',
    '/private/tmp/claude-501/s/207/scratchpad',
  );
  git('frame', 'commit', '-q', '--allow-empty', '-m', 'saved');
  const repo = (id: string) => `${ TEMP }/${ id }/repo`;
  const commit = (id: string) =>
    git(repo(id), 'commit', '-q', '--allow-empty', '-m', `only in ${ id }`);

  for (const id of [ '201', '203', '204' ])
    git('.', 'clone', '-q', 'frame', repo(id));
  put(`${ repo('201') }/tracked.txt`);
  git(repo('201'), 'add', 'tracked.txt');
  git(repo('201'), 'stash', '-q');
  git('frame', 'worktree', 'add', '-q', '--detach', at(repo('202')));
  commit('202');
  commit('203');
  git(repo('203'), 'reset', '-q', '--hard', 'HEAD~1');
  commit('204');
  git('.', 'init', '-q', 'projects/bytes');
  git('projects/bytes', 'fetch', '-q', at(repo('204')), 'HEAD:refs/heads/kept');
  git('.', 'init', '-q', repo('205'));
  put(`${ TEMP }/206/work.bundle`);
  put(`${ TEMP }/207/a`);
  put(`${ TEMP }/notes/a`);

  for (const id of [ '201', '202', '203', '204', '205', '206', '207', 'notes' ])
    aged(`${ TEMP }/${ id }`, 3);
  const { out } = clean();

  expect(
    out
      .match(/claude-501\/s\/\d+(?= would go)/g)
      ?.map((m) => m.slice(-3))
      .sort(),
  ).toEqual([ '204', '205' ]);

  for (const id of [ '201', '202', '203' ])
    expect(out).toMatch(new RegExp(`s/${ id } stays: repo holds a commit`));
  expect(out).toMatch(/s\/206 stays: work\.bundle may hold work/);
  expect(out).toMatch(/s\/207 stays: parked thread is live and uses it/);
  expect(out).not.toMatch(/s\/notes/);
});

test('a transcript uses its own folder and what a tool was given, not what it was shown or said', () => {
  const path = (id: number) => `/private/tmp/claude-501/s/${ id }/scratchpad`;
  const said = (type: string, part: object) =>
    JSON.stringify({ message: { content: [ part ] }, type });
  put(
    '.claude/projects/p/sid-parked.jsonl',
    [
      JSON.stringify({
        attachment: { snapshot: { scratchpadDirectory: path(301) } },
        type:       'attachment',
      }),
      said('assistant', { input: { command: path(302) }, type: 'tool_use' }),
      said('user', { content: path(303), type: 'tool_result' }),
      said('assistant', { text: path(304), type: 'text' }),
      `{"half": "${ path(305) }`,
    ].join('\n'),
  );

  for (const id of [ 301, 302, 303, 304, 305 ]) {
    put(`${ TEMP }/${ id }/a`);
    aged(`${ TEMP }/${ id }`, 3);
  }

  expect(
    clean()
      .out.match(/claude-501\/s\/\d+(?= would go)/g)
      ?.map((m) => m.slice(-3))
      .sort(),
  ).toEqual([ '303', '304' ]);
});

test('a linked worktree is not held by what the main repo’s logs alone keep', () => {
  put('.claude/projects/p/sid-parked.jsonl');
  git('frame', 'commit', '-q', '--allow-empty', '-m', 'saved');
  git('frame', 'commit', '-q', '--allow-empty', '-m', 'dropped');
  git('frame', 'reset', '-q', '--hard', 'HEAD~1');
  git('frame', 'worktree', 'add', '-q', '--detach', at(`${ TEMP }/401/tree`));
  aged(`${ TEMP }/401`, 3);
  expect(clean().out).toMatch(/s\/401 would go/);
});

test('with no live thread listed, no temp folder goes', () => {
  put(`${ SHELF }/threads.json`, '{"threads":[]}');
  put(`${ TEMP }/101/a`);
  aged(`${ TEMP }/101`, 30);
  expect(clean().out).toMatch(/s\/101 stays: no live thread is listed/);
});

test('a live thread with no transcript keeps every temp folder', () => {
  put('.claude/projects/p/another.jsonl');
  put(`${ TEMP }/101/a`);
  aged(`${ TEMP }/101`, 30);
  expect(clean().out).toMatch(/s\/101 stays: .*parked thread has none/);
});

test('of a lane’s data copies the newest 2 stay, an older one goes unless held', () => {
  for (const [ name, days ] of [
    [ 'copy-before-new', 1 ],
    [ 'his-data-second', 2 ],
    [ 'his-data-held', 3 ],
    [ 'copy-before-old', 4 ],
  ] as const) {
    put(`${ LANES }/half-open/${ name }/a`, 'x', days);
    put(`${ LANES }/closed/${ name }/a`, 'x', 15);
  }
  aged(`${ LANES }/closed`, 15);
  // newer inside than any copy: the folder's own time still ranks it last
  const old = at(`${ LANES }/half-open/copy-before-old`);
  put(`${ LANES }/half-open/copy-before-old/deep/new`);
  const then = new Date(Date.now() - 4 * 86_400_000);
  utimesSync(old, then, then);
  const { out } = clean();

  expect(out.match(/lanes\/\S+(?= would go)/g)).toEqual([
    'lanes/closed',
    'lanes/half-open/copy-before-old',
  ]);
  expect(out).toMatch(/his-data-held stays: a program holds it open/);
});

const tempAndCopies = () => {
  put('.claude/projects/p/sid-parked.jsonl');

  for (const id of [ '101', '102' ]) {
    put(`${ TEMP }/${ id }/a`);
    aged(`${ TEMP }/${ id }`, 3);
  }

  for (const days of [ 1, 2, 3 ])
    put(`${ LANES }/half-open/copy-before-${ days }/a`, 'x', days);
};

test('with its flag an old temp folder and an old copy go to the Trash', () => {
  tempAndCopies();
  expect(clean('--apply').code).toBe(0);
  expect(trashed()).toEqual([ '101', '102', 'closed', 'copy-before-3', 'old' ]);
});

test('what is written to or opened after the listing stays', () => {
  tempAndCopies();
  // the first call is the listing's own
  fake(
    'lsof',
    `if [ -e ${ base }/listed ]; then touch ${ at(`${ TEMP }/101/new`) }; echo n${ at(`${ LANES }/half-open/copy-before-3/a`) }; fi
touch ${ base }/listed; echo n/dev/null; exit 1`,
  );
  const { code, out } = clean('--apply');
  expect(code).toBe(0);
  expect(out).toMatch(/s\/101 stays: it changed after it was listed/);
  expect(out).toMatch(/copy-before-3 stays: a program holds it open/);
  expect(trashed()).toContain('102');
  expect(trashed()).not.toContain('101');
  expect(trashed()).not.toContain('copy-before-3');
});

test('the daily run cleans with no hand, and leaves how it ended, a break included', () => {
  const last = () =>
    JSON.parse(readFileSync(at(LAST_CLEAN.slice(2)), 'utf8')) as object;
  // the job's own line, its flag on, through the shell launchd starts (-f: his zshenv would put the real x first)
  const run = spawnSync('zsh', [ '-fc', `exec bun ${ CLEAN } --daily --apply` ], {
    encoding: 'utf8',
    env:      env(),
    timeout:  20_000,
  });
  expect(run.status).toBe(0);
  expect(trashed()).toEqual([ 'closed', 'old' ]);
  expect(last()).toMatchObject({ isGreen: true });
  fake('lsof', 'exit 1');
  clean('--daily', '--apply');
  expect(last()).toMatchObject({ isGreen: false });
});

test.each([
  [ 'the process list', () => fake('lsof', 'exit 1') ],
  [ 'a list cut short', () => fake('lsof', 'echo n/dev/null; kill -9 $$') ],
  [ 'the threads', () => put(`${ SHELF }/threads.json`, '{ half') ],
  [ 'the lanes’ cards', () => put(`${ SHELF }/lanes.json`, '{ half') ],
])('%s unread: nothing is moved, and it is red', (_, breakIt) => {
  breakIt();
  expect(clean('--apply').code).not.toBe(0);
  expect(trashed()).toEqual([]);
});

test('linear unread: no lane goes; a trash that refuses is red', () => {
  fake('x', 'exit 1');
  fake('trash', 'exit 1');
  const { code, out } = clean('--apply');
  expect(code).toBe(1);
  expect(out).toMatch(/🔴 ~\/\.local\/state\/looks\/old did not go/);
  expect(out).not.toMatch(/lanes\/closed (went|did not)/);
  expect(existsSync(at('.local/state/x/lanes/closed'))).toBe(true);
});
