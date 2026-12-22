import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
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
  PATH:         `${ base }/bin:${ process.env.PATH }`,
  PLACES_FRAME: at('frame'),
  PLACES_HOME:  home,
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
const lane = (name: string, text: string) =>
  put(`.local/state/x/lanes/${ name }/lane-plan.md`, text, 3);
const SHELF = `frame/${ SHELF_IN_FRAME }`;
const LOOKS = '.local/state/looks';

beforeEach(() => {
  // lsof names real paths, and this mac's temp folder is behind a link
  base = realpathSync(mkdtempSync(join(tmpdir(), 'places-clean.')));
  home = join(base, 'home');
  mkdirSync(at(SHELF), { recursive: true });
  mkdirSync(at('.claude'), { recursive: true });
  symlinkSync(at(SHELF), at('.claude/shelf'));
  git('frame', 'init', '-q');
  fake('trash', `mkdir -p ${ base }/trash && mv "$@" ${ base }/trash/`);
  fake(
    'lsof',
    `echo n/dev/null; echo n${ at(`${ LOOKS }/held/shot.png`) }; exit 1`,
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
  lane('open-in-spec', 'FRM-1, spec ~/frame/.scratch/spec-of-it/spec.md');
  put('frame/.scratch/spec-of-it/spec.md', 'FRM-1 FRM-2', 3);
  lane('spec-gone', 'FRM-1, spec .scratch/gone/spec.md');

  for (const name of [ 'uncommitted', 'unmerged' ]) {
    lane(name, 'FRM-1');
    const tree = `.local/state/x/lanes/${ name }/tree`;
    mkdirSync(at(tree));
    git(tree, 'init', '-q');
    git(tree, 'commit', '-q', '--allow-empty', '-m', 'one');
    git(tree, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  }
  put('.local/state/x/lanes/uncommitted/tree/new.ts');
  git(
    '.local/state/x/lanes/unmerged/tree',
    'commit',
    '-q',
    '--allow-empty',
    '-m',
    'two',
  );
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
    [ 'open-in-spec', /FRM-2 is open/ ],
    [ 'spec-gone', /a spec that is not there/ ],
    [ 'uncommitted', /uncommitted files/ ],
    [ 'unmerged', /commits main does not/ ],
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
