// 🔎 a codie's «final» or «round N» out at its sixth sense: until the answer comes, its row says it waits there, where it read
// idle (FRM-784:W6)

import type { EngineInterface } from 'claude-code';

import { roundOf } from './parse.ts';
import { registry, rowOfTo } from './roster.ts';
import { currentId, selfRecord, threadRecords } from './session-identity.ts';
import { ROUND_WAIT, type RoundWait } from './store-keys.ts';
import { text } from './util.ts';

// a later chunk's final names it past its base: «next: FRM-784 main:31d9ae1c final: 19bb3051 …»
const FINAL_IN_HEAD = /^[^\n]*\bfinal:\s*[0-9a-f]{7,40}\b/;
// a pr lane's: «final: <pr url> 19bb3051»
const FINAL_LEADS = /^\W*final\b[^\n]*\b(?=[0-9a-f]*\d)[0-9a-f]{7,40}\b/i;
export const isRoundLine = (message: string) =>
  roundOf(message) !== undefined ||
  FINAL_IN_HEAD.test(message.trimStart()) ||
  FINAL_LEADS.test(message);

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
    name: row.base.name,
    sid:  row.base.sid,
  } satisfies RoundWait);
}

// any word of that sixth sense ends the wait: a verdict, or a question that makes the next move this thread's
export async function roundAnswered($: EngineInterface, message: string) {
  const sid = await currentId($);
  if (!sid) return;
  const wait = (await $.store.get(ROUND_WAIT + sid)) as RoundWait | undefined;
  const from = message.match(
    /<cross-session-message[^>]*?\bfrom="([^"]+)"/,
  )?.[ 1 ];
  if (!wait || !from) return;
  if (rowOfTo(await registry($), from)?.base.sid === wait.sid)
    await $.store.delete(ROUND_WAIT + sid);
}
