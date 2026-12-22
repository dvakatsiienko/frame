import { beforeEach, expect, test, vi } from 'vitest';

const herdr = vi.hoisted(() => {
    /** each pending watch, answered by a test with the changed list herdr would name */
    const watches: ((changed: string[]) => void)[] = [];
    return {
        readTextFile: vi.fn(),
        watchFolder: vi.fn(
            () => new Promise<string[]>((done) => watches.push(done)),
        ),
        watches,
    };
});
vi.mock('herdr', () => ({
    exec: vi.fn(),
    home: () => '/Users/me',
    readTextFile: herdr.readTextFile,
    run: vi.fn(),
    theme: vi.fn(),
    watchFolder: herdr.watchFolder,
}));
vi.mock('gpui-base', () => ({ h_flex: vi.fn(), v_flex: vi.fn() }));
vi.mock('gpui-kit', () => ({ div: vi.fn() }));

const { createGlide } = await import('./glide-view.js');

// `~/.claude/shelf` is a link into frame, and herdr names a change by the real path behind it (FRM-620:W58)
const REAL = '/Users/me/frame/home/.claude/shelf';

const settle = () => new Promise((done) => setTimeout(done, 0));

// glide's order of the cards, kept nowhere: these rows read the file
const noStore = { getItem: () => null, setItem: () => {} };

/** a view's context whose timers fire at once, their waits kept, never a 0 */
function fakeCx(waits: number[] = []) {
    return {
        spawn: (run: (cx: unknown) => Promise<void>) => void run(fakeCx(waits)),
        timer: {
            after: (ms: number, fire: () => void) => {
                if (ms > 0) waits.push(ms);
                fire();
            },
        },
    };
}

beforeEach(() => {
    herdr.watches.length = 0;
});

// the glide copy itself: a written lanes.json redraws it, one read half-written keeps its cards and redraws nothing
test('glide redraws at each write of lanes.json, a half-written read kept out', async () => {
    let redraws = 0;
    const cx = {
        notify: () => redraws++,
        spawn: (run: (cx: unknown) => Promise<void>) => void run(cx),
        timer: { after: vi.fn() },
    };
    const seen: number[] = [];
    const write = async (body: string) => {
        herdr.readTextFile.mockResolvedValue(body);
        herdr.watches.shift()?.([`${REAL}/lanes.json`]);
        await settle();
        seen.push(redraws);
    };
    herdr.readTextFile.mockResolvedValue('{"lanes":[]}');
    createGlide('glide', noStore).init({
        ...cx,
        focus_handle: () => ({}),
    } as never);
    await settle();
    seen.push(redraws);
    await write('{"lanes":[{"id":"l1","title":"a"}]}');
    await write('{"lanes":[{"id":"l1",');
    await write('{"lanes":[]}');
    expect(seen).toEqual([1, 2, 2, 3]);
});

test('glide reads an unread lanes.json again, with no write to wake it', async () => {
    const waits: number[] = [];
    let redraws = 0;
    const cx = {
        notify: () => redraws++,
        spawn: (run: (cx: unknown) => Promise<void>) => void run(cx),
        timer: {
            after: (ms: number, fire: (cx: unknown) => void) => {
                if (ms > 0) waits.push(ms);
                fire(cx);
            },
        },
    };
    herdr.readTextFile
        .mockReset()
        .mockResolvedValue('{"lanes":[]}')
        .mockRejectedValueOnce(new Error('too many open files'));
    createGlide('glide', noStore).init({
        ...cx,
        focus_handle: () => ({}),
    } as never);
    await settle();
    expect({ redraws, waits }).toEqual({ redraws: 1, waits: [2000] });
});

test('a read again, waited for while a write was read, reads nothing', async () => {
    const waiting: ((cx: unknown) => void)[] = [];
    const cx = {
        notify: vi.fn(),
        spawn: (run: (cx: unknown) => Promise<void>) => void run(cx),
        timer: {
            after: (_ms: number, fire: (typeof waiting)[0]) =>
                waiting.push(fire),
        },
    };
    herdr.readTextFile
        .mockReset()
        .mockResolvedValue('{"lanes":[]}')
        .mockResolvedValueOnce('{"lanes":[');
    createGlide('glide', noStore).init({
        ...cx,
        focus_handle: () => ({}),
    } as never);
    await settle();
    herdr.watches.shift()?.([`${REAL}/lanes.json`]);
    await settle();
    waiting[0]?.(cx);
    await settle();
    expect(herdr.readTextFile).toHaveBeenCalledTimes(2);
});

test('a glide read that answers late never draws over a newer one', async () => {
    let redraws = 0;
    const cx = { ...fakeCx(), notify: () => redraws++ };
    cx.spawn = (run) => void run(cx);
    const answers: ((body: string) => void)[] = [];
    herdr.readTextFile.mockImplementation(
        () => new Promise((done) => answers.push(done)),
    );
    createGlide('glide', noStore).init({
        ...cx,
        focus_handle: () => ({}),
    } as never);
    herdr.watches.shift()?.([`${REAL}/lanes.json`]);
    await settle();
    answers[1]?.('{"lanes":[]}');
    await settle();
    answers[0]?.('{"lanes":[{"id":"old","title":"old"}]}');
    await settle();
    expect(redraws).toBe(1);
});
