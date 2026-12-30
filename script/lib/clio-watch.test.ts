import { execFileSync } from 'node:child_process';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { gitEnv } from './git-fixture.ts';

// clio's two watches, run against a stub `gh`, `vercel` and `sleep` on PATH: `gh` answers from fixture json through
// the script's own --jq program, so the jq the script ships is what is tested
const HOOKS = resolve(import.meta.dirname, '../../_clio/.claude/hooks');

function bin(fixtures: Record<string, unknown>) {
  const dir = mkdtempSync(join(tmpdir(), 'clio-watch-'));
  mkdirSync(join(dir, '.claude/shelf'), { recursive: true });

  for (const [ name, value ] of Object.entries(fixtures))
    writeFileSync(join(dir, name), JSON.stringify(value));
  const stub = (name: string, body: string) => {
    writeFileSync(join(dir, name), `#!/bin/bash\n${ body }\n`);
    chmodSync(join(dir, name), 0o755);
  };
  stub(
    'gh',
    `F="${ dir }"; jqp=; prev=; for a in "$@"; do [ "$prev" = --jq ] && jqp=$a; prev=$a; done
case "$1 $2" in
  "pr list") src=prs.json ;;
  "run view") case " $* " in *" createdAt "*) echo 1791540000 ;; *) echo "2026-10-09T10:00:00Z to deploy: shop" ;; esac; exit 0 ;;
  "run list") case " $* " in *" --workflow "*) src=deploys.json ;; *) src=runs.json ;; esac ;;
  *) src=empty.json ;;
esac
[ -f "$F/$src" ] || echo '[]' > "$F/$src"
jq -r "$jqp" "$F/$src"`,
  );
  stub(
    'vercel',
    `case "$1" in ls) echo https://shop-x.vercel.app ;; inspect) case " $* " in *" --json "*) echo "{\\"createdAt\\":$(cat "${ dir }/deploy-created" 2>/dev/null || echo 1791540001000)}" ;; *) echo "  status   ● Ready" ;; esac ;; esac`,
  );
  stub('sleep', 'exit 0');

  return dir;
}

const run = (
  script: string,
  args: string[],
  dir: string,
  cwd = dir,
  standsS = '0',
) =>
  execFileSync('bash', [ join(HOOKS, script), ...args ], {
    cwd,
    encoding: 'utf8',
    env:      {
      ...process.env,
      HOME:              dir,
      PATH:              `${ dir }:${ process.env.PATH }`,
      WATCH_PR_STANDS_S: standsS,
    },
    timeout: 10_000,
  });

describe('watch-pr', () => {
  const conflicted = [
    {
      author:            { login: 'dvakatsiienko' },
      headRefOid:        'abcdef1234567890',
      mergeStateStatus:  'DIRTY',
      mergeable:         'CONFLICTING',
      number:            7,
      statusCheckRollup: [{ conclusion: 'SUCCESS' }],
      title:             'a coder pr',
      url:               'https://github.com/x/y/pull/7',
    },
  ];

  it('names a conflicted pr once per head', () => {
    const dir = bin({ 'prs.json': conflicted });
    const first = run('watch-pr.sh', [ '--once' ], dir);
    const second = run('watch-pr.sh', [ '--once' ], dir);
    expect([
      first.includes('frame#7 conflict on abcdef12'),
      second.includes('conflict'),
    ]).toEqual([ true, false ]);
  });

  it.each([
    [ 'a conflict', conflicted, undefined ],
    [
      'a red check',
      [
        {
          ...conflicted[ 0 ],
          mergeable:         'MERGEABLE',
          mergeStateStatus:  'BLOCKED',
          statusCheckRollup: [{ conclusion: 'FAILURE' }],
        },
      ],
      undefined,
    ],
    [
      'a ready head',
      [
        {
          ...conflicted[ 0 ],
          mergeable:        'MERGEABLE',
          mergeStateStatus: 'CLEAN',
        },
      ],
      'abcdef1234567890',
    ],
    [
      'a blocked head',
      [
        {
          ...conflicted[ 0 ],
          mergeable:        'MERGEABLE',
          mergeStateStatus: 'BLOCKED',
        },
      ],
      'abcdef1234567890',
    ],
  ])('%s is loud only once it stood half an hour', (_, prs, stamp) => {
    const dir = bin({ 'prs.json': prs });
    if (stamp)
      run(
        'watch-pr.sh',
        [ '--verified', 'dvakatsiienko/frame', '7', stamp ],
        dir,
      );
    const loud = () =>
      run('watch-pr.sh', [ '--once' ], dir, dir, '1800')
        .split('\n')
        .filter((l) => l.includes('frame#7 ') && !l.startsWith('~ ')).length;
    const early = [ loud(), loud() ];
    const file = join(dir, '.claude/shelf/seen/watch-pr-seen.json');
    writeFileSync(
      file,
      readFileSync(file, 'utf8').replaceAll(
        /@(\d{10})"/g,
        (_all, at) => `@${ Number(at) - 1801 }"`,
      ),
    );
    expect([ ...early, loud(), loud() ]).toEqual([ 0, 0, 1, 0 ]);
  });

  // the stub gh answers every repo with the same pr; the verified record is frame's
  const frameLines = (out: string) =>
    out.split('\n').filter((l) => l.includes('frame#7 '));
  const clean = [
    {
      ...conflicted[ 0 ],
      headRefOid:       'bbbbbbbb1234567890',
      mergeStateStatus: 'CLEAN',
      mergeable:        'MERGEABLE',
    },
  ];

  it('names a head past the verified one as an unverified delta, never ready', () => {
    const dir = bin({ 'prs.json': clean });
    run(
      'watch-pr.sh',
      [ '--verified', 'dvakatsiienko/frame', '7', 'aaaaaaaa' ],
      dir,
    );
    const lines = frameLines(run('watch-pr.sh', [ '--once' ], dir));
    expect([
      lines.filter((l) =>
        l.includes('verified aaaaaaaa, head bbbbbbbb: unverified delta'),
      ).length,
      lines.filter((l) => l.includes('ready')).length,
    ]).toEqual([ 1, 0 ]);
  });

  it('calls a pr ready when the verified head is the current one', () => {
    const dir = bin({ 'prs.json': clean });
    run(
      'watch-pr.sh',
      [ '--verified', 'dvakatsiienko/frame', '7', 'bbbbbbbb1234567890' ],
      dir,
    );
    const lines = frameLines(run('watch-pr.sh', [ '--once' ], dir));
    expect(lines.filter((l) => l.includes('ready to merge')).length).toBe(1);
  });

  it('calls a delta head ready once the verifier clears it', () => {
    const dir = bin({ 'prs.json': clean });
    const verify = (sha: string) =>
      run('watch-pr.sh', [ '--verified', 'dvakatsiienko/frame', '7', sha ], dir);
    verify('aaaaaaaa');
    run('watch-pr.sh', [ '--once' ], dir);
    verify('bbbbbbbb1234567890');
    const lines = frameLines(run('watch-pr.sh', [ '--once' ], dir));
    expect(lines.filter((l) => l.includes('ready to merge')).length).toBe(1);
  });

  it('wakes clio only on a stamped head that is green or blocked, a red check or a conflict', () => {
    const pr = {
      ...conflicted[ 0 ],
      mergeStateStatus: 'BLOCKED',
      mergeable:        'MERGEABLE',
    };
    const loud = (prs: unknown[], ...stamp: string[]) => {
      const dir = bin({ 'prs.json': prs });
      if (stamp.length)
        run(
          'watch-pr.sh',
          [ '--verified', 'dvakatsiienko/frame', '7', ...stamp ],
          dir,
        );

      return frameLines(run('watch-pr.sh', [ '--once' ], dir)).filter(
        (l) => !l.startsWith('~ '),
      ).length;
    };
    expect({
      blocked:        loud([ pr ]),
      blockedStamped: loud([ pr ], 'abcdef1234567890'),
      conflict:       loud(conflicted),
      delta:          loud(clean, 'aaaaaaaa'),
      red:            loud([{ ...pr, statusCheckRollup: [{ conclusion: 'FAILURE' }] }]),
      stamped:        loud(clean, 'bbbbbbbb1234567890'),
      unstamped:      loud(clean),
    }).toEqual({
      blocked:        0,
      blockedStamped: 1,
      conflict:       1,
      delta:          0,
      red:            1,
      stamped:        1,
      unstamped:      0,
    });
  });

  it('names clio as the verifier until a sixth sense clean replaces her', () => {
    const dir = bin({});
    const verify = (...by: string[]) =>
      run(
        'watch-pr.sh',
        [ '--verified', 'dvakatsiienko/frame', '7', 'aaaaaaaa', ...by ],
        dir,
      );
    const verifier = () =>
      JSON.parse(
        readFileSync(join(dir, '.claude/shelf/fleet/pr-verified.json'), 'utf8'),
      )[ 'dvakatsiienko/frame#7:by' ];
    verify('--by', 'clio');
    const named = verifier();
    verify();
    expect([ named, verifier() ]).toEqual([ 'clio', undefined ]);
  });

  it('refuses a verifier other than clio', () => {
    const dir = bin({});
    expect(() =>
      run(
        'watch-pr.sh',
        [ '--verified', 'dvakatsiienko/frame', '7', 'aaaaaaaa', '--by', 'codie' ],
        dir,
      ),
    ).toThrow(/usage/);
  });

  it('refuses a verified record without a sha', () => {
    const dir = bin({});
    expect(() =>
      run('watch-pr.sh', [ '--verified', 'dvakatsiienko/frame', '7' ], dir),
    ).toThrow(/usage/);
  });
});

describe('watch-deploy', () => {
  function repo(dir: string) {
    const git = (...args: string[]) =>
      execFileSync('git', args, {
        cwd:      dir,
        encoding: 'utf8',
        env:      gitEnv(),
        timeout:  10_000,
      }).trim();
    git('init', '-q');
    git(
      '-c',
      'user.name=t',
      '-c',
      'user.email=t@t',
      'commit',
      '-q',
      '--allow-empty',
      '-m',
      'x',
    );

    return git('rev-parse', 'HEAD');
  }
  const done = [
    { conclusion: 'success', name: 'ci', status: 'completed', url: 'u' },
  ];

  it('never reads a deploy older than the push as this push being Ready', () => {
    const dir = bin({ 'runs.json': done });
    const sha = repo(dir);
    writeFileSync(join(dir, 'deploy-created'), '1791539999000');
    writeFileSync(
      join(dir, 'deploys.json'),
      JSON.stringify([
        {
          conclusion:   'success',
          databaseId:   2,
          displayTitle: `deploy ${ sha }`,
          event:        'workflow_run',
          headSha:      'main',
          status:       'completed',
        },
      ]),
    );
    const out = run('watch-deploy.sh', [ sha, dir ], dir);
    expect(out).toContain('deploy shop: no terminal state');
    expect(out).not.toContain('→ Ready');
  });

  it('reads the workflow_run deploy by its «deploy <sha>» title', () => {
    const dir = bin({ 'runs.json': done });
    const sha = repo(dir);
    writeFileSync(
      join(dir, 'deploys.json'),
      JSON.stringify([
        {
          conclusion:   'skipped',
          databaseId:   1,
          displayTitle: 'deploy other',
          event:        'workflow_run',
          headSha:      'main',
          status:       'completed',
        },
        {
          conclusion:   'success',
          databaseId:   2,
          displayTitle: `deploy ${ sha }`,
          event:        'workflow_run',
          headSha:      'main',
          status:       'completed',
        },
      ]),
    );
    expect(run('watch-deploy.sh', [ sha, dir ], dir)).toContain(
      'deploy shop → Ready',
    );
  });

  it('never reports a skipped run as the deploy', () => {
    const dir = bin({ 'runs.json': done });
    const sha = repo(dir);
    writeFileSync(
      join(dir, 'deploys.json'),
      JSON.stringify([
        {
          conclusion:   'skipped',
          databaseId:   3,
          displayTitle: `deploy ${ sha }`,
          event:        'workflow_run',
          headSha:      'main',
          status:       'completed',
        },
      ]),
    );
    const out = run('watch-deploy.sh', [ sha, dir ], dir);
    expect([ out.includes('Ready'), out.includes('no Deploy run') ]).toEqual([
      false,
      true,
    ]);
  });
});
