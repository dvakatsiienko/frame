// a fake herdr element for tests that read drawn values: every call is kept as written, `when` runs its branch, and a
// tree is searched by id; mock gpui-base and gpui-kit with `element` as every builder

type Call = [name: string, args: unknown[]];

export type Drawn = {
    calls: Call[];
    children: Drawn[];
    id: string | null;
    /** the last value a style call set, `undefined` when never called */
    value: (name: string) => unknown;
    has: (name: string) => boolean;
    handler: (name: string) => ((...args: unknown[]) => unknown) | undefined;
};

export function element(): unknown {
    const calls: Call[] = [];
    const children: Drawn[] = [];
    const drawn: Drawn = {
        calls,
        children,
        handler: (name) =>
            calls.findLast(([n]) => n === name)?.[1].at(-1) as never,
        has: (name) => calls.some(([n]) => n === name),
        id: null,
        value: (name) => calls.findLast(([n]) => n === name)?.[1][0],
    };
    const self: unknown = new Proxy(drawn, {
        get(target, name) {
            if (name === 'drawn') return target;
            return (...args: unknown[]) => {
                calls.push([String(name), args]);
                if (name === 'id') target.id = String(args[0]);
                else if (name === 'child' || name === 'children')
                    children.push(
                        ...[args[0]]
                            .flat()
                            .map((c) => (c as { drawn?: Drawn })?.drawn)
                            .filter((c): c is Drawn => Boolean(c)),
                    );
                else if (name === 'when' && args[0])
                    (args[1] as (el: unknown) => unknown)(self);
                return self;
            };
        },
    });
    return self;
}

/** the drawn node with this id, anywhere under the root */
export function byId(root: unknown, id: string): Drawn {
    const walk = (d: Drawn): Drawn | undefined =>
        d.id === id ? d : d.children.map(walk).find(Boolean);
    const found = walk((root as { drawn: Drawn }).drawn);
    if (!found) throw new Error(`nothing drawn with id ${id}`);
    return found;
}

/** the drawn node that holds the node with this id as a child */
export function parentOf(root: unknown, id: string): Drawn {
    const walk = (d: Drawn): Drawn | undefined =>
        d.children.some((c) => c.id === id)
            ? d
            : d.children.map(walk).find(Boolean);
    const found = walk((root as { drawn: Drawn }).drawn);
    if (!found) throw new Error(`nothing holds id ${id}`);
    return found;
}
