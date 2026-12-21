// a send button while its thread is in a turn: T11's blue strip breathes down its left edge, still with reduce motion on.
// the quill's bell, orbit's tick and the phases' tick wear the same one (dima, 15 Dec 14:30, 21 Dec 10:46)

import { div } from 'gpui-kit';

import { cornerStrip } from './parts.js';

const WIDTH = 5;
const BREATH = { from: 0.3, period: 1800 };

/**
 * @param {Record<string, any>} t
 * @param {{ height: number, radius: number, isStill: boolean }} button its outer height and corner, its edge 1 px
 */
export const midturnStrip = (t, { height, isStill, radius }) =>
    div()
        .absolute()
        .left(0)
        .top(0)
        .child(
            cornerStrip(t, 'working', height - 2, radius - 1, {
                breath: isStill ? null : BREATH,
                width: WIDTH,
            }),
        );
