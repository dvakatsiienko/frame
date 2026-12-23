// a line a script typed into this terminal with `hc send`, told from one he typed: the engine calls both his prompt, and
// the operator override opens by his hand alone (FRM-773)

import type { EngineInterface } from 'claude-code';

// twin his-touch — a copy lives in x-mod-stash; the twins lint keeps them equal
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

const READ_MS = 2_000;
// why a line asking for the switch has no hand of his behind it, undefined when it has. a line from his phone comes as
// `bridge`; so does one typed or sent into a bg session's attach pane, where its wrapper alone tells a script's. unlike the stash's rule a read that fails or names no device opens nothing: a floor hangs on it, there
// only a badge. the gap that stays: a script's bare line within 10 s of his touch passes, the engine tells the two apart
// by nothing
export async function whyNotHisHand(
  $: EngineInterface,
  text: string,
  origin: string,
) {
  if (isHcLine(text)) return 'a script sent it';
  if (origin !== 'composer') return undefined;
  const now = await $.clock.now();
  const out = await $.process
    .run([ 'sh', '-c', TOUCH_READ ], { timeoutMs: READ_MS })
    .catch(() => undefined);
  const at = out?.exitCode === 0 ? lastTouchOf(out.stdout) : undefined;
  if (at === undefined)
    return "the Mac's devices did not read, so nothing shows his hand; he presses 🔓 in herdr instead";

  // a time ahead of now is a clock set back, no touch of this line
  return Math.abs(now - at) > TOUCH_MS
    ? 'the Mac was not touched in the last 10 s; he types it again, or sends it from his phone'
    : undefined;
}
