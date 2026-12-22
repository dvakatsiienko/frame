// x-herdr-fleet-stats: the fleet's last 24 hours in herdr's bottom band, read from `x fleet stats --json` (FRM-705). the
// numbers, their words and the window live in stats.json alone; runner.js says when `x` runs again

import { readFile } from 'fs/promises';
import { h_flex } from 'gpui-base';
import { View, div } from 'gpui-kit';
import { appHome, exec, home, layout, theme, watchFolder, window } from 'herdr';

import { PRESS_DIR, clockPressLine } from './band-press.js';
import { isBlockShown } from './deck-commands.js';
import { loadEmoji } from './emoji.js';
import { fiveHourOf, fivePace, idleWords } from './five-hour.js';
import { bandParts, skipWords, statsOf } from './fleet-stats.js';
import {
    TOUCH_READ,
    clockRows,
    createIdleClock,
    touchedAtOf,
} from './idle-clock.js';
import { appendPress } from './press-write.js';
import { createStatsRunner } from './runner.js';
import { SETTINGS_FILE } from './settings-file.js';
import { STATES, USAGE, json, onShelfWrite } from './shelf.js';
import { SIZE, sans } from './ui-type.js';
import { createUsagePopup } from './usage-popup.js';

/** @typedef {import('gpui-kit').Context} Context */
/** @typedef {import('gpui-kit').AsyncContext} AsyncContext */
/** @typedef {Record<'ansi2' | 'blocked' | 'border' | 'chrome' | 'dim' | 'foreground' | 'hover' | 'muted', import('gpui-kit').Color> & { stat_ahead?: import('gpui-kit').Color }} Theme */
/** @typedef {import('./fleet-stats.js').StatList} StatList */

const MOD = 'x-herdr-fleet-stats';
// a new turn's events land here, a day's folder at a time; a parked thread's live state, there
const WATCHED = () => [
    `${home()}/.claude/shelf/events`,
    `${home()}/.claude/sessions`,
];
const POLL_MS = 60_000;
// herdr's settings, where his «leave out of parked» row lives (x-herdr-chat's settings model)
const SETTINGS = () => `${home()}/${SETTINGS_FILE}`;

// the stats' hover shape: the area, then a line a number, lowercase (dima, 8 Dec 16:57)
/** @param {import('./five-hour.js').FiveHour | null} five @param {ReturnType<typeof fivePace>} pace */
const fiveTip = (five, pace) =>
    five
        ? [
              '5-hour window',
              `⛽ ${Math.round(five.pct)}% used`,
              five.gap === null
                  ? null
                  : `${pace.isOver ? '🪫' : '🔋'} ${Math.abs(five.gap)}% ${pace.isOver ? 'over' : 'under'} pace`,
              idleWords(five),
              pace.reset ? `⏳ resets in ${pace.reset}` : null,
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
        .bg(/** @type {import('gpui-kit').Color} */ (`${t.foreground}0f`));
/** @param {string} lead @param {string} value @param {import('gpui-kit').Color} color */
const stat = (lead, value, color) =>
    h_flex()
        .flex_none()
        .gap(4)
        .items_center()
        .when(Boolean(lead), (el) => el.child(div().child(lead)))
        .child(
            // T7's numbers are <b>: bold, never semibold
            div()
                .font_bold()
                .text_color(color)
                .whitespace_nowrap()
                .child(value),
        );

export default class FleetStats extends View {
    /** @type {StatList | null} */
    list = null;
    /** the last answer's data, kept when a later run fails @type {unknown} */
    data = null;
    /** the shelf usage file x-mod-stash writes at each turn @type {unknown} */
    usage = null;
    usagePopup = createUsagePopup();
    runner = createStatsRunner({
        after: () => {},
        isShown: () => false,
        log: () => {},
        now: Date.now,
        onData: () => {},
        read: async () => ({ ok: false, reason: 'not started' }),
    });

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
            gapMs: () => (this.list?.gapSeconds ?? 30) * 1000,
            isShown: () =>
                window()?.visible !== false &&
                isBlockShown(layout(), (c) => c.mod === MOD),
            log: (reason) => console.error(`${MOD}: ${reason}`),
            now: Date.now,
            onData: (data) => {
                this.data = data;
                live.notify();
            },
            // his settings row is read at each run, so a change there shows at the next one
            read: async () =>
                statsOf(
                    await exec(`${home()}/.local/bin/x`, [
                        'fleet',
                        'stats',
                        '--json',
                        '--hours',
                        String(this.list?.hours ?? 24),
                        '--skip',
                        skipWords(
                            await readFile(SETTINGS(), 'utf8').catch(
                                () => null,
                            ),
                        ).join(','),
                    ]).catch(() => null),
                ),
        });
        cx.timer.after(0, (later) => loadEmoji().then(() => later.notify()));
        cx.timer.after(0, (cx) =>
            cx.spawn(async (cx) => {
                live = cx;
                this.list = await readFile(
                    `${appHome()}/mods/${MOD}/stats.json`,
                    'utf8',
                )
                    .then((text) => JSON.parse(text))
                    .catch((e) => {
                        console.error(`${MOD}: stats.json unread, ${e}`);
                        return null;
                    });
                poke();
            }),
        );
        // with no list there is nothing to draw, so x never runs for it
        const poke = () => {
            if (this.list) this.runner.poke();
        };
        for (const dir of WATCHED())
            cx.spawn(async (cx) => {
                for (;;) {
                    try {
                        await watchFolder(dir);
                    } catch {
                        await cx.sleep(POLL_MS);
                    }
                    live = cx;
                    poke();
                }
            });
        onShelfWrite(cx, USAGE, (cx) =>
            cx.spawn(async (cx) => {
                this.usage = await json(USAGE);
                cx.notify();
            }),
        );
        // his own herdr alone runs AFK's clock: a probe window would press his real 💨
        if (appHome() === `${home()}/.config/herdr-app`)
            createIdleClock({
                afk: async () => (await json(`${STATES}/fleet.json`))?.afk,
                after: (ms, run) => cx.timer.after(ms, run),
                log: (reason) => console.error(`${MOD}: ${reason}`),
                now: Date.now,
                press: (on, at) =>
                    appendPress(
                        `${home()}/${PRESS_DIR}`,
                        clockPressLine(on, at),
                    ),
                rows: async () => clockRows(await json(SETTINGS())),
                touchedAt: async () =>
                    touchedAtOf(await exec('/bin/sh', TOUCH_READ)),
            }).start();
        // the pace and ⏳ move by the minute with no write
        cx.timer.every(POLL_MS, (cx) => {
            live = cx;
            poke();
            cx.notify();
        });
    }

    render() {
        return this.draw().font_family(sans());
    }

    draw() {
        const t = /** @type {Theme} */ (theme());
        this.runner.shown();
        const parts =
            this.list && this.data ? bandParts(this.list, this.data) : [];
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
                    /** @type {Record<string, any>} */ (t).panel_edge ??
                        t.chrome,
                )
                .text_size(SIZE.small)
                // T7 and T14: the band's words in the theme's dim (#5d656a, #959da3), never muted
                .text_color(t.dim)
                // the 5h window is the plan's, the rest the fleet's: its own pill, a rule between them (his 14:32 shot)
                .when(Boolean(pace.pace || pace.reset), (el) =>
                    el.child(
                        pill(t)
                            .id(`${MOD}-five`)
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
                                        pace.isOver
                                            ? t.blocked
                                            : (t.stat_ahead ?? t.ansi2),
                                    ),
                                ),
                            )
                            .when(Boolean(pace.reset), (el) =>
                                el.child(
                                    stat('⏳', pace.reset ?? '', t.foreground),
                                ),
                            ),
                    ),
                )
                .children(
                    // one pill a group, as the ⛽ one (FRM-735); a line wider than the block shrinks them, never the ⛽
                    // pill (dima, 8 Dec 16:18)
                    parts.map((part) =>
                        pill(t)
                            .id(`${MOD}-${part.key}`)
                            .when(Boolean(part.tip), (el) =>
                                el.tooltip(part.tip),
                            )
                            .min_w(0)
                            .overflow_hidden()
                            .children(
                                // T7 writes a dotted group as one number, «9h 50m • 26m», a space each side of the dot
                                part.isDotted &&
                                    part.pieces.slice(1).every((p) => !p.lead)
                                    ? [
                                          stat(
                                              part.pieces[0]?.lead ?? '',
                                              part.pieces
                                                  .map((p) => p.value)
                                                  .join(' • '),
                                              t.foreground,
                                          ),
                                      ]
                                    : part.pieces.flatMap((p, i) => [
                                          ...(i && part.isDotted
                                              ? [div().flex_none().child('•')]
                                              : []),
                                          stat(p.lead, p.value, t.foreground),
                                      ]),
                            ),
                    ),
                )
        );
    }
}
