import { expect, test, vi } from 'vitest';

// an element that keeps its children, so a test can ask what a block draws
type Node = { kind: string; kids: unknown[] };
function element(kind = 'div'): unknown {
    const node: Node = { kids: [], kind };
    const self: unknown = new Proxy(node, {
        get: (target, name) => {
            if (name in target) return target[name as keyof Node];
            if (name === 'child')
                return (c: unknown) => {
                    node.kids.push(c);
                    return self;
                };
            if (name === 'children')
                return (cs: unknown[]) => {
                    node.kids.push(...cs);
                    return self;
                };
            if (name === 'map')
                return (fn: (e: unknown) => unknown) => fn(self);
            if (name === 'when')
                return (on: boolean, fn: (e: unknown) => unknown) =>
                    on ? fn(self) : self;
            if (name === 'on_click')
                return (run: (e: unknown, cx: unknown) => void) => {
                    clicks.push(run);
                    return self;
                };
            return () => self;
        },
    });
    return self;
}
const clicks: ((e: unknown, cx: unknown) => void)[] = [];
const made: string[] = [];
vi.mock('gpui-base', () => ({
    Editor: { new: () => element('editor') },
    EditorState: {
        new: ({ value }: { value: string }) => {
            made.push(value);
            return { release() {}, set_value() {} };
        },
    },
    h_flex: () => element(),
    v_flex: () => element(),
}));
vi.mock('gpui-kit', () => ({ div: () => element() }));
vi.mock('herdr', () => ({ settings: () => ({}) }));

const { createCodeBlocks } = await import('./code-block.js');

const has = (tree: unknown, wanted: unknown): boolean =>
    tree === wanted ||
    (typeof tree === 'object' &&
        tree !== null &&
        (tree as Node).kids?.some((c) => has(c, wanted)));
const hasEditor = (tree: unknown): boolean =>
    (tree as Node).kind === 'editor' ||
    Boolean(
        (tree as Node).kids?.some(
            (c) => typeof c === 'object' && c && hasEditor(c),
        ),
    );
const t = new Proxy({}, { get: () => '#336699' }) as never;
const cx = { notify() {} } as never;
const block = { lang: 'js', text: 'const a = 1;' };

test('a block find or a note marks draws its words cut at the mark, and asks for no editor', () => {
    const code = createCodeBlocks();
    made.length = 0;
    const drawn = code.view(block, 'r1-0', t, {
        isPlain: true,
        paints: [{ color: '#ffcc00', end: 11, start: 6 }],
    });
    code.prepare(cx);
    expect(['const ', 'a = 1', ';'].every((w) => has(drawn, w))).toBe(true);
    expect(made).toEqual([]);
});

// the hunt's architect-reading 11
test.each([
    ['a folded block', { ...block, full: 'const a = 1;\nconst b = 2;' }],
    ['a whole one', block],
])('copy on %s takes its whole text', (_what, shown) => {
    clicks.length = 0;
    createCodeBlocks().view(shown, 'r1-0', t, { isPlain: true, paints: [] });
    const written: string[] = [];
    clicks[0]?.({}, { write_to_clipboard: (s: string) => written.push(s) });
    expect(written).toEqual(['full' in shown ? shown.full : shown.text]);
});

test('an unmarked block gets its editor one prepare later, and its row stamp moves', () => {
    const code = createCodeBlocks();
    const drawn = { isPlain: false, paints: [] };
    expect(hasEditor(code.view(block, 'r1-0', t, drawn))).toBe(false);
    code.prepare(cx);
    expect(code.stampOf('r1')).toBe(1);
    expect(hasEditor(code.view(block, 'r1-0', t, drawn))).toBe(true);
});
