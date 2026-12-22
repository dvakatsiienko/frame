// the hint over a wordless button, as T11's «hints» draws it: lowercase words, and a hotkey as key caps (FRM-591 J,
// exit line 4). herdr's own `.tooltip` takes a plain string, so a hint with a key is our HoverCard in T11's box
import { HoverCard, h_flex } from 'gpui-base';

import { keyCaps } from './parts.js';
import { SIZE, sans } from './ui-type.js';

// herdr's tooltip rests half a second; the card closes as the pointer leaves, nothing to cross into
const OPEN_MS = 500;
const CLOSE_MS = 0;

/**
 * the trigger with its hint: words, and a key array drawn as caps, in order
 * (`['send', ['⏎']]`, `['press the new keys ·', ['esc'], 'to cancel']`)
 * @param {Record<string, any>} t
 * @param {string} id
 * @param {import('gpui-kit').Element} trigger
 * @param {(string | string[])[]} parts
 * @param {import('gpui-kit').Anchor} [anchor] the card's corner held to the trigger: under it unless named
 */
export function hinted(t, id, trigger, parts, anchor = 'top_center') {
    return HoverCard.new(id)
        .anchor(anchor)
        .open_delay(OPEN_MS)
        .close_delay(CLOSE_MS)
        .trigger(trigger)
        .content(
            // T11: white, a 1 px ink 22 % edge, 6 round, 3 × 8 in, 12 px on 18, ink words; a cap 2 px after a word.
            // herdr can't draw the board's 0 2 6 ink 10 % shadow: shadow_sm reaches nearest its 6 px (md ~11 px out)
            h_flex()
                .flex_none()
                .gap(2)
                .items_center()
                .px(8)
                .py(3)
                .rounded(6)
                .border_1()
                .border_color(
                    /** @type {import('gpui-kit').Color} */ (
                        `${t.foreground}38`
                    ),
                )
                .bg(t.popover)
                .shadow_sm()
                .font_family(sans())
                .font_normal()
                .text_size(SIZE.small)
                .line_height('18px')
                .text_color(t.foreground)
                .whitespace_nowrap()
                .children(
                    // an action with no key names none
                    parts
                        .filter((part) => part.length > 0)
                        .map((part) =>
                            typeof part === 'string' ? part : keyCaps(t, part),
                        ),
                ),
        );
}
