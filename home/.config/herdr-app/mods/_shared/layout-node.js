/**
 * the node of an id in his layout, null when it holds none
 * @param {any} node herdr's `layout()`, or any node of it @param {string} id @returns {any}
 */
export function layoutNode(node, id) {
    if (node?.id === id) return node;
    for (const child of node?.children ?? []) {
        const found = layoutNode(child, id);
        if (found) return found;
    }
    return null;
}
