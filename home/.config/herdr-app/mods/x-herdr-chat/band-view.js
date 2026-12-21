// the band and the bottom bar: the thread's meters and the band's buttons (🍃 auto wind, 🚦 the deck, the override)
// over the quill, its state line, turn clock and Stop under it. the rules live in band.js; this file draws them and
// owns the facts they read: the stash's state, the presses, the override, each thread's 🍃

import { TextView, h_flex, v_flex } from 'gpui-base';
import { div, svg } from 'gpui-kit';
import {
    agents,
    exec,
    hc,
    home,
    layout,
    notify,
    openOverlay,
    readTextFile,
    run as runCommand,
    setShared,
    settings,
    shared,
    terminals,
    watchFolder,
} from 'herdr';

import { AFK_ENDS, needsAfkTypedPress } from './afk-typed.js';
import {
    AUTO_WIND_DOOR,
    DOCK_INSET,
    LEDGE,
    OVERRIDE_STORE,
    autoWind,
    autoWindAfterRead,
    autoWindFlipped,
    bandButtons,
    bandOf,
    bandStatus,
    isAfkEndedAt,
    isIdleStatus,
    isMeterOver,
    meterMarks,
    meterNumber,
    meterParts,
    meterRows,
    meterTip,
    overrideOf,
    pendingOf,
    pressesWaiting,
    stateLine,
    stateParts,
    turnClock,
    weekOf,
    windNoticeOf,
} from './band.js';
import {
    PRESS_DIR,
    PRESS_FILE,
    pressLine,
    withBandPress,
} from './band-press.js';
import { settingsOverlay } from './chat-asks.js';
import { deckNode, toggleDeck } from './deck-block.js';
import { fiveHourOf } from './five-hour.js';
import { ICONS } from './icons.js';
import { cornerStrip } from './parts.js';
import { pearlMeter } from './pearl-meter.js';
import { appendPress } from './press-write.js';
import { USAGE, json, onShelfWrite } from './shelf.js';
import { stepShimmer } from './step-shimmer.js';
import { THREADS_KEY } from './thread-facts.js';
import { sans } from './ui-type.js';
import { WIND, WIND_STORE, windOf } from './wind-lines.js';

/** @typedef {import('./chat-types.js').Color} Color */
/** @typedef {import('./chat-types.js').Context} Context */
/** @typedef {import('./chat-types.js').Theme} Theme */

// a 🍃 pressed on the cc band reaches no file herdr watches: the shown thread's key is asked again this often, and a
// read that failed this soon, never a minute of grey; a door that hangs (a lock, a prompt) ends at its timeout
const AUTO_WIND_MS = 60 * 1000;
const AUTO_WIND_RETRY_MS = 10 * 1000;
const AUTO_WIND_DOOR_MS = 10 * 1000;

/**
 * @param {{
 *   shownAddress: () => string | null,
 *   pid: () => number | null,
 *   turnStart: () => number | null,
 *   column: () => number,
 *   isReduced: () => boolean,
 * }} deps the shown thread's terminal and Claude, when its turn started, the chat's column width, reduce motion on in macOS
 */
export function createBand({
    shownAddress,
    pid,
    turnStart,
    column,
    isReduced,
}) {
    /** the step line's width as last drawn, the shimmer's way across it */
    let lineWidth = 0;
    /** how full the week gets before its number turns red: his settings row, its default until read */
    let weekWarn = 80;
    /** his «meters» row: the three stacked, or side by side in one row */
    let isSideBySide = false;
    /** the second wind's lines, 🧠's marks, as the stash applies them @type {import('./wind-lines.js').Wind} */
    let wind = WIND;
    /** the shown thread's band facts, as the stash wrote them @type {(import('./band.js').ThreadState & { sid: string }) | null} */
    let bandThread = null;
    /** his «AFK ends» row, and when he last typed a letter in this box @type {unknown} */
    let afkEnds = 'send';
    /** @type {number | null} */
    let letterAt = null;
    /** the fleet's afk and waker, as the stash wrote them @type {import('./band.js').FleetState | null} */
    let fleet = null;
    /** the band press file, which the deck's presses reach too @type {string | null} */
    let pressText = null;
    /** this band's own presses, until the state reads them @type {import('./band.js').Pending} */
    let pressed = {};
    /** @type {import('./band.js').Override} */
    let override = { isOn: false };
    /** the band as last drawn: a tick that finds it changed draws again */
    let bandKey = '';
    let isPressWatched = false;
    /** the shelf usage file x-mod-stash writes at each turn, read at each of its writes @type {unknown} */
    let usage = null;
    let isUsageWatched = false;
    /** Stop was pressed and the turn still works: a background task Esc cannot stop */
    let isStuck = false;
    /** each thread's 🍃 as the stash's door last read it, by session @type {Map<string, import('./band.js').AutoWind>} */
    let autoWinds = new Map();
    /** one flip and one read in flight per thread: a click during a read still flips */
    const autoWindFlipping = new Set();
    const autoWindReading = new Set();
    /** auto second wind on for the fleet: his settings row; off, 🍃 leaves the band */
    let hasAutoWind = true;
    /** the auto wind's heads-up line, in % context, as the stash applied it; none until read @type {number | null} */
    let windNotice = null;

    /** the band and the bottom bar as they draw now @param {number} now */
    function drawnNow(now) {
        const band = bandNow(now);
        return { band, bar: barNow(now, band.meters.wait) };
    }

    /** the shown thread's status, as the bar draws it @param {number} now */
    const statusNow = (now) =>
        bandStatus(
            shared(THREADS_KEY),
            pid(),
            agents().find((agent) => agent.address === shownAddress())
                ?.status ?? 'idle',
            now,
        );

    /**
     * the bottom bar as it draws now: a spinner or an idle ring, what the turn does, its clock, and Stop
     * @param {number} now
     * @param {string | null} wait what the idle thread waits on, as the deck read it
     */
    function barNow(now, wait) {
        const status = statusNow(now);
        const isWorking = status === 'working';
        const turnAt = turnStart();
        const parts = stateParts({
            hasTurnAt: turnAt !== null,
            isStuck: isStuck,
            status,
        });
        const report = isWorking
            ? terminals().find(
                  (terminal) => terminal.address === shownAddress(),
              )?.report
            : null;
        return {
            clock:
                parts.hasClock && turnAt !== null
                    ? turnClock(now - turnAt)
                    : null,
            hasStop: parts.hasStop && shownAddress() !== null,
            isWorking,
            line: stateLine({
                isBlocked: status === 'blocked',
                isStuck: isWorking && isStuck,
                isWorking,
                msg: typeof report === 'object' ? report?.msg : null,
                wait,
            }),
            mark: parts.mark,
        };
    }

    /**
     * the band as it draws now: its buttons, the thread's meters, and whether the deck still reads the thread
     * @param {number} now
     */
    function bandNow(now) {
        const state = {
            fleet,
            isDeckShown: isDeckShown(),
            override,
            thread: bandThread,
        };
        const pending = pressesWaiting(
            pressed,
            pendingOf(pressText, bandThread?.sid, now),
            bandButtons(state),
            now,
            fleet,
        );
        return {
            buttons: bandButtons({
                ...state,
                autoWind: autoWinds.get(bandThread?.sid ?? '')?.on ?? null,
                hasAutoWind: hasAutoWind,
                pending,
                windNotice,
            }),
            five: fiveHourOf(usage, now),
            meters: bandOf(shared(THREADS_KEY), pid(), now),
        };
    }

    /**
     * the facts that age with no event: the override's store is read again, and the band draws again once a stale
     * deck, a press past its wait or the override changed what it shows
     * @param {Context} cx
     */
    function ageBand(cx) {
        watchPresses(cx);
        if (!isUsageWatched) {
            isUsageWatched = true;
            onShelfWrite(cx, USAGE, (cx) =>
                cx.spawn(async (cx) => {
                    usage = await json(USAGE);
                    cx.notify();
                }),
            );
        }
        // 🍃 asks a program, so it runs beside the file reads and never holds them
        cx.spawn((cx) => readAutoWind(cx));
        pressed = pressesWaiting(
            pressed,
            {},
            bandButtons({
                fleet: fleet,
                isDeckShown: true,
                override: override,
                thread: bandThread,
            }),
            Date.now(),
            fleet,
        );
        cx.spawn(async (cx) => {
            const text = await readTextFile(
                `${home()}/${OVERRIDE_STORE}`,
            ).catch(() => null);
            let store = null;
            try {
                store = JSON.parse(text ?? 'null');
            } catch {}
            override = overrideOf(store, Date.now());
            const windText = await readTextFile(
                `${home()}/${WIND_STORE}`,
            ).catch(() => null);
            windNotice = windNoticeOf(windText);
            wind = windOf(windText);
            if (JSON.stringify(drawnNow(Date.now())) !== bandKey) cx.notify();
        });
    }

    /** the shown thread's 🍃 as the door reads it: asked on a new thread, then every AUTO_WIND_MS @param {Context} cx */
    async function readAutoWind(cx) {
        const sid = bandThread?.sid;
        if (!sid || !hasAutoWind || autoWindReading.has(sid)) return;
        const last = autoWinds.get(sid);
        const wait = last?.on === null ? AUTO_WIND_RETRY_MS : AUTO_WIND_MS;
        if (last && Date.now() - last.at < wait) return;
        autoWindReading.add(sid);
        const flips = last?.flips ?? 0;
        try {
            /** @type {boolean | null} */
            let on = null;
            try {
                on = await autoWind(autoWindDoor, sid);
            } catch (error) {
                console.log(
                    `second wind auto: the door did not answer: ${error}`,
                );
            }
            autoWinds = autoWindAfterRead(
                autoWinds,
                sid,
                on,
                flips,
                Date.now(),
            );
            cx.notify();
        } finally {
            autoWindReading.delete(sid);
        }
    }

    /** 🍃 flips through the stash's door, and shows what the door then reads, never the click's own guess @param {import('./band.js').BandButton} btn @param {Context} cx */
    function flipAutoWind(btn, cx) {
        const sid = bandThread?.sid;
        if (!sid || autoWindFlipping.has(sid)) return;
        autoWindFlipping.add(sid);
        cx.spawn(async (cx) => {
            try {
                const on = await autoWind(autoWindDoor, sid, !btn.isOn);
                autoWinds = autoWindFlipped(autoWinds, sid, on, Date.now());
            } catch (error) {
                notify({
                    body: String(error),
                    level: 'error',
                    title: 'second wind auto: the flip was not written',
                });
            } finally {
                autoWindFlipping.delete(sid);
            }
            cx.notify();
        });
    }

    /** a press on the deck or another band shows here at once; a folder not made yet is watched from the next tick @param {Context} cx */
    function watchPresses(cx) {
        if (isPressWatched) return;
        isPressWatched = true;
        cx.spawn(async (cx) => {
            try {
                for (;;) {
                    const watch = watchFolder(`${home()}/${PRESS_DIR}`);
                    pressText = await readTextFile(
                        `${home()}/${PRESS_FILE}`,
                    ).catch(() => null);
                    cx.notify();
                    await watch;
                }
            } catch {
                isPressWatched = false;
            }
        });
    }

    /**
     * the card over the quill, as T8 draws it: ⛽ the 5h window with its jellyfish at the pace, 🧠 the context with the
     * second wind's marks, 🫙 the week; stacked, or side by side with a rule between (his «meters» row)
     * @param {ReturnType<typeof bandNow>} now
     * @param {Theme} t
     * @param {{ week: number | null } | null} [opening] the opening screen's: ⛽ and 🫙 only, 🫙 the account's week, the card
     *   16 px inside the start card as T10 draws it
     */
    function band({ five, meters }, t, opening = null) {
        /** @param {import('./band.js').MeterRow} row */
        const meter = (row) => {
            const isStale = row.name !== '5h' && meters.isStale;
            return (
                h_flex()
                    .id(`chat-meter-${row.name}`)
                    .flex_1()
                    .min_w(0)
                    .min_h(16)
                    .gap(8)
                    .items_center()
                    .tooltip(
                        isStale
                            ? 'the deck has not read this thread for over 2 minutes'
                            : meterTip(row.name, row.pct),
                    )
                    // herdr draws an emoji a fifth larger than a browser: 11.7 draws T8's 14
                    .child(
                        div()
                            .flex_none()
                            .text_size(11.7)
                            .line_height('16px')
                            .child(METER_EMOJI[row.name] ?? '🫙'),
                    )
                    .child(
                        pearlMeter(t, {
                            ground: t.band_ground ?? t.raised,
                            marks: meterMarks(row, wind),
                            pace: row.name === '5h' ? (row.pace ?? null) : null,
                            parts: meterParts(row, wind),
                        }),
                    )
                    .child(
                        div()
                            .flex_none()
                            .min_w(32)
                            .text_right()
                            .text_size(13)
                            .line_height('16px')
                            .font_semibold()
                            .text_color(
                                isStale
                                    ? t.dim
                                    : isMeterOver(row, wind, weekWarn)
                                      ? t.ansi1
                                      : t.foreground,
                            )
                            .child(meterNumber(row.name, row.pct)),
                    )
            );
        };
        const rows = (
            opening
                ? meterRows({ ...meters, week: opening.week }, five).filter(
                      (row) => row.name !== 'ctx',
                  )
                : meterRows(meters, five)
        ).map(meter);
        const card = h_flex()
            .items_center()
            .pt(12)
            .px(16)
            .pb(22)
            .rounded_t(12)
            .bg(t.band_ground ?? t.raised)
            .border_t(1)
            .border_l(1)
            .border_r(1)
            .border_color(t.band_edge ?? t.border)
            .child(
                isSideBySide
                    ? h_flex()
                          .flex_1()
                          .min_w(0)
                          .items_center()
                          .children(
                              rows.flatMap((row, i) =>
                                  i === 0 ? [row] : [meterRule(t), row],
                              ),
                          )
                    : v_flex().flex_1().min_w(0).gap(5).children(rows),
            );
        if (opening) return div().flex_none().mx(16).mb(-10).child(card);
        return h_flex()
            .id('chat-band-row')
            .w_full()
            .flex_none()
            .justify_center()
            .px(18)
            .on_mouse_down('left', (_event, cx) => cx.stop_propagation())
            .child(
                div()
                    .w_full()
                    .max_w(column())
                    .flex_none()
                    // as wide as the ledge under the quill, the quill wider between them (dima's o3, 15 Dec 14:19)
                    .px(DOCK_INSET + LEDGE.inset)
                    // the card's foot slides 10 px under the quill, which draws after it and so over it
                    .mb(-10)
                    .child(card),
            );
    }

    /**
     * a band button as T11's toggles: off, an ink 16 % edge on no ground and a faded emoji; on, white with a 1.5 px ink
     * edge; the override on is his hazard, orange; near its second wind, a still blue edge (FRM-620:W47)
     * @param {import('./band.js').BandButton} btn @param {Theme} t
     */
    function bandChip(btn, t) {
        const isOverride = btn.key === 'override';
        const edge = btn.isNear
            ? t.working
            : btn.isOn
              ? isOverride
                  ? t.blocked
                  : (t.start_edge ?? t.foreground)
              : /** @type {Color} */ (`${t.foreground}29`);
        return (
            div()
                .id(`chat-band-${btn.key}`)
                .size(28)
                .flex_none()
                .flex()
                .items_center()
                .justify_center()
                .rounded(8)
                .border(btn.isOn || btn.isNear ? 1.5 : 1)
                .border_color(edge)
                .when(btn.isOn, (el) =>
                    el.bg(isOverride ? t.blocked : t.raised),
                )
                .tooltip(
                    btn.isNear ? `${btn.tip}: near, it runs soon` : btn.tip,
                )
                .when(!btn.isLive, (el) => el.opacity(0.4).cursor_not_allowed())
                .when(btn.isLive, (el) =>
                    el
                        .cursor_pointer()
                        .hover((style) =>
                            style.border_color(btn.isOn ? edge : t.muted),
                        )
                        .on_click((_event, cx) => pressBand(btn, cx)),
                )
                // herdr draws an emoji a fifth larger than a browser: 12.5 draws T11's 15
                .child(
                    div()
                        .text_size(12.5)
                        .when(!btn.isOn, (el) => el.opacity(0.45))
                        .child(btn.emoji),
                )
        );
    }

    /**
     * the ledge under the quill, as T11 draws it: the thread's state strip and line, its turn clock, the band's buttons,
     * a rule, and Stop far right; its top 10 px lie under the quill, which the caller draws after it
     * @param {ReturnType<typeof barNow>} now
     * @param {ReturnType<typeof bandNow>['buttons']} buttons
     * @param {Theme} t
     */
    function bar({ clock, hasStop, isWorking, line }, buttons, t) {
        return (
            h_flex()
                .id('chat-bar-row')
                .absolute()
                .left(DOCK_INSET + LEDGE.inset)
                .right(DOCK_INSET + LEDGE.inset)
                .bottom(0)
                .h(LEDGE.height)
                .overflow_hidden()
                .items_center()
                .gap(10)
                .pt(LEDGE.under)
                .pr(8)
                .pl(18)
                .rounded_b(12)
                .bg(t.band_ground ?? t.raised)
                .border_b(1)
                .border_l(1)
                .border_r(1)
                .border_color(t.band_edge ?? t.border)
                .on_mouse_down('left', (_event, cx) => cx.stop_propagation())
                // the strip is cut by the ledge's round foot; its top, as tall again, lies under the quill
                .child(
                    div()
                        .absolute()
                        .left(0)
                        .top(-LEDGE.height)
                        .child(
                            cornerStrip(
                                t,
                                isWorking ? 'working' : 'idle',
                                LEDGE.height * 2 - 1,
                                11,
                                { breath: null },
                            ),
                        ),
                )
                .child(
                    div()
                        .id('chat-bar-line')
                        .relative()
                        .flex_1()
                        .min_w(0)
                        .truncate()
                        .on_size_change((size, cx) => {
                            // herdr's sizes are window px, the line's own are not
                            const drawn =
                                size.width / (Number(settings().zoom) || 1);
                            if (Math.abs(drawn - lineWidth) < 1) return;
                            lineWidth = drawn;
                            cx.notify();
                        })
                        .text_size(13)
                        .text_color(t.foreground)
                        .tooltip(line.replaceAll('**', ''))
                        // a wait is markdown, its fleet names bold (FRM-618:W41)
                        .child(
                            isWorking
                                ? line
                                : div()
                                      .h(18)
                                      .overflow_hidden()
                                      .child(
                                          TextView.markdown(
                                              'chat-bar-wait',
                                              line,
                                          )
                                              .font_family(sans())
                                              .text_color(t.muted),
                                      ),
                        )
                        .when(
                            isWorking && lineWidth > 0 && !isReduced(),
                            (el) =>
                                el.child(
                                    stepShimmer(
                                        lineWidth,
                                        t.band_ground ?? t.raised,
                                    ),
                                ),
                        ),
                )
                .when(clock !== null, (el) =>
                    el.child(
                        div()
                            .flex_none()
                            .text_size(13)
                            .text_color(t.dim)
                            .child(clock ?? ''),
                    ),
                )
                .child(
                    h_flex()
                        .flex_none()
                        .gap(6)
                        .items_center()
                        .children(buttons.map((btn) => bandChip(btn, t)))
                        .when(hasStop, (el) =>
                            el
                                .child(
                                    div()
                                        .flex_none()
                                        .w(1)
                                        .h(16)
                                        .mx(4)
                                        .bg(
                                            /** @type {Color} */ (
                                                `${t.foreground}1f`
                                            ),
                                        ),
                                )
                                .child(
                                    h_flex()
                                        .id('chat-stop')
                                        .flex_none()
                                        .h(28)
                                        .gap(5)
                                        .px(9)
                                        .items_center()
                                        .rounded(8)
                                        .border(1)
                                        .border_color(t.input)
                                        .bg(t.raised)
                                        .text_size(12)
                                        .text_color(t.foreground)
                                        .cursor_pointer()
                                        .hover((style) => style.bg(t.hover))
                                        .tooltip('stop the turn')
                                        .child(svg(ICONS.stop).size(12))
                                        .child('stop')
                                        .on_click((_event, cx) => stop(cx)),
                                ),
                        ),
                )
        );
    }

    /**
     * Stop presses Esc in the thread, never `hc interrupt`: that presses Ctrl+C, and a second one quits Claude. a turn
     * still working 3 s later runs a background task Esc cannot stop, and the bar says so for a while
     * @param {Context} cx
     */
    function stop(cx) {
        const address = shownAddress();
        if (!address) return;
        cx.spawn(async () => {
            await hc(['keys', address, 'esc']);
        });
        cx.timer.after(3000, (later) => {
            const isStill =
                agents().find((agent) => agent.address === address)?.status ===
                'working';
            if (!isStill || shownAddress() !== address) return;
            isStuck = true;
            later.notify();
            later.timer.after(8000, (after) => {
                isStuck = false;
                after.notify();
            });
        });
    }

    /**
     * 🚦 and 🎛️ act at once; wind, hot, waker, AFK and 🔓 write a press the stash answers, the state it asks for
     * shown until then
     * @param {import('./band.js').BandButton} btn
     * @param {Context} cx
     */
    function pressBand(btn, cx) {
        if (btn.key === 'board') {
            toggleDeck({ layout, run: runCommand, setShared });
            cx.notify();
            return;
        }
        if (btn.key === 'settings') {
            openOverlay(settingsOverlay('dock'));
            return;
        }
        if (btn.key === 'auto') {
            flipAutoWind(btn, cx);
            return;
        }
        const key = /** @type {import('./band-press.js').PressKey} */ (btn.key);
        if (!['wind', 'hot', 'waker', 'afk', 'override'].includes(key)) return;
        const sid = bandThread?.sid ?? null;
        if ((key === 'wind' || key === 'hot') && !sid) return;
        const at = Date.now();
        const on = !btn.isOn;
        pressed = { ...pressed, [key]: { at, on } };
        cx.notify();
        cx.spawn(async (cx) => {
            try {
                await appendPress(
                    `${home()}/${PRESS_DIR}`,
                    pressLine(key, on, sid, at),
                );
            } catch (error) {
                const { [key]: _dropped, ...rest } = pressed;
                pressed = rest;
                notify({
                    body: String(error),
                    level: 'error',
                    title: `${btn.word}: the press was not written`,
                });
            }
            cx.notify();
        });
    }

    return {
        age: ageBand,
        /** his settings rows the band reads @param {Record<string, unknown>} values */
        applySettings(values) {
            weekWarn = Number(values['chatter.meter.week.warn']);
            isSideBySide = values['chatter.meters'] === 'side';
            hasAutoWind = values['stash.second-wind-auto'] === true;
            afkEnds = values[AFK_ENDS];
        },
        bar,
        /** a new thread is shown: no button shows or presses a thread no longer on screen; the fleet's facts stay */
        clear() {
            bandThread = null;
            pressed = {};
            isStuck = false;
        },
        /** the band and the bar as they draw now, kept so a tick that finds them changed draws again @param {number} now */
        drawn(now) {
            const drawn = drawnNow(now);
            bandKey = JSON.stringify(drawn);
            return drawn;
        },
        /** the shown thread sits with no turn running, as the bar shows it */
        // the deck's state wins over herdr's «working»: a thread waiting on a watch runs no turn, and a send wakes it
        isIdle: () => isIdleStatus(statusNow(Date.now())),
        readAutoWind,
        /**
         * the stash's facts for the shown thread and the fleet; a change asks its 🍃 now, not at the next tick
         * @param {{ fleet: import('./band.js').FleetState | null, thread: (import('./band.js').ThreadState & { sid: string }) | null }} next
         * @returns {boolean} whether the band's facts changed
         */
        takeState(next) {
            if (
                JSON.stringify(next) ===
                JSON.stringify({ fleet, thread: bandThread })
            )
                return false;
            fleet = next.fleet;
            bandThread = next.thread;
            return true;
        },
        /**
         * his typing in a chat box: at «at the first letter», while 💨 is on, one afk-typed press at his first letter (FRM-755)
         * @param {Context} cx
         */
        typed(cx) {
            const at = Date.now();
            const isDue = needsAfkTypedPress(afkEnds, fleet?.afk, letterAt, at);
            letterAt = at;
            if (!isDue) return;
            // the light goes off at the letter, as a pressed button's does; the stash still decides
            if (isAfkEndedAt(fleet, at)) {
                pressed = { ...pressed, afk: { at, isTyped: true, on: false } };
                cx.notify();
            }
            cx.spawn(async (cx) => {
                try {
                    await appendPress(
                        `${home()}/${PRESS_DIR}`,
                        pressLine('afk-typed', false, null, at),
                    );
                } catch (error) {
                    letterAt = null;
                    if (pressed.afk?.at === at) {
                        const { afk: _dropped, ...rest } = pressed;
                        pressed = rest;
                        cx.notify();
                    }
                    notify({
                        body: String(error),
                        level: 'error',
                        title: 'afk: the typing press was not written',
                    });
                }
            });
        },
        view: band,
        /** the account's week, for the opening screen's 🫙 @param {number} now */
        week: (now) => weekOf(usage, now),
    };
}

/** x-mod-stash's door for a session's 🍃, run in frame where `bun mods:set` lives @param {string[]} args */
async function autoWindDoor(args) {
    const out = await exec('bun', [...AUTO_WIND_DOOR, ...args], {
        cwd: `${home()}/frame`,
        timeout: AUTO_WIND_DOOR_MS,
    });
    if (out.code !== 0)
        throw new Error(
            out.stderr.trim() || out.stdout.trim() || 'mods:set failed',
        );
    return out.stdout;
}

/** a layout without the deck reads as shown, so 🚦 offers a hide */
const isDeckShown = () => !deckNode(layout())?.hidden;

// the meters' emoji, as T8 sets them
/** @type {Record<string, string>} */
const METER_EMOJI = { '5h': '⛽', ctx: '🧠', week: '🫙' };

/** the rule between side-by-side meters, as T8 draws it @param {Theme} t */
const meterRule = (t) =>
    div()
        .flex_none()
        .w(1)
        .h(18)
        .mx(16)
        .bg(/** @type {Color} */ (`${t.foreground}29`));
