import { beforeEach, expect, test, vi } from 'vitest';

const at = vi.hoisted(() => ({
    file: null as string | null,
    mkdir: { code: 0, stderr: '' },
    /** what another writer puts there right before each write of ours */
    races: [] as string[],
}));
vi.mock('herdr', () => ({
    exec: async () => at.mkdir,
    readTextFile: async () => {
        if (at.file === null) throw new Error('no such file');
        return at.file;
    },
    writeTextFile: async (_p: string, text: string, was: string | null) => {
        at.file = at.races.shift() ?? at.file;
        if (at.file !== was) throw new Error('changed since it was read');
        at.file = text;
    },
}));
const { appendPress } = await import('./press-write.js');
const LINE = { at: 5, button: 'hot', on: true, sid: 'a' } as const;
const theirs = (n: number) => `{"at":5,"button":"afk","on":true,"n":${n}}\n`;
const mine = `${JSON.stringify(LINE)}\n`;

beforeEach(() => {
    Object.assign(at, {
        file: null,
        mkdir: { code: 0, stderr: '' },
        races: [],
    });
});

test('the first press makes the file', async () => {
    await appendPress('/dir', LINE);
    expect(at.file).toBe(mine);
});

test('a press another mod writes between the read and the write stays, and his joins it', async () => {
    at.races = [theirs(1)];
    await appendPress('/dir', LINE);
    expect(at.file).toBe(theirs(1) + mine);
});

test('a file that changes under both tries is told, never written over', async () => {
    at.races = [theirs(1), theirs(2)];
    await expect(appendPress('/dir', LINE)).rejects.toThrow('changed since');
    expect(at.file).toBe(theirs(2));
});

test('three presses in one step all land, in his order', async () => {
    const lines = [5, 6, 7].map((at) => ({ ...LINE, at }));
    await Promise.all(lines.map((line) => appendPress('/dir', line)));
    expect(at.file).toBe(lines.map((l) => `${JSON.stringify(l)}\n`).join(''));
});

test('a press that failed never stops the next one', async () => {
    at.mkdir = { code: 1, stderr: 'mkdir: Permission denied\n' };
    await expect(appendPress('/dir', LINE)).rejects.toThrow('Permission');
    at.mkdir = { code: 0, stderr: '' };
    await appendPress('/dir', LINE);
    expect(at.file).toBe(mine);
});

test('a folder that cannot be made is told, in its own words', async () => {
    at.mkdir = { code: 1, stderr: 'mkdir: Permission denied\n' };
    await expect(appendPress('/dir', LINE)).rejects.toThrow(
        /^mkdir: Permission denied$/,
    );
    expect(at.file).toBeNull();
});
