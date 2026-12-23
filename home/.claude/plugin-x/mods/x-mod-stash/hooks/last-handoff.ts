// the handoff a thread left with no work after it: the last keep-hot ping asks for one where there is none, and herdr says
// «no handoff» by a cold thread (FRM-784:W8)

import type { EngineInterface } from 'claude-code';

import { currentId, homeDir } from './session-identity.ts';

export const HANDOFF = 'handoff:';
// `at`, `file`: when it was written and its name in the store; `asks`: the last pings that asked for one since the last real turn
type Handoff = { asks?: number; at?: number; file?: string };
// a handoff turn that left none is asked once more, never a third time
const ASKS = 2;

async function dirOf($: EngineInterface) {
  return `${ await homeDir($) }/.claude/shelf/handoffs`;
}
async function kept($: EngineInterface) {
  const sid = await currentId($);
  const handoff = sid
    ? ((await $.store.get(HANDOFF + sid)) as Handoff | undefined)
    : undefined;

  return { handoff: handoff ?? {}, sid };
}

/** one stands, and its file too: a thread that took it over deletes it */
export async function hasHandoff($: EngineInterface) {
  const { file } = (await kept($)).handoff;

  return file !== undefined && (await $.fs.exists(`${ await dirOf($) }/${ file }`));
}
/** the last ping asks for one */
export async function isHandoffDue($: EngineInterface) {
  return ((await kept($)).handoff.asks ?? 0) < ASKS && !(await hasHandoff($));
}
/** asked, and none came: the second ask waits minutes, never the ping's whole hour */
export async function isHandoffLate($: EngineInterface) {
  return Boolean((await kept($)).handoff.asks) && (await isHandoffDue($));
}
/** counted before the ask goes, since its submit may resolve only at that turn's end; taken back when it never went in */
export async function countHandoffAsk($: EngineInterface, by: -1 | 1) {
  const { handoff, sid } = await kept($);
  if (sid)
    await $.store.set(HANDOFF + sid, {
      ...handoff,
      asks: (handoff.asks ?? 0) + by,
    } satisfies Handoff);
}

export const isHandoffWrite = (command: string | undefined) =>
  /\bhandoff\s+write\b/.test(command ?? '');
// «codie--code--herdr-784-4--by-codie--20261223T142700Z.md», as `x handoff write` names it
const NAMED =
  /--by-[^/]*?--(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z(?:-shared)?\.md$/;
const writtenAt = (name: string) => {
  const [ y = 0, mo = 1, d, h, mi, s ] = (name.match(NAMED) ?? [])
    .slice(1)
    .map(Number);

  return y ? Date.UTC(y, mo - 1, d, h, mi, s) : 0;
};
const kebab = (words: string) =>
  words
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
/** a command that wrote one, by the file it left since `since`: what it printed may be cut, and another thread writes too */
export async function noteHandoff(
  $: EngineInterface,
  command: string,
  since: number,
) {
  const { sid } = await kept($);
  if (!sid) return;
  const slug = command.match(/--slug[\s=]+["']?([\w.-]+)/)?.[ 1 ];
  const [ newest ] = (await $.fs.list(await dirOf($)))
    .map(({ name }) => ({ at: writtenAt(name), file: name }))
    .filter(
      (f) =>
        f.at >= Math.floor(since / 1000) * 1000 &&
        (!slug || f.file.includes(`--${ kebab(slug) }--by-`)),
    )
    .sort((a, b) => b.at - a.at);
  if (newest) await $.store.set(HANDOFF + sid, newest satisfies Handoff);
}
/** work done after it makes it old */
export async function dropHandoff($: EngineInterface) {
  const { handoff, sid } = await kept($);
  if (sid && handoff.file) await $.store.delete(HANDOFF + sid);
}
/** a real turn ended: one from before that turn is old, and the asks start over */
export async function settleHandoff(
  $: EngineInterface,
  endedBefore: number | undefined,
) {
  const { handoff, sid } = await kept($);
  if (!sid || !(handoff.asks || handoff.file)) return;
  const { at = 0, file } = handoff;
  if (file && at > (endedBefore ?? 0))
    await $.store.set(HANDOFF + sid, { at, file } satisfies Handoff);
  else await $.store.delete(HANDOFF + sid);
}
export async function forgetHandoff($: EngineInterface, sid: string) {
  await $.store.delete(HANDOFF + sid);
}
