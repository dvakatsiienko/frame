import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

type Handler = (...args: never[]) => unknown;

const { gpui } = await vi.hoisted(() => import('./message-list-fakes.ts'));

vi.mock('herdr', () => ({
    exec: gpui.exec,
    home: () => '/Users/me',
    settings: () => ({ zoom: gpui.seen.zoom }),
}));
vi.mock('gpui-kit', () => ({ View: class {}, div: gpui.make }));
vi.mock('gpui-base', () => ({
    Scrollbar: { vertical: gpui.bar },
    VirtualListScrollHandle: { new: gpui.handle },
    h_flex: gpui.make,
    v_flex: gpui.make,
    v_virtual_list: (
        id: string,
        _n: number,
        sizes: number[],
        _key: Handler,
        draw: (range: { end: number; start: number }) => unknown,
    ) => {
        const el = gpui.make();
        gpui.seen.list = { draw, el, id, sizes };
        return el;
    },
}));
const { FRAME_MS, VIEW, createWindow, kept } = await import(
    './message-list-world.ts'
);

beforeEach(() => {
    kept.clear();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(1_000_000);
});
afterEach(() => vi.useRealTimers());

const thread = [300, 300, 300, 28, 2400, 300, 300, 28, 700, 400];

// dima, 2026-11-25 13:15: the wing's tab, reopened mid-thread, showed its list for one frame in ten, for good
test.each([
    ['as it will draw', (px: number) => px],
    ['shorter', (px: number) => Math.round(px * 0.6)],
    ['taller', (px: number) => px + 40],
])(
    'a restored place comes to rest, each row first laid out %s',
    (_how, first) => {
        const w = createWindow(thread, first);
        w.land('r4', 188);
        const early = w.run(1_500).drawn;
        const late = w.run(1_500);
        expect({
            isLast: late.opacities.at(-1),
            more: late.drawn - early,
        }).toEqual({
            isLast: 1,
            more: 0,
        });
        expect(w.above(4)).toBe(188);
    },
);

// the hunt's architect-reading 53: a 120 ms clock said it had landed. slow frames showed him other rows, quick ones a
// blank list for the rest of the wait
test.each([
    ['quick frames', 16, 1],
    ['quick frames, its text laid out late', 16, 3],
    ['frames slower than the old clock', 130, 1],
])('a landing in %s shows his place once it stands', (_how, ms, short) => {
    const w = createWindow([...thread], (px) => px + 40, short, ms);
    w.land('r4', 188);
    const seen: [number, number][] = [];
    for (let i = 0; i < 40; i++) {
        const { opacities } = w.run(1);
        seen.push([opacities.at(-1) ?? 0, w.above(4)]);
    }
    const first = seen.findIndex(([opacity]) => opacity === 1);
    expect(first).toBeGreaterThan(0);
    expect(seen.slice(first)).toEqual(
        Array.from(seen.slice(first), () => [1, 188]),
    );
});

// the rows under the held one come on screen with it: measured with it, or each lands a frame late and moves the place
test('a place among many short rows comes to rest', () => {
    const w = createWindow(Array(60).fill(28), () => 1);
    w.land('r20', 10);
    const early = w.run(1_500).drawn;
    const late = w.run(1_500);
    expect({
        isLast: late.opacities.at(-1),
        more: late.drawn - early,
    }).toEqual({ isLast: 1, more: 0 });
    expect(w.above(20)).toBe(10);
});

// FRM-699: a row with no view of its own cannot report his selection
test('at rest each message on screen has the view that reports his selection, and few far off keep theirs', () => {
    const w = createWindow(Array(200).fill(60), (px) => px);
    w.land('r100', 10);
    w.run(1_500);
    expect([...w.frame.values()]).toEqual(
        Array.from(w.frame.values(), () => true),
    );
    expect(w.bodies.live).toBeLessThan(w.frame.size + 25);
});

test.each([
    [
        'a long scroll',
        (w: ReturnType<typeof createWindow>) => {
            for (let i = 0; i < 12; i++) {
                w.scroll(-300);
                w.run(40);
            }
        },
    ],
    [
        'a jump',
        (w: ReturnType<typeof createWindow>) => {
            w.scroll(-300);
            w.run(40);
            w.jump(1_000);
        },
    ],
])('after %s each message on screen has its view again', (_how, move) => {
    const w = createWindow(Array(200).fill(60), (px) => px);
    w.run(1_000);
    move(w);
    w.run(40);
    expect(w.frame.size).toBeGreaterThan(5);
    expect([...w.frame.values()]).not.toContain(false);
});

// dima, 17 Dec 11:48: the chat had no scrollbar; herdr's list paints none of its own
test('a scrollbar drives the chat list, found by its id', () => {
    gpui.seen.bars.length = 0;
    createWindow(Array(20).fill(60), (px) => px).run(100);
    expect(gpui.seen.bars).toContain(gpui.seen.list?.id);
});

test('a thread switch lets every one go', () => {
    const w = createWindow(Array(20).fill(60), (px) => px);
    w.run(500);
    expect(w.bodies.live).toBeGreaterThan(0);
    w.reset();
    expect(w.bodies.live).toBe(0);
});

test('a message whose look changed draws its words again', () => {
    const w = createWindow(Array(20).fill(60), (px) => px);
    w.run(500);
    w.bodies.notified.clear();
    w.bodies.look = 'find open';
    // its older text stays in its own box for the frame it takes
    expect(w.clipped()).not.toContain(false);
    w.run(100);
    expect(w.bodies.notified.size).toBe(w.bodies.live);
    expect(w.clipped()).not.toContain(true);
});

test.each([
    ['a reply', 'r1'],
    ['his own message', 'r3'],
])(
    'a right press on %s copies the words he selected there, else the whole message',
    (_what, id) => {
        const w = createWindow(Array(5).fill(60), (px) => px);
        w.run(500);
        (w.bodies.reports.get(id) as Handler)({ text: 'two words' } as never);
        expect(w.rightPress(id)).toEqual({
            label: 'copy text',
            written: 'two words',
        });
        expect(w.rightPress('r2')).toEqual({
            label: 'copy message',
            written: 'x',
        });
        (w.bodies.reports.get(id) as Handler)(null as never);
        expect(w.rightPress(id).label).toBe('copy message');
    },
);

test('a selection across two messages copies the part in the one he right-clicked', () => {
    const w = createWindow(Array(5).fill(60), (px) => px);
    w.run(500);
    (w.bodies.reports.get('r1') as Handler)({ text: 'end of one' } as never);
    (w.bodies.reports.get('r2') as Handler)({ text: 'start of two' } as never);
    expect(w.rightPress('r1')).toEqual({
        label: 'copy text',
        written: 'end of one',
    });
    expect(w.rightPress('r2').written).toBe('start of two');
});

test('a settled selection asks the chat for no draw, which would drop it', () => {
    const w = createWindow(Array(5).fill(60), (px) => px);
    w.run(500);
    const report = w.bodies.reports.get('r1') as Handler;
    report({ text: 'two words' } as never, w.cx as never);
    expect([w.heldIn('r1'), w.isDirty()]).toEqual([[0], false]);
    // let go, its markdown holds until his press ends and a next click of a double or triple is past (W77, W78, W83)
    report(null as never, w.cx as never);
    w.run(200);
    expect([w.heldIn('r1'), w.isDirty()]).toEqual([[0], false]);
    w.leftUp();
    w.run(300);
    w.leftDown(600, 200);
    w.run(400);
    expect(w.heldIn('r1')).toEqual([0]);
    w.leftUp();
    w.run(600);
    expect(w.heldIn('r1')).toEqual([]);
});

test('a click opens the square he pressed, and the first when he pressed beside them', () => {
    const w = createWindow(Array(5).fill(60), (px) => px);
    w.run(500);
    w.click('r1', true);
    w.click('r1', false);
    expect(w.bodies.opened).toEqual(['r1-second', null]);
});

// dima's o6, 24 Nov: a path in a reply did nothing on a click
test.each([
    ['a folder opens in Finder', 'path:0', [['/Users/me/frame']]],
    ['a file opens in its app', 'path:1', [['/Users/me/a.md']]],
    ['a file that would run is revealed', 'path:2', [['-R', '/tmp/x.command']]],
    ['a web link opens in his browser', 'https://x.dev', [['https://x.dev']]],
    ['any other address opens nothing', 'javascript:x', []],
    ['one gone since says so', 'path:4', [['gone.md is no longer in /tmp']]],
])('a click on a link in a reply: %s', async (_what, url, opened) => {
    const w = createWindow(Array(5).fill(60), (px) => px);
    w.run(500);
    expect(await w.follow('r1', url)).toEqual(opened);
});

// FRM-585 B5
test('a click on a note’s words opens that note under the press, and nothing else', async () => {
    const w = createWindow(Array(5).fill(60), (px) => px);
    w.run(500);
    w.leftDown(553, 182);
    expect(await w.follow('r1', 'note:n1')).toEqual([]);
    // his 14:39 shot: two notes opened in one spot, far from their words
    expect(w.bodies.noted).toEqual([['n1', { x: 100, y: 100 }]]);
});

test('words selected over a note’s link stand in the markdown as written', () => {
    const w = createWindow(Array(5).fill(60), (px) => px);
    w.run(500);
    w.bodies.back = ({ end, start }) => ({ end: end - 10, start: start - 1 });
    (w.bodies.reports.get('r1') as Handler)(
        { range: { end: 22, start: 5 }, text: 'two words' } as never,
        w.cx as never,
    );
    const part = w.selectedAt(Date.now())?.passage.parts[0];
    expect([part?.source, part?.range]).toEqual([
        'the written source',
        { end: 12, start: 4 },
    ]);
});

test('a click on a picture’s path opens it in the viewer', async () => {
    const w = createWindow(Array(5).fill(60), (px) => px);
    w.run(500);
    expect(await w.follow('r1', 'path:3')).toEqual([]);
    expect(w.bodies.opened).toEqual(['/tmp/a.png']);
});

test.each([
    [
        'its message left the screen',
        (w: ReturnType<typeof createWindow>) => {
            w.scroll(-900);
            w.run(40);
            w.scroll(900);
            w.run(40);
        },
    ],
    [
        'the chat came back on the screen',
        (w: ReturnType<typeof createWindow>) => w.told(600),
    ],
    [
        'the thread was read anew',
        (w: ReturnType<typeof createWindow>) => {
            w.reset();
            w.run(200);
        },
    ],
])('nothing selected is copied once %s', (_why, leave) => {
    const w = createWindow(Array(200).fill(60), (px) => px);
    w.run(1_000);
    const id = [...w.frame.keys()].at(2) ?? '';
    (w.bodies.reports.get(id) as Handler)({ text: 'two words' } as never);
    expect(w.rightPress(id).label).toBe('copy text');
    leave(w);
    expect(w.rightPress(id).label).toBe('copy message');
});

test('what he selected stays when the list grows or shrinks', () => {
    const w = createWindow(Array(5).fill(60), (px) => px);
    w.run(500);
    (w.bodies.reports.get('r1') as Handler)({ text: 'two words' } as never);
    w.told(VIEW - 40);
    w.run(100);
    expect(w.rightPress('r1').label).toBe('copy text');
});

test('a click on a file row goes through the same door: one that would run is revealed', async () => {
    const w = createWindow(Array(5).fill(60), (px) => px);
    w.run(500);
    expect(await w.click('r2', false)).toEqual([['-R', '/tmp/x.command']]);
});

// herdr follows a link on any button's mouse-up, through an open menu and the viewer too
test('a link under the right-click menu or the viewer opens nothing', async () => {
    const w = createWindow(Array(5).fill(60), (px) => px);
    w.run(500);
    w.bodies.isViewerOpen = true;
    expect(await w.follow('r1', 'path:1')).toEqual([]);
    w.bodies.isViewerOpen = false;
    w.rightDown('r1');
    expect(await w.follow('r1', 'path:1')).toEqual([]);
});

// dima, 2026-11-25 16:26: «when scrolled to the very bottom via scroll, it does not disappear»
describe('the ↓ is there only off the very bottom', () => {
    const read = () => {
        const w = createWindow([...thread], (px) => px);
        w.run(1_000);
        w.scroll(-500);
        w.run(1_000);
        expect(w.isNewestShown()).toBe(true);
        return w;
    };

    test.each([
        ['one big step', [500]],
        ['a step past the end', [4_000]],
        ['many small ones', Array.from({ length: 50 }, () => 10)],
        ['momentum that dies at the end', [300, 120, 50, 20, 8, 2, 1, 1]],
    ])(
        '%s to the bottom takes it away, with no further step',
        (_how, steps) => {
            const w = read();
            for (const step of steps) {
                w.scroll(step);
                w.run(16);
            }
            w.run(1_000);
            expect(w.isNewestShown()).toBe(false);
        },
    );

    test('a glide that reaches the bottom after his last step takes it away', () => {
        const w = read();
        w.scroll(40);
        for (let i = 0; i < 20; i++) {
            w.run(16);
            w.glide(23);
        }
        w.run(1_000);
        expect(w.isNewestShown()).toBe(false);
    });

    // herdr's own end test leaves a pixel of slack: offset + viewport ≥ content − 1
    test('two px up bring it back, and it stays', () => {
        const w = read();
        w.scroll(500);
        w.run(1_000);
        w.scroll(-2);
        w.run(1_000);
        expect(w.isNewestShown()).toBe(true);
    });

    test('the cards under the list shrink until its end is in view: it goes', () => {
        const w = createWindow([...thread], (px) => px);
        w.run(1_000);
        w.scroll(-100);
        w.run(1_000);
        expect(w.isNewestShown()).toBe(true);
        w.run(1_000);
        expect(kept.size).toBe(1);
        w.tall(150);
        w.run(1_000);
        expect(w.isNewestShown()).toBe(false);
        // the thread opens at the newest again
        expect(kept.size).toBe(0);
    });

    test('a step down to the end, then the reply grows before any look: it follows', () => {
        const w = read();
        w.scroll(100_000);
        w.grow(thread.length - 1, 900);
        w.run(1_000);
        expect(w.isNewestShown()).toBe(false);
    });

    test('after a glide the wheel never saw, a row above that grows keeps the line he reads', () => {
        const w = createWindow([...thread], (px) => px);
        w.run(1_000);
        w.scroll(-500);
        w.run(1_000);
        w.glide(-1_500);
        const before = w.above(4);
        w.grow(1, 500);
        w.run(1_000);
        expect(w.above(4)).toBe(before);
    });

    test('a step up after a glide to near the top, unseen by the wheel, asks for the older page', () => {
        const w = createWindow([...thread], (px) => px);
        w.run(1_000);
        w.scroll(-500);
        w.run(1_000);
        expect(w.earlier).toHaveLength(0);
        // every row is measured on the way, so the way back reads nothing
        w.glide(-3_900);
        w.run(1_000);
        w.glide(3_000);
        w.run(1_000);
        w.glide(-3_000);
        expect(w.earlier).toHaveLength(0);
        w.scroll(-10);
        expect(w.earlier).toHaveLength(1);
    });

    test('one step up that lands within a screen of the top asks for the older page', () => {
        const w = createWindow([300, 300, 300, 300, 300], (px) => px);
        w.run(1_000);
        // from 900 px down to 400: the handle read before the step still says 900
        w.scroll(-500);
        expect(w.earlier).toHaveLength(1);
    });

    test('a thread that fits the view never shows it', () => {
        const w = createWindow([100, 100], (px) => px);
        w.run(1_000);
        w.scroll(-50);
        w.run(1_000);
        expect(w.isNewestShown()).toBe(false);
        // and its older page is asked for
        expect(w.earlier).toHaveLength(1);
    });

    // the 🔎's round 1: at a new width the list's end came under him while the rows were still laid out short
    test.each(
        [1, 4, 8, 20].flatMap((frames) =>
            [
                [300, 300, 300, 28, 2400, 300, 300, 28, 700, 1200],
                [300, 300, 300, 28, 700, 400, 900],
            ].map((heights) => ({ frames, heights })),
        ),
    )(
        'a new width keeps his place and the ↓, its rows short for $frames frames',
        ({ frames, heights }) => {
            const w = createWindow(heights, (px) => Math.min(px, 60), frames);
            w.run(2_500);
            for (let i = 0; i < 10; i++) {
                w.scroll(-40);
                w.run(16);
            }
            w.run(2_500);
            const at = heights.length - 2;
            const before = w.above(at);
            const saved = [...kept.values()];
            w.wide(700);
            w.run(2_500);
            // the list's end marks, 2 px, are not in his place
            expect(Math.abs(w.above(at) - before)).toBeLessThanOrEqual(2);
            expect(w.isNewestShown()).toBe(true);
            expect([...kept.values()]).toEqual(saved);
        },
    );

    test.each([
        ['a thread that fits the view', [100, 200], 'r1', 10],
        ['the last screen, come from the newest', thread, 'r9', 40],
    ] as const)(
        'a find hit in %s rests with none',
        (_where, heights, id, px) => {
            const w = createWindow([...heights], (h) => h);
            w.run(1_000);
            w.land(id, px);
            const early = w.run(2_000).drawn;
            expect(w.isNewestShown()).toBe(false);
            // at rest, not redrawn for good
            expect(w.run(1_000).drawn).toBe(early);
        },
    );

    test.each([16, 60, 120])(
        'a pixel up, then the cards under the list shrink, frames of %i ms: it goes',
        (ms) => {
            const w = createWindow([...thread], (px) => px, 1, ms);
            w.run(1_000);
            w.scroll(-1);
            w.run(1_000);
            w.tall(150);
            w.run(1_000);
            expect(w.isNewestShown()).toBe(false);
        },
    );

    test('a step that stops short of the bottom keeps it', () => {
        const w = read();
        w.scroll(490);
        w.run(1_000);
        expect(w.isNewestShown()).toBe(true);
    });
});

// FRM-585 A4
describe('the words a note is written on', () => {
    const words = (text: string, over: object = {}) => ({
        position: { x: 653, y: 282 },
        range: { end: text.length, start: 0 },
        text,
        ...over,
    });
    /** @param drawn what every row's text view draws, when not the default */
    const rested = (drawn: object = {}) => {
        const w = createWindow(Array(200).fill(60), (px) => px);
        Object.assign(w.bodies, drawn);
        w.run(1_000);
        const [first = '', second = ''] = [...w.frame.keys()].slice(2);
        return {
            first,
            second,
            select: (id: string, selection: object | null) =>
                (w.bodies.reports.get(id) as Handler)(selection as never),
            w,
        };
    };
    const passage = (id: string, text: string) => ({
        parts: [
            {
                block: 0,
                range: { end: text.length, start: 0 },
                source: 'the written source',
                words: text,
            },
        ],
        row: { at: undefined, head: expect.any(String), id, kind: 'reply' },
    });

    // FRM-585:W79 W80: a whole paragraph of the newest reply found no words, F6 nor the menu
    test('a message whose version moved and whose words did not keeps them', () => {
        const { first, select, w } = rested();
        w.version(first, 'the written source');
        w.run(40);
        select(first, words('two words'));
        w.version(first, 'the written source');
        w.run(40);
        expect(w.selectedAt(Date.now())?.passage.parts[0]?.words).toBe(
            'two words',
        );
        // grown, it is drawn anew and his words are gone
        w.version(first, 'the written source, grown');
        w.run(40);
        expect(w.selectedAt(Date.now())).toBeNull();
    });

    // FRM-723:W14 (slice F6): herdr tells no triple click in a window of many panes, so F6 reads the paragraph it lit
    describe('a triple-clicked paragraph herdr told nothing of', () => {
        test('is the note’s passage', () => {
            const { first, w } = rested();
            w.triple(first);
            expect(w.selectedAt(Date.now())).toEqual({
                at: null,
                passage: passage(first, 'the written source'),
            });
        });

        test('is the passage in the text view clicked, a list item without its marker', () => {
            const { first, w } = rested({
                block: 1,
                source: '- the item',
                texts: 2,
            });
            w.triple(first);
            expect(w.selectedAt(Date.now())?.passage.parts).toEqual([
                {
                    block: 1,
                    range: { end: 10, start: 2 },
                    source: '- the item',
                    words: 'the item',
                },
            ]);
        });

        test('opens nothing on a code block, which is no paragraph', () => {
            const { first, w } = rested({ source: '```\nls -la\n```' });
            w.triple(first);
            expect(w.selectedAt(Date.now())).toBeNull();
        });

        test('gives way to words herdr reported after the click', () => {
            const { first, select, w } = rested();
            w.triple(first);
            w.run(40);
            select(first, words('the written source and more'));
            expect(w.selectedAt(Date.now())?.passage.parts[0]?.words).toBe(
                'the written source and more',
            );
        });

        test('wins over a shorter word herdr told late, a double click’s stray', () => {
            const { first, select, w } = rested();
            w.triple(first);
            w.run(40);
            select(first, words('written'));
            expect(w.selectedAt(Date.now())?.passage.parts[0]?.words).toBe(
                'the written source',
            );
        });

        test('quotes nothing once scrolled away', () => {
            const { first, w } = rested();
            w.triple(first);
            w.scroll(-900);
            w.run(40);
            expect(w.selectedAt(Date.now())).toBeNull();
        });

        test('quotes nothing once its message’s fold leaves it out', () => {
            const { first, w } = rested();
            w.triple(first);
            w.bodies.texts = 0;
            expect(w.selectedAt(Date.now())).toBeNull();
        });

        test('wins over words herdr reported before the click', () => {
            const { first, select, w } = rested();
            select(first, words('two words'));
            w.run(40);
            w.triple(first);
            expect(w.selectedAt(Date.now())?.passage.parts[0]?.words).toBe(
                'the written source',
            );
        });

        test('quotes nothing once its message is drawn anew', () => {
            const { first, w } = rested();
            w.triple(first);
            w.version(first, 'the written source, grown');
            w.run(40);
            expect(w.selectedAt(Date.now())).toBeNull();
        });

        test('quotes nothing after his next left press', () => {
            const { first, w } = rested();
            w.triple(first);
            w.leftDown(600, 200);
            expect(w.selectedAt(Date.now())).toBeNull();
        });
    });

    test('stood selected at a press, with the place they end at in the list', () => {
        const { first, select, w } = rested();
        w.leftDown(600, 200);
        select(first, words('two words'));
        expect(w.selectedAt(Date.now())).toEqual({
            at: { x: 200, y: 200 },
            passage: passage(first, 'two words'),
        });
    });

    test('zoomed, the place is in the list’s own px', () => {
        const { first, select, w } = rested();
        gpui.seen.zoom = 2;
        w.leftDown(600, 200);
        select(first, words('two words'));
        expect(w.selectedAt(Date.now())?.at).toEqual({ x: 100, y: 100 });
        gpui.seen.zoom = 1;
    });

    test('a right press alone gives the place', () => {
        const { first, select, w } = rested();
        select(first, words('two words'));
        w.menu(first);
        expect(w.selectedAt(Date.now())?.at).toEqual({ x: 200, y: 200 });
    });

    test('a right press near the bottom: the menu stands whole above it', () => {
        const { first, second, select, w } = rested();
        select(first, words('two words'));
        expect(w.menu(second, VIEW - 10 + 82).top).toBe(VIEW - 10 - 34);
        expect(w.menu(first, VIEW - 11 + 82).top).toBe(VIEW - 11 - 34 - 26);
    });

    test('with no press in the list yet, or a select-all, no place', () => {
        const { first, select, w } = rested();
        select(first, words('two words'));
        expect(w.selectedAt(Date.now())?.at).toBeNull();
        w.leftDown(600, 200);
        select(first, words('two words', { position: undefined }));
        expect(w.selectedAt(Date.now())?.at).toBeNull();
    });

    test('let go by a press after F6 was pressed, they are still its', () => {
        const { first, select, w } = rested();
        select(first, words('two words'));
        const pressed = Date.now();
        w.run(16);
        select(first, null);
        expect(w.selectedAt(pressed)?.passage.parts[0]?.words).toBe(
            'two words',
        );
        expect(w.selectedAt(Date.now())).toBeNull();
    });

    test('gone with the row he scrolled away', () => {
        const { first, select, w } = rested();
        select(first, words('two words'));
        w.scroll(-900);
        w.run(40);
        expect(w.selectedAt(Date.now())).toBeNull();
    });

    test('in a text view its message’s fold left out, none', () => {
        const { first, select, w } = rested();
        select(first, words('two words'));
        w.bodies.texts = 0;
        expect(w.selectedAt(Date.now())).toBeNull();
    });

    test('in a message drawn anew since, none', () => {
        const { first, select, w } = rested();
        select(first, words('two words'));
        w.wide(700);
        w.run(40);
        expect(w.selectedAt(Date.now())).toBeNull();
    });

    test('the menu offers «tell <thread>» on the message that holds them alone, and opens the box on them', () => {
        const { first, second, select, w } = rested();
        w.leftDown(600, 200);
        select(first, words('two words'));
        expect(w.menu(second).items).toEqual(['copy message']);
        const menu = w.menu(first);
        expect(menu.items).toEqual(['copy text', 'tell 🦉 clio']);
        menu.press('tell 🦉 clio');
        expect(w.annotated).toEqual([
            { at: { x: 200, y: 200 }, passage: passage(first, 'two words') },
        ]);
    });
});

// FRM-585 B3: a note row is written while he reads further down, or taken away
test.each([
    ['lands above him', 1, true],
    ['lands under him', 6, false],
])(
    'a note row that %s, and goes again, moves nothing he reads, in no frame he sees',
    (_how, after, isHeld) => {
        const w = createWindow([...thread], (px) => px);
        w.run(1_000);
        w.land('r4', 60);
        w.run(2_000);
        w.scroll(5);
        w.run(2_000);
        const was = w.above(4);
        const seen = new Set<number>();
        let isUnseen = false;
        for (const [row, at] of [
            [after, after < 4 ? 5 : 4],
            [null, 4],
        ] as const) {
            w.noteAfter(row);
            for (let i = 0; i < 100; i++) {
                const { opacities } = w.run(16);
                if (opacities.at(-1) !== 0) seen.add(w.above(at));
                else isUnseen = true;
            }
        }
        expect([...seen]).toEqual([was]);
        expect(isUnseen).toBe(isHeld);
    },
);

test('a note row that was his first on screen, gone: the next one comes in its place', () => {
    const w = createWindow([...thread], (px) => px);
    w.run(1_000);
    w.noteAfter(3);
    w.run(1_000);
    w.land('r90', 10);
    w.run(2_000);
    w.noteAfter(null);
    w.run(2_000);
    expect(w.above(4)).toBe(0);
});

test('a draw between his wheel step and the list’s own keeps the place the step left', () => {
    const w = createWindow([...thread], (px) => px);
    w.run(1_000);
    w.land('r4', 60);
    w.run(2_000);
    w.scroll(-100, true);
    w.run(2_000);
    const was = w.above(2);
    w.noteAfter(0);
    w.run(2_000);
    expect(w.above(3)).toBe(was);
});

test('a press on a note’s row opens it where he pressed', () => {
    const w = createWindow([...thread], (px) => px);
    w.run(1_000);
    w.leftDown(600, 200);
    w.itemClick('r4');
    expect(w.annotated).toEqual([['n1', { x: 147, y: 118 }]]);
});

// dima, 22 Dec 13:21: past the end of his long message the list jumped to the thread's end. herdr lays a long text out a
// few frames after it is drawn, so the row told a short height, and the list, which keeps its px, slid by the message
const tall = [300, 300, 1557, 40, 48, 40, 1038, 52, 137, 900, 900];
const late = [
    ['a frame late', 1, () => 61],
    ['three frames late', 3, () => 61],
    ['in steps', 3, (_px: number, age: number) => [61, 200, 800][age] ?? 61],
] as const;

test.each(late)(
    'he scrolls past a tall message and back up: the rows stand still, its text laid out %s',
    (_how, short, first) => {
        const w = createWindow([...tall], first, short);
        w.run(1_000);
        w.land('r2', 900);
        w.run(1_500);
        const seen = [];
        const wanted = [];
        for (const step of [800, 600, -500, -300, 700, -700]) {
            const before = w.above(0);
            w.scroll(step);
            w.cx.notify();
            w.run(1_500);
            seen.push(w.above(0));
            wanted.push(before + step);
        }
        expect(seen).toEqual(wanted);
    },
);

test('his tab back on the screen: a step before the first frame slides no message', () => {
    const w = createWindow([...tall], (px) => (px > 1500 ? 61 : px), 3);
    w.land('r2', 900);
    w.run(1_500);
    w.scroll(20);
    w.cx.notify();
    w.run(1_500);
    const before = w.above(2);
    w.away();
    w.scroll(300);
    const seen = new Set();
    for (let i = 0; i < 60; i++) {
        w.run(1);
        seen.add(gpui.seen.list?.sizes[2]);
    }
    expect([...seen]).toEqual([1557]);
    expect(w.above(2)).toBe(before + 300);
});

test('a tall message scrolled away before its text was laid out keeps its height', () => {
    const w = createWindow([...tall], () => 61, 30);
    w.land('r2', 900);
    w.run(1_500);
    w.scroll(3_000);
    w.cx.notify();
    w.run(1_500);
    w.jump(1_900);
    w.run(100);
    w.jump(5_000);
    w.run(100);
    w.run(1_000);
    expect(gpui.seen.list?.sizes[2]).toBe(1557);
});

test('a message far off the screen is measured to its real height, its text laid out late', () => {
    const after = Array.from({ length: 15 }, () => 300);
    const w = createWindow(
        [...tall, ...after],
        (px) => (px > 1500 ? 61 : px),
        3,
    );
    w.version('r2', 'word '.repeat(960));
    w.run(1_500);
    expect(gpui.seen.list?.sizes[2]).toBe(1557);
});

test('a message that did get shorter while off the screen takes its new height', () => {
    const real = [...tall];
    const w = createWindow(real, (px) => px);
    w.run(1_000);
    w.land('r2', 0);
    w.run(1_500);
    w.scroll(3_000);
    w.cx.notify();
    w.run(1_500);
    real[2] = 400;
    w.scroll(-1_500);
    w.cx.notify();
    w.run(1_500);
    expect(gpui.seen.list?.sizes[2]).toBe(400);
});

// a folded reply draws 24 of its lines: held against its whole text, its true height waited as if it were too low
const longText = Array.from({ length: 120 }, (_, i) => `line ${i}`).join('\n');

test('a folded reply takes its height at once when the thread opens on it', () => {
    const w = createWindow([300, 300, 300, 400, 300, 620], (px) => px);
    w.version('r5', longText, 'fold');
    w.run(2 * FRAME_MS);
    expect(gpui.seen.list?.sizes[5]).toBe(620);
});

test('a reply read whole takes its folded height at once when it folds', () => {
    const real = [300, 300, 2600, 400, 300, 300, 300, 300];
    const w = createWindow(real, (px) => px);
    w.version('r2', longText);
    w.land('r2', 0);
    w.run(1_500);
    real[2] = 620;
    w.version('r2', longText, 'fold');
    w.run(3 * FRAME_MS);
    expect(gpui.seen.list?.sizes[2]).toBe(620);
});

test('a small row a little under its guess takes its height at once', () => {
    const w = createWindow([300, 300, 300, 400, 300, 32], (px) => px);
    w.run(2 * FRAME_MS);
    expect(gpui.seen.list?.sizes[5]).toBe(32);
});
