// motion: herdr moves these itself, so nothing here redraws the window from a timer
import { Button } from 'gpui-base';
import { div, svg } from 'gpui-kit';

import { SIZE } from './look.js';

/** @typedef {import('./deck-types.js').Theme} Theme */

export function createMotion() {
    let isFar = false;

    /** the room two dots slide in, pressed to send them across @param {Theme} t @param {string} id @param {import('gpui-kit').NativeElement} dot */
    const lane = (t, id, dot) =>
        Button.new(id)
            .relative()
            .w(240)
            .h(36)
            .rounded(18)
            .bg(t.selected)
            .cursor_pointer()
            .accessibility_label('press to move the dot')
            .on_click((_e, cx) => {
                isFar = !isFar;
                cx.notify();
            })
            .child(
                dot
                    .absolute()
                    .top(4)
                    .left(isFar ? 208 : 4)
                    .w(28)
                    .h(28)
                    .rounded_full()
                    .bg(t.accent),
            );

    return {
        id: 'motion',
        /** @param {Theme} t */
        parts: (t) => [
            {
                live: [
                    lane(
                        t,
                        'slide',
                        div().transition('left', {
                            duration: 400,
                            easing: 'ease-in-out',
                        }),
                    ),
                ],
                name: 'Slide',
                what: 'press it: a change of place, size or fade takes a set time',
            },
            {
                live: [
                    lane(
                        t,
                        'spring',
                        div().spring('left', { damping: 0.5, response: 0.4 }),
                    ),
                ],
                name: 'Spring',
                what: 'press it: the same change, overshooting and settling',
            },
            {
                live: [
                    div()
                        .w(16)
                        .h(16)
                        .rounded_full()
                        .bg(t.working)
                        .loop('opacity', { from: 0.3, period: 1600, to: 1 }),
                    div()
                        .w(120)
                        .h(8)
                        .rounded(4)
                        .bg(t.accent)
                        .loop('width', { from: 20, period: 1600, to: 120 }),
                ],
                name: 'Breathing',
                what: 'a fade or a size that goes back and forth for as long as it shows',
            },
            {
                live: [
                    svg('mods/x-herdr-playground/ring.svg')
                        .w(24)
                        .h(24)
                        .text_color(t.accent)
                        .spin(900),
                ],
                name: 'Spinner',
                what: 'an icon that turns',
            },
            {
                live: [
                    div()
                        .text_size(SIZE.heading)
                        .frames(
                            ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'],
                            90,
                        ),
                    div()
                        .text_size(SIZE.main)
                        .frames(
                            ['working', 'working.', 'working..', 'working...'],
                            400,
                        ),
                ],
                name: 'Text frames',
                what: 'a few texts shown in turn',
            },
        ],
        title: 'Motion',
    };
}
