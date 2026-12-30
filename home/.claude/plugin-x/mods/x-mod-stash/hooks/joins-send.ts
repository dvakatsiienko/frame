// his waiting herdr messages sent into the running turn as his own prompts (FRM-764), so every surface draws them: the
// loop that submits, the wait for the queue as a tool call ends, and which rows go this way

import type { EngineInterface } from 'claude-code';

import {
  awaitSend,
  freshJoins,
  holdSends,
  joinsLocked,
  landJoins,
  settleJoins,
  settleSends,
  takeJoins,
  typedJoinAt,
  untakeJoins,
} from './joins.ts';
import { endAfkByTyping } from './keep-warm.ts';
import type { JoinRow } from './orbit.ts';
import { currentId, homeDir } from './session-identity.ts';
import { keepShelf } from './session-record.ts';
import { partsShown } from './settings-store.ts';
import { noteStopSend } from './turn-log.ts';
import { turn } from './turn.ts';
import { errorText } from './util.ts';

// `isIn`: submitted, and not refused within the step's wait
type Send = {
  id:     string;
  isIn:   boolean;
  isLive: () => boolean;
  sid:    string;
  text:   string;
};
const queue = new Map<string, Send>();
let wake: (() => void) | undefined;
let loop: object | undefined;
// the main thread's tool calls under way, each by the turn it began in: the last one of a turn to end sends, so a message
// stays his to edit until then
const calls = new Set<{ turn: number }>();
// the scripts below that failed in this session, each told once: a failure costs every call its wait
const failed = new Set<'queue' | 'skills'>();
function tellFailed($: EngineInterface, what: 'queue' | 'skills', why: string) {
  if (failed.has(what)) return;
  failed.add(what);
  $.ui.log(`x-mod-stash: ${ why }`);
}

export async function whileCalling<T>(call: () => Promise<T>) {
  const own = { turn: turn.endedTurns };
  calls.add(own);
  try {
    return await call();
  } finally {
    calls.delete(own);
  }
}
// whether the turn a call began in still runs. an Esc ends it under the call, and his next may have begun since: a send
// from there would start a turn of its own, and a row taken as context is read by no step. the live marks, since a
// `$.state` read in a long call answers as of the call's start
export const turnAlive = () => {
  const own = turn.endedTurns;

  return () => turn.isBusy && turn.endedTurns === own;
};

// the engine refuses a `wait: false` submit from inside a hook, so a loop started with the session makes it
export async function startSendLoop($: EngineInterface) {
  const own = {};
  loop = own;

  for (;;) {
    if (!queue.size)
      await new Promise<void>((resolve) => {
        wake = resolve;
      });
    if (own !== loop) return;
    const sends = [ ...queue.values() ];
    queue.clear();

    for (const send of sends) submit($, send);
  }
}
function submit($: EngineInterface, send: Send) {
  // an Esc since the call ended: the queue would start a turn with it
  if (!send.isLive()) return;
  send.isIn = true;
  awaitSend(send.id);
  // answered as a turn takes it, or as an Esc drops it from the queue: nothing may wait on it here
  void $.prompt
    .submit({ asUser: true, text: send.text, wait: false })
    .then(
      (r) => r.drop === undefined,
      (err: unknown) => {
        send.isIn = false;
        $.ui.log(
          `x-mod-stash: a herdr message was refused as his prompt, it joins as context: ${ errorText(err) }`,
        );

        return false;
      },
    )
    .then((isDelivered) =>
      joinsLocked(() => settleSends($, send.sid, [ send.id ], isDelivered)),
    )
    .then(() => keepShelf($))
    .catch((err: unknown) =>
      $.ui.log(
        `x-mod-stash: a sent herdr message was not settled: ${ errorText(err) }`,
      ),
    );
}

// the queue holds a send once the transcript has its `enqueue` row, which carries no words of a plugin's prompt; `$1` home,
// `$2` session id, `$3` the ISO time the sends left at, `$4` how many. gives up after about half a second
export const QUEUED = [
  'f=$(ls -t "$1"/.claude/projects/*/"$2".jsonl 2>/dev/null | head -n 1)',
  '[ -n "$f" ] || exit 1',
  'i=0',
  'while [ $i -lt 20 ]; do',
  '  n=$(tail -c 262144 "$f" | grep -F \'"operation":"enqueue"\' | grep -vF \'"content":\' | awk -F\'"timestamp":"\' -v t="$3" \'substr($2, 1, 24) >= t\' | wc -l)',
  '  [ "$n" -ge "$4" ] && exit 0',
  '  sleep 0.02; i=$((i + 1))',
  'done',
  'exit 1',
].join('\n');

// the skills the model may run, as Claude Code listed them to it: a built-in and a user-only skill are never on it
export const SKILL_LISTINGS = [
  'f=$(ls -t "$1"/.claude/projects/*/"$2".jsonl 2>/dev/null | head -n 1)',
  '[ -n "$f" ] || exit 0',
  'grep -F \'"type":"skill_listing"\' "$f" || true',
].join('\n');
async function runnableSkills($: EngineInterface, home: string, sid: string) {
  const { exitCode, stdout } = await $.process.run([
    'sh',
    '-c',
    SKILL_LISTINGS,
    'sh',
    home,
    sid,
  ]);
  if (exitCode !== 0) throw new Error(`its search exited ${ exitCode }`);

  return new Set(
    stdout.split('\n').flatMap((line): string[] => {
      try {
        const { attachment } = JSON.parse(line) as {
          attachment?: { names?: string[]; type?: string };
        };

        return attachment?.type === 'skill_listing'
          ? (attachment.names ?? [])
          : [];
      } catch {
        return [];
      }
    }),
  );
}

// a command of his own: a slash line, or the merge override's words, behind the notes the app glues before his words too.
// typed, it goes alone, since the guard takes it only as a whole prompt; written in herdr, it never goes in as his prompt,
// where a fold over a one-word prompt read as the whole one (`/clio:shift` over «yes»)
const OWN_COMMAND =
  /^\s*(?:<system-reminder>[\s\S]*<\/system-reminder>\s*)?(?:\/|operator[- ]override\b)/i;

// what a row says as his prompt, none for one that joins as context: a press, a command only his hand
// runs. a prompt that opens with `/` is refused, so a skill line goes as «run /name args»; a line he typed in that very
// shape stays a join, since herdr reads it back without the «run»
const asPrompt = (row: JoinRow, skills: ReadonlySet<string>) => {
  if (row.kind === 'slash')
    return skills.has(/^\/(\S*)/.exec(row.text)?.[ 1 ] ?? '')
      ? `run ${ row.text }`
      : undefined;
  if (OWN_COMMAND.test(row.text)) return undefined;
  if (row.kind === 'annotation') return row.text;

  return row.kind === 'typed' && !/^\s*run \//.test(row.text)
    ? row.text
    : undefined;
};

// the rows no turn took yet, and those among them that go in as his prompts, each with its words
async function readyJoins(
  $: EngineInterface,
  home: string,
  sid: string,
  at: 'step' | 'prompt',
) {
  const { fresh } = await freshJoins($, home, sid, at);
  const skills = fresh.some((r) => r.kind === 'slash')
    ? await runnableSkills($, home, sid).catch((err: unknown) => {
        tellFailed(
          $,
          'skills',
          `the skills the model may run did not read, a skill line joins as context: ${ errorText(err) }`,
        );

        return new Set<string>();
      })
    : new Set<string>();
  const prompts = fresh.flatMap((r) => {
    const text = asPrompt(r, skills);

    return text === undefined ? [] : [{ id: r.id, text }];
  });

  return { fresh, prompts };
}

// the rows of a list a take was read for, less those that wait or go another way: a line he writes meanwhile is left
const without = (rows: readonly JoinRow[], ids: readonly string[]) => {
  const wanted = rows.map((r) => r.id).filter((id) => !ids.includes(id));

  return (r: JoinRow) => wanted.includes(r.id);
};
// `fresh`: every row waiting as the turn or the call found them, the newest says whether he typed
export type Leftovers = {
  context: JoinRow[];
  fold:    string[];
  fresh:   JoinRow[];
  ids:     string[];
};
// a turn starts: the messages no tool call took fold on top of his own prompt; in front of a command of his, or in a turn
// someone else woke, they wait for its first tool call. a press joins as context either way
export async function takeLeftovers(
  $: EngineInterface,
  his: string | undefined,
): Promise<Leftovers> {
  const none = { context: [], fold: [], fresh: [], ids: [] };
  const sid = await currentId($);
  const home = await homeDir($).catch(() => undefined);
  if (!sid || !home || !(await partsShown($))('stash.joins')) return none;
  const { fresh, prompts } = await readyJoins($, home, sid, 'prompt');
  const ids = prompts.map((p) => p.id);
  const context = await takeJoins($, without(fresh, ids));
  if (his === undefined || OWN_COMMAND.test(his) || !prompts.length)
    return { ...none, context, fresh };
  try {
    await takeJoins($, (r) => ids.includes(r.id));
  } catch (err) {
    // nothing of this take is carried, so its presses wait again
    await settleJoins($, false);
    throw err;
  }

  return { context, fold: prompts.map((p) => p.text), fresh, ids };
}
// the prompt that carried a fold went in, or never did
export async function settleFold(
  $: EngineInterface,
  ids: readonly string[],
  isIn: boolean,
) {
  const sid = await currentId($);
  if (!sid || !ids.length) return;
  if (isIn) await landJoins($, sid, ids);
  else await untakeJoins($, ids);
}

type Step = Pick<Leftovers, 'context' | 'fresh'>;
// a main tool call ends: his waiting messages go in as his prompts, each in the queue before the call's result returns,
// so the turn's next step takes them; the rest join as the result's context
export async function joinStep(
  $: EngineInterface,
  isLive: () => boolean,
): Promise<Step> {
  const none = { context: [], fresh: [] };
  const sid = await currentId($);
  const home = await homeDir($).catch(() => undefined);
  if (!sid || !home || !(await partsShown($))('stash.joins')) return none;
  // read and sent under one lock: calls that end together never send a row twice
  const { fresh, held } = await joinsLocked(async () => {
    const { fresh, prompts } = await readyJoins($, home, sid, 'step');
    const isLast = ![ ...calls ].some((c) => c.turn === turn.endedTurns);
    const out =
      prompts.length && isLast && isLive()
        ? await sendAll($, home, sid, prompts, isLive)
        : [];
    const ids = prompts.map((p) => p.id);

    return { fresh, held: ids.filter((id) => !out.includes(id)) };
  });
  if (!fresh.length) return none;
  const context = await joinsLocked(async () =>
    isLive() ? takeJoins($, without(fresh, held)) : [],
  );

  return { context, fresh };
}
// a turn about to end while a message of his waits: someone else woke it and it ran no tool, or he sent the words as its last
// lines came. they go in as what he types behind a running turn does, and the turn after this one opens on them. a press and a
// command only his hand runs wait on for a step to carry them; and he typed, so afk ends, which that next turn's first step says
export async function sendAtStop($: EngineInterface, isLive: () => boolean) {
  const sid = await currentId($);
  const home = await homeDir($).catch(() => undefined);
  if (!sid || !home || !(await partsShown($))('stash.joins')) return;
  const fresh = await joinsLocked(async () => {
    const { fresh, prompts } = await readyJoins($, home, sid, 'step');
    if (!prompts.length || !isLive()) return [];
    const out = await sendAll($, home, sid, prompts, isLive);
    if (out.length < prompts.length) noteStopSend();

    return fresh;
  });
  const typedAt = await typedJoinAt($, fresh);
  if (typedAt !== undefined) await endAfkByTyping($, typedAt);
}
// his messages into the queue, in order; answers the ids that did not get in, which join this step as context
async function sendAll(
  $: EngineInterface,
  home: string,
  sid: string,
  prompts: readonly { id: string; text: string }[],
  isLive: () => boolean,
) {
  const at = await $.clock.now();
  await holdSends(
    $,
    sid,
    prompts.map((p) => ({ ...p, at })),
  );
  const sends: Send[] = prompts.map((p) => ({
    ...p,
    isIn: false,
    isLive,
    sid,
  }));

  for (const s of sends) queue.set(s.id, s);
  wake?.();
  const seen = await $.process
    .run([
      'sh',
      '-c',
      QUEUED,
      'sh',
      home,
      sid,
      new Date(at).toISOString(),
      String(sends.length),
    ])
    .catch(() => undefined);
  if (seen?.exitCode !== 0 && sends.some((send) => send.isIn))
    tellFailed(
      $,
      'queue',
      'the transcript never showed a herdr message in the queue, so each call that sends one waits half a second',
    );
  // refused, or no loop came for it (a module just reloaded): off the queue, so it never starts a turn of its own later
  const out = sends.filter((send) => !send.isIn).map((send) => send.id);

  for (const id of out) queue.delete(id);
  await settleSends($, sid, out, false);

  return out;
}

export function resetJoinsSend() {
  queue.clear();
  wake = undefined;
  loop = undefined;
  calls.clear();
  failed.clear();
}
