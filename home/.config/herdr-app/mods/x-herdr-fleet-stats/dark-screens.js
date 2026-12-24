// AFK darkens the screens (FRM-791): his screens switched off lock the Mac at once, so while the Mac is held open their own light
// goes to nothing instead, no screen asleep. what each had is written to a file before the first change; that file is the only
// memory, so a herdr that reloads, dies or comes back finds it and puts the same light back

import { isHoldDue } from './mac-hold.js';

/** @typedef {import('./mac-hold.js').Clock} Clock */
/** @typedef {import('./idle-clock.js').Afk} Afk */
/** @typedef {import('./mac-hold.js').SettingsFile} SettingsFile */
/** @typedef {{ auto: boolean, from: number, id: string, light: number }} Screen `auto`: the room sets its light; `from`: the 💨 that darkened it */
/**
 * `at`: when it went dark; `isSet`: every screen of this 💨 had its zero; `isLit`: his touch brought the light back while 💨 stays;
 * `raised`: the screens he lit by a key, left alone for the rest of this 💨
 * @typedef {{ at: number, from: number, isLit: boolean, isSet: boolean, raised: string[], screens: Screen[] }} Dark
 */

export const DARK_ROW = 'stash.afk.darkens-screens';
export const DARK_TICK_MS = 4000;
/** a touch this soon after 💨 is his leaving */
const LEAVING_MS = 30_000;
/** lit by his touch, it goes dark again once nobody touched the Mac for this long */
const UNTOUCHED_MS = 10 * 60_000;
/** a BetterDisplay that hangs is let go before the next tick */
export const CLI_LIMIT_MS = 3000;
/** how long a dark that failed, or a light whose screen is unplugged, waits for its next try */
const REST_MS = 60_000;
// longer than two ticks, so a slow one is no dead herdr
const WAY_BACK_S = 12;

/**
 * the way back with herdr gone: each tick starts one, and the last finds no newer and puts the light back itself. it ends by itself
 * and says so in its beat file, so a herdr that comes back while 💨 lasts darkens again. $1 its beat, then id, light, auto a screen
 */
const WAY_BACK = `beat=$1; shift; own=$$-$(date +%s); echo "$own" > "$beat"; sleep ${ WAY_BACK_S }
[ "$(cat "$beat")" = "$own" ] || exit 0
while [ $# -ge 3 ]; do
  light=$(betterdisplaycli get --hardwareBrightness --UUID="$1")
  [ "$3" = on ] && betterdisplaycli set --autoBrightness=on --UUID="$1"
  case "$light" in 0|0.0) betterdisplaycli set --hardwareBrightness="$2" --UUID="$1" ;; esac
  shift 3
done
echo lit > "$beat"`;

/** @param {string} beat @param {Screen[]} screens */
export const wayBackArgs = (beat, screens) => [
  '-c',
  WAY_BACK,
  'afk-way-back',
  beat,
  ...screens.flatMap((s) => [ s.id, String(s.light), s.auto ? 'on' : 'off' ]),
];

/** the ids of the screens there now; it prints objects with a comma between, no list @param {string} said */
export const screenIdsOf = (said) =>
  /** @type {{ deviceType?: string, UUID?: string }[]} */ (
    JSON.parse(`[${ said }]`)
  ).flatMap((s) => (s.deviceType === 'Display' && s.UUID ? [ s.UUID ] : []));

/**
 * @param {{ afk: () => Promise<Afk | null | undefined>, beat: { clear: () => Promise<unknown>, read: () => Promise<string | null> },
 *   cli: (args: string[]) => Promise<{ code: number | null, stdout: string }>, clock: Clock, file: () => Promise<SettingsFile>,
 *   isOnPower: () => Promise<boolean>, kept: { read: () => Promise<Dark | null>, write: (dark: Dark | null) => Promise<unknown> },
 *   log: (reason: string) => void, now: () => number, touchedAt: () => Promise<number>, wayBack: (screens: Screen[]) => void }} deps
 * @returns {() => Promise<void>} one tick
 */
export function createDarkScreens({
  afk,
  beat,
  cli,
  clock,
  file,
  isOnPower,
  kept,
  log,
  now,
  touchedAt,
  wayBack,
}) {
  let isBusy = false;
  let hasLogged = false;
  let darkRestsUntil = 0;
  let awayRestsUntil = 0;

  /** @param {string[]} args */
  const ask = async (args) => {
    const { code, stdout } = await cli(args);
    if (code !== 0)
      throw new Error(`betterdisplaycli ${ args[ 0 ] } ${ args[ 1 ] }: exit ${ code }`);

    return stdout.trim();
  };
  const idsNow = async () => screenIdsOf(await ask([ 'get', '--identifiers' ]));
  /** @param {string} id @returns {Promise<number | null>} null for one with no light of its own to set */
  const lightOf = async (id) => {
    const { code, stdout } = await cli([
      'get',
      '--hardwareBrightness',
      `--UUID=${ id }`,
    ]);
    const light = Number.parseFloat(stdout);

    return code === 0 && Number.isFinite(light) ? light : null;
  };
  /** @param {string} id @param {number} light */
  const setLight = (id, light) =>
    ask([ 'set', `--hardwareBrightness=${ light }`, `--UUID=${ id }` ]);
  /** @param {string} id @param {'off' | 'on'} to */
  const setAuto = (id, to) =>
    ask([ 'set', `--autoBrightness=${ to }`, `--UUID=${ id }` ]);

  /** the 💨 the screens are dark for, null with none; a read that fails is none, so what is not known never keeps him in the dark */
  async function darkFrom() {
    try {
      const [ is, set ] = await Promise.all([ afk(), file() ]);
      const isDue =
        is?.on &&
        set?.rows?.[ DARK_ROW ] === true &&
        isHoldDue(is, set, clock, now());

      return isDue && (await isOnPower()) ? Number(is.from) : null;
    } catch {
      return null;
    }
  }

  /**
   * puts each screen's light back, unless it is no longer the zero set here
   * @param {Dark} dark @param {(raised: string[], left: Screen[]) => Dark | null} [after] what is kept once they are lit
   * @returns {Promise<{ isAway: boolean, left: Screen[] }>} the lines that stay, and whether only for screens that are away
   */
  async function lighten(
    dark,
    after = (
      /** @type {string[]} */ _raised,
      /** @type {Screen[]} */ screens,
    ) => (screens.length ? { ...dark, screens } : null),
  ) {
    const there = await idsNow();
    /** @type {string[]} */
    const raised = [ ...dark.raised ];
    let left = dark.screens;

    for (const screen of dark.screens.filter((s) => there.includes(s.id))) {
      const light = await lightOf(screen.id);
      if (light === null) continue;
      // the room's control first: taken up again after the light, it once moved it, 0.063 to 0.416 (24 Dec)
      if (screen.auto) await setAuto(screen.id, 'on');
      if (light === 0) await setLight(screen.id, screen.light);
      if (light !== 0) raised.push(screen.id);
      left = left.filter((s) => s !== screen);
      if (left.length) await kept.write({ ...dark, raised, screens: left });
    }
    const isAway = !left.some((s) => there.includes(s.id));
    if (isAway) await kept.write(after(raised, left));

    return { isAway, left };
  }

  /** @param {number} from @param {Screen[]} left lines whose screens are away @param {string[]} raised */
  async function darken(from, left, raised = []) {
    /** @type {Screen[]} */
    const screens = [];

    for (const id of await idsNow()) {
      const light = await lightOf(id);
      // a zero is no light to put back
      if (!light || raised.includes(id) || left.some((s) => s.id === id))
        continue;
      const auto = await cli([ 'get', '--autoBrightness', `--UUID=${ id }` ]);
      screens.push({ auto: auto.stdout.trim() === 'on', from, id, light });
    }
    const dark = {
      at:      now(),
      from,
      isLit:   false,
      isSet:   false,
      raised,
      screens: [ ...left, ...screens ],
    };
    await kept.write(dark);
    await setZero(dark);
  }

  /** once a 💨: a screen that refuses is logged and left, or each try would take a light he raised since @param {Dark} dark */
  async function setZero(dark) {
    /** @type {unknown[]} */
    const refused = [];
    await beat.clear();

    for (const screen of dark.screens.filter((s) => s.from === dark.from)) {
      try {
        if (screen.auto) await setAuto(screen.id, 'off');
        await setLight(screen.id, 0);
      } catch (error) {
        refused.push(error);
      }
    }
    await kept.write({ ...dark, isSet: true });
    if (refused.length) throw refused[ 0 ];
  }

  async function look() {
    const from = await darkFrom();
    const dark = await kept.read();
    if (from === null) {
      darkRestsUntil = 0;
      if (!dark || now() < awayRestsUntil) return;
      const { isAway, left } = await lighten(dark);
      if (left.length && isAway) awayRestsUntil = now() + REST_MS;

      return;
    }
    awayRestsUntil = 0;
    if (dark?.from !== from) {
      if (now() < darkRestsUntil) return;
      darkRestsUntil = now() + REST_MS;
      await darken(from, dark ? (await lighten(dark)).left : []);

      return;
    }
    if (dark.isLit) {
      if (now() - (await touchedAt()) >= UNTOUCHED_MS)
        await darken(from, dark.screens, dark.raised);

      return;
    }
    if (!dark.isSet || (await beat.read())?.trim() === 'lit')
      await setZero(dark);
    const own = dark.screens.filter((s) => s.from === from);
    if (!own.length) return;
    wayBack(own);
    // he is back and 💨 may well stay on: a black Mac is no way to meet him
    if ((await touchedAt()) > Math.max(dark.at, from + LEAVING_MS))
      await lighten(dark, (raised, screens) => ({
        ...dark,
        isLit: true,
        raised,
        screens,
      }));
  }

  return async () => {
    if (isBusy) return;
    isBusy = true;

    try {
      await look();
      hasLogged = false;
    } catch (error) {
      if (!hasLogged) log(`the screens' light is not set: ${ error }`);
      hasLogged = true;
    } finally {
      isBusy = false;
    }
  };
}
