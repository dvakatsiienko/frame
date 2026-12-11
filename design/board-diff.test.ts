import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

import type { Rgb } from './lib/board-diff.ts';
import {
    colourRuns,
    paintFindings,
    parsePart,
    styleDiff,
} from './lib/board-diff.ts';
import type { Raster } from './lib/png.ts';
import { cropRaster, decodePng, encodePng, zoomRaster } from './lib/png.ts';
import { runScript } from './lib/run.ts';

const fixtures = join(import.meta.dirname, 'fixtures/board-diff');

describe('the png reader', () => {
    it('reads every row filter back to the pixels that were filtered', () => {
        const pixels = [
            [10, 20, 30, 255, 40, 50, 60, 255, 70, 80, 90, 255],
            [15, 25, 35, 255, 45, 55, 65, 255, 75, 85, 95, 255],
            [20, 30, 40, 255, 50, 60, 70, 255, 80, 90, 100, 255],
            [25, 35, 45, 255, 55, 65, 75, 255, 85, 95, 105, 255],
            [31, 36, 47, 255, 59, 70, 76, 255, 88, 99, 111, 255],
        ];
        const raster = decodePng(filteredPng(pixels));
        expect([...raster.data]).toEqual(pixels.flat());
    });

    it('round-trips through encode, crops inside the image only and zooms in whole blocks', () => {
        const source: Raster = {
            data: Uint8Array.from([
                1, 2, 3, 255, 4, 5, 6, 255, 7, 8, 9, 255, 10, 11, 12, 255,
            ]),
            height: 2,
            width: 2,
        };
        const again = decodePng(encodePng(source));
        expect([...again.data]).toEqual([...source.data]);
        expect([
            ...cropRaster(again, { height: 1, width: 1, x: 1, y: 1 }).data,
        ]).toEqual([10, 11, 12, 255]);
        expect(() =>
            cropRaster(again, { height: 1, width: 2, x: 1, y: 0 }),
        ).toThrow(/outside the 2×2 image/);
        const zoomed = zoomRaster(again, 3);
        expect([zoomed.width, zoomed.height]).toEqual([6, 6]);
        expect([
            ...zoomed.data.subarray((2 * 6 + 2) * 4, (2 * 6 + 2) * 4 + 4),
        ]).toEqual([1, 2, 3, 255]);
        expect([
            ...zoomed.data.subarray((2 * 6 + 3) * 4, (2 * 6 + 3) * 4 + 4),
        ]).toEqual([4, 5, 6, 255]);
    });
});

describe('a part argument', () => {
    it('reads a web part with or without its build selector', () => {
        expect(parsePart('.send', false)).toEqual({
            board: '.send',
            build: '.send',
        });
        expect(parsePart('.send -> #send-button', false)).toEqual({
            board: '.send',
            build: '#send-button',
        });
    });

    it('reads a native part with where the build draws it, and its size when given', () => {
        expect(parsePart('.bar@40,179', true)).toMatchObject({
            at: { height: undefined, width: undefined, x: 40, y: 179 },
            board: '.bar',
        });
        expect(parsePart('a[href="@x"]@40.5,179,70,6', true)).toMatchObject({
            at: { height: 6, width: 70, x: 40.5, y: 179 },
            board: 'a[href="@x"]',
        });
        expect(parsePart('.bar', true).at).toBeUndefined();
    });
});

describe('the style diff', () => {
    const style = (radius: string) => ({
        'border-start-start-radius': radius,
        'border-top-left-radius': radius,
        color: 'rgb(0, 0, 0)',
    });

    it('names a declaration a pixel apart, once, with its logical twin left out', () => {
        const deltas = styleDiff(
            { element: style('6px') },
            { element: style('5px') },
        );
        expect(deltas).toEqual([
            {
                board: '6px',
                build: '5px',
                property: 'border-top-left-radius',
                scope: 'element',
            },
        ]);
    });

    it('reads 6px and 6.001px as one value, and finds nothing between equal styles', () => {
        expect(
            styleDiff({ element: style('6px') }, { element: style('6.001px') }),
        ).toEqual([]);
    });

    it('names a pseudo-element drawn on one side only', () => {
        const [delta] = styleDiff(
            { '::before': { content: '"•"' }, element: style('6px') },
            { element: style('6px') },
        );
        expect(delta).toMatchObject({
            board: 'drawn: "•"',
            build: 'none',
            scope: '::before',
        });
    });
});

describe('the paint read', () => {
    const bar = (paint: boolean): Raster => {
        const [width, height] = [140, 12];
        const data = new Uint8Array(width * height * 4);
        for (let y = 0; y < height; y++)
            for (let x = 0; x < width; x++) {
                const drift = paint ? x / (width - 1) : 1;
                let colour: Rgb = [
                    201 + (180 - 201) * drift,
                    188 + (164 - 188) * drift,
                    243 + (238 - 243) * drift,
                ];
                if (paint && y === 2)
                    colour = colour.map((c) => c + (255 - c) * 0.38) as Rgb;
                if (
                    paint &&
                    (x < 2 || x >= width - 2 || y < 2 || y >= height - 2)
                )
                    colour = colour.map(
                        (c, i) => c + ((EDGE_INK[i] ?? 0) - c) * 0.3,
                    ) as Rgb;
                data.set([...colour.map(Math.round), 255], (y * width + x) * 4);
            }
        return { data, height, width };
    };

    it('names the gradient, the four inner edges and the top light a flat build leaves out', () => {
        const layers = paintFindings(bar(true), bar(false), 2).map(
            (finding) => `${finding.layer} ${finding.verdict}`,
        );
        expect(layers).toEqual([
            'inner edge top missing',
            'inner edge bottom missing',
            'inner edge left missing',
            'inner edge right missing',
            'top light missing',
            'gradient left→right missing',
        ]);
    });

    it('calls paint only the build has «extra»', () => {
        const verdicts = new Set(
            paintFindings(bar(false), bar(true), 2).map(
                (finding) => finding.verdict,
            ),
        );
        expect([...verdicts]).toEqual(['extra']);
    });

    it('finds nothing between two crops that paint alike', () => {
        expect(paintFindings(bar(true), bar(true), 2)).toEqual([]);
    });

    it('opens a run on an edge and on a light row, and one run for a flat colour', () => {
        const line: Rgb[] = [
            [30, 30, 30],
            [200, 190, 240],
            [240, 235, 250],
            [200, 190, 240],
            [200, 190, 240],
            [200, 190, 240],
        ];
        expect(
            colourRuns(line, 2).map((run) => [run.start, run.length]),
        ).toEqual([
            [0, 0.5],
            [0.5, 0.5],
            [1, 0.5],
            [1.5, 1.5],
        ]);
        expect(
            colourRuns(
                Array.from({ length: 8 }, () => [180, 164, 238] as Rgb),
                2,
            ),
        ).toHaveLength(1);
    });
});

// the two runs below open headless Chrome through agent-browser; a machine without it runs the reads above only
describe.skipIf(Bun.spawnSync(['which', 'agent-browser']).exitCode !== 0)(
    'the command, on a real page',
    () => {
        it('names a button radius a pixel apart and exits 1; equal pages exit 0', () => {
            const board = join(fixtures, 'board.html');
            const build = join(fixtures, 'build.html');
            const red = runScript('board-diff', [
                board,
                build,
                '--part',
                '[data-part=send]',
            ]);
            expect(red.status).toBe(1);
            expect(red.stdout).toContain('element border-top-left-radius');
            expect(red.stdout).toContain('board 6px → build 5px');
            expect(
                runScript('board-diff', [
                    board,
                    board,
                    '--part',
                    '[data-part=send]',
                ]).status,
            ).toBe(0);
        }, 60_000);

        it('reads a window shot: a flat bar misses its gradient, edges and top light; the board against its own render misses nothing', () => {
            const out = mkdtempSync(join(tmpdir(), 'board-diff-test-'));
            const flat = Uint8Array.from(
                { length: 400 * 200 * 4 },
                (_, index) => 255,
            );
            const flatShot = join(out, 'flat.png');
            writeFileSync(
                flatShot,
                encodePng({ data: flat, height: 200, width: 400 }),
            );
            const args = [
                '--viewport',
                '200x100',
                '--out',
                out,
                '--part',
                'span',
            ];
            const red = runScript('board-diff', [
                join(fixtures, 'bar.html'),
                flatShot,
                ...args,
            ]);
            expect(red.status).toBe(1);
            for (const layer of [
                'inner edge top missing',
                'top light missing',
                'gradient left→right missing',
            ])
                expect(red.stdout).toContain(layer);
            expect(readFileSync(join(out, 'board.png')).length).toBeGreaterThan(
                0,
            );
            expect(
                runScript('board-diff', [
                    join(fixtures, 'bar.html'),
                    join(out, 'board.png'),
                    ...args,
                ]).status,
            ).toBe(0);
        }, 90_000);
    },
);

const EDGE_INK = [27, 32, 36];
const FILTERS = [0, 1, 2, 3, 4];

// a png whose rows use filters none, sub, up, average and paeth, each over the same pixels the test expects back
function filteredPng(rows: number[][]): Uint8Array {
    const stride = rows[0]?.length ?? 0;
    const bytes: number[] = [];
    rows.forEach((row, y) => {
        const filter = FILTERS[y] ?? 0;
        bytes.push(filter);
        row.forEach((value, x) => {
            const left = row[x - 4] ?? 0;
            const up = rows[y - 1]?.[x] ?? 0;
            const upLeft = rows[y - 1]?.[x - 4] ?? 0;
            const guess =
                [0, left, up, (left + up) >> 1, paeth(left, up, upLeft)][
                    filter
                ] ?? 0;
            bytes.push((value - guess + 256) & 255);
        });
    });
    const header = Buffer.alloc(13);
    header.writeUInt32BE(stride / 4, 0);
    header.writeUInt32BE(rows.length, 4);
    header.set([8, 6, 0, 0, 0], 8);
    return Buffer.concat([
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
        chunk('IHDR', header),
        chunk('IDAT', deflateSync(Buffer.from(bytes))),
        chunk('IEND', Buffer.alloc(0)),
    ]);
}

function paeth(left: number, up: number, upLeft: number) {
    const estimate = left + up - upLeft;
    const [a, b, c] = [
        Math.abs(estimate - left),
        Math.abs(estimate - up),
        Math.abs(estimate - upLeft),
    ];
    if (a <= b && a <= c) return left;
    return b <= c ? up : upLeft;
}

function chunk(type: string, data: Buffer): Buffer {
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const checksum = Buffer.alloc(4);
    checksum.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, checksum]);
}
