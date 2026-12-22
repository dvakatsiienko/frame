// the list's measurer: rows drawn out of sight at the list's width, so each one's real height reaches the height book
import { v_flex } from 'gpui-base';
import { div } from 'gpui-kit';

import { drawnSize } from './drawn-size.js';

// a row drawn anew lays its text out short for a few frames: a height under the known one is believed after this
export const SHORT_MS = 250;

/** @typedef {import('./row-model.js').Row} Row */
/** @typedef {import('./chat-types.js').Theme} Theme */

/**
 * @typedef {object} MessageListMeasurerDeps
 * @property {() => number} width the list's width, as the measured rows are laid out in
 * @property {ReturnType<typeof import('./heights.js').createHeights>} heights
 * @property {ReturnType<typeof import('./message-row.js').createMessageRows>} rows
 * @property {() => void} readPlace his place read from what the list drew, before a real height moves it
 * @property {(rows: readonly Row[], index: number) => void} measured a real height arrived for the row at `index`
 */

/** @param {MessageListMeasurerDeps} deps */
export function createMessageListMeasurer(deps) {
    /** the drawn rows that told a height since they were mounted, by element id @type {Set<string>} */
    const told = new Set();
    /** a first height under the known one, waiting to be believed @type {Map<string, { cancel: () => void }>} */
    const waiting = new Map();

    /** a row no longer drawn starts over, and its short height is never believed @param {Set<string>} ids */
    function keepMounted(ids) {
        for (const id of told) if (!ids.has(id)) told.delete(id);
        for (const [id, wait] of waiting)
            if (!ids.has(id)) {
                wait.cancel();
                waiting.delete(id);
            }
    }

    /**
     * @param {readonly (Row & { look?: string })[]} rows
     * @param {Theme} t
     * @param {string} pre
     * @param {import('./follow.js').Range | null} range the rows to measure around
     */
    function view(rows, t, pre, range) {
        /** @param {Row & { look?: string }} row */
        const idOf = (row) => `${pre}${row.id}@${row.version}${row.look ?? ''}`;
        const measuring = deps.heights.toMeasure(rows, range);
        keepMounted(new Set(measuring.map(idOf)));
        /** @param {Row & { look?: string }} row @param {number} height @param {import('./chat-types.js').Context} cx */
        const believe = (row, height, cx) => {
            deps.readPlace();
            if (!deps.heights.record(row, height)) return;
            deps.measured(rows, rows.indexOf(row));
            cx.notify();
        };
        return div()
            .absolute()
            .top(0)
            .left(0)
            .w(deps.width())
            .h(0)
            .overflow_hidden()
            .opacity(0)
            .child(
                v_flex()
                    .w_full()
                    .children(
                        measuring.map((row) =>
                            div()
                                .id(idOf(row))
                                .flex_none()
                                .w_full()
                                .on_size_change((size, cx) => {
                                    const id = idOf(row);
                                    const height = drawnSize(size.height);
                                    const isFirst = !told.has(id);
                                    told.add(id);
                                    waiting.get(id)?.cancel();
                                    waiting.delete(id);
                                    if (
                                        !isFirst ||
                                        height >= deps.heights.known(row)
                                    )
                                        return believe(row, height, cx);
                                    waiting.set(
                                        id,
                                        cx.timer.after(SHORT_MS, (later) => {
                                            waiting.delete(id);
                                            believe(row, height, later);
                                        }),
                                    );
                                })
                                .child(deps.rows.row(row, t, pre, false)),
                        ),
                    ),
            );
    }

    return { view };
}
