import { beforeEach, expect, test, vi } from 'vitest';

const ran = vi.hoisted(() => vi.fn());
vi.mock('herdr', () => ({ exec: ran }));

const { changeTime, copyName, copyPrefix, cutToFill } = await import(
    './picture-copy.js'
);

beforeEach(() => {
    ran.mockReset();
    ran.mockResolvedValue({ code: 0, stdout: '' });
});

test.each([
    ['a file', { code: 0, stdout: '100 Regular File\n' }, '100'],
    ['a link to none', { code: 0, stdout: '100 Symbolic Link\n' }, null],
    ['no file', { code: 1, stdout: '' }, null],
])('%s: when it changed', async (_what, answer, time) => {
    ran.mockResolvedValue(answer);
    expect(await changeTime('/a')).toBe(time);
});

test('two paths one hash alone confuses have copies of their own', () => {
    expect(copyPrefix('/tmp/Aa.png')).not.toBe(copyPrefix('/tmp/BB.png'));
});

test('a picture shot again at one path has a copy of a new name, under the same start', () => {
    const [was, now] = ['100', '101'].map((time) => copyName('/a.png', time));
    expect(now).not.toBe(was);
    expect(now?.startsWith(copyPrefix('/a.png'))).toBe(true);
});

test.each([
    ['wider than its box', { h: 100, w: 400 }, ['--resampleHeight', '75']],
    ['taller than its box', { h: 400, w: 100 }, ['--resampleWidth', '132']],
    ['of the box’s own shape', { h: 150, w: 264 }, ['--resampleWidth', '132']],
])('a picture %s covers it, then is cut to it', async (_what, size, scale) => {
    expect(await cutToFill('/a', '/o', { h: 75, w: 132 }, size)).toBe(true);
    const [scaled, cut] = ran.mock.calls.map(([, args]) => args);
    expect(scaled).toEqual(expect.arrayContaining(scale));
    expect(cut).toEqual(['-c', '75', '132', '/o']);
});

test('a scale that fails cuts nothing', async () => {
    ran.mockResolvedValue({ code: 1, stdout: '' });
    const box = { h: 1, w: 1 };
    expect(await cutToFill('/a', '/o', box, box)).toBe(false);
    expect(ran).toHaveBeenCalledOnce();
});
