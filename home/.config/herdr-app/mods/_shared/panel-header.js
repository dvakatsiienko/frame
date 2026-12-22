// a panel's head, drawn once for orbit, antenna, phases and glide: its emoji, its name in 16 px semibold, and what stands at
// its right end

import { h_flex } from 'gpui-base';
import { div } from 'gpui-kit';

import { HEADER_HEIGHT, SIZE } from './ui-type.js';

/** @typedef {import('gpui-kit').Color} Color */

/**
 * a column's first head keeps the height every column shares and a hairline under it (T7: ink at 12 % over the glass); a
 * head inside a column is a plain row
 * @param {{ foreground: Color }} t
 * @param {{ icon: string, name: string, iconSize?: number, height?: number, isColumnTop?: boolean,
 *   trailing?: import('gpui-kit').Element[] }} head
 */
export const panelHeader = (
    t,
    {
        height = HEADER_HEIGHT,
        icon,
        iconSize = SIZE.heading,
        isColumnTop = false,
        name,
        trailing = [],
    },
) =>
    h_flex()
        .h(height)
        .flex_none()
        .items_center()
        .gap(8)
        .when(isColumnTop, (el) =>
            el
                .px(12)
                .border_b_1()
                .border_color(/** @type {Color} */ (`${t.foreground}1f`)),
        )
        .child(
            div()
                .flex_none()
                .text_size(iconSize)
                .when(isColumnTop, (el) => el.line_height(`${iconSize}px`))
                .child(icon),
        )
        .child(
            div()
                .flex_1()
                .min_w(0)
                .truncate()
                .text_size(SIZE.heading - 1)
                .font_semibold()
                .text_color(t.foreground)
                .child(name),
        )
        .children(trailing);
