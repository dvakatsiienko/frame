import { expect, test, vi } from 'vitest';

// antenna's 🔥 through orbit: the line goes by the one press writer (_shared/press-write.test.ts holds its rows), and a
// write that fails is said on the panel
const appended = vi.hoisted(() => vi.fn());
vi.mock('./press-write.js', () => ({ appendPress: appended }));
vi.mock('herdr', () => ({
    exec: vi.fn(),
    home: () => '/Users/me',
    layout: () => null,
    readTextFile: vi.fn(),
    setShared: vi.fn(),
    shared: () => null,
    writeTextFile: vi.fn(),
}));
vi.mock('fs/promises', () => ({ readdir: async () => [], unlink: vi.fn() }));
vi.mock('gpui-kit', () => ({ View: class {}, div: vi.fn() }));
vi.mock('gpui-base', () => ({ InputState: {} }));
vi.stubGlobal('localStorage', { getItem: () => null });
const { default: Deck } = await import('./main.js');

test('a keep-hot press is one line in the press folder, a refused one told until the next goes', async () => {
    const deck = new Deck();
    const cx = {
        notify: () => {},
        spawn: (run: (cx: unknown) => Promise<void>) => {
            done = run(cx);
        },
    };
    let done: Promise<void> | undefined;
    appended.mockRejectedValueOnce(new Error('read-only'));
    deck.pressHot(cx as never, 's1', true, 24);
    await done;
    expect(deck.pressError).toBe('keep hot not written: read-only');
    deck.pressHot(cx as never, 's1', false);
    await done;
    expect(deck.pressError).toBeNull();
    expect(appended.mock.calls).toEqual([
        [
            '/Users/me/.claude/shelf/band-presses',
            expect.objectContaining({
                button: 'hot',
                hours: 24,
                on: true,
                sid: 's1',
            }),
        ],
        [
            '/Users/me/.claude/shelf/band-presses',
            expect.objectContaining({ button: 'hot', on: false, sid: 's1' }),
        ],
    ]);
});
