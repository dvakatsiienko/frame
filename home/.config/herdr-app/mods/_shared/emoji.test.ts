import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test, vi } from 'vitest';

vi.mock('herdr', () => ({ home: () => '/nowhere' }));

const { emoji, loadEmoji } = await import('./emoji.js');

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

    test('every name the herdr mods ask for is in the store', () => {
        const names = Object.keys(JSON.parse(readFileSync(STORE, 'utf8')));
        const mods = join(import.meta.dirname, '..');
        const asked = readdirSync(mods, { recursive: true })
            .map(String)
            .filter((f) => f.endsWith('.js'))
            .flatMap((f) => [
                ...readFileSync(join(mods, f), 'utf8').matchAll(
                    /\bemoji\('([^']+)'\)/g,
                ),
            ])
            .map(([, name]) => name);
        expect(asked.length).toBeGreaterThan(0);
        expect(asked.filter((n) => !names.includes(n))).toEqual([]);
    });

    test('a store that never reads draws «?», never a blank', async () => {
        vi.resetModules();
        const fresh = await import('./emoji.js');
        vi.spyOn(console, 'log').mockImplementation(() => {});
        await fresh.loadEmoji('/nowhere/emoji.json');
        expect(fresh.emoji('keep-hot')).toBe('?');
    });
});
