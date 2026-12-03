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
    return [...(section ?? '').matchAll(/^- `([^`]+)` — (.+)$/gm)].map(
        ([, file, concern]) => ({ concern: concern ?? '', file: file ?? '' }),
    );
}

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
        ).toEqual([{ concern: 'one thing', file: 'a.ts' }]);
    });

    it('every hooks file has its one line', () => {
        const named = lines.map((l) => l.file);
        expect(files.filter((f) => !named.includes(f))).toEqual([]);
        expect(named.filter((f, i) => named.indexOf(f) !== i)).toEqual([]);
    });

    it('every line names a file that exists', () => {
        expect(
            lines.map((l) => l.file).filter((f) => !files.includes(f)),
        ).toEqual([]);
    });
});
