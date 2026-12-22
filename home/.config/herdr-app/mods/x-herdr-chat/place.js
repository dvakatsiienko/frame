// his reading place, as one keeper the view and its tests both run: whether the list follows the newest, which
// message is first on screen and how far into it he is, and what to ask of the list before a frame. it holds no
// herdr call: the view hands it the rows, their sizes, what the list drew and the list's scroll handle as read, and
// does what `plan` says. what it rests on was probed in his window (2026-11-16): the list's first drawn row is exact in
// every frame; herdr calls the row callback once more each frame, first, for row 0 alone; an asked item lands at the
// view's top only from above the view; the list keeps its px when sizes change. the handle (FRM-724, probed 3 Dec):
// a landing reply's measured row reads the grown content with his offset held; a wheel handler reads it before its
// own step; a bounce reads past the end.

import {
    END_MARKS,
    edgeSplit,
    needsLift,
    pinToRow,
    placeIndex,
    splitAtPlace,
    topOf,
    viewRange,
} from './follow.js';

/** @typedef {import('./follow.js').Range} Range */
/** @typedef {{ id: string }} Row */
/** @typedef {{ offset: number, content: number, viewport: number }} Scrolled the list's scroll handle, read: its y offset, content height and viewport height */
/**
 * what one frame asks of the list and how its items map to rows
 * @typedef {object} Plan
 * @property {'end' | 'lift' | 'seek' | null} ask `end`: go to the newest; `lift`: go to the end now and draw again
 *   at once, the place lands next frame; `seek`: bring item `seekAt` to the top
 * @property {number} seekAt the item a held place is sought by, -1 with none
 * @property {number[]} itemSizes the sizes to hand the list: the rows', a held message cut in two at the place, then
 *   END_MARKS
 * @property {number[]} sizes every row's height
 * @property {Range | null} measured the rows to measure around: a held place's own view, whatever the landing draws
 * @property {number} cutAt the row cut in two, -1 with none
 * @property {number} cutOffset the px of that row in its upper item
 * @property {number} landTop how far the list is scrolled once the asked item drew where it was asked
 * @property {(item: number) => number} rowAt the row a list item draws
 */

// how long the list's scroll room stays the same before its end is believed: a row laid out short for a few frames
// brings the end under him and takes it away again
export const END_QUIET_MS = 250;
// how long a glide may move the list on after his last wheel step
export const END_GLIDE_MS = 700;

// a press that selected nothing holds past a double or triple click's next press, then lets go
export const HOLD_EMPTY_MS = 600;
// a press that selected nothing and never told its release: the release was lost, so the hold lets go after this
export const HOLD_PRESS_MS = 5000;

/**
 * whether a hold the list took off the newest lets go now (FRM-723): words he selected hold it for as long as they
 * stand, whatever the clock or the focus (dima, 30 Nov 14:44); his steps down to the end and his send end it elsewhere
 * @param {{ isPressDown: boolean, hasWords: boolean, sinceMs: number }} now `sinceMs` since the last press or selection
 */
export const isHoldOver = ({ isPressDown, hasWords, sinceMs }) =>
    !hasWords && sinceMs >= (isPressDown ? HOLD_PRESS_MS : HOLD_EMPTY_MS);

export function createPlace() {
    /** following the newest: only while he sits at the end */
    let follow = true;
    /** the first message on screen while he reads mid-thread @type {string | null} */
    let id = null;
    /** the px of that message above the view */
    let offset = 0;
    /** how far the list is scrolled, read from its handle */
    let top = 0;
    /** the rows the list drew last @type {Range | null} */
    let range = null;
    /** the list's scroll was at its end at the handle's last reading */
    let isAtEnd = false;
    /** a place held to the pixel until his next step @type {{ id: string, offset: number } | null} */
    let cut = null;
    /** after a look change, how far into the held message he was as a share of its height: a rewrap moves its px @type {number | null} */
    let share = null;
    /** after a page joined his row above him: how far his place sits above that row's bottom @type {number | null} */
    let below = null;
    let isSeekDue = false;
    /** the list was sent to its end, so the next frame can land the held place at the top */
    let isLifted = false;
    /** his scroll may still move the list until then: a height landing meanwhile holds nothing */
    let glideUntil = 0;
    /** his last step went down: reaching the end on it follows at once, a streaming reply never quiets the list */
    let isLastStepDown = false;
    /**
     * a step up from the end: the end follows again only once the list has been off it (a step inside herdr's px of
     * end slack stays put), or the list shrank under him since (`stepRoom`, the room at that step)
     */
    let mustLeaveEnd = false;
    let stepRoom = 0;
    /** the content height at the handle's last reading */
    let content = 0;
    /**
     * he sat at the end when new content landed under him: the list reads off the end by then, so the arrival is kept
     * for the next look (a step down or the scrollbar just before a reply)
     */
    let isEndArrived = false;
    /** the end came under him because the content shrank, not by his move: a row laid out short for a few frames */
    let isEndByShrink = false;
    /** a held place rests at the list's very end: the ↓ goes, the place stays his */
    let isHeldAtEnd = false;
    /**
     * where the handle first read the list after a held place was sought, -1 before. only the seek, his scroll or a
     * shrinking list move the offset: a shrink before the landing is quiet is the landing's own, any later move takes
     * the list off the held place
     */
    let landedTop = -1;
    let landedRoom = 0;
    let isLandingUnread = false;
    let isLandingSettled = false;
    /** the list has drawn from the held place, or gone as near it as it can, since it was last asked for */
    let isLanded = false;
    /** how far the list can scroll */
    let room = 0;
    /** the room at the last look, and since when it has been that */
    let seen = { room: 0, since: 0 };
    /** following stopped while he presses or holds fresh words, so they stay under his pointer (FRM-723) */
    let isPaused = false;

    /**
     * his place from the rows the list drew last. never inside the row callback (its extra call names row 0), and
     * never while a place is held: that one is the truth until his next step, its heights may still be guesses
     * @param {readonly Row[]} rows
     * @param {number[]} sizes
     */
    function read(rows, sizes) {
        if (follow || cut || !range) return;
        const row = rows[range.start];
        if (!row) return;
        const pinned = pinToRow(top, range.start, sizes);
        top = pinned.top;
        offset = pinned.offset;
        id = row.id;
    }

    /** his place is asked of the list again, to the pixel @returns {boolean} whether there was one to hold */
    function hold() {
        if (!id || follow) return false;
        cut = { id, offset };
        isEndArrived = false;
        isHeldAtEnd = false;
        landedTop = -1;
        isLandingUnread = false;
        isLandingSettled = false;
        isLanded = false;
        isSeekDue = true;
        isLifted = false;
        return true;
    }

    return {
        /**
         * the row callback: what the list drew this frame
         * @param {Range} drawn the items drawn
         * @param {Plan} plan this frame's plan
         */
        drawn(drawn, plan) {
            const lastRow = Math.max(0, plan.sizes.length - 1);
            range = {
                end:
                    Math.min(
                        lastRow,
                        plan.rowAt(Math.max(drawn.start, drawn.end - 1)),
                    ) + 1,
                start: Math.min(lastRow, plan.rowAt(drawn.start)),
            };
            // the list drew from the held place: he is exactly there
            if (
                !follow &&
                cut &&
                plan.seekAt >= 0 &&
                drawn.start === plan.seekAt
            ) {
                top = plan.landTop;
                isLanded = !isSeekDue;
            }
        },
        get follow() {
            return follow;
        },
        hold,
        /** at the very end: following the newest, or a held place resting there */
        get isAtNewest() {
            return follow || isHeldAtEnd || (isPaused && isAtEnd);
        },
        /** a place is held and still landing or resting until his next step */
        get isHeld() {
            return cut !== null;
        },
        /** a held place was asked for and no frame has shown it yet */
        get isLanding() {
            return cut !== null && !isLanded;
        },
        get isPaused() {
            return isPaused;
        },
        /** the room has stood still long enough for the end to be believed @param {number} now */
        isQuiet: (now) =>
            room === seen.room && now - seen.since >= END_QUIET_MS,
        /**
         * a row got its real height: a place at or below it is held again, or the list, which keeps its px, would
         * slide it away. not during his own scroll: a landing would blink the list under his fingers
         * @param {readonly Row[]} rows
         * @param {number} index the measured row
         * @param {number} now
         * @returns {boolean} whether the place was held
         */
        measured(rows, index, now) {
            const at = placeIndex(rows, id);
            if (at < 0 || index > at || now < glideUntil) return false;
            return hold();
        },
        /** the ↓ pill, or a thread read again from its start: back to following the newest */
        newest() {
            isEndArrived = false;
            isPaused = false;
            follow = true;
            id = null;
            cut = null;
            share = null;
            below = null;
            isSeekDue = false;
            isLifted = false;
            isHeldAtEnd = false;
        },
        /**
         * his press or fresh words while he follows: the list stops following, new lines land below with the ↓
         * @param {readonly Row[]} rows @param {number[]} sizes
         * @returns {boolean} whether it stopped following now
         */
        pause(rows, sizes) {
            if (!follow) return false;
            follow = false;
            isPaused = true;
            read(rows, sizes);
            return true;
        },
        /** the place to save: the message and the px of it above the view; null while following */
        get place() {
            return follow || !id ? null : { id, offset };
        },
        /**
         * before a frame: what to ask of the list, and the sizes to hand it
         * @param {readonly Row[]} rows
         * @param {number[]} sizes every row's height
         * @param {number} viewH
         * @returns {Plan}
         */
        plan(rows, sizes, viewH) {
            room = Math.max(0, topOf(sizes, sizes.length) - viewH);
            if (cut && share !== null) {
                const at = placeIndex(rows, cut.id);
                if (at >= 0) {
                    offset = Math.round(share * (sizes[at] ?? 0));
                    cut = { id: cut.id, offset };
                }
            }
            if (cut && below !== null) {
                const at = placeIndex(rows, cut.id);
                if (at >= 0) {
                    offset = Math.max(0, (sizes[at] ?? 0) - below);
                    cut = { id: cut.id, offset };
                }
            }
            /** @type {{ sizes: number[], seekAt: number, cut: { at: number, offset: number } | null }} */
            let split = cut
                ? splitAtPlace(rows, sizes, cut)
                : { cut: null, seekAt: -1, sizes };
            /** @param {number} item */
            const rowOf = (item) =>
                split.cut && item > split.cut.at ? item - 1 : item;
            /** @type {Plan['ask']} */
            let ask = null;
            const at = cut ? placeIndex(rows, cut.id) : -1;
            let landTop =
                at >= 0 && cut ? topOf(sizes, at) + Math.round(cut.offset) : 0;
            if (isSeekDue && cut) {
                const edge =
                    // only from a list that drew: before its first frame, where it sits is not known
                    range &&
                    split.seekAt >= 0 &&
                    !isLifted &&
                    needsLift(range, rowOf(split.seekAt))
                        ? edgeSplit(rows, sizes, cut, viewH, top)
                        : null;
                if (split.seekAt < 0) {
                    // the held message is not among the rows
                    isSeekDue = false;
                    cut = null;
                    share = null;
                    below = null;
                } else if (edge) {
                    // below the view and far enough down: its view's bottom is asked for, in this one frame
                    split = edge;
                    landTop = edge.top;
                    top = edge.top;
                    isSeekDue = false;
                    isLandingUnread = true;
                    ask = 'seek';
                } else if (!isLifted && needsLift(range, rowOf(split.seekAt))) {
                    isLifted = true;
                    ask = 'lift';
                } else {
                    isSeekDue = false;
                    isLifted = false;
                    isLandingUnread = true;
                    ask = 'seek';
                }
            } else if (follow) {
                ask = 'end';
                top = room;
            }
            const cutAt = split.cut?.at ?? -1;
            /** @param {number} item */
            const rowAt = (item) =>
                cutAt >= 0 && item > cutAt ? item - 1 : item;
            const held = cut ? placeIndex(rows, cut.id) : -1;
            return {
                ask,
                cutAt,
                cutOffset: split.cut?.offset ?? 0,
                itemSizes: [...split.sizes, ...END_MARKS],
                landTop,
                // a landing draws the list's end for a frame: measured there, the rows around the place leave and come
                // back, their text lays out short again, and that height would hold the place again, for good
                measured:
                    held < 0 ? range : viewRange(sizes, held, landTop + viewH),
                rowAt,
                seekAt: cut ? split.seekAt : -1,
                sizes,
            };
        },
        get range() {
            return range;
        },
        read,
        /** another thread, or this one read again from its start: nothing of the old rows steers the new ones */
        reset() {
            isEndArrived = false;
            isEndByShrink = false;
            content = 0;
            isPaused = false;
            follow = true;
            id = null;
            share = null;
            below = null;
            offset = 0;
            top = 0;
            range = null;
            isAtEnd = false;
            cut = null;
            isSeekDue = false;
            isLifted = false;
            glideUntil = 0;
            isLastStepDown = false;
            mustLeaveEnd = false;
            stepRoom = 0;
            isHeldAtEnd = false;
            seen = { room: 0, since: 0 };
        },
        /**
         * a look at where the list came to rest, between frames, the handle read first: at its very end he follows the
         * newest again, however he got there. a held place resting at the end stays his, only the ↓ goes; a hold he
         * did not take by his scroll stays on
         * @param {number} now
         * @returns {boolean} whether he follows from now on
         */
        rested(now) {
            if (room !== seen.room) seen = { room, since: now };
            if (room < stepRoom) mustLeaveEnd = false;
            if (follow || isSeekDue || isLifted) return false;
            if (cut && landedTop >= 0 && !isLandingSettled) {
                if (room < landedRoom) {
                    landedTop = top;
                    landedRoom = room;
                }
                isLandingSettled = this.isQuiet(now);
            }
            if (isEndArrived) {
                this.newest();
                return true;
            }
            if (!isAtEnd) {
                isHeldAtEnd = false;
                return false;
            }
            if (isPaused || mustLeaveEnd) return false;
            const isStepArrival = !cut && isLastStepDown && now < glideUntil;
            if (!isStepArrival && !this.isQuiet(now)) return false;
            if (cut && Math.abs(top - landedTop) <= 1) {
                isHeldAtEnd = true;
                return false;
            }
            this.newest();
            return true;
        },
        /**
         * a saved place read back after a reload, or kept over a page landing: held until the list lands it
         * @param {string} rowId @param {number} px
         * @param {number | null} [fromBottom] a page joined the row above him: his place is this far above its bottom
         */
        restore(rowId, px, fromBottom = null) {
            // a place handed back is his, never a hold's to let go
            isPaused = false;
            follow = false;
            id = rowId;
            offset = px;
            share = null;
            below = fromBottom;
            hold();
        },
        /**
         * a look change, before its rows take their new heights: his place is held as a share of its message, and a
         * message that leaves the list (a tool call hidden) hands the place to the next one still shown
         * @param {readonly Row[]} rows the rows drawn so far
         * @param {number[]} sizes their heights so far
         * @param {readonly Row[]} shown the rows drawn after the change
         * @returns {boolean} whether there was a place to hold
         */
        restyle(rows, sizes, shown) {
            read(rows, sizes);
            if (follow || !id) return false;
            if (cut) offset = cut.offset;
            const at = placeIndex(rows, id);
            const isShown = (/** @type {Row | undefined} */ row) =>
                row !== undefined && shown.some((s) => s.id === row.id);
            if (!isShown(rows[at])) {
                const next = rows.slice(at + 1).find(isShown);
                if (!next) return false;
                id = next.id;
                offset = 0;
            }
            const height = sizes[placeIndex(rows, id)] ?? 0;
            share = height > 0 ? offset / height : 0;
            cut = null;
            return hold();
        },
        /** a hold he did not take by his own scroll lets go: back to the newest @returns {boolean} whether one did */
        resume() {
            if (!isPaused) return false;
            this.newest();
            return true;
        },
        /**
         * the list's scroll handle, read in an event handler or a task after layout: all zero before its first frame,
         * which tells nothing. a bounce past the end counts as the end
         * @param {Scrolled} at
         */
        scrolled({ offset, content: now, viewport }) {
            if (now <= 0 || viewport <= 0) return;
            top = Math.min(Math.max(0, now - viewport), Math.max(0, offset));
            isAtEnd = offset + viewport >= now - 1;
            // a reply grew the content since the last reading, with him at its old end
            const isAtOldEnd =
                now > content &&
                content > 0 &&
                offset + viewport >= content - 1;
            if (isAtEnd && now < content) isEndByShrink = true;
            if (!isAtEnd && isAtOldEnd && !follow && !cut && !isPaused)
                isEndArrived = !mustLeaveEnd && !isEndByShrink;
            if (!isAtEnd) isEndByShrink = false;
            content = now;
            if (!isAtEnd) mustLeaveEnd = false;
            if (cut && isLandingUnread) {
                landedTop = top;
                landedRoom = room;
                isLandingUnread = false;
                // the thread's end stops some places short of the view's top: where the list came to is the answer
                isLanded = true;
            }
        },
        get top() {
            return top;
        },
        /**
         * his wheel step, before the list moves
         * @param {number} dy the step in the sizes' unit, positive up
         * @param {readonly Row[]} rows
         * @param {number[]} sizes
         * @param {number} viewH
         * @param {number} now
         * @returns {{ isIgnored: boolean, hadCut: boolean, isFollowChanged: boolean }}
         */
        wheel(dy, rows, sizes, viewH, now) {
            // between the two frames of a landing the list sits at its end: a step taken there would end the held
            // place with the list still down there
            if (isLifted)
                return {
                    hadCut: false,
                    isFollowChanged: false,
                    isIgnored: true,
                };
            const was = follow;
            // his own step takes the place over from a hold
            if (dy) isPaused = false;
            if (dy > 0) isEndArrived = false;
            isEndByShrink = false;
            // a sideways swipe is no step
            if (!dy)
                return {
                    hadCut: false,
                    isFollowChanged: false,
                    isIgnored: true,
                };
            // a thread that fits the view is at its end wherever he scrolls; a step up stops following, and a step down
            // follows again once the list rests at its end (rested)
            const isWhole = topOf(sizes, sizes.length) <= viewH;
            follow = isWhole || (dy < 0 && was);
            glideUntil = now + END_GLIDE_MS;
            isLastStepDown = dy < 0;
            mustLeaveEnd = dy > 0 && isAtEnd;
            if (dy > 0) stepRoom = room;
            read(rows, sizes);
            // his own step ends a held place: the two halves are one row again, at the same height
            const hadCut = cut !== null;
            cut = null;
            isHeldAtEnd = false;
            share = null;
            below = null;
            isSeekDue = false;
            if (follow) id = null;
            return {
                hadCut,
                isFollowChanged: follow !== was,
                isIgnored: false,
            };
        },
    };
}
