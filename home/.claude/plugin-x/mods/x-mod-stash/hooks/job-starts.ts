// when each background job of this session began: hang-heal believes a job for 90 minutes from its start (FRM-792), and claude code's
// own list of them names no time
import { atom, type EngineInterface, read, update } from 'claude-code';

import { type BackgroundTask, runningJobs } from './parse.ts';

// two jobs of one step begin side by side: `update` writes neither over the other
const jobStarts = atom(
  { key: 'jobStarts', plugin: 'x-mod-stash' } as const,
  {},
);
// a watch armed again for the same thing keeps its first start, or it would read young for ever
const keyOf = (t: BackgroundTask) =>
  (t.type === 'monitor' ? undefined : t.id) ?? t.description;

export async function noteJobStart($: EngineInterface, id: string) {
  const now = await $.clock.now();
  await update($, jobStarts, (was) => ({ ...was, [ id ]: now }));
}

// a reply's end lists what still runs: the ended ones leave, and one never seen to begin (a subagent's) counts from here
export async function settleJobStarts(
  $: EngineInterface,
  tasks: readonly BackgroundTask[] | undefined,
) {
  if (!tasks) return;
  const now = await $.clock.now();
  await update($, jobStarts, (was) =>
    Object.fromEntries(
      runningJobs(tasks).map((t) => [ keyOf(t), was[ keyOf(t) ] ?? now ]),
    ),
  );
}

// the youngest one's
export async function jobSinceOf($: EngineInterface) {
  const starts = Object.values(await read($, jobStarts));

  return starts.length ? Math.max(...starts) : null;
}
