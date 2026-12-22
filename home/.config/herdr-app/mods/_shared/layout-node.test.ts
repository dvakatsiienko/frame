import { expect, test } from 'vitest';

import { layoutNode } from './layout-node.js';

const deep = { id: 'tray-terms' };
const tree = {
    children: [{ id: 'sidebar' }, { children: [deep], id: 'tray' }],
    id: 'root',
};

test.each([
    ['the root itself', 'root', tree],
    ['a node two levels down, past a sibling with none', 'tray-terms', deep],
    ['an id it does not hold', 'gone', null],
])('%s', (_what, id, node) => {
    expect(layoutNode(tree, id)).toBe(node);
});

test('no layout yet holds nothing', () => {
    expect(layoutNode(null, 'root')).toBeNull();
});
