// the sheet holds every name herdr offers and a shot of every part; a machine with no herdr reads the saved names
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import saved from './herdr-names.json' with { type: 'json' };

const TYPES = join(homedir(), '.config/herdr-app/gpui-kit.d.ts');
const NAMES_HEADING = "## every name in herdr's files";

const sheet = readFileSync(
    join(import.meta.dirname, 'capabilities.md'),
    'utf8',
);
const [page = '', nameList = ''] = sheet.split(NAMES_HEADING);
const [partList = '', cannotList = ''] = page.split('## cannot');

const linesOf = (text: string) =>
    text.split('\n').filter((line) => line.startsWith('- '));

const parts = linesOf(partList).map((line) => {
    const found = line.match(
        /^- \*\*(?<name>[^*]+)\*\* \(\[shot\]\(parts\/(?<shot>[\w-]+\.png)\)\) — .+ limit: .+ \((?<version>[\d.]+)\)$/,
    )?.groups;
    return {
        line,
        name: found?.name,
        shot: found?.shot,
        version: found?.version,
    };
});

const answers = new Map(
    linesOf(nameList).map((line) => {
        const found = line.match(
            /^- `(?<name>[^`]+)` — (?<verdict>drawn|not drawable|not a part): (?<why>.+)$/,
        )?.groups;
        return [found?.name ?? line, found] as const;
    }),
);

/** what a module of herdr's type file gives a mod at run time, types left out */
const offeredBy = (types: string, module: string) => {
    const body = types.split(`declare module "${module}" {`)[1] ?? '';
    const found = (body.split('\n}\n')[0] ?? '').matchAll(
        /^ {2}export (?:abstract )?(?:function|const|class) (\w+)/gm,
    );
    return [...new Set([...found].map((m) => m[1] ?? ''))].sort();
};

const names = (module: 'gpui-base' | 'gpui-kit') =>
    existsSync(TYPES)
        ? offeredBy(readFileSync(TYPES, 'utf8'), module)
        : saved[module];

describe('the sheet of what herdr can draw', () => {
    it('answers for every name herdr offers and every one kept by hand', () => {
        const all = [
            ...names('gpui-kit'),
            ...names('gpui-base'),
            ...saved.byHand,
        ];
        expect(all.length).toBeGreaterThan(saved.byHand.length);
        expect(all.filter((name) => !answers.get(name))).toEqual([]);
        expect([...answers.keys()].filter((n) => !all.includes(n))).toEqual([]);
    });

    it('sends a drawn name to parts that stand on the page, and no part is left without one', () => {
        const drawn = [...answers.values()]
            .filter((answer) => answer?.verdict === 'drawn')
            .flatMap((answer) => answer?.why?.split(', ') ?? []);
        expect(new Set(drawn)).toEqual(new Set(parts.map((p) => p.name)));
    });

    it('gives every part its shot, its limit and the version', () => {
        expect(parts.filter((p) => !p.name).map((p) => p.line)).toEqual([]);
        expect(readdirSync(join(import.meta.dirname, 'parts')).sort()).toEqual(
            parts.map((p) => p.shot).sort(),
        );
        expect(new Set(parts.map((p) => p.version))).toEqual(
            new Set([saved.version]),
        );
    });

    it('gives every «cannot» its source and the version', () => {
        const lines = linesOf(cannotList);
        expect(lines.length).toBeGreaterThan(0);
        expect(
            lines.filter(
                (line) =>
                    !/\((guide|types|seen), [\d.]+\)$/.test(line) ||
                    !line.endsWith(`${saved.version})`),
            ),
        ).toEqual([]);
    });
});
