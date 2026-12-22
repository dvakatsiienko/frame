// plan usage: the shelf usage file, its words and its popup. the last read stays on the bar (main.js), which draws it too

import { h_flex, v_flex } from 'gpui-base';
import { div } from 'gpui-kit';

import { USAGE, json } from './shelf.js';
import { SIZE } from './ui-type.js';

/** @typedef {import('./status-types.js').Context} Context */
/** @typedef {import('./status-types.js').AsyncContext} AsyncContext */
/** @typedef {import('./status-types.js').Theme} Theme */
/** @typedef {import('./status-types.js').Anchor} Anchor */
/** @typedef {import('./status-types.js').UsageWindow} UsageWindow */
/** @typedef {import('./status-types.js').Usage} Usage */

// Plan usage (the 5-hour and weekly limits, as /usage shows them): x-mod-stash writes the newest
// figures any Claude session read to the shelf's usage file, `written_at` in Unix seconds.
const USAGE_POPUP_W = 320;

/** @returns {Promise<Usage | null>} */
async function readUsageFile() {
    const file = await json(USAGE);
    if (!file?.rate_limits) return null;
    return {
        at:
            typeof file.written_at === 'number'
                ? file.written_at * 1000
                : undefined,
        rate_limits: file.rate_limits,
    };
}

/** @param {string} key */
function limitName(key) {
    if (key === 'five_hour') return '5-hour limit';
    if (key === 'seven_day') return 'weekly limit';
    if (key === 'spend_limit') return 'spend limit';
    const m = /^seven_day_(.+)$/.exec(key);
    if (m)
        return `weekly limit · ${/** @type {string} */ (m[1]).replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())}`;
    return key.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
}

// Each window: { key, name, short, pct, resets (ms) | null, reset (true once resets has passed:
// the saved % is then the old window's, so it shows 0), spend ("$x / $y …") }.
/** @param {Usage | null} usage @returns {UsageWindow[]} */
export function usageWindows(usage) {
    return Object.entries(usage?.rate_limits ?? {})
        .filter(([, w]) => w && typeof w.used_percentage === 'number')
        .map(([key, w]) => {
            const r = w.resets_at;
            const resets =
                typeof r === 'number'
                    ? r < 1e12
                        ? r * 1000
                        : r
                    : typeof r === 'string'
                      ? Date.parse(r) || null
                      : null;
            const reset = Boolean(resets && resets <= Date.now());
            const short =
                key === 'five_hour' ? '5h' : key === 'seven_day' ? 'wk' : null;
            const spend =
                typeof w.used_usd === 'number' &&
                typeof w.limit_usd === 'number'
                    ? `$${w.used_usd.toFixed(2)} / $${w.limit_usd.toFixed(2)}${w.period ? ` this ${w.period}` : ''}`
                    : null;
            return {
                key,
                name: limitName(key),
                pct: reset
                    ? 0
                    : Math.max(
                          0,
                          Math.min(
                              100,
                              Math.round(
                                  /** @type {number} */ (w.used_percentage),
                              ),
                          ),
                      ),
                reset,
                resets,
                short,
                spend,
            };
        })
        .sort((a, b) =>
            a.key === 'five_hour'
                ? -1
                : b.key === 'five_hour'
                  ? 1
                  : a.key.localeCompare(b.key),
        );
}

// "3:10 PM", with the weekday when it isn't today ("Mon 9:00 AM").
/** @param {number} ms */
function clock(ms) {
    const d = new Date(ms);
    const now = new Date();
    const h = d.getHours();
    const m = String(d.getMinutes()).padStart(2, '0');
    const time = `${h % 12 || 12}:${m} ${h < 12 ? 'AM' : 'PM'}`;
    return d.toDateString() === now.toDateString()
        ? time
        : `${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()]} ${time}`;
}

/** @param {number} ms */
export function ago(ms) {
    const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
    if (s < 60) return 'just now';
    if (s < 3600) return `${Math.round(s / 60)} min ago`;
    if (s < 86400) return `${Math.round(s / 3600)} h ago`;
    return `${Math.round(s / 86400)} days ago`;
}

/** @param {UsageWindow} w */
export const resetText = (w) =>
    w.reset
        ? `reset at ${clock(/** @type {number} */ (w.resets))}`
        : w.resets
          ? `resets at ${clock(w.resets)}`
          : '';

/**
 * @typedef {object} UsageViewDeps
 * @property {(usage: Usage | null) => void} setUsage
 * @property {() => Usage | null} usage
 */

/** @param {UsageViewDeps} deps */
export function createUsageView(deps) {
    // the popup (x-herdr-fleet-stats opens it from its 5h pill) rereads the shelf's usage file every 5 s, so its
    // numbers and its "updated … ago" move on
    /** @param {Context} cx */
    function initUsage(cx) {
        deps.setUsage(null);
        /** @param {Context | AsyncContext} cx */
        const read = (cx) =>
            cx.spawn(async (cx) => {
                deps.setUsage(await readUsageFile());
                cx.notify();
            });
        read(cx);
        cx.timer.every(5000, read);
    }

    // Each limit: name, % used, a bar, when it resets; then how fresh the numbers are.
    /** @param {Theme} t */
    function usagePopup(t) {
        const uw = usageWindows(deps.usage());
        // the bar's width: the popup less its 6 px padding and its rows' 10 px in, T11's small pop-ups
        const W = USAGE_POPUP_W - 12 - 20;
        /** @param {number} pct */
        const tone = (pct) => (pct >= 90 ? t.blocked : t.accent);
        return v_flex()
            .w_full()
            .p(6)
            .bg(t.popover)
            .text_size(SIZE.secondary)
            .child(
                h_flex()
                    .h(30)
                    .flex_none()
                    .px(10)
                    .items_center()
                    .text_size(SIZE.label)
                    .text_color(t.dim)
                    .child(div().flex_1().child('plan usage'))
                    .child(
                        div()
                            .id('usage-page')
                            .cursor_pointer()
                            .hover((s) => s.text_color(t.foreground))
                            .tooltip("open claude.ai's usage page")
                            .on_click((_e, cx) =>
                                cx.open_url('https://claude.ai/settings/usage'),
                            )
                            .child('claude.ai ›'),
                    ),
            )
            .when(!uw.length, (el) =>
                el.child(
                    div()
                        .h(58)
                        .px(10)
                        .flex()
                        .items_center()
                        .text_color(t.muted)
                        .child(
                            "no usage yet: it arrives with a Claude session's next turn.",
                        ),
                ),
            )
            .children(
                uw.map((w) =>
                    v_flex()
                        .h(58)
                        .flex_none()
                        .px(10)
                        .py(6)
                        .gap(6)
                        .child(
                            h_flex()
                                .items_center()
                                .child(
                                    div()
                                        .flex_1()
                                        .truncate()
                                        .text_color(t.foreground)
                                        .child(w.name),
                                )
                                .child(
                                    div()
                                        .flex_none()
                                        .text_color(
                                            w.pct >= 90 ? t.blocked : t.muted,
                                        )
                                        .child(`${w.pct}% used`),
                                ),
                        )
                        .child(
                            div()
                                .h(6)
                                .w(W)
                                .flex_none()
                                .rounded(3)
                                .bg(t.hover)
                                .child(
                                    div()
                                        .h(6)
                                        .w(Math.round((W * w.pct) / 100))
                                        .rounded(3)
                                        .bg(tone(w.pct)),
                                ),
                        )
                        .child(
                            div()
                                .text_size(SIZE.label)
                                .text_color(t.dim)
                                .child(
                                    [resetText(w), w.spend]
                                        .filter(Boolean)
                                        .join(' · '),
                                ),
                        ),
                ),
            )
            .child(
                div()
                    .h(30)
                    .flex_none()
                    .px(10)
                    .flex()
                    .items_center()
                    .text_size(SIZE.label)
                    .text_color(t.dim)
                    .child(
                        deps.usage()?.at
                            ? `updated ${ago(/** @type {Usage & { at: number }} */ (deps.usage()).at)}, by the last Claude turn`
                            : '',
                    ),
            );
    }

    const view = { initUsage, usagePopup };
    return view;
}
