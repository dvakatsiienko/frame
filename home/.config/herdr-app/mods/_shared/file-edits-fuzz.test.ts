// many presses of one row over a door that answers at random times: the rows a hand would not think of
import { expect, test } from 'vitest';

import { createFileEdits } from './file-edits.js';

const RUNS = 1500;

/** the same numbers for the same seed */
const randomFrom = (seed: number) => {
    let now = seed;
    return () => {
        now = (now * 1664525 + 1013904223) >>> 0;
        return now / 2 ** 32;
    };
};

/** a clock of its own: what is due runs in its order, no real wait */
function clock() {
    const due: { at: number; run: () => void }[] = [];
    let now = 0;
    return {
        after: (delay: number, run: () => void) =>
            due.push({ at: now + delay, run }),
        async runAll() {
            for (;;) {
                for (let i = 0; i < 30; i++) await Promise.resolve();
                due.sort((a, b) => a.at - b.at);
                const next = due.shift();
                if (!next) return;
                now = next.at;
                next.run();
            }
        },
    };
}

/** 2 to 4 presses, each setting `k` and adding its number to `all`; a dropped one loses its copy's answers */
async function pressRun(
    seed: number,
    { hasDrops, hasOutsider }: { hasDrops: boolean; hasOutsider: boolean },
) {
    const random = randomFrom(seed);
    const time = clock();
    const inFile = createFileEdits();
    const delay = () => random() * (random() < 0.2 ? 50 : 5);
    const count = 2 + Math.floor(random() * 3);
    const failed = new Set<number>();
    const dropped = new Set<number>();
    const answers = new Map<number, string>();
    let text = '{"all":[]}';
    const press = (n: number) => {
        const isDropped = hasDrops && n < count && random() < 0.5;
        const isReadLost = isDropped && random() < 0.3;
        if (isDropped) dropped.add(n);
        const door = {
            read: () =>
                new Promise<string>((done) => {
                    time.after(delay(), () => {
                        const seen = text;
                        time.after(delay(), () => {
                            if (!isReadLost) done(seen);
                        });
                    });
                }),
            write: (next: string, expected: string | null) =>
                new Promise<void>((done, fail) => {
                    time.after(delay(), () => {
                        const isTaken = text === expected;
                        if (isTaken) text = next;
                        time.after(delay(), () => {
                            if (isDropped) return;
                            if (isTaken) done();
                            else fail(new Error('changed'));
                        });
                    });
                }),
        };
        inFile(door, (was) => {
            const rows = JSON.parse(was ?? '');
            return JSON.stringify({ ...rows, all: [...rows.all, n], k: n });
        }).then(
            (answer) => answers.set(n, answer),
            () => failed.add(n),
        );
    };
    let askedAt = 0;
    for (let n = 1; n <= count; n++) {
        askedAt += random() * 6;
        time.after(askedAt, () => press(n));
    }
    if (hasOutsider)
        for (const key of ['x', 'y'])
            time.after(random() * 25, () => {
                text = JSON.stringify({ ...JSON.parse(text), [key]: 1 });
            });
    await time.runAll();
    return { answers, count, dropped, failed, rows: JSON.parse(text) };
}

test.each([
    ['slow answers', { hasDrops: false, hasOutsider: false }],
    ['another writer', { hasDrops: false, hasOutsider: true }],
    ['copies that close', { hasDrops: true, hasOutsider: false }],
    ['both', { hasDrops: true, hasOutsider: true }],
])(
    'with %s the last press is the one kept, and each one answered is in the file',
    async (_with, world) => {
        const wrong: Record<string, number[]> = { last: [], lost: [] };
        for (let seed = 1; seed <= RUNS; seed++) {
            const run = await pressRun(seed, world);
            const { answers, count, dropped, failed, rows } = run;
            if (!failed.has(count) && rows.k !== count) wrong.last?.push(seed);
            const isLost = Array.from({ length: count }, (_, i) => i + 1).some(
                (n) =>
                    !dropped.has(n) &&
                    !failed.has(n) &&
                    !(
                        rows.all.includes(n) &&
                        JSON.parse(answers.get(n) ?? '{}').all?.includes(n)
                    ),
            );
            if (isLost) wrong.lost?.push(seed);
        }
        expect(wrong).toEqual({ last: [], lost: [] });
    },
);
