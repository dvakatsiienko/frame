// x-herdr-fleet-stats: the fleet's last 24 hours in herdr's bottom band, read from `x fleet stats --json` (FRM-705). the
// numbers, their words and the window live in stats.json alone; runner.js says when `x` runs again

import { readFile } from 'fs/promises';
import { h_flex } from 'gpui-base';
import { View, div } from 'gpui-kit';
import { appHome, exec, home, layout, theme, watchFolder, window } from 'herdr';

import { isBlockShown } from './deck-commands.js';
import { bandParts, skipWords, statsOf } from './fleet-stats.js';
import { createStatsRunner } from './runner.js';

/** @typedef {import('gpui-kit').Context} Context */
/** @typedef {import('gpui-kit').AsyncContext} AsyncContext */
/** @typedef {Record<'border' | 'chrome' | 'foreground' | 'muted', import('gpui-kit').Color>} Theme */
/** @typedef {import('./fleet-stats.js').StatList} StatList */

const MOD = 'x-herdr-fleet-stats';
// a new turn's events land here, a day's folder at a time; a parked thread's live state, there
const WATCHED = () => [
    `${home()}/.claude/shelf/events`,
    `${home()}/.claude/sessions`,
];
const POLL_MS = 60_000;
// herdr's settings, where his «leave out of parked» row lives (x-herdr-chat's settings model)
const SETTINGS = () => `${home()}/.claude/shelf/herdr-settings/settings.json`;

export default class FleetStats extends View {
    /** @type {StatList | null} */
    list = null;
    /** the last answer's data, kept when a later run fails @type {unknown} */
    data = null;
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
        cx.timer.every(POLL_MS, (cx) => {
            live = cx;
            poke();
        });
    }

    render() {
        const t = /** @type {Theme} */ (theme());
        this.runner.shown();
        const parts =
            this.list && this.data ? bandParts(this.list, this.data) : [];
        return (
            h_flex()
                .id(MOD)
                .size_full()
                .overflow_hidden()
                .px(14)
                .gap(16)
                .items_center()
                .justify_end()
                // the status band's own look, so the two blocks read as one band
                .bg(t.chrome)
                .border_t(1)
                .border_color(t.border)
                .text_size(11.8)
                .text_color(t.muted)
                .when(parts.length > 0, (el) =>
                    el.child(
                        div()
                            .text_color(t.foreground)
                            .child(`${this.list?.hours ?? 24} h`),
                    ),
                )
                .children(
                    parts.map((part) =>
                        div()
                            .id(`${MOD}-${part.key}`)
                            .whitespace_nowrap()
                            .child(part.text),
                    ),
                )
        );
    }
}
