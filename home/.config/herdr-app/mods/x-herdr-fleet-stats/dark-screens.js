// AFK darkens the screens (FRM-791): his screens switched off lock the Mac at once, so while the Mac is held open their own light
// goes to nothing instead, no screen asleep. what each had is written to a file before the first change; that file is the only
// memory, so a herdr that reloads, dies or comes back finds it and puts the same light back

import { isHoldDue } from './mac-hold.js';

/** @typedef {import('./mac-hold.js').Clock} Clock */
/** @typedef {import('./idle-clock.js').Afk} Afk */
/** @typedef {import('./mac-hold.js').SettingsFile} SettingsFile */
/**
 * `auto`: the room sets its light; `from`: the 💨 that darkened it; `back`: its way back has begun, `light` until its light is set
 * and `auto` with only the room control or `soft` left; `shell`: the way back with herdr gone lit it, so what it reads now is his own
 * `soft`: the light BetterDisplay itself takes off the picture, kept for a screen whose own lowest light is still seen; with it
 * `light` may be null: its own light read nothing while the picture stood, as the Alienware's does with the Mac locked, so it is left as it is
 * @typedef {{ auto: boolean, back?: 'auto' | 'light' | 'shell', from: number, id: string, light: number | null, soft?: number }} Screen
 */
/**
 * `at`: when it went dark; `isSet`: every screen of this 💨 had its zero; `isLit`: the light came back while 💨 stays, by his touch or
 * as the dark was not due for a while; `raised`: the screens he lit by a key, left alone for the rest of this 💨
 * @typedef {{ at: number, from: number, isLit: boolean, isSet: boolean, raised: string[], screens: Screen[] }} Dark
 */

export const DARK_ROW = 'stash.afk.darkens-screens';
export const DARK_AFTER_ROW = 'stash.afk.darkens-after';
export const DARK_TICK_MS = 4000;
/** while it is dark his touch is looked for this often, so the light is back before he wonders */
export const TOUCH_LOOK_MS = 500;
/** the seconds from his press to the dark; the settings row takes the same ends */
const DARK_AFTER_S = { default: 30, max: 600, min: 5 };
/** a touch this soon after 💨 took effect is his leaving */
const LEAVING_MS = 30_000;
/** lit by his touch, it goes dark again once nobody touched the Mac for this long */
const UNTOUCHED_MS = 10 * 60_000;
/** the listener writes twice a second, so a touch this fresh may not stand in its file yet */
const WRITTEN_MS = 1000;
/** a BetterDisplay that hangs is let go before the next tick */
export const CLI_LIMIT_MS = 3000;
/** how long a dark that failed, or a light whose screen is unplugged, waits for its next try */
const REST_MS = 60_000;
/** the light of a screen left black by a file that no longer reads */
const SAFE_LIGHT = 0.5;
/** a black screen that never reads holds that file no longer than a minute */
const BLIND_TRIES = 15;
/** a screen that read no light as the dark began is asked again, once a minute */
const UNREAD_TRIES = 3;
/** the command of his touch says what it lit by then, one hanging screen and all; else each is looked at with no word of it */
const LIGHTING_MS = 30_000;
// longer than two ticks, so a slow one is no dead herdr
const WAY_BACK_S = 12;

/**
 * the way back with herdr gone: each tick starts one, and the last finds no newer and puts the light back itself. started with no
 * seconds to wait it is his touch's light: one command for all of it, since herdr behind a game hears of each command's end 10 s
 * and more late. it ends by itself and names in its beat file the screens it lit, so a herdr that comes back while 💨 lasts darkens
 * those again and no other. a herdr that only hung reads them after its next tick, so a new one ends at once while they stand, and
 * his touch's keeps them and says «now», so nobody takes the older word for its own. $1 its beat, $2 the seconds it waits, then id,
 * light, auto, soft (- for none of a light) a screen. all screens at once, each call taking 0.2 s and his touch waiting for 2 s at most; the
 * soft light first and unread, since it needs no answer of the screen and nobody moves it in the dark; refused, it is tried twice
 * more once the screen's own is back. a screen whose own light
 * never reads is set once all the same: black for good is worse than a light he moved. a call that hangs is let go after 3 s. it says nothing: with herdr
 * gone nobody reads its pipes, and one word, sh's own «Terminated» for that call, would end it before the light
 */
const WAY_BACK = `exec >/dev/null 2>&1
ask() {
  betterdisplaycli "$@" 2>/dev/null & call=$!
  { sleep 3; kill $call; } >/dev/null 2>&1 & limit=$!
  wait $call; code=$?
  kill $limit 2>/dev/null
  return $code
}
beat=$1; wait_s=$2; shift 2; lit=$(cat "$beat")
case "$lit" in
  lit*) [ "$wait_s" = 0 ] || exit 0 ;;
  *) lit=lit ;;
esac
own=$$-$(date +%s); echo "$own" > "$beat"; sleep "$wait_s"
[ "$wait_s" = 0 ] || [ "$(cat "$beat")" = "$own" ] || exit 0
[ "$wait_s" = 0 ] && lit="$lit now"
light_one() {
  soft=ok
  [ "$4" = - ] || ask set --softwareBrightness="$4" --UUID="$1" >/dev/null || soft=
  [ "$2" = - ] || light_own "$1" "$2" "$3"
  for try in 1 2; do
    [ "$soft" ] && break
    sleep 1; ask set --softwareBrightness="$4" --UUID="$1" >/dev/null && soft=ok
  done
  [ "$2" = - ] && [ "$soft" ] && echo "$1"
}
light_own() {
  for try in 1 2 3; do
    light=$(ask get --hardwareBrightness --UUID="$1") && [ -n "$light" ] && break
    light=; sleep 1
  done
  [ "$3" = on ] && ask set --autoBrightness=on --UUID="$1" >/dev/null
  case "$light" in
  '') ask set --hardwareBrightness="$2" --UUID="$1" >/dev/null && echo "$1" ;;
  0|0.0|0.00*)
    for try in 1 2 3; do
      ask set --hardwareBrightness="$2" --UUID="$1" >/dev/null && echo "$1" && break
      sleep 1
    done ;;
  esac
}
for id in $(while [ $# -ge 4 ]; do light_one "$@" & shift 4; done; wait); do lit="$lit $id"; done
echo "$lit" > "$beat"`;

/** how long after his press the screens go dark; a value the row could not hold reads as its default @param {SettingsFile} file */
export function darkAfterMs(file) {
  const set = Number(file?.rows?.[ DARK_AFTER_ROW ]);
  const isFit =
    Number.isInteger(set) && set >= DARK_AFTER_S.min && set <= DARK_AFTER_S.max;

  return (isFit ? set : DARK_AFTER_S.default) * 1000;
}

/** a clock set back since makes `since` lie ahead, and that wait is over @param {number} since @param {number} now @param {number} ms */
const isWithin = (since, now, ms) => now >= since && now - since < ms;

/** a screen's lowest may read a hair above nothing @param {number} light */
const isZero = (light) => light < 0.01;

/**
 * the file each screen's light is kept in. a write lands only on the text its look read, so of two copies of the mod, as at a
 * reload, the late one never takes the other's zeros for his light
 * @param {{ path: string, read: (path: string) => Promise<string | null>, remove: (path: string) => Promise<unknown>,
 *   write: (path: string, text: string, expected: string | null) => Promise<unknown> }} deps
 */
export function createKeptFile({ path, read, remove, write }) {
  /** @type {string | null} */
  let seen = null;

  return {
    /** @returns {Promise<'broken' | Dark | null>} null with no file; a read that fails rejects */
    async read() {
      seen = await read(path);
      if (seen === null) return null;
      try {
        const dark = JSON.parse(seen);

        return Array.isArray(dark?.screens) && Array.isArray(dark.raised)
          ? dark
          : 'broken';
      } catch {
        return 'broken';
      }
    },
    /** @param {Dark | null} dark null takes the file away */
    async write(dark) {
      if (dark) {
        const text = `${ JSON.stringify(dark, null, 2) }\n`;
        await write(path, text, seen);
        seen = text;

        return;
      }
      if ((await read(path)) !== seen)
        throw new Error('another copy wrote the kept light');
      if (seen !== null) await remove(path);
      seen = null;
    },
  };
}

/** @param {string} beat @param {Screen[]} screens @param {number} [waitS] */
export const wayBackArgs = (beat, screens, waitS = WAY_BACK_S) => [
  '-c',
  WAY_BACK,
  'afk-way-back',
  beat,
  String(waitS),
  ...screens.flatMap((s) => [
    s.id,
    String(s.light ?? '-'),
    s.auto ? 'on' : 'off',
    String(s.soft ?? '-'),
  ]),
];

/** the ids of the screens there now; it prints objects with a comma between, no list @param {string} said */
export const screenIdsOf = (said) =>
  /** @type {{ deviceType?: string, UUID?: string }[]} */ (
    JSON.parse(`[${ said }]`)
  ).flatMap((s) => (s.deviceType === 'Display' && s.UUID ? [ s.UUID ] : []));

/**
 * @param {{ afk: () => Promise<Afk | null | undefined>, beat: { clear: () => Promise<unknown>, read: () => Promise<string | null> },
 *   cli: (args: string[]) => Promise<{ code: number | null, stdout: string }>, clock: Clock, file: () => Promise<SettingsFile>,
 *   isOnPower: () => Promise<boolean>, kept: { read: () => Promise<'broken' | Dark | null>, write: (dark: Dark | null) => Promise<unknown> },
 *   log: (reason: string) => void, now: () => number, touchedAt: () => Promise<number>, wayBack: (screens: Screen[], waitS?: number) => void }} deps
 * @returns {{ lookForTouch: () => Promise<void>, tick: () => Promise<void> }}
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
  let isLooking = false;
  /** a kept file was there at the last look; one not looked for yet may be */
  let isKept = true;
  let hasLogged = false;
  /** when each last failed or found its screen away, 0 with no wait */
  let darkRestsFrom = 0;
  let awayRestsFrom = 0;
  let blindTries = 0;
  /**
   * while it is dark, the moment a touch after which lights it, and the lines of its screens; none while they are still looked up.
   * null once he touched the Mac, so nothing more goes dark in front of him
   * @type {{ after: number, screens: Screen[] } | null}
   */
  let black = null;
  /** since when the one command of his touch lights the screens; its beat names those it lit, and tells them from a light he raised @type {number | null} */
  let lightingSince = null;
  /** the command was asked for and no look has taken this dark as over yet: its light stays, whatever that look then reads */
  let isLightOwed = false;
  /** when the listener was last not heard: his ten minutes count from there, since a touch in it may be lost */
  let unheardAt = -Infinity;
  /** the screens that read no light as this dark began, and how often they were asked since */
  let unread = { ids: /** @type {string[]} */ ([]), tries: 0 };

  /** @param {string[]} args */
  const ask = async (args) => {
    const { code, stdout } = await cli(args);
    if (code !== 0)
      throw new Error(`betterdisplaycli ${ args[ 0 ] } ${ args[ 1 ] }: exit ${ code }`);

    return stdout.trim();
  };
  const idsNow = async () => screenIdsOf(await ask([ 'get', '--identifiers' ]));
  /** @param {string} id @param {'hardware' | 'software'} [of] @returns {Promise<number | null>} null for one with no such light to set */
  const lightOf = async (id, of = 'hardware') => {
    const { code, stdout } = await cli([
      'get',
      `--${ of }Brightness`,
      `--UUID=${ id }`,
    ]);
    const light = Number.parseFloat(stdout);

    return code === 0 && Number.isFinite(light) ? light : null;
  };
  /** @param {string} id @param {number} light @param {'hardware' | 'software'} [of] */
  const setLight = (id, light, of = 'hardware') =>
    ask([ 'set', `--${ of }Brightness=${ light }`, `--UUID=${ id }` ]);
  /** the soft light back whatever became of the screen's own, unless he moved it since @param {string} id @param {number} soft */
  const setSoftBack = async (id, soft) => {
    const light = await lightOf(id, 'software');
    if (light === null || isZero(light)) await setLight(id, soft, 'software');
  };
  /** @param {string} id @param {'off' | 'on'} to */
  const setAuto = (id, to) =>
    ask([ 'set', `--autoBrightness=${ to }`, `--UUID=${ id }` ]);

  /**
   * `from`: when the 💨 that is on takes effect, null with none, undefined when that did not read; `isShort`: its seconds end before
   * that; `isDue`: they are over and the screens are to be dark for it. what is not known is never due, so no failed read keeps him in the dark
   */
  async function readAfk() {
    const is = await afk().catch(() => null);
    // an off nobody is there to take ends it all the same, or its kept file would never go
    const isOn = is?.on === true && !clock.isOffAsked(is);
    const from = is ? (isOn ? Number(is.from) : null) : undefined;
    try {
      const set = await file();
      const afterMs = darkAfterMs(set);
      if (!is || !isOn || typeof is.from !== 'number')
        return { afterMs, from, isDue: false, isShort: false };
      const goesAt = (is.at ?? is.from) + afterMs;
      const isDue =
        set?.rows?.[ DARK_ROW ] === true &&
        now() >= goesAt &&
        // fewer seconds than the grace: dark before 💨 takes effect, which itself moves for nobody
        isHoldDue(
          { ...is, from: Math.min(is.from, goesAt) },
          set,
          clock,
          now(),
        ) &&
        (await isOnPower());

      return { afterMs, from, isDue, isShort: goesAt < is.from };
    } catch {
      return { afterMs: 0, from, isDue: false, isShort: false };
    }
  }

  /**
   * puts each screen's light back, unless it is no longer the zero set here. one that fails holds no other, and keeps its line
   * @param {Dark} dark @param {(raised: string[], left: Screen[]) => Dark | null} after what is kept once every screen there is lit
   * @returns {Promise<Screen[]>} the lines of the screens that are away
   */
  async function lighten(dark, after) {
    const raised = [ ...dark.raised ];
    let { screens } = dark;
    /** @type {unknown[]} */
    const refused = [];
    // a list that does not read hides no kept screen
    const there = await idsNow().catch((error) => {
      refused.push(error);

      return screens.map((s) => s.id);
    });
    /** @param {Screen} screen @param {Screen[]} line */
    const put = (screen, line) => {
      screens = screens.flatMap((s) => (s.id === screen.id ? line : [ s ]));
    };

    for (const screen of dark.screens.filter((s) => there.includes(s.id))) {
      /** @type {Screen[]} */
      let line = [];
      try {
        if (screen.soft !== undefined)
          await setSoftBack(screen.id, screen.soft).catch((error) => {
            refused.push(error);
            line = [{ ...screen, back: 'auto' }];
          });
        if (screen.light === null) {
          put(screen, line);
          continue;
        }
        let { back } = screen;
        if (back !== 'auto') {
          const light = await lightOf(screen.id);
          if (light === null) throw new Error(`${ screen.id } reads no light`);
          back = isZero(light) ? 'light' : 'auto';
          // a set that failed may have landed all the same: that light is no key of his
          const isOwn =
            screen.back === 'light' && Math.abs(light - screen.light) < 0.01;
          if (back === 'auto' && screen.back !== 'shell' && !isOwn)
            raised.push(screen.id);
          put(screen, [{ ...screen, back }]);
          // a file that takes no write keeps nobody in the dark
          await kept
            .write({ ...dark, raised, screens })
            .catch((error) => refused.push(error));
        }
        // the room's control first: taken up again after the light, it once moved it, 0.063 to 0.416 (24 Dec)
        if (screen.auto)
          await setAuto(screen.id, 'on').catch((error) => {
            refused.push(error);
            line = [{ ...screen, back: 'auto' }];
          });
        if (back === 'light')
          await setLight(screen.id, screen.light).catch(async (error) => {
            // the room would move it before the next try, and a light that moved reads as his key
            if (screen.auto) await setAuto(screen.id, 'off').catch(() => {});
            throw error;
          });
        put(screen, line);
      } catch (error) {
        refused.push(error);
      }
    }
    const isDone = !screens.some((s) => there.includes(s.id));
    await kept.write(
      isDone ? after(raised, screens) : { ...dark, raised, screens },
    );
    if (isDone && screens.length) awayRestsFrom = now();
    if (refused.length) throw refused[ 0 ];

    return screens;
  }

  /**
   * the Mac's own screen alone has a room control, and it is black at its lowest, so it keeps no soft light
   * @param {string} id @param {number} from @param {number} [soft] the soft light to put back when it reads our zero
   * @param {boolean} [isLast] asked for the last time: a soft light that still does not read is none
   * @returns {Promise<Screen | null | undefined>} null for a zero, no light to put back; undefined when one did not read
   */
  async function screenOf(id, from, soft = 1, isLast = false) {
    const light = await lightOf(id);
    if (light === null) return undefined;
    const auto = await cli([ 'get', '--autoBrightness', `--UUID=${ id }` ]);
    const isMacs = auto.code === 0;
    // one failed read is asked again at once: a screen he lit since keeps today's light by it
    const softNow = isMacs
      ? null
      : ((await lightOf(id, 'software')) ?? (await lightOf(id, 'software')));
    // a failed read taken for «no soft light» only dimmed the Alienware for a whole dark
    if (!isMacs && softNow === null && !isLast) return undefined;
    if (isZero(light))
      return softNow === null || isZero(softNow)
        ? null
        : { auto: false, from, id, light: null, soft: softNow };
    const screen = { auto: auto.stdout.trim() === 'on', from, id, light };

    return softNow === null
      ? screen
      : { ...screen, soft: isZero(softNow) ? soft : softNow };
  }

  /**
   * @param {number} from @param {number} at read before his last touch was, so a touch that lands meanwhile is after it
   * @param {Screen[]} away lines whose screens were away @param {string[]} raised
   */
  async function darken(from, at, away, raised = []) {
    /** @type {Screen[]} */
    const screens = [];
    let left = away;
    let isBlack = false;
    const there = await idsNow();
    unread = { ids: [], tries: 0 };

    for (const id of there) {
      const old = left.find((l) => l.id === id);
      if (raised.includes(id) && !old) continue;
      const screen = await screenOf(id, from, old?.soft);
      // back since and lit by him: today's light is the one to keep, the room's control as the old line knew it
      if (old && screen && screen.light !== null)
        left = left.map((l) =>
          l === old ? { ...screen, auto: old.auto || screen.auto } : l,
        );
      if (old) continue;
      if (screen) screens.push(screen);
      if (screen === null || screen?.light === null) isBlack = true;
      if (screen === undefined) unread.ids.push(id);
    }
    // black with no line of it: the kept file went, and the last way back alone still knows its light
    if (isBlack && (await isWayBackDue())) {
      darkRestsFrom = 0;

      return;
    }
    const dark = {
      at,
      from,
      isLit:   false,
      isSet:   false,
      raised,
      screens: [ ...left, ...screens ],
    };
    isKept = true;
    await kept.write(dark);
    awayRestsFrom = 0;
    await setZero(
      dark,
      dark.screens.filter((s) => there.includes(s.id)),
    );
  }

  /** a screen whose light did not read as the dark began follows once it does @param {Dark} dark */
  async function darkenUnread(dark) {
    if (!unread.ids.length || unread.tries >= UNREAD_TRIES) return;
    if (isWithin(darkRestsFrom, now(), REST_MS)) return;
    darkRestsFrom = now();
    unread.tries += 1;
    /** @type {Screen[]} */
    const found = [];
    /** @type {string[]} */
    const still = [];

    for (const id of unread.ids) {
      const screen = await screenOf(
        id,
        dark.from,
        1,
        unread.tries === UNREAD_TRIES,
      );
      if (screen) found.push(screen);
      if (screen === undefined) still.push(id);
    }
    unread.ids = still;
    // he came back while they were read
    if (!black) return;
    if (found.length) {
      const next = { ...dark, screens: [ ...dark.screens, ...found ] };
      await kept.write(next);
      await setZero(next, found);
    }
    if (still.length) throw new Error(`no light reads for ${ still.join(', ') }`);
  }

  /**
   * once a 💨, and once more for what a way back lit: a screen that refuses is logged and left, or each try would take a light he
   * raised since
   * @param {Dark} dark @param {Screen[]} own
   */
  async function setZero(dark, own) {
    /** @type {unknown[]} */
    const refused = [];
    let screens = dark.screens.map(({ back: _, ...s }) => s);
    await beat.clear();
    if (black) black.screens = screens;
    // before the first zero: a herdr that dies right after it leaves a way back
    startWayBack(screens);

    for (const [ i, screen ] of own.entries()) {
      try {
        if (black && screen.auto) await setAuto(screen.id, 'off');
        // he is back: the rest stays as it is, what it reads no key of his, and one still black from before gets its light
        if (!black) {
          const rest = own.slice(i).map((s) => s.id);
          screens = screens.map((s) =>
            rest.includes(s.id) ? { ...s, back: 'shell' } : s,
          );
          askLight(screens);
          break;
        }
        if (screen.light !== null) await setLight(screen.id, 0);
        if (black && screen.soft !== undefined)
          await setLight(screen.id, 0, 'software');
      } catch (error) {
        refused.push(error);
      }
    }
    await kept.write({ ...dark, isSet: true, screens });
    if (refused.length) throw refused[ 0 ];
  }

  /** the light back at once by one command, asked once a dark @returns {boolean} whether it still has to say what it lit */
  function lightAtOnce() {
    if (black) {
      askLight(black.screens);
      isLightOwed = true;
    }
    black = null;

    return lightingSince !== null;
  }

  /** @param {Screen[]} screens */
  function askLight(screens) {
    if (!screens.length || lightingSince !== null) return;
    lightingSince = now();
    wayBack(screens, 0);
  }

  /** @param {Screen[]} screens */
  function startWayBack(screens) {
    if (screens.length) wayBack(screens);
  }

  /** a kept file that no longer reads: his light is not known, so a black screen gets a safe one */
  async function lightenBlind() {
    /** @type {unknown[]} */
    const refused = [];

    for (const id of await idsNow()) {
      try {
        if (isZero((await lightOf(id, 'software')) ?? 1))
          await setLight(id, 1, 'software').catch((error) =>
            refused.push(error),
          );
        const light = await lightOf(id);
        if (light === null) throw new Error(`${ id } reads no light`);
        if (!isZero(light)) continue;
        await setAuto(id, 'on').catch((error) => refused.push(error));
        await setLight(id, SAFE_LIGHT);
      } catch (error) {
        refused.push(error);
      }
    }
    blindTries += 1;
    if (refused.length && blindTries < BLIND_TRIES) throw refused[ 0 ];
    blindTries = 0;
    await kept.write(null);
  }

  /** a way back that waits for its time or lights the screens now; its beat holds when it began */
  async function isWayBackDue() {
    const began = /^\d+-(\d+)$/.exec(((await beat.read()) ?? '').trim())?.[ 1 ];

    return Boolean(began) && isWithin(Number(began) * 1000, now(), REST_MS);
  }

  /** the screens the last way back lit, «now» among them after his touch; null when none ended since the last zero @returns {Promise<string[] | null>} */
  async function litByWayBack() {
    const [ word, ...ids ] = ((await beat.read()) ?? '').trim().split(' ');

    return word === 'lit' ? ids : null;
  }

  /** @returns {Promise<void>} */
  async function look() {
    if (lightingSince !== null) {
      const isOn = isWithin(lightingSince, now(), LIGHTING_MS);
      if (isOn && !(await litByWayBack())?.includes('now')) return;
      lightingSince = null;
    }
    const { afterMs, from, isDue, isShort } = await readAfk();
    const read = await kept.read();
    isKept = read !== null;
    if (read === 'broken') {
      black = null;

      return lightenBlind();
    }
    const lit = read && (await litByWayBack());
    /** @type {Dark | null} */
    const dark = read && {
      ...read,
      screens: read.screens.map((s) =>
        lit?.includes(s.id) ? { ...s, back: 'shell' } : s,
      ),
    };
    /** @param {string[]} raised @param {Screen[]} screens @returns {Dark | null} */
    const whileOn = (raised, screens) =>
      dark && { ...dark, isLit: true, raised, screens };
    /** @param {string[]} _ @param {Screen[]} screens @returns {Dark | null} */
    const onceOver = (_, screens) =>
      dark && screens.length ? { ...dark, screens } : null;
    const isOver = from === null || (from !== undefined && from !== dark?.from);
    let left = dark?.screens ?? [];

    if (dark && (isOver || !isDue)) {
      if (lightAtOnce()) return look();
      if (!dark.isLit && !isOver) awayRestsFrom = 0;
      if (left.length && !isWithin(awayRestsFrom, now(), REST_MS))
        left = await lighten(dark, isOver ? onceOver : whileOn);
      else if (!left.length && isOver) await kept.write(null);
    }
    if (!isDue || typeof from !== 'number') {
      black = null;
      darkRestsFrom = 0;

      return;
    }
    const at = now();
    // a touch nobody hears may be his, so no screen stays dark on it
    const touched = await touchedAt().catch(async (error) => {
      unheardAt = at;
      if (lightAtOnce()) return null;
      const isLit =
        dark?.isLit && !(left.length && !isWithin(awayRestsFrom, at, REST_MS));
      if (dark && !isOver && !isLit) await lighten(dark, whileOn);
      throw error;
    });
    if (touched === null) return look();
    // his seconds untouched, he was gone already and any touch lights it; else one in 💨's first moments is his leaving
    const lightsAfter = (/** @type {number} */ darkAt) =>
      isShort ? darkAt : Math.max(darkAt, from + LEAVING_MS);
    if (!dark || isOver || dark.isLit) {
      const touchedAgo =
        at - Math.max(touched, unheardAt <= at ? unheardAt : 0);
      // dark before 💨 takes effect he may still be here, so its seconds count from his last touch, and again once one lit the screens
      const isLeaving =
        touched <= from + LEAVING_MS &&
        (isShort ? touchedAgo >= afterMs : isOver);
      const isGone = isLeaving || touchedAgo >= UNTOUCHED_MS;
      if (!isGone) darkRestsFrom = 0;
      if (isGone) {
        if (isWithin(darkRestsFrom, now(), REST_MS)) return;
        darkRestsFrom = now();
        const darkAt = at - WRITTEN_MS;
        black = { after: lightsAfter(darkAt), screens: [] };
        isLightOwed = false;
        await darken(from, darkAt, left, isOver ? [] : dark?.raised);
      } else if (
        dark &&
        !isOver &&
        left.length &&
        !isWithin(awayRestsFrom, now(), REST_MS)
      )
        await lighten(dark, whileOn);

      return;
    }
    awayRestsFrom = 0;
    const isNew = !dark.isSet || lit !== null;
    // he is back and 💨 may well stay on: a black Mac is no way to meet him. no new way back meanwhile, or one that fails here at each
    // tick would hold off the last one too
    // a clock set back since makes each touch older than the dark
    if (touched > lightsAfter(dark.at) || at < dark.at || isLightOwed) {
      darkRestsFrom = 0;
      if (lightAtOnce()) return look();
      await lighten(dark, whileOn);
      isLightOwed = false;

      return;
    }
    // his touch came after the one read here
    if (lightingSince !== null) return look();
    black = { after: lightsAfter(dark.at), screens: dark.screens };
    if (isNew)
      await setZero(
        dark,
        dark.screens.filter((s) =>
          dark.isSet ? lit?.includes(s.id) : s.from === from,
        ),
      );
    else await darkenUnread(dark);
  }

  async function tick() {
    // before anything is asked, and though the last look still waits: behind a game an answer comes later than the way back's 12 s
    if (black) startWayBack(black.screens);
    // with the clock at rest only a screen still to be lit is looked after
    if (isBusy || (clock.isAtRest() && !isKept)) return;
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
  }

  return {
    /** one small file read, and none unless it is dark */
    async lookForTouch() {
      if (!black || isLooking) return;
      isLooking = true;
      const touched = await touchedAt().catch(() => {
        unheardAt = now();

        return Infinity;
      });
      isLooking = false;
      if (!black || touched <= black.after) return;
      lightAtOnce();
      await tick();
    },
    tick,
  };
}
