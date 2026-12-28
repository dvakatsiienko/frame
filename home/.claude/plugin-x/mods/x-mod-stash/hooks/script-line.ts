// a line a script typed into this terminal with `hc send`, told from one he typed: the engine calls both his prompt, so
// every reader of «he typed» asks here (FRM-765)

import type { EngineInterface } from 'claude-code';

// herdr's own wrapper on a line another terminal's agent sent
export const isHcLine = (text: string) => /^\s*<hc from="/.test(text);

// our key listener (`schedule/jobs/x-monitor-hotkey-stats/touch.swift`) writes when his own hand last touched the Mac, an event a
// program posts left out, and when it last heard at all: an old `hearsAt` is a listener down or deaf, never him away. herdr's idle
// clock reads the same file, its test holds the two alike
export const TOUCH_FILE = '.local/state/x-monitor-hotkey-stats/last-touch.json';
const HEARS_MS = 15_000;
// his Enter is the touch that sends a line, so one this old sent nothing
const TOUCH_MS = 10_000;
// the listener writes twice a second, so the Enter that sent this line may not stand there yet
const WRITTEN_MS = 800;
// undefined: the listener does not hear, so nobody knows
async function isTouchedNow($: EngineInterface, home: string) {
  const raw = await $.fs.read(`${ home }/${ TOUCH_FILE }`).catch(() => '');
  const now = await $.clock.now();
  try {
    const { hearsAt, touchedAt } = JSON.parse(raw) as Record<string, unknown>;
    if (typeof hearsAt !== 'number' || typeof touchedAt !== 'number')
      return undefined;

    // a time ahead of now is a clock set back
    return Math.abs(now - hearsAt) <= HEARS_MS
      ? Math.abs(now - touchedAt) <= TOUCH_MS
      : undefined;
  } catch {
    return undefined;
  }
}
async function isTouchedByHim($: EngineInterface, home: string) {
  const isTouched = await isTouchedNow($, home);
  if (isTouched !== false) return isTouched;
  await $.clock.sleep(WRITTEN_MS);

  return await isTouchedNow($, home);
}

// a line from his phone never comes as `composer`; a listener that does not hear says nothing, and the line stays his
export async function isScriptLine(
  $: EngineInterface,
  text: string,
  origin: string | undefined,
) {
  if (origin !== 'composer') return false;
  if (isHcLine(text)) return true;
  const home = await $.env.get('HOME').catch(() => undefined);

  return home !== undefined && (await isTouchedByHim($, home)) === false;
}
