import type { Raster } from './png.ts';

// declarations that restate another one, so a real difference would print twice: the box size (`width` and `height` compare it), the origins
// derived from it, and each logical property (`border-start-start-radius`) beside its physical twin (`border-top-left-radius`)
const IGNORED = new Set(['perspective-origin', 'transform-origin']);
const LOGICAL =
    /^(?:(?:border|margin|padding|inset|scroll-margin|scroll-padding)-(?:block|inline)(?:-|$)|border-(?:start|end)-(?:start|end)-radius$|(?:min-|max-)?(?:block|inline)-size$|overflow-(?:block|inline)$)/;
const NATIVE_PART =
    /^(.*)@(\d+(?:\.\d+)?),(\d+(?:\.\d+)?)(?:,(\d+(?:\.\d+)?),(\d+(?:\.\d+)?))?$/s;
// luminance steps (0–255): a measure differing by less reads as the same paint
const EDGE_STEP = 12;
const LIGHT_STEP = 6;
const DRIFT_STEP = 6;
const RUN_STEP = 24;

// a web part is `<board selector>` or `<board selector> -> <build selector>`; a native part is `<board selector>@x,y[,w,h]`:
// where the build draws it, in 1× px, its size the board part's unless given
export function parsePart(arg: string, isNative: boolean): Part {
    if (isNative) {
        const match = NATIVE_PART.exec(arg);
        if (!match) return { board: arg.trim(), build: arg.trim() };
        const [, board = '', x = '0', y = '0', width, height] = match;
        return {
            at: {
                height: height === undefined ? undefined : Number(height),
                width: width === undefined ? undefined : Number(width),
                x: Number(x),
                y: Number(y),
            },
            board: board.trim(),
            build: board.trim(),
        };
    }
    const [board = '', build] = arg.split(' -> ');
    return { board: board.trim(), build: (build ?? board).trim() };
}

export function normalizeValue(value: string): string {
    return value
        .replace(/-?\d+\.\d+/g, (number) =>
            String(Number(Number(number).toFixed(2))),
        )
        .replace(/\s+/g, ' ')
        .trim();
}

// every declaration of the element and of each pseudo-element, against the other side's, nothing hand-picked
export function styleDiff(board: StyleSet, build: StyleSet): StyleDelta[] {
    const deltas: StyleDelta[] = [];
    for (const scope of ['element', '::before', '::after'] as const) {
        const [on, off] = [board[scope], build[scope]];
        if (!on && !off) continue;
        if (!on || !off) {
            deltas.push({
                board: on ? `drawn: ${on.content ?? ''}` : 'none',
                build: off ? `drawn: ${off.content ?? ''}` : 'none',
                property: 'pseudo-element',
                scope,
            });
            continue;
        }
        for (const property of new Set([
            ...Object.keys(on),
            ...Object.keys(off),
        ])) {
            if (IGNORED.has(property) || LOGICAL.test(property)) continue;
            const [a, b] = [
                normalizeValue(on[property] ?? ''),
                normalizeValue(off[property] ?? ''),
            ];
            if (a !== b) deltas.push({ board: a, build: b, property, scope });
        }
    }
    return deltas;
}

export function formatStyleDiff(part: Part, deltas: StyleDelta[]): string {
    const head = `part ${part.board}${part.build === part.board ? '' : ` -> ${part.build}`}: ${
        deltas.length === 0
            ? 'every declaration equal'
            : `${deltas.length} differ`
    }`;
    const width = Math.max(
        0,
        ...deltas.map((delta) => `${delta.scope} ${delta.property}`.length),
    );
    return [
        head,
        ...deltas.map(
            (delta) =>
                `  ${`${delta.scope} ${delta.property}`.padEnd(width)}  board ${delta.board} → build ${delta.build}`,
        ),
    ].join('\n');
}

// the colour runs along a line of pixels, in 1× px from the line's start; a run opens when a pixel sits RUN_STEP off the colour the run began on,
// so a gradient shows as a drift of runs and a 1 px edge or a top light as a short one
export function colourRuns(line: Rgb[], scale: number): Run[] {
    const runs: Run[] = [];
    let begin = 0;
    for (let at = 1; at <= line.length; at++) {
        const first = line[begin];
        const here = line[at];
        if (first && (here === undefined || distance(first, here) > RUN_STEP)) {
            runs.push({
                colour: hex(first),
                length: (at - begin) / scale,
                start: begin / scale,
            });
            begin = at;
        }
    }
    return runs;
}

export function formatRuns(runs: Run[]): string {
    return runs
        .map(
            (run) =>
                `${run.start.toFixed(1)} +${run.length.toFixed(1)} ${run.colour}`,
        )
        .join(', ');
}

export function columnLine(
    raster: Raster,
    x: number,
    from: number,
    to: number,
): Rgb[] {
    return Array.from({ length: Math.max(0, to - from) }, (_, offset) =>
        pixelAt(raster, x, from + offset),
    );
}

export function rowLine(
    raster: Raster,
    y: number,
    from: number,
    to: number,
): Rgb[] {
    return Array.from({ length: Math.max(0, to - from) }, (_, offset) =>
        pixelAt(raster, from + offset, y),
    );
}

// the paint a crop shows, in luminance steps against its own body: a 1 px edge on each side, a light row under the top edge, and the drift
// from one end to the other; the same crop of the board and of the build, the build's measures read against the board's
export function paintFindings(
    board: Raster,
    build: Raster,
    scale: number,
): PaintFinding[] {
    const [on, off] = [measurePaint(board, scale), measurePaint(build, scale)];
    const checks: [PaintFinding['layer'], number][] = [
        ['inner edge top', EDGE_STEP],
        ['inner edge bottom', EDGE_STEP],
        ['inner edge left', EDGE_STEP],
        ['inner edge right', EDGE_STEP],
        ['top light', LIGHT_STEP],
        ['gradient left→right', DRIFT_STEP],
        ['gradient top→bottom', DRIFT_STEP],
    ];
    return checks.flatMap(([layer, step]) => {
        const [a, b] = [on[layer], off[layer]];
        if (Math.abs(a - b) < step) return [];
        return [
            {
                board: a,
                build: b,
                layer,
                verdict: Math.abs(b) < Math.abs(a) ? 'missing' : 'extra',
            },
        ];
    });
}

export function formatFindings(findings: PaintFinding[]): string {
    if (findings.length === 0)
        return '  paint: edges, top light and drift read the same';
    return findings
        .map(
            (finding) =>
                `  ${finding.layer} ${finding.verdict}: board ${Math.round(finding.board)}, build ${Math.round(finding.build)} luminance steps`,
        )
        .join('\n');
}

function measurePaint(
    raster: Raster,
    scale: number,
): Record<PaintFinding['layer'], number> {
    const { height, width } = raster;
    const marginX = Math.min(Math.ceil(3 * scale), Math.floor(width / 4));
    const marginY = Math.min(Math.ceil(3 * scale), Math.floor(height / 4));
    const rows = Array.from({ length: height }, (_, y) =>
        mean(lumaRange(raster, y, true, marginX, width - marginX)),
    );
    const columns = Array.from({ length: width }, (_, x) =>
        mean(lumaRange(raster, x, false, marginY, height - marginY)),
    );
    const edge = Math.max(1, Math.round(scale));
    const bodyRow = median(
        rows.slice(Math.floor(height * 0.4), Math.ceil(height * 0.7)),
    );
    const bodyColumn = median(
        columns.slice(Math.floor(width * 0.4), Math.ceil(width * 0.7)),
    );
    const lightRows = rows.slice(
        edge,
        Math.max(edge + 1, Math.ceil(3 * scale)),
    );
    const band = rows.slice(Math.ceil(3 * scale), height - edge);
    const half = Math.floor(band.length / 2);
    return {
        'gradient left→right':
            mean(columns.slice(Math.floor(width * 0.75))) -
            mean(columns.slice(0, Math.ceil(width * 0.25))),
        'gradient top→bottom':
            half < 1
                ? 0
                : mean(band.slice(band.length - half)) -
                  mean(band.slice(0, half)),
        'inner edge bottom': mean(rows.slice(height - edge)) - bodyRow,
        'inner edge left': mean(columns.slice(0, edge)) - bodyColumn,
        'inner edge right': mean(columns.slice(width - edge)) - bodyColumn,
        'inner edge top': mean(rows.slice(0, edge)) - bodyRow,
        'top light': Math.max(...lightRows) - bodyRow,
    };
}

// the luminance of one row (or column) of the crop, between from and to along it
function lumaRange(
    raster: Raster,
    index: number,
    isRow: boolean,
    from: number,
    to: number,
): number[] {
    return Array.from({ length: Math.max(0, to - from) }, (_, offset) => {
        const [r, g, b] = isRow
            ? pixelAt(raster, from + offset, index)
            : pixelAt(raster, index, from + offset);
        return (r + g + b) / 3;
    });
}

function pixelAt(raster: Raster, x: number, y: number): Rgb {
    const at = (y * raster.width + x) * 4;
    return [
        raster.data[at] ?? 0,
        raster.data[at + 1] ?? 0,
        raster.data[at + 2] ?? 0,
    ];
}

const distance = (a: Rgb, b: Rgb) =>
    Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
const hex = (colour: Rgb) =>
    `#${colour.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
const mean = (values: number[]) =>
    values.length === 0
        ? 0
        : values.reduce((sum, value) => sum + value, 0) / values.length;
const median = (values: number[]) =>
    [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

/* Types */

export interface Part {
    at?: { height?: number; width?: number; x: number; y: number };
    board: string;
    build: string;
}
export type Styles = Record<string, string>;
export interface StyleSet {
    '::after'?: Styles;
    '::before'?: Styles;
    element?: Styles;
}
export interface StyleDelta {
    board: string;
    build: string;
    property: string;
    scope: 'element' | '::before' | '::after';
}
export interface Run {
    colour: string;
    length: number;
    start: number;
}
export interface PaintFinding {
    board: number;
    build: number;
    layer:
        | 'gradient left→right'
        | 'gradient top→bottom'
        | 'inner edge bottom'
        | 'inner edge left'
        | 'inner edge right'
        | 'inner edge top'
        | 'top light';
    verdict: 'extra' | 'missing';
}
export type Rgb = [number, number, number];
