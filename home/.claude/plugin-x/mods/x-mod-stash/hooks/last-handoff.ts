// the handoff a thread left with no work after it: the last keep-hot ping asks for one where there is none, and herdr says
// «no handoff» by a cold thread (FRM-784:W8)

import type { EngineInterface } from 'claude-code';

import { currentId, homeDir } from './session-identity.ts';
import { REPLY } from './store-keys.ts';

export const HANDOFF = 'handoff:';
// `file`: its name in the store; `isFresh`: written in the turn that still runs; `asks`: the last pings that asked for one
// since the last real turn
type Handoff = { asks?: number; file?: string; isFresh?: boolean };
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
/**
 * the last ping asks for one; one somebody took over since was still left, and a conversation with no reply yet, as after a
 * /clear, has nothing to hand off
 */
export async function isHandoffDue($: EngineInterface) {
  const { handoff, sid } = await kept($);
  const { asks = 0, file } = handoff;

  return (
    file === undefined &&
    asks < ASKS &&
    (await $.store.get(REPLY + sid)) !== undefined
  );
}
/** a last ping asked for one since the last real turn, whatever came of it */
export async function isHandoffAsked($: EngineInterface) {
  return Boolean((await kept($)).handoff.asks);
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
// one a thread leaves for its own successor names its own role on both ends; clio's for a parked member is that member's
const isForSuccessor = (name: string) => {
  const [ audience ] = name.split('--');
  const author = name.match(/--by-([^/]*?)--\d{8}T/)?.[ 1 ];

  return audience === 'any' || author === 'any' || audience === author;
};
const kebab = (words: string) =>
  words
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
/**
 * whether the command wrote one, by the file it left since `since`: what it printed may be cut, and another thread writes
 * too
 */
export async function noteHandoff(
  $: EngineInterface,
  command: string,
  since: number,
) {
  const { handoff, sid } = await kept($);
  if (!sid) return false;
  const said = (flag: string) =>
    command
      .match(new RegExp(`--${ flag }[\\s=]+("[^"$]+"|'[^']+'|[\\w.-]+)`))?.[ 1 ]
      ?.replace(/["']/g, '');
  const [ slug, author ] = [ said('slug'), said('author') ];
  const [ newest ] = (await $.fs.list(await dirOf($)))
    .map(({ name }) => ({ at: writtenAt(name), file: name }))
    .filter(
      (f) =>
        f.at >= Math.floor(since / 1000) * 1000 &&
        isForSuccessor(f.file) &&
        (!slug || f.file.includes(`--${ kebab(slug) }--by-`)) &&
        (!author || f.file.includes(`--by-${ kebab(author) }--`)),
    )
    .sort((a, b) => b.at - a.at);
  if (!newest || newest.file === handoff.file) return false;
  await $.store.set(HANDOFF + sid, {
    ...handoff,
    file:    newest.file,
    isFresh: true,
  } satisfies Handoff);

  return true;
}
/** work done after it makes it old; the asks stay counted, or a ping's own turn that worked would be asked for ever */
export async function dropHandoff($: EngineInterface) {
  const { handoff, sid } = await kept($);
  if (sid && handoff.file)
    await $.store.set(HANDOFF + sid, {
      asks: handoff.asks ?? 0,
    } satisfies Handoff);
}
/** a turn ended: a real one makes a handoff from before it old and starts the asks over; a ping's leaves both */
export async function settleHandoff($: EngineInterface, isPing: boolean) {
  const { handoff, sid } = await kept($);
  const { asks, file, isFresh } = handoff;
  if (!sid || !(asks || file)) return;
  if (isPing)
    await $.store.set(HANDOFF + sid, { asks, file } satisfies Handoff);
  else if (file && isFresh)
    await $.store.set(HANDOFF + sid, { file } satisfies Handoff);
  else await $.store.delete(HANDOFF + sid);
}
export async function forgetHandoff($: EngineInterface, sid: string) {
  await $.store.delete(HANDOFF + sid);
}
