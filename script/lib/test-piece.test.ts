import { execFileSync, spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect, test } from 'vitest';

import { commitsOf, rowsOfRewrite } from './commit-ledger.ts';
import { gitEnv } from './git-fixture.ts';

const root = join(import.meta.dirname, '../..');

// a repo whose queue only runs its command and whose clean clone notes the sha and the suites it was given
function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'test-piece-'));
  const repo = join(dir, 'repo');
  const env = { ...gitEnv(), X_STATE: join(dir, 'state') };
  const write = (path: string, text: string) => {
    mkdirSync(join(repo, dirname(path)), { recursive: true });
    writeFileSync(join(repo, path), text, { mode: 0o755 });
  };
  mkdirSync(join(repo, 'script/lib'), { recursive: true });

  for (const file of [
    'commit-ledger-record.ts',
    'test-piece.ts',
    'lib/commit-ledger.ts',
    'lib/commit-paths.ts',
    'lib/piece-suites.ts',
    'lib/memory-only.sh',
  ])
    copyFileSync(join(root, 'script', file), join(repo, 'script', file));
  write('script/gate-queue.sh', '#!/bin/bash\nshift\nexec "$@"\n');
  write(
    'script/suites-in-clean-clone.sh',
    `#!/bin/bash\necho "$*" >>"${ dir }/ran"\n[ ! -e "${ dir }/red" ]\n`,
  );
  write(
    'turbo.json',
    JSON.stringify({
      globalDependencies: [ 'bun.lock' ],
      tasks:              {
        '//#gate:test-a':            { inputs: [ 'a/**', '!a/out/**' ] },
        '//#gate:test-b':            { inputs: [ 'b/**', 'b/read-by-b.md' ] },
        '//#gate:test-hotkey-chord': { inputs: [ 'swift/**' ] },
        '//#gate:test-rest':         {},
        '//#typecheck':              { inputs: [ '**' ] },
      },
    }),
  );
  const git = (...args: string[]) =>
    execFileSync('git', args, {
      cwd:      repo,
      encoding: 'utf8',
      env:      gitEnv(),
      timeout:  10_000,
    }).trim();
  git('init', '-q');
  git('add', '-A');
  git('commit', '-q', '-m', 'base');
  const commit = (path: string, owner?: string) => {
    write(path, 'x\n');
    git('add', '-A');
    git('commit', '-q', '-m', path);
    const sha = git('rev-parse', 'HEAD');
    if (owner) {
      mkdirSync(env.X_STATE, { recursive: true });
      writeFileSync(
        join(env.X_STATE, 'commit-ledger.tsv'),
        `t\t${ sha }\tmade\t${ owner }\n`,
        { flag: 'a' },
      );
    }

    return sha;
  };
  const piece = (session: string) =>
    spawnSync(
      'bun',
      [ join(repo, 'script/test-piece.ts'), '--session', session ],
      {
        cwd:      repo,
        encoding: 'utf8',
        env,
        timeout:  10_000,
      },
    );
  const ran = () =>
    existsSync(join(dir, 'ran'))
      ? readFileSync(join(dir, 'ran'), 'utf8').trim().split('\n')
      : [];

  const record = (event: string, session: string, ...rest: string[]) =>
    spawnSync(
      'bun',
      [ join(repo, 'script/commit-ledger-record.ts'), event, ...rest ],
      {
        cwd:     repo,
        env:     { ...env, CLAUDE_CODE_SESSION_ID: session },
        timeout: 10_000,
      },
    );
  const ledger = () =>
    commitsOf(readFileSync(join(env.X_STATE, 'commit-ledger.tsv'), 'utf8'));

  return { commit, dir, env, git, ledger, piece, ran, record, repo, write };
}

test("a piece runs only the suites its own commits reach, once, on its newest commit, a peer's left out", () => {
  const { commit, piece, ran } = fixture();
  commit('a/one.ts', 'A');
  commit('b/one.ts', 'B');
  const newest = commit('a/two.ts', 'A');
  commit('b/two.ts', 'B');
  expect(piece('A').status).toBe(0);
  expect(ran()).toEqual([ `${ newest } gate:test-a gate:test-rest` ]);
  // A's green proved nothing of B's, and A owes nothing more
  piece('A');
  piece('B');
  expect(
    ran()
      .slice(1)
      .map((line) => line.slice(41)),
  ).toEqual([ 'gate:test-b gate:test-rest' ]);
});

test('prose a suite reads as data runs that suite, any other prose none', () => {
  const { commit, piece, ran } = fixture();
  commit('b/guide.md', 'B');
  expect(piece('B').stdout).toContain('no suite, only prose changed');
  commit('a/testdata/ticket.md', 'A');
  const named = commit('b/read-by-b.md', 'A');
  piece('A');
  expect(ran()).toEqual([ `${ named } gate:test-a gate:test-b gate:test-rest` ]);
  const rules = commit('b/AGENTS.md', 'A');
  piece('A');
  expect(ran().at(-1)).toBe(`${ rules } gate:test-b gate:test-rest`);

  for (const linted of [
    'home/.claude/rules/tone.md',
    'home/.claude/rules-lazy/tone.md',
    'home/.claude/output-styles/tone.md',
    'home/.claude/plugin-x/mods/x-mod-stash/GLOSSARY.md',
    '_crow/steers.md',
    'c/fixtures/ticket.md',
    'home/.claude/plugin-x/skills/a/references/b.md',
    '_clio/plugin-clio/skills/a/SKILL.md',
  ]) {
    const sha = commit(linted, 'A');
    piece('A');
    expect(ran().at(-1), linted).toBe(`${ sha } gate:test-rest`);
  }
});

test('a red piece proves nothing, so the next run takes the same commits', () => {
  const { commit, dir, piece, ran } = fixture();
  commit('a/one.ts', 'A');
  writeFileSync(join(dir, 'red'), '');
  expect(piece('A').status).not.toBe(0);
  rmSync(join(dir, 'red'));
  piece('A');
  expect(ran()).toHaveLength(2);
});

test("commits on another branch, or under a cleared thread's old id, are never told as proven", () => {
  const { commit, git, piece, ran } = fixture();
  git('switch', '-q', '-c', 'side');
  const side = commit('a/one.ts', 'A');
  git('switch', '-q', '-');
  const away = piece('A');
  expect(away.status).toBe(2);
  expect(away.stdout).toContain(side.slice(0, 8));
  commit('b/one.ts', 'B');
  const cleared = piece('C');
  expect(cleared.status).toBe(2);
  expect(cleared.stderr).toContain('--session B (1 commits)');
  expect(ran()).toEqual([]);
});

test("a commit keeps its own session and its owed mark when a peer's lands before its hook runs", () => {
  const { env, git, ledger, record, write } = fixture();
  const land = (path: string, session: string) => {
    write(path, 'x\n');
    git('add', '-A');
    record('making', session);
    const tree = git('write-tree');
    git('commit', '-q', '-m', path);

    return { sha: git('rev-parse', 'HEAD'), tree };
  };
  const mine = land('a/one.ts', 'A');
  mkdirSync(join(env.X_STATE, 'owed-trees'), { recursive: true });
  writeFileSync(join(env.X_STATE, 'owed-trees', mine.tree), 'cut');
  const peer = land('b/one.ts', 'B');
  record('made', 'A');
  record('made', 'B');
  expect(ledger()).toEqual(
    new Map([
      [ peer.sha, { isOwed: false, isProven: false, owners: new Set([ 'B' ]) }],
      [ mine.sha, { isOwed: true, isProven: false, owners: new Set([ 'A' ]) }],
    ]),
  );
  // a commit dima typed lands before A's late hook: it stays nobody's
  const dimas = land('c/one.ts', '');
  record('made', '');
  record('made', 'A');
  expect(ledger().get(dimas.sha)?.owners).toEqual(new Set());
  // a commit that undoes the last one holds an older commit's tree
  git('rm', '-q', 'c/one.ts');
  record('making', 'A');
  git('commit', '-q', '-m', 'undone');
  expect(record('made', 'A').status).toBe(0);
  expect(ledger().get(git('rev-parse', 'HEAD'))?.owners).toEqual(
    new Set([ 'A' ]),
  );
  // GitHub's green on a head clears what it holds and owes, whoever owns it; a commit that owed nothing stays its session's to prove
  record('green', 'B', peer.sha);
  expect([ mine, peer ].map(({ sha }) => ledger().get(sha)?.isProven)).toEqual([
    true,
    false,
  ]);
});

test.each([ 'swift/a.swift', 'home/.claude/plugin-x/mods/x-mod-a/hooks/a.ts' ])(
  "GitHub's green leaves a commit of %s owed: only this mac tests it",
  (path) => {
    const { commit, env, ledger, record } = fixture();
    const sha = commit(path, 'A');
    writeFileSync(
      join(env.X_STATE, 'commit-ledger.tsv'),
      `t\t${ sha }\towed\tA\n`,
      { flag: 'a' },
    );
    record('green', 'B', sha);
    expect(ledger().get(sha)?.isProven).toBe(false);
  },
);

test("a real rebase keeps each commit's session, through the repo's own hook lines", () => {
  const { commit, env, git, ledger, repo, write } = fixture();
  copyFileSync(join(root, 'lefthook.yaml'), join(repo, 'lefthook.yaml'));
  copyFileSync(
    join(root, 'script/lib/lefthook-rc.sh'),
    join(repo, 'script/lib/lefthook-rc.sh'),
  );
  const base = git('rev-parse', 'HEAD');
  commit('a/one.ts', 'A');
  git('switch', '-q', '-c', 'peer', base);
  commit('b/one.ts', 'B');
  git('switch', '-q', '-');

  for (const hook of [ 'post-commit', 'post-rewrite' ])
    write(
      `.git/hooks/${ hook }`,
      `#!/bin/sh\nexec "${ join(root, 'node_modules/.bin/lefthook') }" run ${ hook } --no-auto-install "$@"\n`,
    );
  const rebased = spawnSync('git', [ 'rebase', '-q', 'peer' ], {
    cwd:      repo,
    encoding: 'utf8',
    env:      { ...gitEnv(), CLAUDE_CODE_SESSION_ID: 'C', X_STATE: env.X_STATE },
    timeout:  20_000,
  });
  expect(rebased.status, rebased.stderr).toBe(0);
  expect(ledger().get(git('rev-parse', 'HEAD'))?.owners).toEqual(
    new Set([ 'A' ]),
  );
});

test('a commit with no session on record is named by the piece it sits in', () => {
  const { commit, piece } = fixture();
  const first = commit('b/zero.ts');
  commit('a/one.ts', 'A');
  const nobody = commit('b/one.ts');
  commit('a/two.ts', 'A');
  const later = commit('b/two.ts');
  const { stdout } = piece('A');
  expect(stdout).toContain(`${ first.slice(0, 8) } b/zero.ts`);
  expect(stdout).toContain(`${ nobody.slice(0, 8) } b/one.ts`);
  expect(stdout).toContain(`${ later.slice(0, 8) } b/two.ts`);
});

test.each([
  [ 'an amend adds the one who amended', 'amend', 'a n\n', [ 'A', 'C' ]],
  [
    'a rebase keeps the owner, never the one who ran it',
    'rebase',
    'a n\n',
    [ 'A' ],
  ],
  [ 'a squash keeps every owner', 'rebase', 'a n\nb n\n', [ 'A', 'B' ]],
  [ "a rebase of nobody's commit gives it to nobody", 'rebase', 'x n\n', []],
])('%s', (_name, kind, pairs, owners) => {
  const before = 't\ta\tmade\tA\nt\tb\tmade\tB\nt\tn\tmade\tC\n';
  const rows = rowsOfRewrite(kind, pairs, commitsOf(before)).map(
    ({ event, session, sha }) => `t\t${ sha }\t${ event }\t${ session }\n`,
  );
  expect(
    [ ...(commitsOf(before + rows.join('')).get('n')?.owners ?? []) ].sort(),
  ).toEqual(owners);
});
