import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// the module map (FRM-703 H12): x-mod-stash/AGENTS.md names each hooks file's one concern on one line, so a newcomer
// finds a feature's file from the map alone, and a file that grows a second concern has no line to hide it in
const STASH = join(import.meta.dirname, 'x-mod-stash');
const HEADING = "## each file's one concern";

function mapLines(agents: string) {
    const start = agents.indexOf(HEADING);
    if (start < 0) return [];
    const section = agents.slice(start + HEADING.length).split(/^## /m)[0];
    let layer = -1;
    return (section ?? '').split('\n').flatMap((line) => {
        if (line.startsWith('### ')) layer++;
        const [, file, concern] = line.match(/^- `([^`]+)` — (.+)$/) ?? [];
        return file ? [{ concern: concern ?? '', file, layer }] : [];
    });
}
// the files a hooks file imports to run: a type-only import loads nothing
const importsOf = (file: string) =>
    [
        ...readFileSync(join(STASH, 'hooks', file), 'utf8').matchAll(
            /^import (?!type )[^;]*?from '\.\/([^']+)';/gms,
        ),
    ].map((m) => m[1] ?? '');

const lines = mapLines(readFileSync(join(STASH, 'AGENTS.md'), 'utf8'));
const files = readdirSync(join(STASH, 'hooks')).filter((f) =>
    /\.tsx?$/.test(f),
);

describe('x-mod-stash: the module map names each hooks file once', () => {
    it('reads a map line, its file and its concern', () => {
        expect(
            mapLines(
                `${HEADING}\n\n### a layer\n- \`a.ts\` — one thing\n\n## next\n- \`b.ts\` — out`,
            ),
        ).toEqual([{ concern: 'one thing', file: 'a.ts', layer: 0 }]);
    });

    it('every hooks file has its one line', () => {
        const named = lines.map((l) => l.file);
        expect(files.filter((f) => !named.includes(f))).toEqual([]);
        expect(named.filter((f, i) => named.indexOf(f) !== i)).toEqual([]);
    });

    // the hunt's A1-12 and A2-12: an upward import passed while only a cycle read red
    it('no file imports a file of a layer above it', () => {
        const layerOf = new Map(lines.map((l) => [l.file, l.layer]));
        expect(
            lines.flatMap((l) =>
                importsOf(l.file)
                    .filter((i) => (layerOf.get(i) ?? l.layer) < l.layer)
                    .map((i) => `${l.file} → ${i}`),
            ),
        ).toEqual([]);
    });

    it('every line names a file that exists', () => {
        expect(
            lines.map((l) => l.file).filter((f) => !files.includes(f)),
        ).toEqual([]);
    });
});
