// the list's measurer: rows drawn out of sight at the list's width, so each one's real height reaches the height book
import { v_flex } from 'gpui-base';
import { div } from 'gpui-kit';
import { settings } from 'herdr';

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
    /**
     * @param {readonly (Row & { look?: string })[]} rows
     * @param {Theme} t
     * @param {string} pre
     * @param {import('./follow.js').Range | null} range the rows to measure around
     */
    function view(rows, t, pre, range) {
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
                        deps.heights.toMeasure(rows, range).map((row) =>
                            div()
                                .id(
                                    `${pre}${row.id}@${row.version}${row.look ?? ''}`,
                                )
                                .flex_none()
                                .w_full()
                                .on_size_change((size, cx) => {
                                    const zoom = Number(settings().zoom) || 1;
                                    deps.readPlace();
                                    if (
                                        !deps.heights.record(
                                            row,
                                            size.height / zoom,
                                        )
                                    )
                                        return;
                                    deps.measured(rows, rows.indexOf(row));
                                    cx.notify();
                                })
                                .child(deps.rows.row(row, t, pre, false)),
                        ),
                    ),
            );
    }

    return { view };
}
