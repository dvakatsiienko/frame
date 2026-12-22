import { expect, test, vi } from 'vitest';

const at = vi.hoisted(() => ({ polygons: [] as [number, number][][] }));
vi.mock('gpui-base', async () => {
    const { element } = await import('./element-recorder.ts');
    return { h_flex: element, v_flex: element };
});
vi.mock('gpui-kit', async () => {
    const { element } = await import('./element-recorder.ts');
    return {
        PathBuilder: {
            fill: () => ({
                add_polygon: (points: [number, number][]) => {
                    at.polygons.push(points);
                    return { build: () => points };
                },
            }),
        },
        div: element,
        svg: element,
    };
});
vi.mock('herdr', () => ({ settings: () => ({}), theme: () => ({}) }));
const { element } = await import('./element-recorder.ts');
vi.stubGlobal('window', { paint_path: element });
const { stretchedCornerStrip } = await import('./parts.js');

// his 22 Dec shot: the strip of a waiting glide card stood out past the card's round corners
test('a strip as tall as its words need never leaves its card at a corner', () => {
    const radius = 9;
    stretchedCornerStrip({ done: '#0a0' }, 'waiting', radius);
    const [top, bottom] = at.polygons;
    const isInside = (x: number, fromEnd: number) =>
        fromEnd >= radius ||
        (radius - x) ** 2 + (radius - fromEnd) ** 2 <= radius ** 2 + 1e-6;
    expect([
        top?.every(([x, y]) => isInside(x, y)),
        bottom?.every(([x, y]) => isInside(x, radius - y)),
    ]).toEqual([true, true]);
    // it still reaches its straight part at both ends, so the bar between joins with no gap
    expect([
        Math.max(...(top ?? []).map(([, y]) => y)),
        Math.min(...(bottom ?? []).map(([, y]) => y)),
    ]).toEqual([radius, 0]);
});
