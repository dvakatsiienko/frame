import { describe, expect, test } from 'vitest';

import { topOf } from './follow.js';
import {
    END_GLIDE_MS,
    END_QUIET_MS,
    HOLD_EMPTY_MS,
    HOLD_PRESS_MS,
    createPlace,
    isHoldOver,
} from './place.js';

// the place keeper the view runs, against a list that behaves as herdr's was probed to (2026-11-16): its first drawn
// row is exact in every frame; the row callback is called once more each frame, first, for row 0 alone; a wheel step
// is its movement; an asked item's top goes to the view's top only from above the view, from below it stops at the
// view's bottom, on screen it stays; its px stay when sizes change. the view only does what `plan` asks

const TOOL = 3;
const REPLY = 4;
/** rows 0–2 fill a screen above; row 3 is a one-line tool row, row 4 the long reply he reads */
const thread = () => [300, 300, 300, 28, 800, 300, 300, 300, 300];

function createSim(heights: number[], startH = 600, zoom = 1) {
    let viewH = startH;
    const place = createPlace();
    const rows = heights.map((_, i) => ({ id: `r${i}` }));
    let sizes = [...heights];
    // the list: what it was last handed, and where it sits in px
    let itemSizes = [...sizes];
    let scrollTop = 0;
    let now = 1_000;
    /** every ask the view carried out, in order */
    const asks: string[] = [];
    const clamp = () => {
        const max = Math.max(0, topOf(itemSizes, itemSizes.length) - viewH);
        scrollTop = Math.min(max, Math.max(0, scrollTop));
    };
    /** the items the list draws, as its own source has it (gpui-kit `virtual_list.rs`, `visible_range`) */
    const drawnItems = () => {
        const firstEndingPast = (edge: number) => {
            let bottom = 0;
            for (const [i, size] of itemSizes.entries()) {
                bottom += size;
                if (bottom > edge) return i;
            }
            return itemSizes.length;
        };
        const start = firstEndingPast(scrollTop);
        const crossing = firstEndingPast(scrollTop + viewH);
        const end =
            crossing === itemSizes.length
                ? itemSizes.length
                : Math.min(crossing + 2, itemSizes.length);
        return { end: Math.max(end, start), start };
    };

    /** one render and its frame, as message-list.js `view()` runs them; a lift asks for the next frame at once */
    function frame() {
        const plan = place.plan(rows, sizes, viewH);
        itemSizes = [...plan.itemSizes];
        if (plan.ask) asks.push(plan.ask);
        if (plan.ask === 'end' || plan.ask === 'lift')
            scrollTop = Number.MAX_SAFE_INTEGER;
        clamp();
        if (plan.ask === 'seek') {
            const itemTop = topOf(itemSizes, plan.seekAt);
            const itemBottom = itemTop + (itemSizes[plan.seekAt] ?? 0);
            if (itemTop < scrollTop) scrollTop = itemTop;
            else if (itemBottom > scrollTop + viewH)
                scrollTop = itemBottom - viewH;
            clamp();
        }
        for (const drawn of [{ end: 1, start: 0 }, drawnItems()])
            place.drawn(drawn, plan);
        if (plan.ask === 'lift') frame();
    }
    frame();

    /** the list's scroll handle, read as the view reads it: in a handler or a look after layout */
    const handle = () =>
        place.scrolled({
            content: topOf(itemSizes, itemSizes.length),
            offset: scrollTop,
            viewport: viewH,
        });
    /** his place read as message-list.js `readPlace` reads it */
    const read = () => {
        handle();
        place.read(rows, sizes);
    };

    return {
        /** new rows at the thread's end: a message, a reply's line, a tool row */
        append(...more: number[]) {
            for (const size of more) {
                rows.push({ id: `r${rows.length}` });
                sizes = [...sizes, size];
            }
            frame();
        },
        asks,
        /** a scroll that reaches the list but not the view's wheel handler: a flick's glide */
        /** one reading of the handle mid-bounce, `px` past the list's end */
        bounce(px: number) {
            const content = topOf(itemSizes, itemSizes.length);
            place.scrolled({
                content,
                offset: content - viewH + px,
                viewport: viewH,
            });
        },
        endTop: () => topOf(itemSizes, itemSizes.length) - viewH,
        /** tool calls hidden: a row leaves the list, his place held first, as the view does */
        hide(index: number) {
            const shown = rows.filter((_, i) => i !== index);
            handle();
            place.restyle(rows, sizes, shown);
            rows.splice(index, 1);
            sizes = sizes.filter((_, i) => i !== index);
            frame();
        },
        /** time passes with no wheel step */
        idle(ms: number) {
            now += ms;
        },
        isAtNewest: () => place.isAtNewest,
        isFollowing: () => place.follow,
        isPaused: () => place.isPaused,
        /** one look, the list perhaps still moving */
        look: () => {
            handle();
            return place.rested(now);
        },
        /** a row got its real height */
        measure(index: number, height: number) {
            read();
            sizes = sizes.map((size, i) => (i === index ? height : size));
            const isHeld = place.measured(rows, index, now);
            frame();
            return isHeld;
        },
        moveUnseen(px: number) {
            scrollTop += px;
            clamp();
            frame();
        },
        /** his press on the ↓, or a thread read anew, then the frame that follows */
        newest(how: 'newest' | 'reset') {
            place[how]();
            frame();
        },
        /** his press or fresh words in a bubble, as the view tells the keeper */
        pause: () => {
            handle();
            return place.pause(rows, sizes);
        },
        /** an older page lands above: the list keeps its px, his place read first and held, as main.js `loadEarlier` does */
        prepend(...more: number[]) {
            read();
            const held = place.place;
            rows.unshift(
                ...more.map((_, i) => ({ id: `p${rows.length + i}` })),
            );
            sizes = [...more, ...sizes];
            if (held) place.restore(held.id, held.offset);
            frame();
        },
        /** a page whose last reply joins the first row: it takes the page's id and grows by `grow` above his place */
        prependJoining(grow: number, ...more: number[]) {
            read();
            const held = place.place;
            const height = sizes[0] ?? 0;
            rows[0] = { id: `j${rows.length}` };
            sizes = [...more, height + grow, ...sizes.slice(1)];
            rows.unshift(
                ...more.map((_, i) => ({ id: `p${rows.length + i}` })),
            );
            if (held)
                place.restore(
                    rows[more.length]?.id ?? '',
                    0,
                    height - held.offset,
                );
            frame();
        },
        /** the list's own height changes: the band, the bottom card or the picker under it grew or shrank */
        reshape(height: number) {
            viewH = height;
            frame();
        },
        /** a new width: every height is guessed again and his place is held, as message-list.js does */
        resize() {
            read();
            place.hold();
            frame();
        },
        /** the view's look between frames, and one once the list has stood still */
        rest: () => {
            handle();
            place.rested(now);
            now += END_QUIET_MS;
            return place.rested(now);
        },
        /** a saved place read back after a reload */
        restore(saved: { id: string; offset: number }) {
            place.restore(saved.id, saved.offset);
            frame();
        },
        /** a look change: every row takes a new height at once, his place is held first, as the view does */
        restyle(height: (size: number) => number) {
            handle();
            place.restyle(rows, sizes, rows);
            sizes = sizes.map(height);
            frame();
        },
        /** a hold let go by its reason, then the frame that follows */
        resume() {
            const isResumed = place.resume();
            frame();
            return isResumed;
        },
        /** what the save timer would write now */
        saved() {
            read();
            return place.place;
        },
        /** the handle read before the list's first frame, all zero, then his place as the save timer would write it */
        savedBeforeFirstFrame() {
            place.scrolled({ content: 0, offset: 0, viewport: 0 });
            place.read(rows, sizes);
            return place.place;
        },
        /** how far the keeper holds the list scrolled, and how far it can scroll */
        top: () => place.top,
        /** the first row on screen and the px of it above the view */
        truth() {
            let top = 0;
            for (const [i, size] of sizes.entries()) {
                if (top + size > scrollTop)
                    return { id: rows[i]?.id, offset: scrollTop - top };
                top += size;
            }
            return { id: 'none', offset: 0 };
        },
        /** the first row on screen and the px of it above the view, by the rows' own ids */
        truthById() {
            let top = 0;
            for (const [i, size] of sizes.entries()) {
                if (top + size > scrollTop)
                    return { id: rows[i]?.id, offset: scrollTop - top };
                top += size;
            }
            return { id: 'none', offset: 0 };
        },
        /** his wheel step: the handler with the range of the frame before, then the list moves, then a frame */
        wheel(dy: number) {
            // the handler reads the handle before the list takes the step
            handle();
            const step = place.wheel(dy / zoom, rows, sizes, viewH, now);
            // the list's sizes are in the mod's unit, the wheel's delta in the window's px (assumed, not probed)
            scrollTop -= dy / zoom;
            clamp();
            now += 16;
            frame();
            return step;
        },
    };
}

/** from the tool row's top to `px` into the reply, in steps of `step`; rested after */
function readInto(sim: ReturnType<typeof createSim>, px: number, step: number) {
    sim.restore({ id: `r${TOOL}`, offset: 0 });
    for (let moved = 0; moved < 28 + px; moved += step) sim.wheel(-step);
    sim.idle(END_GLIDE_MS);
}

describe('the kept place against the true one', () => {
    test('a restored place is where he is', () => {
        const sim = createSim(thread());
        sim.restore({ id: `r${REPLY}`, offset: 405 });
        expect(sim.truth()).toEqual({ id: `r${REPLY}`, offset: 405 });
        expect(sim.saved()).toEqual(sim.truth());
    });

    test.each([4, 10, 37, 120])(
        'down across the tool row and 405 px into the reply, %i px a step',
        (step) => {
            const sim = createSim(thread());
            readInto(sim, 405, step);
            expect(sim.saved()).toEqual(sim.truth());
        },
    );

    test.each([10, 37, 120])(
        'up from inside the reply into the rows above, %i px a step',
        (step) => {
            const sim = createSim(thread());
            sim.restore({ id: `r${REPLY}`, offset: 405 });
            for (let moved = 0; moved < 700; moved += step) sim.wheel(step);
            expect(sim.saved()).toEqual(sim.truth());
        },
    );

    test('a handle read before the first frame, all zero, moves nothing he reads', () => {
        const sim = createSim(thread());
        readInto(sim, 405, 37);
        const before = sim.saved();
        expect(before).toEqual(sim.truth());
        expect(sim.savedBeforeFirstFrame()).toEqual(before);
        expect(sim.rest()).toBe(false);
        expect(sim.truth()).toEqual(before);
    });

    test('a scroll the wheel never reported is read from the handle, to the pixel', () => {
        const sim = createSim(thread());
        sim.restore({ id: `r${TOOL}`, offset: 0 });
        // his own step first: a place held since a reload stays the place until he moves
        sim.wheel(-1);
        sim.moveUnseen(432);
        expect(sim.truth()).toEqual({ id: `r${REPLY}`, offset: 405 });
        expect(sim.saved()).toEqual(sim.truth());
    });

    test.each([
        ['a bigger text size', (size: number) => Math.round(size * 1.2)],
        ['a smaller text size', (size: number) => Math.round(size * 0.85)],
        ['a narrower width', (size: number) => Math.round(size * 1.3)],
        ['roomier spacing', (size: number) => size + 12],
        ['another font', (size: number) => Math.round(size * 1.05)],
    ])('%s: the message he reads stays at the top', (_kind, height) => {
        const sim = createSim(thread());
        readInto(sim, 405, 37);
        const before = sim.truth();
        sim.restyle(height);
        expect(sim.truth().id).toBe(before.id);
        expect(sim.isFollowing()).toBe(false);
    });

    test('a rewrap keeps him on the same line: how far into the message he is scales with its height', () => {
        const sim = createSim(thread());
        readInto(sim, 400, 4);
        sim.restyle((size) => size / 2);
        expect(sim.truth()).toEqual({ id: `r${REPLY}`, offset: 200 });
    });

    test('the rewrapped height known only later still lands him on the same line', () => {
        const sim = createSim(thread());
        readInto(sim, 400, 4);
        // the new height is a guess first, the measured one arrives after
        sim.restyle((size) => size / 2);
        sim.measure(REPLY, 600);
        expect(sim.truth()).toEqual({ id: `r${REPLY}`, offset: 300 });
    });

    test('tool calls hidden while a tool call is the top row: the next message he sees takes its place', () => {
        const sim = createSim(thread());
        sim.restore({ id: `r${TOOL}`, offset: 10 });
        sim.hide(TOOL);
        expect(sim.truthById()).toEqual({ id: `r${REPLY}`, offset: 0 });
        expect(sim.isFollowing()).toBe(false);
    });

    test('a row above gets its real height while he reads: the view stays on his line', () => {
        const sim = createSim(thread());
        readInto(sim, 405, 37);
        const before = sim.truth();
        sim.measure(1, 520);
        expect(sim.truth()).toEqual(before);
        expect(sim.saved()).toEqual(before);
    });

    test('zoom 1.25: the wheel counts window px, the rows are sized in zoomed px', () => {
        const sim = createSim(thread(), 600, 1.25);
        sim.restore({ id: `r${REPLY}`, offset: 0 });
        for (let moved = 0; moved < 400; moved += 10) sim.wheel(-10);
        expect(sim.saved()).toEqual(sim.truth());
    });

    test('after a reload every height is a guess: the place comes back once the real heights arrive', () => {
        // the reply is guessed at 200 px, shorter than the 405 px he was into it
        const guessed = thread().map((size, i) => (i === REPLY ? 200 : size));
        const sim = createSim(guessed);
        sim.restore({ id: `r${REPLY}`, offset: 405 });
        sim.measure(1, 520);
        sim.measure(REPLY, 800);
        expect(sim.truth()).toEqual({ id: `r${REPLY}`, offset: 405 });
        expect(sim.saved()).toEqual({ id: `r${REPLY}`, offset: 405 });
    });

    test('a place already on screen when it is asked for again still lands at the top', () => {
        const sim = createSim(thread());
        sim.restore({ id: `r${REPLY}`, offset: 405 });
        sim.measure(1, 320);
        expect(sim.truth()).toEqual({ id: `r${REPLY}`, offset: 405 });
    });

    test('one step up from a restored place inside the reply', () => {
        const sim = createSim(thread());
        sim.restore({ id: `r${REPLY}`, offset: 405 });
        sim.wheel(10);
        expect(sim.saved()).toEqual(sim.truth());
    });
});

describe('nothing moves the view without him', () => {
    test('the cards under the list grow, then shrink back, while he reads mid-thread: the view stays on his line', () => {
        const sim = createSim(thread());
        readInto(sim, 405, 37);
        const before = sim.truth();
        sim.reshape(520);
        expect(sim.truth()).toEqual(before);
        sim.reshape(600);
        expect(sim.truth()).toEqual(before);
        expect(sim.isFollowing()).toBe(false);
    });

    test('the cards under the list grow while he follows: he still follows, the newest row in view', () => {
        const sim = createSim(thread());
        sim.reshape(520);
        sim.append(120);
        expect(sim.isFollowing()).toBe(true);
        expect(sim.truth()).toEqual(createSim([...thread(), 120], 520).truth());
    });

    test.each([
        ['a message', [120]],
        ['a reply’s line', [640]],
        ['a tool row, then a reply', [28, 300]],
    ])(
        '%s lands while he reads mid-thread: the view stays on his line',
        (_what, more) => {
            const sim = createSim(thread());
            readInto(sim, 405, 37);
            const before = sim.truth();
            sim.append(...more);
            expect(sim.truth()).toEqual(before);
            expect(sim.isFollowing()).toBe(false);
        },
    );

    test('at the end, a new row is followed', () => {
        const sim = createSim(thread());
        expect(sim.isFollowing()).toBe(true);
        sim.append(120);
        // 3,048 px of rows and 2 px of end marks in a 600 px view: the last screen starts 2,450 px down; row 7's top
        // is at 2,328
        expect(sim.truth()).toEqual({ id: 'r7', offset: 122 });
    });

    // FRM-723: run C, 30 Nov: a growing thread moved the words he pressed from under his pointer
    test('a press while following holds the words still as new rows land below the ↓', () => {
        const sim = createSim(thread());
        expect(sim.pause()).toBe(true);
        const pressed = sim.truth();
        sim.append(120, 120);
        sim.rest();
        expect(sim.truth()).toEqual(pressed);
        expect(sim.isAtNewest()).toBe(false);
    });

    test('a hold let go follows the newest again', () => {
        const sim = createSim(thread());
        sim.pause();
        sim.append(120);
        expect(sim.resume()).toBe(true);
        expect(sim.isFollowing()).toBe(true);
        expect(sim.truth()).toEqual({ id: 'r7', offset: 122 });
    });

    test.each(['newest', 'reset'] as const)(
        'a hold ends with %s: no later letting go moves him',
        (how) => {
            const sim = createSim(thread());
            sim.pause();
            sim.newest(how);
            expect(sim.isPaused()).toBe(false);
            expect(sim.resume()).toBe(false);
        },
    );

    test('a press while he reads mid-thread takes no hold', () => {
        const sim = createSim(thread());
        sim.wheel(50);
        expect(sim.pause()).toBe(false);
        expect(sim.resume()).toBe(false);
        expect(sim.isFollowing()).toBe(false);
    });

    test('his steps back down to the end during a hold follow again and end it', () => {
        const sim = createSim([300, 300, 1500]);
        sim.pause();
        sim.wheel(400);
        for (let moved = 0; moved < 400; moved += 100) sim.wheel(-100);
        sim.rest();
        expect(sim.isFollowing()).toBe(true);
        expect(sim.isPaused()).toBe(false);
    });

    test('a place handed back during a hold stays his when the hold would let go', () => {
        const sim = createSim(thread());
        sim.pause();
        sim.restore({ id: `r${REPLY}`, offset: 40 });
        expect(sim.resume()).toBe(false);
        expect(sim.truth()).toEqual({ id: `r${REPLY}`, offset: 40 });
    });

    test('a hold at the very end with nothing below shows no ↓', () => {
        const sim = createSim(thread());
        sim.pause();
        sim.rest();
        expect(sim.isAtNewest()).toBe(true);
    });

    test('a newest reply taller than the view: steps down to its last line follow again', () => {
        const sim = createSim([300, 300, 1500]);
        sim.wheel(400);
        expect(sim.isFollowing()).toBe(false);
        for (let moved = 0; moved < 400; moved += 100) sim.wheel(-100);
        sim.rest();
        expect(sim.isFollowing()).toBe(true);
    });

    test('steps down that stop inside a tall newest reply keep him reading', () => {
        const sim = createSim([300, 300, 1500]);
        sim.wheel(400);
        for (let moved = 0; moved < 300; moved += 100) sim.wheel(-100);
        expect(sim.isFollowing()).toBe(false);
        sim.append(120);
        expect(sim.isFollowing()).toBe(false);
    });

    test('steps down that stop a few lines above the end keep him reading', () => {
        const sim = createSim(thread());
        sim.wheel(200);
        sim.wheel(-150);
        expect(sim.isFollowing()).toBe(false);
    });

    test('a flick whose glide reaches the end unseen: his next step down follows', () => {
        const sim = createSim([300, 300, 1500]);
        sim.wheel(400);
        sim.idle(END_GLIDE_MS);
        sim.moveUnseen(400);
        expect(sim.isFollowing()).toBe(false);
        sim.wheel(-10);
        sim.rest();
        expect(sim.isFollowing()).toBe(true);
    });

    test('a step up stops following, and a new row then leaves the view where it is', () => {
        const sim = createSim(thread());
        sim.wheel(50);
        const before = sim.truth();
        sim.append(120);
        expect(sim.isFollowing()).toBe(false);
        expect(sim.truth()).toEqual(before);
    });

    test('a row that shrinks until the end is in view: he is at the very bottom, and follows', () => {
        const sim = createSim(thread());
        sim.wheel(200);
        sim.rest();
        sim.measure(8, 60);
        sim.rest();
        expect(sim.isFollowing()).toBe(true);
    });

    test('a place held and landed, then the end comes into view: he follows', () => {
        const sim = createSim(thread());
        sim.wheel(200);
        sim.resize();
        sim.rest();
        sim.measure(8, 60);
        sim.rest();
        expect(sim.isFollowing()).toBe(true);
    });

    test('a reply that grows while he reads above the end scrolls nothing', () => {
        const sim = createSim(thread());
        sim.wheel(200);
        const before = sim.truth();
        for (let i = 0; i < 5; i++) {
            sim.append(80);
            sim.rest();
        }
        expect(sim.isFollowing()).toBe(false);
        expect(sim.truth()).toEqual(before);
    });

    // herdr's own end test leaves a pixel of slack: offset + viewport ≥ content − 1
    test('two pixels up are off the end', () => {
        const sim = createSim(thread());
        sim.wheel(2);
        sim.rest();
        sim.append();
        sim.rest();
        expect(sim.isFollowing()).toBe(false);
    });

    test('back at the end by his steps, then two pixels up: off the end again', () => {
        const sim = createSim(thread());
        sim.wheel(200);
        sim.rest();
        sim.wheel(-200);
        sim.rest();
        expect(sim.isFollowing()).toBe(true);
        sim.wheel(2);
        sim.rest();
        expect(sim.isFollowing()).toBe(false);
    });

    test('a look between a landing’s two frames, the list at its end, follows nothing', () => {
        const place = createPlace();
        const rows = thread().map((_, i) => ({ id: `r${i}` }));
        const sizes = thread();
        place.restore(`r${REPLY}`, 405);
        const plan = place.plan(rows, sizes, 600);
        place.rested(0);
        place.drawn({ end: plan.itemSizes.length, start: 7 }, plan);
        place.rested(END_QUIET_MS);
        expect(place.follow).toBe(false);
    });

    test('a list that shrinks past the pixel he is off the end brings the end under him', () => {
        const sim = createSim(thread());
        sim.wheel(1);
        sim.rest();
        sim.reshape(750);
        sim.rest();
        expect(sim.isFollowing()).toBe(true);
    });

    test('an end there for less than the quiet, a row laid out short, follows nothing', () => {
        const sim = createSim(thread());
        sim.wheel(200);
        sim.rest();
        sim.measure(8, 60);
        sim.look();
        sim.idle(END_QUIET_MS - 1);
        sim.look();
        sim.measure(8, 300);
        sim.rest();
        expect(sim.isFollowing()).toBe(false);
    });

    test('a landing that passes above the end, then its rows laid out short: no arrival', () => {
        const sim = createSim(thread());
        sim.wheel(200);
        sim.resize();
        sim.measure(8, 320);
        sim.look();
        sim.measure(8, 60);
        sim.rest();
        expect(sim.isFollowing()).toBe(false);
        expect(sim.isAtNewest()).toBe(true);
    });

    test('a sideways swipe over a held place changes nothing', () => {
        const sim = createSim(thread());
        sim.restore({ id: 'r8', offset: 10 });
        sim.rest();
        expect(sim.wheel(0)).toMatchObject({ hadCut: false, isIgnored: true });
        expect(sim.isAtNewest()).toBe(true);
        expect(sim.saved()).toEqual({ id: 'r8', offset: 10 });
    });

    test('a row measured while a glide still runs: the end it reaches is followed', () => {
        const sim = createSim(thread());
        sim.wheel(900);
        sim.rest();
        sim.wheel(-50);
        sim.look();
        sim.idle(END_GLIDE_MS);
        expect(sim.measure(3, 60)).toBe(true);
        sim.look();
        sim.moveUnseen(2_000);
        sim.rest();
        expect(sim.isFollowing()).toBe(true);
    });

    test('a held place resting at the end takes the ↓ away and stays his', () => {
        const sim = createSim(thread());
        sim.restore({ id: 'r8', offset: 10 });
        sim.rest();
        expect(sim.isAtNewest()).toBe(true);
        expect(sim.isFollowing()).toBe(false);
        // a reply lands under it: nothing scrolls, the ↓ is back
        const before = sim.truth();
        sim.append(900);
        sim.rest();
        expect(sim.truth()).toEqual(before);
        expect(sim.isAtNewest()).toBe(false);
        // and his step up shows it at once
        sim.restore({ id: 'r9', offset: 800 });
        sim.rest();
        expect(sim.isAtNewest()).toBe(true);
        sim.wheel(1);
        expect(sim.isAtNewest()).toBe(false);
    });

    test('a step down that reaches the end follows at once, while a reply still grows below', () => {
        const sim = createSim(thread());
        sim.wheel(200);
        sim.rest();
        // a reply line lands just before his step: the room changed, the list is not quiet yet
        sim.append(40);
        sim.look();
        sim.wheel(-400);
        expect(sim.look()).toBe(true);
        expect(sim.isFollowing()).toBe(true);
    });

    test('a step up inside the end’s px of slack stays off following', () => {
        const sim = createSim(thread());
        sim.wheel(1);
        sim.rest();
        expect(sim.isFollowing()).toBe(false);
    });

    test('the scrollbar dragged to the end, then a reply lands before any look: it follows', () => {
        const sim = createSim(thread());
        sim.wheel(400);
        sim.rest();
        sim.moveUnseen(100_000);
        sim.append(120);
        sim.measure(9, 120);
        sim.rest();
        expect(sim.isFollowing()).toBe(true);
    });

    test('a list resting one px short of its end is at the end: herdr’s own px of slack', () => {
        const sim = createSim(thread());
        sim.wheel(200);
        sim.rest();
        sim.moveUnseen(199);
        sim.rest();
        expect(sim.isFollowing()).toBe(true);
    });

    test('a bounce read past the end saves the end’s place, never past it', () => {
        const sim = createSim(thread());
        sim.wheel(200);
        sim.rest();
        sim.bounce(100_000);
        expect(sim.top()).toBe(sim.endTop());
    });

    test('steps down that reach the end follow again', () => {
        const sim = createSim(thread());
        sim.wheel(50);
        sim.wheel(-30);
        sim.wheel(-30);
        sim.rest();
        expect(sim.isFollowing()).toBe(true);
    });

    test('a step down, then a new width at once: his place lands again, he is not thrown to the newest', () => {
        const sim = createSim(thread());
        readInto(sim, 405, 37);
        sim.wheel(-10);
        const before = sim.truth();
        // the landing sends the list to its end for one frame, inside the wheel's rest
        sim.resize();
        expect(sim.isFollowing()).toBe(false);
        expect(sim.truth()).toEqual(before);
    });

    test('a height arriving above his place during his own scroll holds nothing', () => {
        const sim = createSim(thread());
        readInto(sim, 405, 37);
        sim.wheel(-10);
        expect(sim.measure(1, 320)).toBe(false);
        sim.idle(END_GLIDE_MS);
        expect(sim.measure(2, 340)).toBe(true);
    });

    test('a wheel step between a landing’s two frames is ignored', () => {
        const place = createPlace();
        const rows = thread().map((_, i) => ({ id: `r${i}` }));
        place.restore(`r${REPLY}`, 405);
        expect(place.plan(rows, thread(), 600).ask).toBe('lift');
        expect(place.wheel(-10, rows, thread(), 600, 0).isIgnored).toBe(true);
        expect(place.plan(rows, thread(), 600).ask).toBe('seek');
    });

    test('a thread read again from its start forgets a held place', () => {
        const place = createPlace();
        const rows = thread().map((_, i) => ({ id: `r${i}` }));
        place.restore(`r${REPLY}`, 405);
        place.reset();
        expect(place.plan(rows, thread(), 600).ask).toBe('end');
        expect(place.place).toBeNull();
    });
});

describe('an older page landing above his place (FRM-638 slice 6b)', () => {
    test('the row he reads stays at the same spot, in one frame, never via the end', () => {
        const sim = createSim(thread());
        sim.restore({ id: 'r1', offset: 120 });
        sim.idle(END_GLIDE_MS);
        const before = sim.truth();
        sim.asks.length = 0;
        sim.prepend(300, 300, 300, 300, 300, 300);
        expect(sim.truth()).toEqual(before);
        expect(sim.asks).toEqual(['seek']);
        expect(sim.saved()).toEqual(before);
    });

    test('a page landing at a row boundary keeps the place too', () => {
        const sim = createSim(thread());
        sim.restore({ id: 'r2', offset: 0 });
        sim.idle(END_GLIDE_MS);
        sim.asks.length = 0;
        sim.prepend(500, 250, 400);
        expect(sim.truth()).toEqual({ id: 'r2', offset: 0 });
        expect(sim.asks).not.toContain('lift');
    });

    test('a landing inside a row taller than the view keeps the counted top true (review, finding 1)', () => {
        const sim = createSim(thread());
        sim.restore({ id: `r${REPLY}`, offset: 100 });
        sim.idle(END_GLIDE_MS);
        sim.prepend(300, 300, 300, 300, 300, 300);
        expect(sim.truth()).toEqual({ id: `r${REPLY}`, offset: 100 });
        sim.wheel(50);
        sim.idle(END_GLIDE_MS);
        expect(sim.saved()).toEqual(sim.truth());
    });

    test('a page joining the row he reads keeps his line: the place is held from the row’s bottom (review, finding 2)', () => {
        const sim = createSim(thread());
        sim.restore({ id: 'r0', offset: 120 });
        sim.idle(END_GLIDE_MS);
        sim.prependJoining(200, 300, 300, 300, 300);
        expect(sim.truth()).toEqual({ id: 'j9', offset: 320 });
    });

    test('his next wheel step after a landing moves from the place', () => {
        const sim = createSim(thread());
        sim.restore({ id: 'r1', offset: 120 });
        sim.idle(END_GLIDE_MS);
        sim.prepend(300, 300, 300, 300);
        sim.wheel(50);
        expect(sim.truth()).toEqual({ id: 'r1', offset: 70 });
    });
});

// FRM-723: the hold over his press never outlives its reason, one row per lift
describe('a hold lets go', () => {
    const held = { hasWords: true, isPressDown: false, sinceMs: 0 };

    // dima, 30 Nov 14:44: the hold stays as long as words are selected
    test.each([
        ['let go', false],
        ['still pressed', true],
    ])('never while his words stand, 30 s on, %s', (_how, isPressDown) => {
        expect(isHoldOver({ ...held, isPressDown, sinceMs: 30_000 })).toBe(
            false,
        );
    });

    test('a beat after a press that selected nothing, past a double click’s next press', () => {
        const empty = { ...held, hasWords: false };
        expect(isHoldOver({ ...empty, sinceMs: HOLD_EMPTY_MS - 1 })).toBe(
            false,
        );
        expect(isHoldOver({ ...empty, sinceMs: HOLD_EMPTY_MS })).toBe(true);
    });

    test('a press that selected nothing and never told its release, after 5 s', () => {
        const down = { ...held, hasWords: false, isPressDown: true };
        expect(isHoldOver({ ...down, sinceMs: HOLD_PRESS_MS - 1 })).toBe(false);
        expect(isHoldOver({ ...down, sinceMs: HOLD_PRESS_MS })).toBe(true);
    });
});
