// 🤫 quiet comms' books (FRM-662): the day's quiet log; the gate holds and releases, this records, and `x hang-heal` finds
// who is stuck in it

import type { EngineInterface } from 'claude-code';

import type { QuietLogLine, QuietPing } from '../types/stash.d.ts';
import { ledgerNote } from './delivery-books.ts';
import { QUIET_LOG_APPEND } from './parse.ts';
import {
  homeDir,
  MAIN_OWNER,
  ownerOf,
  selfRecord,
} from './session-identity.ts';

// the log is a file a UTC day, `~/.claude/shelf/logs/quiet-log/<day>.jsonl`, a line a delivery: the store is one file every
// session parses whole at each read, and the log was nine tenths of it (FRM-658)
const QUIET_LOG_DIR = '.claude/shelf/logs/quiet-log';
// each clio books her own lines, main under the bare key, a wing under its label, so no two threads write one map
export const bookKey = (key: string, owner: string) =>
  !owner || owner === MAIN_OWNER ? key : `${ key }:${ owner }`;
// the age the log's day files are kept to; an older one goes at a day's first line, so no tick pays for it
const QUIET_LOG_DAYS = 30;
const quietLogName = (at: number) =>
  `${ new Date(at).toISOString().slice(0, 10) }.jsonl`;
// a test child's log sits beside its own store, never in the fleet's
async function quietLogDir($: EngineInterface) {
  if ((await $.env.get('X_MODS_TEST_CHILD')) === '1')
    return `${ await $.env.get('CLAUDE_CODE_PLUGIN_CACHE_DIR') }/quiet-log`;

  return `${ await homeDir($) }/${ QUIET_LOG_DIR }`;
}
// the lines of the UTC day `at` falls in; one that does not read whole is skipped
export async function quietLogDay($: EngineInterface, at: number) {
  const raw = await $.fs
    .read(`${ await quietLogDir($) }/${ quietLogName(at) }`)
    .catch(() => '');

  return raw.split('\n').flatMap((line) => {
    try {
      const v = JSON.parse(line) as QuietLogLine | null;

      return v ? [ v ] : [];
    } catch {
      return [];
    }
  });
}
// the day's `.sends.jsonl` files of before FRM-739 leave with their day
async function pruneQuietLog($: EngineInterface, dir: string, at: number) {
  const oldest = quietLogName(at - QUIET_LOG_DAYS * 86_400_000);
  const old = (await $.fs.list(dir))
    .filter((f) => /^\d{4}-\d\d-\d\d(?:\.sends)?\.jsonl$/.test(f.name))
    .filter((f) => f.name < oldest)
    .map((f) => `${ dir }/${ f.name }`);
  if (old.length) await $.process.run([ 'trash', ...old ]);
}
// true once the lines, all of one moment, are in the day's log
export async function quietLogAll($: EngineInterface, lines: QuietLogLine[]) {
  const at = lines[ 0 ]?.at ?? 0;
  const to = ownerOf(await selfRecord($)) || MAIN_OWNER;
  const dir = await quietLogDir($);
  const file = `${ dir }/${ quietLogName(at) }`;
  if (!(await $.fs.exists(file).catch(() => true)))
    await pruneQuietLog($, dir, at).catch(() => undefined);
  const r = await $.process
    .run([
      'sh',
      '-c',
      QUIET_LOG_APPEND,
      'sh',
      file,
      ...lines.map((l) => JSON.stringify({ ...l, to })),
    ])
    .catch(() => undefined);

  return r?.exitCode === 0;
}
// past an import the validator follows `$` only into a function declaration
export function quietLog($: EngineInterface, line: QuietLogLine) {
  return quietLogAll($, [ line ]);
}

// each held ping that reached clio's thread gets a `flushed` line, so a deliveryTest sees held → delivered; a late push's
// lines started her turn
export async function quietFlushed(
  $: EngineInterface,
  held: QuietPing[],
  why?: 'late',
) {
  const at = await $.clock.now();

  for (const p of held)
    await quietLog($, {
      arm:         'on',
      at,
      from:        p.from,
      startedTurn: why === 'late',
      tag:         p.tag ?? 'none',
      verdict:     'flushed',
      ...(why ? { why } : {}),
      ...(p.deliveryTest ? { deliveryTest: p.deliveryTest } : {}),
    });
  await ledgerNote(
    $,
    held.map((p) => ({
      at,
      from:    p.from,
      heldAt:  p.at,
      tag:     p.tag ?? 'none',
      verdict: 'delivered' as const,
    })),
  );
}
// a held ping whose own push was refused: the one held line that alarms though it needs no act of hers
export async function quietPushFailed($: EngineInterface, late: QuietPing[]) {
  const at = await $.clock.now();
  await quietLogAll(
    $,
    late.map((p) => ({
      arm:         'on' as const,
      at,
      from:        p.from,
      heldAt:      p.at,
      startedTurn: false,
      tag:         p.tag ?? 'none',
      verdict:     'push-failed' as const,
    })),
  );
}
