// the list's measurer: rows drawn out of sight at the list's width, so each one's real height reaches the height book
import { v_flex } from 'gpui-base';
import { div } from 'gpui-kit';

import { drawnSize } from './drawn-size.js';
import { guessHeight } from './heights.js';

// herdr lays a long text out a few frames after it is drawn, and its row tells a short height till then (22 Dec, a
// message of 4,800 characters: 61 px, then 1,557): a height too low for the row is believed this long after its drawing
export const SHORT_MS = 250;
// what such a row tells till then, one line: a row guessed at twice this or less has nothing to wait for
const ONE_LINE_PX = 61;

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
    /** the drawn rows, by element id: since when, and the height each told last @type {Map<string, { at: number, height: number }>} */
    const told = new Map();
    /** a height too low for its row, waiting to be believed @type {Map<string, { cancel: () => void }>} */
    const waiting = new Map();

    /** a row no longer drawn starts over, and its short height is never believed @param {Set<string>} ids */
    function keepMounted(ids) {
        for (const id of told.keys()) if (!ids.has(id)) told.delete(id);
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
        /** the least a row is believed to take at once @param {Row & { look?: string }} row */
        const least = (row) => {
            const known = deps.heights.known(row);
            if (known !== null) return known;
            const half = guessHeight(row, deps.width()) / 2;
            return half > ONE_LINE_PX ? half : 0;
        };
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
                                    const { at, height: before } = told.get(
                                        id,
                                    ) ?? { at: Date.now(), height: 0 };
                                    told.set(id, { at, height });
                                    const left = at + SHORT_MS - Date.now();
                                    waiting.get(id)?.cancel();
                                    waiting.delete(id);
                                    if (height < before || height >= least(row))
                                        return believe(row, height, cx);
                                    waiting.set(
                                        id,
                                        cx.timer.after(
                                            Math.max(0, left),
                                            (later) => {
                                                waiting.delete(id);
                                                believe(row, height, later);
                                            },
                                        ),
                                    );
                                })
                                .child(deps.rows.row(row, t, pre, false)),
                        ),
                    ),
            );
    }

    return {
        /** the list left the screen and is back: every row is drawn anew */
        remounted: () => keepMounted(new Set()),
        view,
    };
}
