import { beforeEach, expect, test, vi } from 'vitest';

const at = vi.hoisted(() => ({ sends: 0 }));
vi.mock('herdr', () => ({
    exec: async (command: string) => ({
        code: 0,
        stdout: command === 'stat' ? '100\n' : '',
    }),
    hc: async ([verb]: string[]) => {
        if (verb !== 'send')
            return { code: 0, stderr: '', stdout: '───\n❯ \n───' };
        at.sends += 1;
        return at.sends === 1
            ? { code: 1, stderr: 'hc took longer than 30 s and was stopped' }
            : { code: 0, stderr: '' };
    },
}));
const { createDeliver } = await import('./pitcher-send.js');
const { deliver } = createDeliver({
    hasLanded: () => false,
    sleep: async () => {},
});
beforeEach(() => {
    at.sends = 0;
});

test.each([
    ['still wanted: it goes once more', [true, true], 2],
    ['a newer press replaced it: it does not go again', [true, false], 1],
    ['replaced before it went: it never goes', [false], 0],
])('a send herdr stopped, %s', async (_what, answers, sends) => {
    const left = [...answers];
    expect(
        await deliver('t7', '💥 o3 ticked', '/f', {
            isWanted: () => left.shift() ?? false,
        }),
    ).toBeNull();
    expect(at.sends).toBe(sends);
});
