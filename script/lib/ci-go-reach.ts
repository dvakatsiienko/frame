// does the commit under test reach the Go tests. an allow-list: only a finished compare with nothing on the list, under a green night
// run, says «not needed»; anything not known says «needed»
import type { turboAt } from './piece-suites.ts';
import { suitesReached } from './piece-suites.ts';

const SUITE = 'gate:test-x-go';
// what decides a Go half's run on GitHub and turbo.json does not name, since the Mac's own run never reads it so; and turbo.json, whose
// own list can't excuse a change of itself
const RUNNER_READS = [
  '.github/workflows/ci.yml',
  '.node-version',
  'package.json',
  'turbo.json',
];

export function goReach({
  base,
  changed,
  nightRuns,
  turbo,
}: Evidence): GoReach {
  const task = turbo.tasks[ `//#${ SUITE }` ];
  // a renamed task would match no file at all
  if (!task) return needed(`turbo.json has no task ${ SUITE }`);
  if (!base) return needed('GitHub named no green check of main');
  if (!changed) return needed(`the compare with ${ base } did not finish`);

  const alone = { ...turbo, tasks: { [ SUITE ]: task } };
  const files = changed.filter(
    (path) =>
      RUNNER_READS.includes(path) || suitesReached(alone, [ path ]).length > 0,
  );
  if (files.length)
    return needed(
      'the Go tests read what changed since the green check',
      files,
    );
  if (!isNightGreen(nightRuns))
    return needed('the newest finished night run of main is not known green');

  return {
    files:  [],
    go:     'not needed',
    reason: 'the Go tests read nothing that changed since the green check',
  };
}

// GitHub's filters are asked for and checked again: a red run taken for green would hide what it broke
export function newestGreen(runs: string) {
  const sha = mainRunsIn(runs, [ 'push' ]).find(
    (run) => run.conclusion === 'success',
  )?.head_sha;

  return /^[0-9a-f]{40}$/.test(sha ?? '') ? sha : undefined;
}

// a night still running says nothing yet, so the one before it speaks. one run again was not green, and GitHub drops its red as it
// starts; a cancelled one ended and proved nothing
function isNightGreen(runs: string) {
  const newest = mainRunsIn(runs, [ 'schedule', 'workflow_dispatch' ]).find(
    (run) => run.status === 'completed' || run.run_attempt !== 1,
  );

  return newest?.conclusion === 'success';
}

// a fork's pull request brings its own workflow file, and from a branch it named main its run reads as main's: only what started a run
// here tells them apart. an answer of any other shape throws on the way, and is no run at all
function mainRunsIn(answer: string, events: readonly string[]): Partial<Run>[] {
  try {
    const { workflow_runs: runs } = JSON.parse(answer) as {
      workflow_runs: Partial<Run>[];
    };

    return runs.filter(
      (run) => run.head_branch === 'main' && events.includes(run.event ?? ''),
    );
  } catch {
    return [];
  }
}

function needed(reason: string, files: string[] = []): GoReach {
  return { files, go: 'needed', reason };
}

type Run = {
  conclusion:  string | null;
  event:       string;
  head_branch: string;
  head_sha:    string;
  run_attempt: number;
  status:      string;
};

type Evidence = {
  // the newest commit whose check on main was green
  base?:     string;
  // every path that differs between the two trees, both sides of a rename; absent when the compare did not finish
  changed?:  readonly string[];
  // GitHub's answer about the night workflow, as it came
  nightRuns: string;
  turbo:     ReturnType<typeof turboAt>;
};

type GoReach = {
  files:  string[];
  go:     'needed' | 'not needed';
  reason: string;
};
