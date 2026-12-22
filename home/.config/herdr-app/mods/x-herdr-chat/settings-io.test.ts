import { beforeEach, expect, test, vi } from 'vitest';

const at = vi.hoisted(() => ({ files: new Map<string, string>() }));
vi.mock('herdr', () => ({
    exec: async () => ({ code: 0, stderr: '', stdout: '' }),
    home: () => '/Users/me',
    readTextFile: async (path: string) => at.files.get(path) ?? null,
    writeTextFile: async (path: string, text: string) => {
        at.files.set(path, text);
        return null;
    },
}));

const { createAppliedSync, writeSettings } = await import('./settings-io.js');

const FILE = '/Users/me/.claude/shelf/herdr-settings/settings.json';
const BROKEN = '{"rows":{"stash.wind.notice":55,}}';
beforeEach(() => at.files.clear());

// the hunt's architect-cc 22: the settings window wrote every default over a file that did not parse
test('a press in settings leaves a broken file as he left it and says so', async () => {
    at.files.set(FILE, BROKEN);
    await expect(writeSettings({ 'tabs.size': 'wide' })).rejects.toThrow(
        /broken/,
    );
    expect(at.files.get(FILE)).toBe(BROKEN);
});

test('the second wind lines’ own sync, no press of his, leaves it too', async () => {
    at.files.set(FILE, BROKEN);
    at.files.set(
        '/Users/me/.claude/shelf/second-wind.json',
        JSON.stringify({ applied: { 'wind-at': 80, 'wind-notice': 70 } }),
    );
    const told: string[] = [];
    const sync = createAppliedSync((why) => told.push(why));
    for (let i = 0; i < 3; i++) await sync(true);
    expect(at.files.get(FILE)).toBe(BROKEN);
    expect(told).toHaveLength(1);
    at.files.set(FILE, '{"rows":{}}');
    await sync(true);
    at.files.set(FILE, BROKEN);
    await sync(true);
    expect(told).toHaveLength(2);
});
