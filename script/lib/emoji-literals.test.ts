import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseSync } from 'vite';
import { describe, expect, it } from 'vitest';

import { EMOJI_STORE } from '../../home/.claude/plugin-x/mods/x-mod-stash/tests/emoji-store.ts';

// one place to change an emoji (FRM-759): both mod trees ask the store by name, so a store emoji typed by hand is red here
const ROOT = join(import.meta.dirname, '../..');
const CC = 'home/.claude/plugin-x/mods';
const HERDR = 'home/.config/herdr-app/mods';
const STORE: Store = JSON.parse(
    readFileSync(join(ROOT, CC, 'emoji.json'), 'utf8'),
);

// the store as the tests hold it, frozen: a swap in the live one must not red the lines that draw the new glyph for
// something else, nor the rows below. a name that joins the store joins it there, in the same commit
const HELD: Store = JSON.parse(EMOJI_STORE);
const GUARDED = Object.values(HELD);

const NAME = 'a thread’s registry name, an address minted outside the mods';
const PING = 'his handpicked keep-hot reply set';
// a glyph typed on purpose: its file, how many times, why
const ALLOWED: Allowed[] = [
    [`${CC}/quiet-delivery-test.ts`, '🦉', 1, NAME],
    [`${CC}/set.ts`, '🦉', 1, NAME],
    [`${CC}/x-mod-guard/hooks/register.ts`, '🔧', 1, NAME],
    [`${CC}/x-mod-guard/hooks/register.ts`, '🔎', 1, NAME],
    [`${CC}/x-mod-guard/hooks/register.ts`, '⭐', 1, NAME],
    [`${CC}/x-mod-stash/hooks/lanes-rules.ts`, '🦉', 1, NAME],
    [`${CC}/x-mod-stash/hooks/quiet.ts`, '🦉', 2, NAME],
    [`${CC}/x-mod-stash/hooks/quiet.ts`, '🔧', 2, NAME],
    [`${CC}/x-mod-stash/hooks/quiet.ts`, '🐦‍⬛', 2, NAME],
    [`${CC}/x-mod-stash/hooks/roster.ts`, '🐦‍⬛', 1, NAME],
    [`${HERDR}/_shared/joined.js`, '🐦‍⬛', 1, NAME],
    [`${HERDR}/_shared/joined.js`, '🐦‍🔥', 1, NAME],
    [`${HERDR}/_shared/joined.js`, '🙋‍♂️', 1, NAME],
    [`${HERDR}/x-herdr-chat/message-list-world.ts`, '🦉', 1, NAME],
    [`${HERDR}/x-herdr-chat/opening-view.js`, '🦉', 1, NAME],
    [`${CC}/x-mod-stash/hooks/keep-warm.ts`, '🐬', 1, PING],
    [`${CC}/x-mod-stash/hooks/keep-warm.ts`, '🐆', 1, PING],
    [`${CC}/x-mod-stash/hooks/keep-warm.ts`, '🪶', 1, PING],
    [`${CC}/x-mod-stash/hooks/keep-warm.ts`, '🐦‍🔥', 1, PING],
    [`${CC}/x-mod-stash/hooks/keep-warm.ts`, '💨', 1, PING],
    [`${CC}/x-mod-stash/hooks/keep-warm.ts`, '🦅', 1, PING],
    [
        `${HERDR}/x-herdr-playground/group-pictures.js`,
        '🛎️',
        1,
        'a sample row of emoji, for looks',
    ],
];

// a regex keeps its escapes in its source, where a string's are already read
const unescaped = (pattern: string) =>
    pattern.replace(/\\u\{([\da-f]+)\}|\\u([\da-f]{4})/gi, (_, long, short) =>
        String.fromCodePoint(Number.parseInt(long ?? short, 16)),
    );
const graphemes = new Intl.Segmenter('en', { granularity: 'grapheme' });
const bare = (glyph: string) => glyph.replaceAll('\uFE0F', '');
const guarded = new Map(GUARDED.map((g) => [bare(g), g]));

// every string, template, regex and JSX text of a file as `[words, its place]`; a json file reads as the js it is
function wordsOf(file: string, source: string): [string, number][] {
    const isJson = file.endsWith('.json');
    const lang = file.endsWith('.tsx')
        ? 'tsx'
        : file.endsWith('.ts')
          ? 'ts'
          : 'jsx';
    const { errors, program } = parseSync(
        isJson ? `${file}.js` : file,
        isJson ? `(${source})` : source,
        { lang },
    );
    if (errors.length) throw new Error(`${file}: ${errors[0]?.message}`);
    const found: [string, number][] = [];
    const walk = (n: unknown): void => {
        if (Array.isArray(n)) {
            for (const x of n) walk(x);
            return;
        }
        if (!n || typeof n !== 'object') return;
        const node = n as Node;
        if (node.type === 'Literal')
            found.push([
                node.regex ? unescaped(node.regex.pattern) : String(node.value),
                node.start,
            ]);
        else if (node.type === 'TemplateElement')
            found.push([
                (node.value as { cooked?: string }).cooked ?? '',
                node.start,
            ]);
        else if (node.type === 'JSXText')
            found.push([String(node.value), node.start]);
        for (const v of Object.values(node)) walk(v);
    };
    walk(program);
    return found;
}

// each guarded glyph typed in a file, whole graphemes compared, so 🐦‍🔥 is never read as 🔥
const typedIn = (file: string, source: string): Typed[] =>
    wordsOf(file, source).flatMap(([words, at]) =>
        [...graphemes.segment(words)].flatMap(({ index, segment }) => {
            const glyph = guarded.get(bare(segment));
            const before = source.slice(0, at) + words.slice(0, index);
            return glyph
                ? [{ file, glyph, line: before.split('\n').length }]
                : [];
        }),
    );

// what the check says: a typed glyph no row allows with its store names, a row that allows more than is there
function verdict(typed: Typed[], allowed: Allowed[], store: Store) {
    const rowOf = (t: Typed) =>
        allowed.find(([file, glyph]) => file === t.file && glyph === t.glyph);
    const countOf = (file: string, glyph: string) =>
        typed.filter((t) => t.file === file && t.glyph === glyph).length;
    const namesOf = (glyph: string) =>
        Object.keys(store).filter((n) => bare(store[n] ?? '') === bare(glyph));
    return [
        ...typed
            .filter((t) => countOf(t.file, t.glyph) > (rowOf(t)?.[2] ?? 0))
            .map(
                (t) =>
                    `${t.file}:${t.line} types ${t.glyph}: ask the store, emoji('<name>'): ${namesOf(t.glyph).join(', ') || 'no name draws it now'}`,
            ),
        ...allowed
            .filter(([file, glyph, count]) => countOf(file, glyph) < count)
            .map(
                ([file, glyph]) =>
                    `the allow-list's ${glyph} of ${file} is there no more: drop its row`,
            ),
    ];
}

const isTest = (file: string) =>
    /\.test\.|\/(?:tests|fixtures|node_modules|__snapshots__)\//.test(file);
const treeFiles = [CC, HERDR].flatMap((tree) =>
    readdirSync(join(ROOT, tree), { recursive: true, withFileTypes: true })
        .filter((d) => d.isFile() && /\.(?:tsx?|jsx?|json)$/.test(d.name))
        .map((d) => join(d.parentPath, d.name).slice(ROOT.length + 1))
        .filter((f) => !isTest(f) && f !== `${CC}/emoji.json`),
);
const typed = treeFiles.flatMap((f) =>
    typedIn(f, readFileSync(join(ROOT, f), 'utf8')),
);

describe('no store emoji is typed by hand in either mod tree', () => {
    it('both trees ask the store by name', () => {
        expect(treeFiles.length).toBeGreaterThan(300);
        expect(verdict(typed, ALLOWED, STORE)).toEqual([]);
    });

    it('every name of the store is guarded', () => {
        expect(Object.keys(HELD).sort()).toEqual(Object.keys(STORE).sort());
    });

    it('a swap in the store alone reds nothing', () => {
        const swaps: Store[] = [{ 'badge-clio': '🍇' }, { 'keep-hot': '🔋' }];
        for (const swap of swaps)
            expect(verdict(typed, ALLOWED, { ...STORE, ...swap })).toEqual([]);
    });

    const said = (file: string, source: string) =>
        verdict(typedIn(file, source), [], HELD);

    it.each([
        ['a string', 'a.ts', "const a = 1;\nconst b = 'x 🔥';", 2],
        ['an escaped string', 'a.js', String.raw`f('\u{1F525}')`, 1],
        ['a template', 'a.ts', 'f(`${a}\n🔥 ${b}`)', 2],
        ['a regex', 'a.js', 'const r = /^🔥/u;', 1],
        ['an escaped regex', 'a.js', String.raw`f(/\u{1F525}/u)`, 1],
        ['a regex of two halves', 'a.js', String.raw`f(/\uD83D\uDD25/)`, 1],
        ['JSX text', 'a.tsx', 'const a = (\n<Text>🔥 bars</Text>\n);', 2],
        ['a json value', 'a.json', '{\n"a": ["🔥"]\n}', 2],
    ])(
        '%s holding one names its file, line and every store name',
        (_, file, source, line) => {
            expect(said(file, source)).toEqual([
                `${file}:${line} types 🔥: ask the store, emoji('<name>'): grade-hot, keep-hot, usage-5h`,
            ]);
        },
    );

    it('a comment, or a name asked, is no typed emoji', () => {
        expect(
            said('a.ts', "// 🔥 here\n/* 🦉 */\nconst a = emoji('keep-hot');"),
        ).toEqual([]);
    });

    it('a typed 🐦‍🔥 is second wind alone, and 🛎 counts without its selector', () => {
        expect(said('a.ts', "f('🐦‍🔥')")).toEqual([
            "a.ts:1 types 🐦‍🔥: ask the store, emoji('<name>'): second-wind",
        ]);
        expect(said('a.ts', "f('🛎')")).toHaveLength(1);
    });

    it('a second use past an allowed one is red, and so is a row that matches nothing', () => {
        const rows: Allowed[] = [['a.ts', '🦉', 1, 'a name']];
        expect([
            verdict(typedIn('a.ts', "f('🦉')"), rows, HELD),
            verdict(typedIn('a.ts', "f('🦉', '🦉')"), rows, HELD).length,
            verdict([], rows, HELD),
        ]).toEqual([
            [],
            2,
            ["the allow-list's 🦉 of a.ts is there no more: drop its row"],
        ]);
    });
});

/* Types */
type Store = Record<string, string>;
type Allowed = [file: string, glyph: string, count: number, why: string];
type Typed = { file: string; glyph: string; line: number };
type Node = {
    type: string;
    start: number;
    value?: unknown;
    regex?: { pattern: string };
};
