import { expect, test, vi } from 'vitest';

// an element that keeps its children, so a test can ask what a block draws
type Node = { kind: string; children: unknown[] };
function element(kind = 'div'): unknown {
    const node: Node = { children: [], kind };
    const self: unknown = new Proxy(node, {
        get: (target, name) => {
            if (name in target) return target[name as keyof Node];
            if (name === 'child')
                return (c: unknown) => {
                    node.children.push(c);
                    return self;
                };
            if (name === 'children')
                return (cs: unknown[]) => {
                    node.children.push(...cs);
                    return self;
                };
            if (name === 'map')
                return (fn: (e: unknown) => unknown) => fn(self);
            if (name === 'when')
                return (on: boolean, fn: (e: unknown) => unknown) =>
                    on ? fn(self) : self;
            return () => self;
        },
    });
    return self;
}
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
        (tree as Node).children?.some((c) => has(c, wanted)));
const hasEditor = (tree: unknown): boolean =>
    (tree as Node).kind === 'editor' ||
    Boolean(
        (tree as Node).children?.some(
            (c) => typeof c === 'object' && c && hasEditor(c),
        ),
    );
const t = new Proxy({}, { get: () => '#336699' }) as never;
const cx = { notify() {} } as never;
const block = { lang: 'js', text: 'const a = 1;' };

test('a block find or a note marks draws its text view, and asks for no editor', () => {
    const code = createCodeBlocks();
    const lines = element('lines');
    made.length = 0;
    const drawn = code.view(block, 'r1-0', t, { isPlain: true, lines });
    code.prepare(cx);
    expect(has(drawn, lines)).toBe(true);
    expect(made).toEqual([]);
});

test('an unmarked block gets its editor one prepare later, and its row stamp moves', () => {
    const code = createCodeBlocks();
    const lines = element('lines');
    expect(
        hasEditor(code.view(block, 'r1-0', t, { isPlain: false, lines })),
    ).toBe(false);
    code.prepare(cx);
    expect(code.stampOf('r1')).toBe(1);
    expect(
        hasEditor(code.view(block, 'r1-0', t, { isPlain: false, lines })),
    ).toBe(true);
});
