// icons, pictures and drawn shapes
import { Avatar, AvatarFallback } from 'gpui-base';
import { PathBuilder, div, image, svg } from 'gpui-kit';

import { SIZE } from './look.js';
import { avatarImage } from './typed-new.js';

/** @typedef {import('./deck-types.js').Theme} Theme */

const STAR = 'mods/x-herdr-playground/star.svg';
const PICTURE = 'mods/x-herdr-playground/picture.svg';
const FACE = 'mods/x-herdr-playground/face.svg';

export function createPictures() {
    return {
        id: 'pictures',
        /** @param {Theme} t */
        parts: (t) => [
            {
                live: [t.foreground, t.accent, t.ansi2, t.dim].map((c, i) =>
                    svg(STAR)
                        .w(16 + i * 8)
                        .h(16 + i * 8)
                        .text_color(c),
                ),
                name: 'Icon',
                what: 'a one-colour svg file, in any size and colour',
            },
            {
                live: ['🛎️', '🪐', '📡', '🧩'].map((e) =>
                    div().text_size(28).child(e),
                ),
                name: 'Emoji',
                what: 'any emoji, as text',
            },
            {
                live: [image(PICTURE).w(200).h(112).rounded(8)],
                name: 'Picture',
                what: 'png, jpeg, gif, webp or svg in its own colours; the file must sit in herdr’s folder',
            },
            {
                live: [
                    Avatar.new()
                        .w(40)
                        .h(40)
                        .rounded_full()
                        .overflow_hidden()
                        .image(avatarImage(FACE).size_full().rounded_full()),
                    Avatar.new()
                        .w(40)
                        .h(40)
                        .rounded_full()
                        .overflow_hidden()
                        .bg(t.accent)
                        .fallback(
                            AvatarFallback.new()
                                .size_full()
                                .flex()
                                .items_center()
                                .justify_center()
                                .text_color(t.accent_foreground)
                                .text_size(SIZE.secondary)
                                .font_semibold()
                                .child('DV'),
                        ),
                ],
                name: 'Avatar',
                what: 'a round picture, or letters when there is none',
            },
            {
                live: [
                    window
                        .paint_path(
                            PathBuilder.fill()
                                .move_to('50%', '0%')
                                .line_to('100%', '100%')
                                .line_to('0%', '100%')
                                .close()
                                .build(),
                            t.accent,
                        )
                        .w(56)
                        .h(48),
                    window
                        .paint_path(
                            PathBuilder.stroke(3)
                                .move_to('0%', '80%')
                                .cubic_bezier_to(
                                    '100%',
                                    '20%',
                                    '40%',
                                    '-40%',
                                    '60%',
                                    '140%',
                                )
                                .build(),
                            t.ansi4,
                        )
                        .w(96)
                        .h(48),
                    window
                        .paint_path(
                            PathBuilder.stroke(2)
                                .dash_array([6, 4])
                                .move_to('0%', '50%')
                                .line_to('100%', '50%')
                                .build(),
                            t.foreground,
                        )
                        .w(96)
                        .h(48),
                ],
                name: 'Drawn shape',
                what: 'lines, curves and filled shapes from points, whole or dashed',
            },
        ],
        title: 'Icons and pictures',
    };
}
