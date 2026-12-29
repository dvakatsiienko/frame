import { spawnSync } from 'node:child_process';
import {
  appendFileSync,
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { beforeEach, expect, test } from 'vitest';

import { gitEnv } from '../script/lib/git-fixture.ts';
import {
  mapText,
  SHELF_FOLDERS,
  SHELF_IN_FRAME,
  SHELF_PLACES,
} from './table.ts';

const MOVE = join(import.meta.dirname, 'move.ts');
const SHELF = `frame/${ SHELF_IN_FRAME }`;
const BUN = spawnSync('bash', [ '-c', 'command -v bun' ], {
  encoding: 'utf8',
  timeout:  10_000,
}).stdout.trim();
const JOB = 'com.dima.x-hang-heal';
const CODE = 'frame/x/reader.ts';
const GONE = 'frame/x/gone.ts';
const AREAS = 'frame/home/.claude/plugin-x/mods/x-mod-stash/orbit-areas.txt';
let base = '';
let home = '';
const at = (path: string) => join(home, path);
const put = (path: string, text: string) => {
  mkdirSync(dirname(at(path)), { recursive: true });
  writeFileSync(at(path), text);
};
const read = (path: string) => readFileSync(at(path), 'utf8');
const git = (...args: string[]) => {
  const run = spawnSync('git', args, {
    cwd:      at('frame'),
    encoding: 'utf8',
    env:      gitEnv(),
    timeout:  10_000,
  });
  if (run.status !== 0) throw new Error(run.stderr);

  return run.stdout.trim();
};
const fake = (name: string, body: string) => {
  mkdirSync(join(base, 'bin'), { recursive: true });
  writeFileSync(join(base, 'bin', name), `#!/bin/bash\n${ body }\n`);
  chmodSync(join(base, 'bin', name), 0o755);
};
const running = (...commands: string[]) =>
  fake(
    'ps',
    [ 'launchd', ...commands ]
      .map((command, i) => `echo "  ${ i + 1 } 0 ${ command }"`)
      .join('\n'),
  );
const move = (...args: string[]) => {
  const run = spawnSync('bun', [ MOVE, ...args ], {
    encoding: 'utf8',
    env:      {
      ...gitEnv(),
      PATH:               `${ base }/bin:${ process.env.PATH }`,
      SHELF_LEDGER_FRAME: at('frame'),
      SHELF_LEDGER_HOME:  home,
    },
    timeout: 20_000,
  });

  return { code: run.status, out: run.stdout + run.stderr };
};
const isFolder = (name: string) => !/\.[a-z]+$/.test(name);
// every file under the home but git's own and what the move writes for itself, with its bytes
const files = () => {
  const found: Record<string, string> = {};
  const walk = (dir: string) => {
    for (const e of readdirSync(at(dir), { withFileTypes: true })) {
      const path = `${ dir }/${ e.name }`;
      if (e.name === '.git') continue;
      if (e.isDirectory()) walk(path);
      else found[ path ] = read(path);
    }
  };
  walk('frame');

  return found;
};
const calls = () =>
  readFileSync(join(base, 'calls'), 'utf8').trim().split('\n');

beforeEach(() => {
  base = realpathSync(mkdtempSync(join(tmpdir(), 'shelf-ledger-move.')));
  home = join(base, 'home');
  put(`${ SHELF }/comms-log.jsonl`, 'case 1\n');
  put(`${ SHELF }/jev/vet.json`, '{}\n');
  put(`${ SHELF }/orbit-areas.txt`, 'mods\n');
  put(`${ SHELF }/hooks/hook.sh`, 'old path\n');
  put(CODE, 'old path\n');
  put(GONE, 'old path\n');
  put('frame/.gitignore', '*\n');
  symlinkSync(
    at(SHELF),
    join((mkdirSync(at('.claude')), home), '.claude/shelf'),
  );
  git('init', '-q', '-b', 'main');
  git('add', '-f', '-A');
  git('commit', '-qm', 'today');
  git('checkout', '-q', '-b', 'codie/FRM-777-shelf-places');

  for (const [ from, to ] of [
    [ `${ SHELF }/comms-log.jsonl`, `${ SHELF }/logs/comms-log.jsonl` ],
    [ `${ SHELF }/jev/vet.json`, 'frame/script/jev/vet.json' ],
    [ `${ SHELF }/orbit-areas.txt`, AREAS ],
  ] as const) {
    mkdirSync(dirname(at(to)), { recursive: true });
    renameSync(at(from), at(to));
  }
  put(CODE, 'new path\n');
  put(GONE, 'new path\n');
  put(`${ SHELF }/hooks/hook.sh`, 'new path\n');
  put(`${ SHELF }/MAP.md`, mapText());
  git('add', '-f', '-A');
  git('commit', '-qm', 'the new paths');
  git('checkout', '-q', 'main');

  // one of every entry the table knows, and what a dead program leaves beside a file
  for (const { at: place } of SHELF_PLACES) {
    const name = basename(place);
    if (isFolder(name)) put(`${ SHELF }/${ name }/deep/row.jsonl`, `in ${ name }`);
    else if (!existsSync(at(`${ SHELF }/${ name }`)))
      put(`${ SHELF }/${ name }`, `of ${ name }`);
  }
  put(`${ SHELF }/jev/spend.log`, 'spent');
  put(`${ SHELF }/.lanes.json.42.tmp`, 'half');
  put(`${ SHELF }/.DS_Store`, 'finder');

  put(`frame/schedule/jobs/x-hang-heal/${ JOB }.plist`, 'writes the shelf');
  put('frame/schedule/jobs/x-speak/com.dima.x-speak.plist', 'speaks');
  mkdirSync(at('Library/LaunchAgents'), { recursive: true });
  mkdirSync(join(base, 'loaded'));

  for (const label of [ JOB, 'com.dima.x-speak' ]) {
    symlinkSync(
      at(`frame/schedule/jobs/${ label.slice(9) }/${ label }.plist`),
      at(`Library/LaunchAgents/${ label }.plist`),
    );
    writeFileSync(join(base, 'loaded', label), '');
  }
  put('.config/herdr-app/mods/x-herdr-glide/main.js', '');
  put('frame/home/.config/herdr-app/mods/x-herdr-glide/mod.json', '{}');

  running();
  const log = `echo "$(basename "$0") $* · job $([ -e ${ base }/loaded/${ JOB } ] && echo on || echo off)" >> ${ base }/calls`;
  fake(
    'launchctl',
    `name=$(basename "\${3:-$2}" .plist)
case $1 in
print) [ -e ${ base }/loaded/$name ] ; exit ;;
bootout) rm ${ base }/loaded/$name ;;
bootstrap) touch ${ base }/loaded/$name ;;
esac
${ log }`,
  );
  fake('x', log);
  // the move runs in the real bun, its steps in this one
  fake('bun', `[ "$1" = run ] || exec "${ BUN }" "$@"\n${ log }`);
});

test.each([
  [ 'a thread', 'claude --session-id 1', /the thread / ],
  [
    'a background session',
    '/Users/me/.local/share/claude/versions/2.1.354 --bg-worker',
    /the thread /,
  ],
  [
    'a watch script',
    '/bin/bash /f/_clio/.claude/hooks/watch-pr.sh --watch',
    /watch script watch-pr\.sh/,
  ],
  [
    'herdr',
    '/Applications/Herdr.app/Contents/MacOS/Herdr',
    /herdr’s window .*close it/,
  ],
  [
    'a desktop thread',
    '/Users/me/Library/Application Support/Claude/claude-code/2/claude.app/Contents/MacOS/claude --print',
    /the thread /,
  ],
  [ 'x', '/f/x/go/bin/x-pushed lane push --apply', /x at work .*lane push/ ],
  [ 'a program on the shelf', 'tail -f /h/.claude/shelf/x', /on the shelf/ ],
])('%s alone stops it, named, and nothing moved', (_what, command, line) => {
  running(command);
  const before = files();
  const { code, out } = move('--apply');
  expect(out).toMatch(line);
  expect(code).toBe(2);
  expect(files()).toEqual(before);
  expect(existsSync(join(base, 'calls'))).toBe(false);
});

test.each([
  [ 'an entry with no row', () => put(`${ SHELF }/stray`, 'x'), /go: stray/ ],
  [ 'unsaved code', () => put(CODE, 'mine\n'), /unsaved.*x\/reader\.ts/ ],
  [
    'a file git holds and the disk does not',
    () => renameSync(at(`${ SHELF }/comms-log.jsonl`), join(base, 'gone')),
    /unsaved.*comms-log\.jsonl/,
  ],
  [
    'a line main changed too',
    () => {
      put(CODE, 'older path\n');
      git('commit', '-qam', 'main moved on');
    },
    /both changed x\/reader\.ts\. ask codie/,
  ],
])('%s stops it before anything moved', (_what, spoil, line) => {
  spoil();
  const before = files();
  const { code, out } = move('--apply');
  expect(out).toMatch(line);
  expect(code).toBe(2);
  expect(files()).toEqual(before);
});

test('off main it refuses, the way back too', () => {
  move('--apply');
  git('checkout', '-q', '-b', 'other');
  const before = files();
  const { code, out } = move('--undo');
  expect(out).toMatch(/not on main/);
  expect(code).toBe(2);
  expect(files()).toEqual(before);
});

test('each entry goes where its row says with its bytes, and comes back with what was written since', () => {
  // a line clio had not committed yet
  appendFileSync(at(`${ SHELF }/comms-log.jsonl`), 'case 2\n');
  // and one in a file the commit edits
  appendFileSync(at(`${ SHELF }/hooks/hook.sh`), 'mine\n');
  const before = files();
  const moved = move('--apply');
  expect(moved.out).toMatch(/the shelf has moved/);

  expect(readdirSync(at(SHELF)).sort()).toEqual(
    [ '.DS_Store', 'MAP.md', ...SHELF_FOLDERS.map((f) => f.name) ].sort(),
  );
  const after = files();
  const homeOf = (path: string) => {
    const name = path.slice(SHELF.length + 1).split('/')[ 0 ] ?? '';
    if (name === '.lanes.json.42.tmp') return `${ SHELF }/fleet/${ name }`;
    const row = SHELF_PLACES.find((p) => basename(p.at) === name);
    if (!path.startsWith(SHELF) || !row) return path;

    return (
      row.next.replace('~/.claude/shelf', SHELF).replace('~/', '') +
      path.slice(SHELF.length + 1 + name.length)
    );
  };
  const expected = Object.fromEntries(
    Object.entries(before).map(([ path, text ]) => [ homeOf(path), text ]),
  );
  expect(after).toEqual({
    ...expected,
    [ CODE ]:                       'new path\n',
    [ GONE ]:                       'new path\n',
    [ `${ SHELF }/MAP.md` ]:        mapText(),
    [ `${ SHELF }/hooks/hook.sh` ]: 'new path\nmine\n',
  });

  // the one job on the shelf slept from first to last, the other never
  expect(calls()).toEqual([
    `launchctl bootout gui/${ process.getuid?.() }/${ JOB } · job off`,
    'x lane push --apply · job off',
    'bun run sline:build · job off',
    expect.stringMatching(
      /^x lane commit --bump x --push .*bump\.txt · job off$/,
    ),
    'bun run herdr-mods:land x-herdr-glide --now · job off',
    expect.stringMatching(
      /^launchctl bootstrap .*x-hang-heal\.plist · job on$/,
    ),
  ]);

  appendFileSync(at(`${ SHELF }/logs/comms-log.jsonl`), 'case 3\n');
  put(`${ SHELF }/fleet/new.json`, 'new');
  put(`${ SHELF }/board/events/deep/new.jsonl`, 'new');
  put('frame/script/jev/flow.log', 'new');
  const back = move('--undo');
  expect(back.out).toMatch(/the shelf is as it was/);
  expect(files()).toEqual({
    ...before,
    [ `${ SHELF }/comms-log.jsonl` ]:       'case 1\ncase 2\ncase 3\n',
    [ `${ SHELF }/events/deep/new.jsonl` ]: 'new',
    [ `${ SHELF }/jev/flow.log` ]:          'new',
    [ `${ SHELF }/new.json` ]:              'new',
  });
  expect(existsSync(at('frame/script/jev'))).toBe(false);
});

test.each([
  [ 'the copy', 'cp', 'exit 1' ],
  [ 'a changed byte', 'cp', '/bin/cp "$@"; echo changed >> "$3/threads.json"' ],
  [ 'the plugin', 'x', 'exit 1' ],
])(
  'a run stopped at %s names the way back, and it leads back',
  (_step, name, body) => {
    const before = files();
    fake(name, body);
    const { code, out } = move('--apply');
    expect(out).toMatch(/stopped here\. the way back: .* --undo/);
    expect(code).toBe(1);
    fake(name, name === 'cp' ? '/bin/cp "$@"' : 'exit 0');
    expect(move('--undo').out).toMatch(/the shelf is as it was/);
    expect(files()).toEqual(before);
    expect(existsSync(join(base, 'loaded', JOB))).toBe(true);
  },
);

test('a run that stopped is taken back before another starts, so its jobs are not forgotten', () => {
  fake('cp', 'exit 1');
  move('--apply');
  fake('cp', '/bin/cp "$@"');
  const again = move('--apply');
  expect(again.out).toMatch(/take it back first/);
  expect(again.code).toBe(2);
  move('--undo');
  expect(existsSync(join(base, 'loaded', JOB))).toBe(true);
});

test('unsaved lines outlive a run killed while its commit lands, on the way there and back', () => {
  const real = spawnSync('bash', [ '-c', 'command -v git' ], {
    encoding: 'utf8',
    timeout:  10_000,
  }).stdout.trim();
  // the whole run dies: in the merge, that has taken a file away and brought none, then after it
  const dies = (body: string) =>
    fake(
      'git',
      `[ "$1" = merge ] || exec ${ real } "$@"; ${ body }\nkill -9 $PPID`,
    );
  const log = () => `${ SHELF }/comms-log.jsonl`;
  appendFileSync(at(log()), 'case 2\n');
  const before = files();
  dies(`mv ${ at(`${ SHELF }/hooks/hook.sh`) } ${ join(base, 'cut') }`);
  expect(move('--apply').code).not.toBe(0);
  expect(read(log())).toBe('case 1\n');
  fake('git', `exec ${ real } "$@"`);
  expect(move('--undo').out).toMatch(/as it was/);
  expect(files()).toEqual(before);

  move('--apply');
  dies(`${ real } "$@"`);
  move('--undo');
  expect(read(log())).toBe('case 1\n');
  fake('git', `exec ${ real } "$@"`);
  expect(move('--undo').out).toMatch(/as it was/);
  expect(files()).toEqual(before);
  expect(git('log', '--format=%s').match(/taken back/g)).toHaveLength(1);
});

test('on the way back a name met twice keeps both, and finder’s own files stop nothing', () => {
  move('--apply');
  put(`${ SHELF }/board/.DS_Store`, 'finder');
  put(`${ SHELF }/fleet/.DS_Store`, 'finder');
  put(`${ SHELF }/threads.json`, 'a stale program');
  put(`${ SHELF }/events/deep/late.jsonl`, 'late');
  expect(move('--undo').out).toMatch(/threads\.json\.was-there/);
  expect([
    read(`${ SHELF }/threads.json`),
    read(`${ SHELF }/threads.json.was-there`),
    read(`${ SHELF }/events/deep/row.jsonl`),
    read(`${ SHELF }/events/deep/late.jsonl`),
  ]).toEqual([ 'of threads.json', 'a stale program', 'in events', 'late' ]);
  expect(existsSync(at(`${ SHELF }/.DS_Store.was-there`))).toBe(false);
});

test('what main changed since the move stays, on the very lines the move had changed too', () => {
  move('--apply');
  put(CODE, 'new path, with an edit\n');
  put(`${ SHELF }/hooks/hook.sh`, 'newer path\n');
  put(`${ SHELF }/MAP.md`, `${ mapText() }a note\n`);
  put(AREAS, 'every line of it\nis another now\n');
  git('rm', '-q', '-f', GONE.slice(6));
  put('frame/x/late.ts', "read('shelf/fleet/new.json')\n");
  // something still on the old path wrote there while the moved file grew
  appendFileSync(at(`${ SHELF }/logs/comms-log.jsonl`), 'case 2\n');
  put(`${ SHELF }/comms-log.jsonl`, 'a stale program\n');
  git('add', '-f', 'x/late.ts', `${ SHELF_IN_FRAME }/comms-log.jsonl`);
  git('add', '-f', CODE.slice(6), AREAS.slice(6), `${ SHELF_IN_FRAME }/MAP.md`);
  git('commit', '-qam', 'main moved on');
  const { out } = move('--undo');
  expect(out).toMatch(/the shelf is as it was/);
  // both changed one word: main's stays, and is said
  expect(out.match(/(?<=🟡 ).*(?= changed on main| still)/g)).toEqual([
    `${ SHELF_IN_FRAME }/comms-log.jsonl.was-there`,
    `${ SHELF_IN_FRAME }/hooks/hook.sh`,
    'x/late.ts:1',
  ]);
  expect([
    read(CODE),
    read(`${ SHELF }/hooks/hook.sh`),
    read(`${ SHELF }/comms-log.jsonl`),
    read(`${ SHELF }/comms-log.jsonl.was-there`),
    read(`${ SHELF }/orbit-areas.txt`),
    existsSync(at(AREAS)),
    existsSync(at(GONE)),
    existsSync(at(`${ SHELF }/MAP.md`)),
  ]).toEqual([
    'old path, with an edit\n',
    'newer path\n',
    'case 1\ncase 2\n',
    'a stale program\n',
    'every line of it\nis another now\n',
    false,
    false,
    false,
  ]);
  expect(git('status', '--porcelain', '-uno')).toBe('');
});
