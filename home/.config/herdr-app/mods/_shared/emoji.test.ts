import {
    mkdirSync,
    mkdtempSync,
    readFileSync,
    readdirSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, test, vi } from 'vitest';

const at = vi.hoisted(() => ({ home: '/nowhere' }));
vi.mock('herdr', () => ({ home: () => at.home }));

const { loadEmoji } = await import('./emoji.js');
const { emoji } = await import('./emoji-names.js');

const { BADGED } = await import(
    '../../../../.claude/plugin-x/mods/x-mod-stash/hooks/parse.ts'
);

const STORE = join(
    import.meta.dirname,
    '../../../../.claude/plugin-x/mods/emoji.json',
);

// FRM-753:W17, W18: one store both mod families read
describe("the herdr mods' emoji reader", () => {
    test('a fixture store is what draws, and the live store stays as it was', async () => {
        const live = readFileSync(STORE, 'utf8');
        const dir = process.env.TMPDIR ?? '/tmp';
        const fixture = join(dir, `emoji-${process.pid}.json`);
        writeFileSync(fixture, JSON.stringify({ 'keep-hot': '🌶️' }));
        await loadEmoji(fixture);
        rmSync(fixture);
        expect([emoji('keep-hot'), readFileSync(STORE, 'utf8')]).toEqual([
            '🌶️',
            live,
        ]);
    });

    test('a name the store lacks draws «?» and logs once', async () => {
        const log = vi.spyOn(console, 'log').mockImplementation(() => {});
        await loadEmoji(STORE);
        expect([emoji('no-such'), emoji('no-such')]).toEqual(['?', '?']);
        expect(log).toHaveBeenCalledTimes(1);
    });

    test('every name both mod families ask for is in the store', () => {
        const names = Object.keys(JSON.parse(readFileSync(STORE, 'utf8')));
        const askedIn = (dir: string, ends: RegExp) =>
            readdirSync(dir, { recursive: true })
                .map(String)
                .filter((f) => ends.test(f) && !f.includes('.test.'))
                .flatMap((f) => {
                    const text = readFileSync(join(dir, f), 'utf8');
                    return [
                        ...[
                            ...text.matchAll(
                                /(?:\be|\bstoreE)moji\('([^']+)'\)/g,
                            ),
                        ].map(([, name]) => name),
                        ...[...text.matchAll(/\bbadge\('([^']+)'\)/g)].map(
                            ([, name]) => `badge-${name}`,
                        ),
                    ];
                });
        const mods = join(import.meta.dirname, '..');
        const stats = JSON.parse(
            readFileSync(join(mods, 'x-herdr-fleet-stats/stats.json'), 'utf8'),
        ) as { rows: { emoji?: string }[] };
        const asked = [
            ...askedIn(mods, /\.js$/),
            ...askedIn(join(STORE, '../x-mod-stash/hooks'), /\.tsx?$/),
            ...askedIn(join(STORE, '..'), /^set\.ts$/),
            ...BADGED.map((name) => `badge-${name}`),
            ...stats.rows.flatMap((r) => r.emoji ?? []),
        ];
        expect(asked).toEqual(
            expect.arrayContaining([
                'pitcher-pitch',
                'grade-hot',
                'wind-by-mod',
            ]),
        );
        expect(asked.filter((n) => !names.includes(n))).toEqual([]);
    });

    test('a store that never reads draws «?», never a blank', async () => {
        vi.resetModules();
        const fresh = await import('./emoji.js');
        const names = await import('./emoji-names.js');
        vi.spyOn(console, 'log').mockImplementation(() => {});
        await fresh.loadEmoji('/nowhere/emoji.json');
        expect(names.emoji('keep-hot')).toBe('?');
        // repaired since: a line about to be sent reads it again
        at.home = mkdtempSync(join(tmpdir(), 'emoji-home-'));
        mkdirSync(dirname(fresh.emojiStore()), { recursive: true });
        writeFileSync(fresh.emojiStore(), '{ "keep-hot": "🍇" }');
        await fresh.needEmoji();
        rmSync(at.home, { force: true, recursive: true });
        expect(names.emoji('keep-hot')).toBe('🍇');
    });
});
