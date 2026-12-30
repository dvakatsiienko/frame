// x-herdr-fleet-stats: the fleet's last 24 hours in herdr's bottom band, read from `x fleet stats --json` (FRM-705). the
// numbers, their words and the window live in stats.json alone; runner.js says when `x` runs again

import { mkdir, readdir, readFile, unlink } from 'fs/promises';
import { h_flex } from 'gpui-base';
import { div, View } from 'gpui-kit';
import {
  agents,
  appHome,
  exec,
  home,
  layout,
  readTextFile,
  setShared,
  shared,
  theme,
  window,
  writeTextFile,
} from 'herdr';

import {
  ALIVE_LOOK_MS,
  createAliveWatch,
  LOST_LOOK_MS,
} from './alive-watch.js';
import { clockPressLine } from './band-press.js';
import {
  CLI_LIMIT_MS,
  createDarkScreens,
  createKeptFile,
  DARK_TICK_MS,
  TOUCH_LOOK_MS,
  wayBackArgs,
} from './dark-screens.js';
import { isBlockShown } from './deck-commands.js';
import { loadEmoji } from './emoji.js';
import { fiveHourOf, fivePace, idleWords } from './five-hour.js';
import { bandParts, skipWords, statsOf } from './fleet-stats.js';
import { onFolderChange } from './folder-change.js';
import {
  clockRows,
  createIdleClock,
  TOUCH_FILE,
  touchedAtOf,
} from './idle-clock.js';
import {
  createMacHold,
  HOLD_ARGS,
  HOLD_TICK_MS,
  isPowerOf,
  POWER_ARGS,
} from './mac-hold.js';
import { appendPress } from './press-write.js';
import { createStatsRunner } from './runner.js';
import { isThreadSession } from './session-state.js';
import {
  EVENTS_DIR,
  FLEET_FILE,
  PRESS_DIR,
  SESSIONS_DIR,
  SETTINGS_FILE,
} from './shelf-paths.js';
import { json, onShelfWrite, USAGE } from './shelf.js';
import { ALIVE_KEY, isThreadAlive } from './thread-alive.js';
import { sans, SIZE } from './ui-type.js';
import { createUsagePopup } from './usage-popup.js';

/** @typedef {import('gpui-kit').Context} Context */
/** @typedef {import('gpui-kit').AsyncContext} AsyncContext */
/** @typedef {Record<'ansi2' | 'blocked' | 'border' | 'chrome' | 'dim' | 'foreground' | 'hover' | 'muted', import('gpui-kit').Color> & { stat_ahead?: import('gpui-kit').Color }} Theme */
/** @typedef {import('./fleet-stats.js').StatList} StatList */

const MOD = 'x-herdr-fleet-stats';
// a new turn's events land here, a day's folder at a time; a parked thread's live state, there
const WATCHED = () => [ `${ home() }/${ EVENTS_DIR }`, `${ home() }/${ SESSIONS_DIR }` ];
const POLL_MS = 60_000;
// herdr's settings, where his «leave out of parked» row lives (x-herdr-chat's settings model)
const SETTINGS = () => `${ home() }/${ SETTINGS_FILE }`;

// the stats' hover shape: the area, then a line a number, lowercase (dima, 8 Dec 16:57)
/** @param {import('./five-hour.js').FiveHour | null} five @param {ReturnType<typeof fivePace>} pace */
const fiveTip = (five, pace) =>
  five
    ? [
        '5-hour window',
        `⛽ ${ Math.round(five.pct) }% used`,
        five.gap === null
          ? null
          : `${ pace.isOver ? '🪫' : '🔋' } ${ Math.abs(five.gap) }% ${ pace.isOver ? 'over' : 'under' } pace`,
        idleWords(five),
        pace.reset ? `⏳ resets in ${ pace.reset }` : null,
      ]
        .filter(Boolean)
        .join('\n')
    : '';

// every pill of the band one shape, as T7 draws it: 22 px tall, 9 px in, 9 px between stats, an ink wash of 6 %
/** @param {Theme} t */
const pill = (t) =>
  h_flex()
    .h(22)
    .px(9)
    .gap(9)
    .items_center()
    .rounded(11)
    .bg(/** @type {import('gpui-kit').Color} */ (`${ t.foreground }0f`));
/** @param {string} lead @param {string} value @param {import('gpui-kit').Color} color */
const stat = (lead, value, color) =>
  h_flex()
    .flex_none()
    .gap(4)
    .items_center()
    .when(Boolean(lead), (el) => el.child(div().child(lead)))
    .child(
      // T7's numbers are <b>: bold, never semibold
      div().font_bold().text_color(color).whitespace_nowrap().child(value),
    );

export default class FleetStats extends View {
  /** the last answer's data, kept when a later run fails @type {unknown} */
  data = null;
  /** @type {StatList | null} */
  list = null;
  runner = createStatsRunner({
    after:   () => {},
    isShown: () => false,
    log:     () => {},
    now:     Date.now,
    onData:  () => {},
    read:    async () => ({ ok: false, reason: 'not started' }),
  });
  /** the shelf usage file x-mod-stash writes at each turn @type {unknown} */
  usage = null;
  usagePopup = createUsagePopup();

  draw() {
    const t = /** @type {Theme} */ (theme());
    this.runner.shown();
    const parts = this.list && this.data ? bandParts(this.list, this.data) : [];
    const five = fiveHourOf(this.usage, Date.now());
    const pace = fivePace(five);

    return (
      h_flex()
        .id(MOD)
        .size_full()
        .overflow_hidden()
        .pl(14)
        .pr(6)
        .gap(6)
        .items_center()
        .justify_end()
        // the status band's own look, so the two blocks read as one band
        .bg(t.chrome)
        .rounded_r(12)
        // T7's 1 px white edge round the band, this block's three sides of it
        .border_r_1()
        .border_t_1()
        .border_b_1()
        .border_color(
          /** @type {Record<string, any>} */ (t).panel_edge ?? t.chrome,
        )
        .text_size(SIZE.small)
        // T7 and T14: the band's words in the theme's dim (#5d656a, #959da3), never muted
        .text_color(t.dim)
        // the 5h window is the plan's, the rest the fleet's: its own pill, a rule between them (his 14:32 shot)
        .when(Boolean(pace.pace || pace.reset), (el) =>
          el.child(
            pill(t)
              .id(`${ MOD }-five`)
              .flex_none()
              .cursor_pointer()
              .tooltip(fiveTip(five, pace))
              .on_mouse_down('left', (e) =>
                this.usagePopup.press(this.usage, e.position),
              )
              .when(Boolean(pace.pace), (el) =>
                el.child(
                  stat(
                    '⛽',
                    pace.pace ?? '',
                    pace.isOver ? t.blocked : (t.stat_ahead ?? t.ansi2),
                  ),
                ),
              )
              .when(Boolean(pace.reset), (el) =>
                el.child(stat('⏳', pace.reset ?? '', t.foreground)),
              ),
          ),
        )
        .children(
          // one pill a group, as the ⛽ one (FRM-735); a line wider than the block shrinks them, never the ⛽
          // pill (dima, 8 Dec 16:18)
          parts.map((part) =>
            pill(t)
              .id(`${ MOD }-${ part.key }`)
              .when(Boolean(part.tip), (el) => el.tooltip(part.tip))
              .min_w(0)
              .overflow_hidden()
              .children(
                // T7 writes a dotted group as one number, «9h 50m • 26m», a space each side of the dot
                part.isDotted && part.pieces.slice(1).every((p) => !p.lead)
                  ? [
                      stat(
                        part.pieces[ 0 ]?.lead ?? '',
                        part.pieces.map((p) => p.value).join(' • '),
                        t.foreground,
                      ),
                    ]
                  : part.pieces.flatMap((p, i) => [
                      ...(i && part.isDotted
                        ? [ div().flex_none().child('•') ]
                        : []),
                      stat(p.lead, p.value, t.foreground),
                    ]),
              ),
          ),
        )
    );
  }

  /** @param {unknown} _props @param {Context} cx */
  init(_props, cx) {
    /** @type {AsyncContext | Context} */
    let live = cx;
    this.runner = createStatsRunner({
      after: (ms, run) =>
        live.timer.after(ms, (c) => {
          live = c;
          run();
        }),
      gapMs:   () => (this.list?.gapSeconds ?? 30) * 1000,
      // at rest a run is missed like a hidden one's: the redraw that tells of the first thread sends it
      isShown: () =>
        isThreadAlive() &&
        window()?.visible !== false &&
        isBlockShown(layout(), (c) => c.mod === MOD),
      log:    (reason) => console.error(`${ MOD }: ${ reason }`),
      now:    Date.now,
      onData: (data) => {
        this.data = data;
        live.notify();
      },
      // his settings row is read at each run, so a change there shows at the next one
      read: async () =>
        statsOf(
          await exec(`${ home() }/.local/bin/x`, [
            'fleet',
            'stats',
            '--json',
            '--hours',
            String(this.list?.hours ?? 24),
            '--skip',
            skipWords(
              await readFile(SETTINGS(), 'utf8').catch(() => null),
            ).join(','),
          ]).catch(() => null),
        ),
    });
    cx.timer.after(0, (later) => loadEmoji().then(() => later.notify()));
    const start = (/** @type {AsyncContext | Context} */ from) =>
      from.spawn(async (cx) => {
        live = cx;
        this.list = await readFile(
          `${ appHome() }/mods/${ MOD }/stats.json`,
          'utf8',
        )
          .then((text) => JSON.parse(text))
          .catch((e) => {
            console.error(`${ MOD }: stats.json unread, ${ e }`);

            return null;
          });
        if (this.list) this.runner.poke();
      });
    cx.timer.after(0, start);
    // with no list there is nothing to draw: the next poke reads it again, so one failed read never empties the band
    const poke = () => {
      if (this.list) this.runner.poke();
      else start(live);
    };

    for (const dir of WATCHED())
      onFolderChange(cx, dir, (cx) => {
        live = cx;
        poke();
      });
    const sessionsDir = `${ home() }/${ SESSIONS_DIR }`;
    const lookAlive = createAliveWatch({
      hasAgents: () => agents().length > 0,
      lost:      () =>
        new Promise((over) => cx.timer.after(LOST_LOOK_MS, () => over(null))),
      ps:      (args) => exec('env', args, { timeout: 2000 }),
      records: async () => {
        const names = (await readdir(sessionsDir)).filter((name) =>
          name.endsWith('.json'),
        );
        const texts = await Promise.all(
          names.map((name) => readFile(`${ sessionsDir }/${ name }`, 'utf8')),
        );

        // a run for one answer is no thread of his
        return texts.filter(isThreadSession).map((text) => JSON.parse(text));
      },
      said: () => shared(ALIVE_KEY),
      say:  (isAlive) => setShared(ALIVE_KEY, isAlive),
    });
    onFolderChange(cx, sessionsDir, lookAlive);
    cx.timer.every(ALIVE_LOOK_MS, lookAlive);
    onShelfWrite(cx, USAGE, (cx) =>
      cx.spawn(async (cx) => {
        this.usage = await json(USAGE);
        cx.notify();
      }),
    );
    // his own herdr alone runs AFK's clock: a probe window would press his real 💨
    if (appHome() === `${ home() }/.config/herdr-app`) {
      const afk = async () => (await json(`${ home() }/${ FLEET_FILE }`))?.afk;
      const touchedAt = async () => {
        // before the read: behind a game its answer may come late, and a file is as old as when it was asked for
        const askedAt = Date.now();

        return touchedAtOf(
          await readTextFile(`${ home() }/${ TOUCH_FILE }`),
          askedAt,
        );
      };
      const clock = createIdleClock({
        afk,
        after:   (ms, run) => cx.timer.after(ms, run),
        isAlive: isThreadAlive,
        log:     (reason) => console.error(`${ MOD }: ${ reason }`),
        now:     Date.now,
        press:   (on, at) =>
          appendPress(`${ home() }/${ PRESS_DIR }`, clockPressLine(on, at)),
        rows: async () => clockRows(await json(SETTINGS())),
        touchedAt,
      });
      clock.start();
      const held = {
        afk,
        clock,
        file:      () => json(SETTINGS()),
        isOnPower: async () =>
          isPowerOf((await exec('/usr/bin/pmset', POWER_ARGS)).stdout),
        log: (/** @type {string} */ reason) =>
          console.error(`${ MOD }: ${ reason }`),
        now: Date.now,
      };
      const holdMac = createMacHold({
        ...held,
        hold: () => exec('/usr/bin/caffeinate', HOLD_ARGS),
      });
      // at once too: a reload may come as the last hold is about to end
      cx.timer.after(0, holdMac);
      cx.timer.every(HOLD_TICK_MS, holdMac);
      const dir = `${ appHome() }/data/${ MOD }`;
      const kept = `${ dir }/dark-screens.json`;
      const beat = `${ dir }/dark-screens.beat`;
      const darkScreens = createDarkScreens({
        ...held,
        beat: {
          clear: () => unlink(beat).catch(() => {}),
          read:  () => readTextFile(beat),
        },
        cli: (args) =>
          exec('betterdisplaycli', args, { timeout: CLI_LIMIT_MS }),
        kept: createKeptFile({
          path:   kept,
          read:   readTextFile,
          remove: unlink,
          write:  async (path, text, expected) => {
            await mkdir(dir, { recursive: true });
            await writeTextFile(path, text, expected);
          },
        }),
        touchedAt,
        wayBack: (screens, waitS) =>
          exec('/bin/sh', wayBackArgs(beat, screens, waitS)).catch((error) =>
            held.log(`no way back from the dark: ${ error }`),
          ),
      });
      cx.timer.after(0, darkScreens.tick);
      cx.timer.every(DARK_TICK_MS, darkScreens.tick);
      cx.timer.every(TOUCH_LOOK_MS, darkScreens.lookForTouch);
    }
    // the pace and ⏳ move by the minute with no write
    cx.timer.every(POLL_MS, (cx) => {
      live = cx;
      if (isThreadAlive()) poke();
      cx.notify();
    });
  }

  render() {
    return this.draw().font_family(sans());
  }
}
