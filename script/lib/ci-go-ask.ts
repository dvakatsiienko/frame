// ci's first job: reads GitHub's runs and the two trees, asks ci-go-reach.ts, writes the answer and the run's summary.
// it runs before any install, so it imports nothing from node_modules. it lives in script/lib, so its own change reaches the Go tests
import { spawnSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';

import { goReach, newestGreen } from './ci-go-reach.ts';
import { turboAt } from './piece-suites.ts';

const FILES_SHOWN = 20;
const {
  GITHUB_API_URL,
  GITHUB_OUTPUT = '',
  GITHUB_REPOSITORY,
  GITHUB_STEP_SUMMARY = '',
  GITHUB_TOKEN,
} = process.env;

// push alone: a fork's pull request from a branch it named main also reads as main's
const base = newestGreen(await runsOf('ci.yml', '&event=push&status=success'));
const changed = base ? changedSince(base) : undefined;
const { files, go, reason } = goReach({
  base,
  changed,
  nightRuns: await runsOf('x-go-night.yml'),
  turbo:     turboAt('HEAD'),
});

const summary = [
  `### Go tests: ${ go }`,
  '',
  `${ reason }.`,
  '',
  `- compared with: ${ base ?? 'nothing' }`,
  `- files that differ: ${ changed?.length ?? 'not known' }`,
  ...files.slice(0, FILES_SHOWN).map((file) => `- decided by \`${ file }\``),
  ...(files.length > FILES_SHOWN
    ? [ `- and ${ files.length - FILES_SHOWN } more` ]
    : []),
  '',
].join('\n');
console.log(summary);
appendFileSync(GITHUB_STEP_SUMMARY, summary);
// last, so a run that broke on the way leaves no answer
appendFileSync(GITHUB_OUTPUT, `go=${ go }\n`);

// an answer that never came is an empty one, which the rule reads as not known
async function runsOf(workflow: string, filter = '') {
  const url = `${ GITHUB_API_URL }/repos/${ GITHUB_REPOSITORY }/actions/workflows/${ workflow }/runs?branch=main&per_page=10${ filter }`;
  try {
    const answer = await fetch(url, {
      headers: { authorization: `Bearer ${ GITHUB_TOKEN }` },
      signal:  AbortSignal.timeout(20_000),
    });
    if (answer.ok) return await answer.text();
    console.error(`ci-go-ask: ${ workflow }: HTTP ${ answer.status }`);
  } catch (error) {
    console.error(`ci-go-ask: ${ workflow }: ${ error }`);
  }

  return '';
}

function changedSince(sha: string) {
  // ci's checkout holds one commit, so the other tree is fetched by its name. a depth asked of a whole repo would cut its history, for
  // every worktree of it
  const isShallow =
    git('rev-parse', '--is-shallow-repository')?.trim() === 'true';
  const depth = isShallow ? [ '--depth=1' ] : [];
  const fetched = git('fetch', '-q', ...depth, 'origin', sha);
  const compared =
    fetched === undefined
      ? undefined
      : // a rename shows both its paths: a file that left the list changed it too
        git('diff', '--name-only', '--no-renames', '-z', sha, 'HEAD');

  return compared?.split('\0').filter(Boolean);
}

function git(...args: string[]) {
  const { status, stderr, stdout } = spawnSync('git', args, {
    encoding:  'utf8',
    maxBuffer: 64 * 1024 * 1024,
    timeout:   60_000,
  });
  if (status === 0) return stdout;
  console.error(`ci-go-ask: git ${ args[ 0 ] }: ${ stderr.trim() }`);

  return undefined;
}
