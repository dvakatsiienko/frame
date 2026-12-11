import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { compare } from 'odiff-bin';

import type { Part, Run, StyleSet } from './lib/board-diff.ts';
import {
    colourRuns,
    columnLine,
    formatFindings,
    formatRuns,
    formatStyleDiff,
    paintFindings,
    parsePart,
    rowLine,
    styleDiff,
} from './lib/board-diff.ts';
import type { PixelBox, Raster } from './lib/png.ts';
import {
    cropRaster,
    decodePng,
    encodePng,
    sideBySide,
    zoomRaster,
} from './lib/png.ts';

const usage = `design:board-diff <board.html> <build> --part <selector>… — every difference between a design board's part and its build

  <board.html>  a studio board (jobs/<app>/takes/project/*.dc.html), opened headless with agent-browser
  <build>       a web build (an http(s) or file url, or an .html path), or a png of a native window (herdr)

  --part <p>    a part; repeat for each. web build: '<board selector>' or '<board selector> -> <build selector>'.
                native build: '<board selector>@x,y' (or @x,y,w,h), where the build draws it, in 1× px
  --viewport    the board's size, default 1920x1050
  --scale       the build png's device scale, default 2 (the board is shot at the same scale)
  --out <dir>   where the 8× sheets go (native build), default a temp dir
  --max-diff    native build: the largest differing share of a part's pixels, in percent, default 0

  web build: every declaration of the part's computed style, ::before and ::after included, board against build; a table of the ones that differ.
  native build: each part cropped from the board and the build, a sheet of board | build | painted diff at 8×, the paint read off both
  (inner edges, top light, gradient), and a column and a row of colour runs through the part's middle.
  exits 0 when nothing differs, 1 when something does, 2 on an error.`;

const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
        help: { short: 'h', type: 'boolean' },
        'max-diff': { default: '0', type: 'string' },
        out: { type: 'string' },
        part: { multiple: true, type: 'string' },
        scale: { default: '2', type: 'string' },
        viewport: { default: '1920x1050', type: 'string' },
    },
});
const [boardArg, buildArg] = positionals;
const partArgs = values.part ?? [];
if (values.help || !boardArg || !buildArg || partArgs.length === 0) {
    console.log(usage);
    process.exit(values.help ? 0 : 2);
}
const isNative = buildArg.endsWith('.png');
if (!isNative && !/^(?:https?:|file:)|\.html?$/.test(buildArg))
    fail(`the build is a url, an .html path or a .png, not ${buildArg}`);
const viewport = /^(\d+)x(\d+)$/.exec(values.viewport);
if (!viewport) fail(`--viewport is WIDTHxHEIGHT, not ${values.viewport}`);
const scale = Number(values.scale);
if (!(scale >= 1)) fail(`--scale is a number from 1, not ${values.scale}`);
const parts = partArgs.map((arg) => parsePart(arg, isNative));
const session = `board-diff-${process.pid}`;
const toUrl = (arg: string) =>
    /^(?:https?|file):/.test(arg) ? arg : `file://${resolve(arg)}`;

let differs = 0;
try {
    if (isNative) differs = await nativeBuild();
    else differs = webBuild();
} finally {
    for (const side of ['board', 'build'])
        Bun.spawnSync([
            'agent-browser',
            '--session',
            `${session}-${side}`,
            'close',
        ]);
}
console.log(
    `board-diff: ${parts.length} part${parts.length === 1 ? '' : 's'}, ${differs} with differences`,
);
process.exit(differs > 0 ? 1 : 0);

function fail(message: string): never {
    console.error(`design:board-diff: ${message}`);
    process.exit(2);
}

function browser(side: string, args: string[], input?: string): string {
    const result = Bun.spawnSync(
        ['agent-browser', '--session', `${session}-${side}`, ...args],
        {
            stdin: input === undefined ? undefined : Buffer.from(input),
        },
    );
    const said =
        `${result.stdout.toString()}${result.stderr.toString()}`.trim();
    if (result.exitCode !== 0)
        fail(
            `agent-browser ${args.join(' ').slice(0, 40)} failed: ${said.slice(0, 300)}`,
        );
    return result.stdout.toString();
}

function evaluate<T>(side: string, js: string): T {
    const envelope = JSON.parse(
        browser(side, ['--json', 'eval', '--stdin'], js),
    );
    if (!envelope.success)
        fail(`eval failed: ${JSON.stringify(envelope.error)}`);
    return JSON.parse(envelope.data.result);
}

function open(side: string, url: string, deviceScale: number) {
    browser(side, [
        'set',
        'viewport',
        viewport?.[1] ?? '',
        viewport?.[2] ?? '',
        String(deviceScale),
    ]);
    browser(side, ['open', url]);
    evaluate(
        side,
        '(async () => { await document.fonts.ready; return JSON.stringify(1); })()',
    );
}

function webBuild(): number {
    open('board', toUrl(boardArg ?? ''), 1);
    open('build', toUrl(buildArg ?? ''), 1);
    let count = 0;
    for (const part of parts) {
        const [board, build] = [
            styleOf('board', part.board),
            styleOf('build', part.build),
        ];
        const deltas = styleDiff(board, build);
        console.log(formatStyleDiff(part, deltas));
        if (deltas.length > 0) count++;
    }
    return count;
}

function styleOf(side: string, selector: string): StyleSet {
    const set = evaluate<StyleSet & { missing?: string }>(
        side,
        `((selector) => {
            const el = document.querySelector(selector);
            if (!el) return JSON.stringify({ missing: selector });
            const dump = (pseudo) => {
                const style = getComputedStyle(el, pseudo);
                return Object.fromEntries([...style].map((name) => [name, style.getPropertyValue(name)]));
            };
            const set = { element: dump(null) };
            for (const pseudo of ['::before', '::after']) {
                const style = dump(pseudo);
                if (style.content && style.content !== 'none' && style.content !== 'normal') set[pseudo] = style;
            }
            return JSON.stringify(set);
        })(${JSON.stringify(selector)})`,
    );
    if (set.missing) fail(`no element matches «${set.missing}» on the ${side}`);
    return set;
}

async function nativeBuild(): Promise<number> {
    const out = values.out
        ? resolve(values.out)
        : mkdtempSync(join(tmpdir(), 'board-diff-'));
    mkdirSync(out, { recursive: true });
    open('board', toUrl(boardArg ?? ''), scale);
    const boards = parts.map((part) => boxOf(part.board));
    const boardPng = join(out, 'board.png');
    browser('board', ['screenshot', boardPng]);
    const boardShot = decodePng(readFileSync(boardPng));
    const buildShot = decodePng(readFileSync(buildArg ?? ''));
    const maxDiff = Number(values['max-diff']);
    let count = 0;
    for (const [index, part] of parts.entries()) {
        const box = boards[index];
        if (!box) continue;
        const size = {
            height: part.at?.height ?? box.height,
            width: part.at?.width ?? box.width,
        };
        const at = part.at ?? { x: box.x, y: box.y };
        const onBoard = { ...size, x: box.x, y: box.y };
        const onBuild = { ...size, x: at.x, y: at.y };
        const crops = [
            crop(boardShot, onBoard),
            crop(buildShot, onBuild),
        ] as const;
        const stem = join(
            out,
            `${index + 1}-${part.board
                .replace(/[^a-z0-9]+/gi, '-')
                .replace(/^-|-$/g, '')
                .slice(0, 40)}`,
        );
        writeFileSync(`${stem}-board.png`, encodePng(crops[0]));
        writeFileSync(`${stem}-build.png`, encodePng(crops[1]));
        const result = await compare(
            `${stem}-board.png`,
            `${stem}-build.png`,
            `${stem}-diff.png`,
            {
                diffOverlay: true,
                noFailOnFsErrors: true,
            },
        );
        const share = result.match
            ? 0
            : result.reason === 'pixel-diff'
              ? result.diffPercentage
              : 100;
        const panels = [crops[0], crops[1]];
        if (!result.match && result.reason === 'pixel-diff')
            panels.push(decodePng(readFileSync(`${stem}-diff.png`)));
        const zoom = Math.max(
            1,
            Math.min(
                Math.round(8 / scale),
                Math.floor(4800 / (3 * crops[0].width + 32)),
            ),
        );
        writeFileSync(
            `${stem}.png`,
            encodePng(
                sideBySide(
                    panels.map((panel) => zoomRaster(panel, zoom)),
                    16,
                ),
            ),
        );
        const findings = paintFindings(crops[0], crops[1], scale);
        console.log(
            [
                `part ${part.board}: board ${size.width}×${size.height} at ${box.x},${box.y}, build at ${at.x},${at.y}`,
                `  diff ${share.toFixed(2)}% → ${stem}.png (board | build | painted diff, ${zoom * scale}×)`,
                formatFindings(findings),
                ...runLines(boardShot, buildShot, onBoard, onBuild),
            ].join('\n'),
        );
        if (findings.length > 0 || share > maxDiff) count++;
    }
    return count;
}

// the board part's box in 1× px
function boxOf(selector: string): PixelBox {
    const box = evaluate<PixelBox | null>(
        'board',
        `((selector) => {
            const el = document.querySelector(selector);
            if (!el) return JSON.stringify(null);
            const { x, y, width, height } = el.getBoundingClientRect();
            return JSON.stringify({ x, y, width, height });
        })(${JSON.stringify(selector)})`,
    );
    if (!box) fail(`no element matches «${selector}» on the board`);
    return box as PixelBox;
}

function crop(shot: Raster, box: PixelBox): Raster {
    try {
        return cropRaster(shot, {
            height: Math.round(box.height * scale),
            width: Math.round(box.width * scale),
            x: Math.round(box.x * scale),
            y: Math.round(box.y * scale),
        });
    } catch (error) {
        return fail(error instanceof Error ? error.message : String(error));
    }
}

// a column and a row through the part's middle, 2 px beyond each end, in 1× px from the part's top and left
function runLines(
    boardShot: Raster,
    buildShot: Raster,
    onBoard: PixelBox,
    onBuild: PixelBox,
): string[] {
    const along = (shot: Raster, box: PixelBox, isColumn: boolean): string => {
        const span = isColumn ? box.height : box.width;
        const from = Math.max(
            0,
            Math.round(((isColumn ? box.y : box.x) - 2) * scale),
        );
        const to = Math.min(
            isColumn ? shot.height : shot.width,
            Math.round(((isColumn ? box.y : box.x) + span + 2) * scale),
        );
        const middle = Math.round(
            (isColumn ? box.x + box.width / 2 : box.y + box.height / 2) * scale,
        );
        const line = isColumn
            ? columnLine(shot, middle, from, to)
            : rowLine(shot, middle, from, to);
        const origin = from / scale - (isColumn ? box.y : box.x);
        return formatRuns(
            colourRuns(line, scale).map(
                (run): Run => ({ ...run, start: run.start + origin }),
            ),
        );
    };
    return [
        `  column through the middle (1× px from the top): board ${along(boardShot, onBoard, true)}`,
        `                                                  build ${along(buildShot, onBuild, true)}`,
        `  row through the middle (1× px from the left):   board ${along(boardShot, onBoard, false)}`,
        `                                                  build ${along(buildShot, onBuild, false)}`,
    ];
}

export type { Part };
