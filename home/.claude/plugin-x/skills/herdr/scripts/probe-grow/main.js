// probe-window's growth mod: one paragraph in five structures, each a step nearer the chat's (a nested view, a virtual
// list row, a press handler that stops propagation, a repaint on each report), logging presses and herdr's selection
// reports, so the step where a report stops names the layer that loses it (FRM-723: none did)

import { writeFile } from 'fs/promises';
import { TextView, v_flex, v_virtual_list } from 'gpui-base';
import { View, div } from 'gpui-kit';
import { home } from 'herdr';

// the probe's home is the one place a mod there may write
const LOG = `${home()}/.cache/herdr-probe/data/probe-grow-log.jsonl`;
const TEXT =
    'First paragraph: double-click a word here.\n\nSecond paragraph with a few more words: triple-click it, then right-click.';
const STEPS = [
    'g0-bare',
    'g1-nested',
    'g2-list-row',
    'g3-list-press',
    'g4-repaint-on-report',
];

/** @type {string[]} */
const lines = [];
let lastPress = 0;
let writing = Promise.resolve();
/** @param {string} step @param {string} what @param {Record<string, unknown>} [fields] */
function log(step, what, fields = {}) {
    const now = Date.now();
    if (what === 'press') lastPress = now;
    lines.push(
        JSON.stringify({
            at: new Date(now).toISOString(),
            msSincePress: now - lastPress,
            step,
            what,
            ...fields,
        }),
    );
    const text = `${lines.join('\n')}\n`;
    writing = writing
        .then(() => writeFile(LOG, text))
        .catch((e) => console.error('probe-grow: log write', String(e)));
}

/** @param {string} step @param {() => void} [onReport] */
const textOf = (step, onReport) =>
    TextView.markdown(`text-${step}`, TEXT)
        .selectable(true)
        .on_selection_change((s) => {
            log(step, 'selection report', { chars: s?.text?.length ?? null });
            onReport?.();
        });

class Body extends View {
    /** @param {any} props */
    init(props) {
        this.step = props.step;
        this.onReport = props.onReport;
    }
    render() {
        log(this.step, 'body paint');
        return textOf(this.step, this.onReport);
    }
}

/** @param {string} step @param {any} child */
const column = (step, child) =>
    v_flex()
        .flex_1()
        .h_full()
        .p(8)
        .gap(4)
        .child(TextView.markdown(`title-${step}`, `**${step}**`))
        .child(child);

export default class ProbeGrow extends View {
    /** @param {any} _props @param {any} cx */
    init(_props, cx) {
        /** @type {Record<string, any>} */
        this.bodies = {};
        cx.timer.after(0, (later) => {
            for (const step of STEPS.slice(1)) {
                const holder = { entity: null };
                const onReport =
                    step === 'g4-repaint-on-report'
                        ? () => later.notify(holder.entity)
                        : undefined;
                holder.entity = later.new(Body, { onReport, step });
                this.bodies[step] = holder.entity;
            }
            later.notify();
        });
    }

    /** @param {string} step */
    list(step) {
        const body = this.bodies[step];
        const list = v_virtual_list(
            `list-${step}`,
            1,
            200,
            () => `row-${step}`,
            () => [
                div()
                    .w_full()
                    .h(200)
                    .child(body ?? div()),
            ],
        ).size_full();
        if (step === 'g2-list-row') return list;
        return div()
            .id(`press-${step}`)
            .size_full()
            .on_mouse_down('left', (e, cx) => {
                log(step, 'press', { clicks: e.click_count });
                cx.stop_propagation();
            })
            .on_mouse_down('right', () => log(step, 'right press'))
            .child(
                list.on_item_secondary_click(() =>
                    log(step, 'item secondary click'),
                ),
            );
    }

    render() {
        return div()
            .id('probe-grow')
            .size_full()
            .flex()
            .flex_col()
            .on_mouse_down('left', (e) =>
                log('any', 'press', { clicks: e.click_count }),
            )
            .child(column('g0-bare', textOf('g0-bare')))
            .child(column('g1-nested', this.bodies['g1-nested'] ?? div()))
            .child(column('g2-list-row', this.list('g2-list-row')))
            .child(column('g3-list-press', this.list('g3-list-press')))
            .child(
                column(
                    'g4-repaint-on-report',
                    this.list('g4-repaint-on-report'),
                ),
            );
    }
}
