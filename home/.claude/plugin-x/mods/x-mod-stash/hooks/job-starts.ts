// when each background job of this session began: hang-heal believes a job for 90 minutes from its start (FRM-792), and claude code's
// own list of them names no time
import type { EngineInterface } from 'claude-code';

import { type BackgroundTask, runningJobs } from './parse.ts';
import { serial } from './util.ts';

const JOB_STARTS = { key: 'jobStarts', plugin: 'x-mod-stash' } as const;
// two jobs of one step begin side by side: neither writes over the other
const startsLocked = serial();
async function startsNow($: EngineInterface) {
  return (await $.state.get(JOB_STARTS)).value ?? {};
}
// a watch armed again for the same thing keeps its first start, or it would read young for ever
const keyOf = (t: BackgroundTask) =>
  (t.type === 'monitor' ? undefined : t.id) ?? t.description;

export async function noteJobStart($: EngineInterface, id: string) {
  const now = await $.clock.now();
  await startsLocked(async () => {
    await $.state.set(JOB_STARTS, { ...(await startsNow($)), [ id ]: now });
  });
}

// a reply's end lists what still runs: the ended ones leave, and one never seen to begin (a subagent's) counts from here
export async function settleJobStarts(
  $: EngineInterface,
  tasks: readonly BackgroundTask[] | undefined,
) {
  if (!tasks) return;
  const now = await $.clock.now();
  await startsLocked(async () => {
    const was = await startsNow($);
    await $.state.set(
      JOB_STARTS,
      Object.fromEntries(
        runningJobs(tasks).map((t) => [ keyOf(t), was[ keyOf(t) ] ?? now ]),
      ),
    );
  });
}

// the youngest one's
export async function jobSinceOf($: EngineInterface) {
  const starts = Object.values(await startsNow($));

  return starts.length ? Math.max(...starts) : null;
}

export function resetJobStarts() {
  startsLocked.reset();
}
