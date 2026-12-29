// 🔎 a codie's «final» or «round N» out at its sixth sense: until the answer comes, its row says it waits there, where it read
// idle (FRM-784:W6)

import type { EngineInterface } from 'claude-code';

import { endCalledPark } from './pace-park.ts';
import { roundOf } from './parse.ts';
import { quietLogged } from './quiet.ts';
import { registry, rowOfTo } from './roster.ts';
import { currentId, selfRecord, threadRecords } from './session-identity.ts';
import { ROUND_WAIT, type RoundWait } from './store-keys.ts';
import { text } from './util.ts';

// a codie's «final», on its first line with its sha: «next: FRM-784 main:31d9ae1c final: 19bb3051», «base 07cde5c1, final
// 0f7dfdc7», «next: FRM-614 · final on the look: <url>, head 5e2664bd», «final round 1 on 747ca014», «[done] slice 1b … head 8dd0d429 «final»». one it says is still to come is none
const SHA = String.raw`\**(?=[0-9a-f]*\d)[0-9a-f]{7,40}`;
const FINAL = new RegExp(
  String.raw`\bfinal(?::\s*|\s+)(?:(?:round\s+\d+\s+)?on\s+|head\s+)?${ SHA }|^\W*(?:\[\w+\]\s*)?(?:next:.*\b)?final\b.*\b${ SHA }|^\[done\].*\b${ SHA }.*«final»`,
  'i',
);
const isFinalLine = (line: string) =>
  !/\bnot (?:yet )?«?final\b/i.test(line) && FINAL.test(line);
export const isRoundLine = (message: string) =>
  roundOf(message) !== undefined ||
  isFinalLine(message.trimStart().split('\n', 1)[ 0 ] ?? '');

// a send that landed
export async function roundSent(
  $: EngineInterface,
  e: Record<string, unknown>,
  result: unknown,
) {
  const to = text(e.to);
  if (
    !to ||
    !isRoundLine(text(e.message) ?? '') ||
    (result as { success?: boolean } | undefined)?.success === false ||
    (await selfRecord($))?.role !== 'codie'
  )
    return;
  const sid = await currentId($);
  const row = rowOfTo(await registry($), to);
  const role = (await threadRecords($)).find(
    (t) => t.sessionId === row?.base.sid,
  )?.role;
  if (!sid || !row || role !== 'sixth-sense') return;
  await $.store.set(ROUND_WAIT + sid, {
    at:   await $.clock.now(),
    name: row.base.name,
    sid:  row.base.sid,
  } satisfies RoundWait);
}

// any word of that sixth sense ends the wait: a verdict, or a question that makes the next move this thread's; never its
// mod's own «held» or «delivered» line, which only says the round waits there
export async function roundAnswered($: EngineInterface, message: string) {
  const sid = await currentId($);
  if (!sid) return;
  const wait = (await $.store.get(ROUND_WAIT + sid)) as RoundWait | undefined;
  const [ , from, body = '' ] =
    message.match(
      /<cross-session-message[^>]*?\bfrom="([^"]+)"[^>]*>([\s\S]*?)<\/cross-session-message>/,
    ) ?? [];
  if (!wait || !from || quietLogged(body)) return;
  if (rowOfTo(await registry($), from)?.base.sid !== wait.sid) return;
  await $.store.delete(ROUND_WAIT + sid);
  await endCalledPark($, sid);
}
