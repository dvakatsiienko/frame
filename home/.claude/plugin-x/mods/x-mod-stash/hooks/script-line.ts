// a line a script typed into this terminal with `hc send`, told from one he typed: the engine calls both his prompt, so
// every reader of «he typed» asks here (FRM-765)

import type { EngineInterface } from 'claude-code';

// twin his-touch — a copy lives in x-mod-guard; the twins lint keeps them equal
// herdr's own wrapper on a line another terminal's agent sent
export const isHcLine = (text: string) => /^\s*<hc from="/.test(text);

// each input device's page, use and last event, off the Mac's own log of what its devices sent; an event a program posts
// is in none of them. herdr's idle clock reads the same (`x-herdr-fleet-stats/idle-clock.js`), its test holds the two
// alike
const DEVICE_EVENTS = String.raw`
/^\t\t\t<key>/ { key = $0; gsub(/^\t\t\t<key>|<\/key>$/, "", key); if (key == "Built-In") { at = ""; use = "" } next }
key == "EventLog" && /<string>[0-9][0-9][0-9][0-9]-/ { v = $0; gsub(/.*<string>|<\/string>.*/, "", v); if (v > at) at = v; next }
/^\t\t\t<integer>/ { v = $0; gsub(/[^0-9]/, "", v); if (key == "PrimaryUsage") use = v; if (key == "PrimaryUsagePage" && at != "") print v, use, at }`;
export const TOUCH_READ = `/usr/bin/hidutil dump services | /usr/bin/awk '${ DEVICE_EVENTS }'`;
// a mouse, a keyboard, a trackpad; never the light sensor, a headset's button or a lid
const HANDS = /^(?:1 2|1 6|13 12) (\d+)-(\d+)-(\d+) (\d+):(\d+):(\d+)\.(\d{3})/;
function lastTouchOf(stdout: string) {
  const times = stdout.split('\n').flatMap((line) => {
    const [ y, mo, d, h, mi, s, ms ] = (HANDS.exec(line) ?? [])
      .slice(1)
      .map(Number);

    return y && mo ? [ new Date(y, mo - 1, d, h, mi, s, ms).getTime() ] : [];
  });

  return times.length ? Math.max(...times) : undefined;
}
// his Enter is the touch that sends a line, so one this old sent nothing
const TOUCH_MS = 10_000;
// twin end

// a line from his phone never comes as `composer`; a read that names no device says nothing, and the line stays his
export async function isScriptLine(
  $: EngineInterface,
  text: string,
  origin: string | undefined,
) {
  if (origin !== 'composer') return false;
  if (isHcLine(text)) return true;
  const now = await $.clock.now();
  const out = await $.process
    .run([ 'sh', '-c', TOUCH_READ ])
    .catch(() => undefined);
  const at = lastTouchOf(out?.stdout ?? '');

  return at !== undefined && now - at > TOUCH_MS;
}
