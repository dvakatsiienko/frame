import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, test } from 'vitest';

import { gitEnv } from '../script/lib/git-fixture.ts';
import {
  CLEAN_JOB,
  LAST_CLEAN,
  mapText,
  SHELF_IN_FRAME,
  SHELF_MAP,
  SHELF_PLACES,
} from './table.ts';

const CHECK = join(import.meta.dirname, 'check.ts');
const CLEAN = join(import.meta.dirname, 'clean.ts');
let home = '';
let frame = '';
let shelf = '';
const put = (path: string, text = 'x') => {
  mkdirSync(join(path, '..'), { recursive: true });
  writeFileSync(path, text);
};
const git = (...args: string[]) =>
  spawnSync('git', args, {
    cwd:      frame,
    encoding: 'utf8',
    env:      gitEnv(),
    timeout:  10_000,
  });
const env = () => ({
  ...gitEnv(),
  SHELF_LEDGER_FRAME: frame,
  SHELF_LEDGER_HOME:  home,
});
const check = (...args: string[]) => {
  const run = spawnSync('bun', [ CHECK, ...args ], {
    encoding: 'utf8',
    env:      env(),
    timeout:  10_000,
  });

  return { code: run.status, out: run.stdout + run.stderr };
};

// a home of its own for each test: a stray one leaves is red in the next
beforeEach(() => {
  home = join(mkdtempSync(join(tmpdir(), 'shelf-ledger-check.')), 'home');
  frame = join(home, 'frame');
  shelf = join(frame, SHELF_IN_FRAME);
  mkdirSync(join(home, '.claude'), { recursive: true });
  mkdirSync(shelf, { recursive: true });
  symlinkSync(shelf, join(home, '.claude/shelf'));
  git('init', '-q');
});

describe('at a commit, only what it adds or edits', () => {
  test('a stray file and folder on a mapped root are red and named with their place, a peer’s stray is not', () => {
    put(join(shelf, 'peer-dropped.json'));
    put(join(shelf, 'stray.log'));
    put(join(shelf, 'stray-folder/a.json'));
    put(join(frame, 'docs/loose.md'));
    put(join(shelf, 'reactions/stray.log'));
    git(
      'add',
      `${ SHELF_IN_FRAME }/stray.log`,
      `${ SHELF_IN_FRAME }/stray-folder`,
      'docs/loose.md',
      `${ SHELF_IN_FRAME }/reactions`,
    );
    const { code, out } = check('--staged');
    expect(code).toBe(1);
    expect(out).toMatch(/shelf\/stray\.log: .*~\/\.claude\/shelf\/logs/);
    expect(out).toMatch(/shelf\/stray-folder: .*~\/\.claude\/shelf\/board/);
    expect(out).toMatch(/docs\/loose\.md: .*docs\/research/);
    expect(out).not.toMatch(/peer-dropped|reactions/);
  });

  test('a new script is red with where it goes, in script/lib too; a test beside a known one is not', () => {
    put(join(frame, 'script/new-report.ts'));
    put(join(frame, 'script/lib/new-helper.ts'));
    put(join(frame, 'script/seed.test.sh'));
    put(join(frame, 'script/lib/print.test.ts'));
    git('add', 'script');
    const { code, out } = check('--staged');
    expect(code).toBe(1);
    expect(out).toMatch(/script\/new-report\.ts: .*the feature it serves/);
    expect(out).toMatch(/script\/lib\/new-helper\.ts: .*the feature it serves/);
    expect(out).not.toMatch(/seed|print/);
  });

  test('a root folder with no line on a front page is red, a line for a gone one too', () => {
    put(
      join(frame, 'README.md'),
      '## 🗺️ map\n\n- `docs/`, `home/` — two\n- `old/` — gone\n\n## next\n\n- `sub/` — not a root folder\n',
    );
    put(
      join(frame, 'AGENTS.md'),
      '## the folders at root\n\n- `docs/` — one\n- `home/` — two\n',
    );
    put(join(frame, 'docs/adr/a.md'));
    put(join(shelf, 'board/a.json'));
    git('add', 'README.md', 'AGENTS.md', 'docs/adr', SHELF_IN_FRAME);
    expect(
      check('--staged').out.match(/(README|AGENTS)\.md: \S+ \S+/g),
    ).toEqual([ 'README.md: old/ is' ]);
    put(join(frame, 'x/a.ts'));
    git('add', 'x/a.ts');
    expect(check('--staged').out).toMatch(/AGENTS\.md: x\/ needs one line/);
  });

  test('an edit of a stray already in git is not judged, nor is a folder the move will make', () => {
    put(join(frame, 'docs/committed-stray.md'));
    git('add', 'docs/committed-stray.md');
    git('commit', '-q', '-m', 'one');
    put(join(frame, 'docs/committed-stray.md'), 'edited');
    put(join(shelf, 'board/a.json'));
    git('add', 'docs/committed-stray.md', `${ SHELF_IN_FRAME }/board`);
    expect(check('--staged')).toEqual({
      code: 0,
      out:  expect.stringContaining('🟢') as string,
    });
  });

  test('a reader that goes, or stops naming its place, is red; one that still names it is green', () => {
    put(join(frame, 'x/go/pr.go'), 'nothing');
    put(join(frame, 'x/go/holds.go'), 'join(home, "holds")');
    put(
      join(frame, 'x/go/fleet_flow.go'),
      '// once "shelf/flawlog"\nread("flawlog-old")',
    );
    git('add', 'x');
    const { code, out } = check('--staged');
    expect(code).toBe(1);
    expect(out).toMatch(/flawlog: x\/go\/fleet_flow\.go no longer names it/);
    expect(out).not.toMatch(/holds/);
  });
});

describe('at the boot, the disk itself', () => {
  test('a loose file, folder and link are red, a file on its way and a known name are not', () => {
    put(join(shelf, 'peer-dropped.json'));
    put(join(shelf, 'stray-folder/a.json'));
    put(join(shelf, 'threads.json'));
    put(join(shelf, 'threads.json.12.sync'));
    symlinkSync('/nowhere', join(shelf, 'stray-link'));
    const { code, out } = check();
    expect(code).toBe(1);
    expect(out).toMatch(/shelf\/peer-dropped\.json: /);
    expect(out).toMatch(/shelf\/stray-folder: /);
    expect(out).toMatch(/shelf\/stray-link: /);
    expect(out).not.toMatch(/shelf\/threads\.json[^:]*: no row/);
  });

  test('a place over its cap is told by the check from the day the clean sized it', () => {
    put(join(shelf, 'band-presses/band.jsonl'), 'x'.repeat(6 << 20));
    expect(check().out).not.toMatch(/over its/);
    spawnSync('bun', [ CLEAN, '--daily' ], { env: env(), timeout: 20_000 });
    expect(check().out).toMatch(/band-presses: 6 MB, over its 5 MB/);
  });

  test('once the map is there, an old place that comes back is red with its new one and its writer', () => {
    put(join(shelf, SHELF_MAP));
    put(join(shelf, 'fleet/threads.json'));
    put(join(shelf, 'threads.json'));
    const { out } = check();
    expect(out).toMatch(
      /shelf\/threads\.json: its place is ~\/\.claude\/shelf\/fleet\/threads\.json now; .*x\/go\/thread\.go/,
    );
    expect(out).not.toMatch(/shelf\/(fleet|MAP\.md): no row/);
  });
});

test('once the daily clean may act, a failed or missing run is red; while it lists, it is not', () => {
  const job = (args: string) => {
    put(join(frame, CLEAN_JOB), `<string>exec bun clean.ts ${ args }</string>`);
  };
  const last = join(home, LAST_CLEAN.slice(2));
  const day = 86_400_000;
  job('--daily');
  expect(check().out).not.toMatch(/daily clean/);
  job('--daily --apply');
  expect(check().out).toMatch(/daily clean has never run/);
  put(last, JSON.stringify({ at: Date.now() - 3 * day, isGreen: true }));
  expect(check().out).toMatch(/last ran 3 days ago/);
  put(last, JSON.stringify({ at: Date.now(), isGreen: false }));
  expect(check().out).toMatch(/last daily clean failed/);
  put(last, JSON.stringify({ at: Date.now(), isGreen: true }));
  expect(check().out).not.toMatch(/daily clean/);
});

test('each shelf row has one place today and one after the move', () => {
  const at = SHELF_PLACES.map((row) => row.at);
  const next = SHELF_PLACES.map((row) => row.next);
  expect(new Set(at).size).toBe(at.length);
  expect(new Set(next).size).toBe(next.length);
});

test('the map on the shelf is the table’s, word for word', () => {
  const file = join(import.meta.dirname, '..', SHELF_IN_FRAME, SHELF_MAP);
  expect(readFileSync(file, 'utf8')).toBe(mapText());
});
