// a line a script typed into this terminal with `hc send`, told from one he typed: the engine calls both his prompt, so
// every reader of «he typed» asks here (FRM-765)

import type { EngineInterface } from 'claude-code';

// herdr's own wrapper on a line another terminal's agent sent
export const isHcLine = (text: string) => /^\s*<hc from="/.test(text);

// our key listener (`schedule/jobs/x-monitor-hotkey-stats/touch.swift`) writes when his own hand last touched the Mac, an event a
// program posts left out, and when it last heard at all: an old `hearsAt` is a listener down or deaf, never him away. herdr's idle
// clock reads the same file, its test holds the two alike
export const TOUCH_FILE = '.local/state/x-monitor-hotkey-stats/last-touch.json';
// the listener proves at least every 3.5 s that it hears; an older proof is one down or deaf, never him away
const HEARS_MS = 5_000;
// his Enter is the touch that sends a line, so one this old sent nothing
const TOUCH_MS = 10_000;
// the listener writes twice a second, so the Enter that sent this line may not stand there yet
const WRITTEN_MS = 800;
async function readTouch($: EngineInterface, home: string) {
  const raw = await $.fs.read(`${ home }/${ TOUCH_FILE }`).catch(() => '');
  let said: { hearsAt?: unknown; touchedAt?: unknown } | null = null;
  try {
    said = JSON.parse(raw);
  } catch {}

  // no number is no time, near to nothing below
  return {
    hearsAt:   Number(said?.hearsAt ?? Number.NaN),
    touchedAt: Number(said?.touchedAt ?? Number.NaN),
  };
}
// undefined: nobody heard whether he touched the Mac. «not touched» needs a proof from after the line came: one that stopped just
// before it would call his own Enter a script's. a script's line alone waits for that, 3.5 s at most
async function isTouchedByHim($: EngineInterface, home: string) {
  const cameAt = await $.clock.now();

  // the count ends it too where a clock set back leaves every proof before the line
  for (let reads = 0; reads < 7; reads++) {
    const { hearsAt, touchedAt } = await readTouch($, home);
    const now = await $.clock.now();
    // a time ahead of now is a clock set back
    if (!(Math.abs(now - hearsAt) <= HEARS_MS)) return undefined;
    if (Math.abs(now - touchedAt) <= TOUCH_MS) return true;
    if (hearsAt >= cameAt) return false;
    await $.clock.sleep(WRITTEN_MS);
  }

  return undefined;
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
