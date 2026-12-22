// herdr for tests, one fake of each thing: a drawn element, the copy's kept store, the runtime a mod's reads and timers
// run in. a test mocks gpui-base and gpui-kit with `element` as every builder, or with `elements(hear)` to hear each call

type Call = [name: string, args: unknown[]];
type Handler = (...args: unknown[]) => unknown;

export type Drawn = {
    /** the action handler bound to this action */
    action: (name: string) => Handler | undefined;
    calls: Call[];
    /** the elements in it */
    children: Drawn[];
    handler: (name: string) => Handler | undefined;
    has: (name: string) => boolean;
    id: string | null;
    /** everything handed to it as a child, its plain words too */
    kids: unknown[];
    /** what its builder was called with */
    made: unknown[];
    /** the last value a style call set, `undefined` when never called */
    value: (name: string) => unknown;
};

/** the drawn node behind an element, or the node itself; null for words and nothing */
export function drawnOf(el: unknown): Drawn | null {
    if (typeof el !== 'object' || !el) return null;
    const { drawn } = el as { drawn?: Drawn };
    return drawn ?? ('calls' in el ? (el as Drawn) : null);
}

/** a builder of elements that keep every call as written; `when` and `map` run their branch, and one added to two parents throws, as herdr's does */
export function elements(
    hear: (name: string, args: unknown[], drawn: Drawn) => void = () => {},
) {
    const placed = new WeakSet<Drawn>();
    return (...made: unknown[]): unknown => {
        const calls: Call[] = [];
        const last = (name: string) => calls.findLast(([n]) => n === name)?.[1];
        const drawn: Drawn = {
            action: (name) =>
                calls.findLast(
                    ([n, args]) => n === 'on_action' && args[0] === name,
                )?.[1][1] as Handler | undefined,
            calls,
            children: [],
            handler: (name) => last(name)?.at(-1) as Handler | undefined,
            has: (name) => calls.some(([n]) => n === name),
            id: null,
            kids: [],
            made,
            value: (name) => last(name)?.[0],
        };
        const add = (kid: unknown) => {
            drawn.kids.push(kid);
            const child = drawnOf(kid);
            if (!child) return;
            if (placed.has(child))
                throw new Error('element was already added to a parent');
            placed.add(child);
            drawn.children.push(child);
        };
        const self: unknown = new Proxy(drawn, {
            get(target, name) {
                if (name === 'drawn') return target;
                return (...args: unknown[]) => {
                    calls.push([String(name), args]);
                    hear(String(name), args, target);
                    if (name === 'id') target.id = String(args[0]);
                    else if (name === 'child') add(args[0]);
                    else if (name === 'children')
                        for (const kid of args[0] as unknown[]) add(kid);
                    else if (name === 'when' && args[0])
                        return (args[1] as Handler)(self);
                    else if (name === 'map') return (args[0] as Handler)(self);
                    return self;
                };
            },
        });
        return self;
    };
}
export const element = elements();

/** this node and every one under it, in the order drawn */
export const all = (root: unknown): Drawn[] => {
    const walk = (d: Drawn): Drawn[] => [d, ...d.children.flatMap(walk)];
    const top = drawnOf(root);
    return top ? walk(top) : [];
};

/** the drawn node with this id, anywhere under the root */
export function byId(root: unknown, id: string): Drawn {
    const found = all(root).find((d) => d.id === id);
    if (!found) throw new Error(`nothing drawn with id ${id}`);
    return found;
}

/** the drawn node that holds the node with this id as a child */
export function parentOf(root: unknown, id: string): Drawn {
    const found = all(root).find((d) => d.children.some((c) => c.id === id));
    if (!found) throw new Error(`nothing holds id ${id}`);
    return found;
}

/** `localStorage` over the record it is asked for at each call */
export const storeOver = (kept: () => Record<string, string>) => ({
    getItem: (key: string) => kept()[key] ?? null,
    key: (i: number) => Object.keys(kept())[i] ?? null,
    get length() {
        return Object.keys(kept()).length;
    },
    removeItem: (key: string) => {
        delete kept()[key];
    },
    setItem: (key: string, value: string) => {
        kept()[key] = value;
    },
});

/** a copy's kept store, in memory */
export const memoryStore = (kept: Record<string, string> = {}) =>
    storeOver(() => kept);

/**
 * herdr's one JavaScript runtime, by its source (0.1.18 vendor/gpui-kit/crates/shell engine/quickjs scheduler.rs, scope.rs):
 * `localStorage` is the store of the copy whose call is on the stack; a native call keeps the copy it was made under and
 * its answer runs there; but what `init` left queued runs inside the next call, whichever mod's
 */
export function herdrRuntime(mod: string) {
    type Box = { on: Map<string, Handler>; value: () => string };
    const at = {
        boxes: [] as Box[],
        files: new Map<string, string>(),
        /** native calls and timers on their way */
        inFlight: 0,
        scope: mod,
        stores: { [mod]: {}, other: {} } as Record<
            string,
            Record<string, string>
        >,
    };
    /** an answer of herdr's own, `ms` later, in the copy that asked */
    const native = <T>(answer: () => T, ms = 0) => {
        const made = at.scope;
        at.inFlight += 1;
        return new Promise<T>((done, fail) =>
            setTimeout(() => {
                at.inFlight -= 1;
                at.scope = made;
                try {
                    done(answer());
                } catch (err) {
                    fail(err);
                }
            }, ms),
        );
    };
    const cx: Record<string, unknown> = {
        bind_keys: () => {},
        notify: () => {},
        on_action: () => {},
        spawn: (run: (c: unknown) => Promise<void>) => void run(cx),
        timer: {
            after: (ms: number, run: (c: unknown) => void) => {
                const made = at.scope;
                // a retry seconds away is not waited for
                let weight = ms <= 100 ? 1 : 0;
                at.inFlight += weight;
                const end = () => {
                    at.inFlight -= weight;
                    weight = 0;
                };
                const id = setTimeout(() => {
                    end();
                    at.scope = made;
                    run(cx);
                }, ms);
                return {
                    cancel: () => {
                        clearTimeout(id);
                        end();
                    },
                };
            },
            every: () => ({ cancel() {} }),
        },
    };
    return {
        InputState: {
            new: ({ value }: { value: string }) => {
                const made = at.scope;
                let text = value;
                const on = new Map<string, Handler>();
                at.boxes.push({ on, value: () => text });
                return {
                    on: (name: string, handler: Handler) =>
                        on.set(name, (...args) => {
                            at.scope = made;
                            return handler(...args);
                        }),
                    set_value: (next: string) => {
                        text = next;
                    },
                    value: () => text,
                };
            },
        },
        at,
        cx,
        localStorage: storeOver(() => {
            at.stores[at.scope] ??= {};
            return at.stores[at.scope] as Record<string, string>;
        }),
        /** the names a folder's planted files have */
        namesIn: (dir: string) =>
            [...at.files.keys()]
                .filter((path) => path.startsWith(`${dir}/`))
                .map((path) => path.slice(dir.length + 1)),
        native,
        /** every read asked for has answered, and what its answer asked for too, however slow the mac */
        async settled() {
            for (let calm = 0; calm < 5; calm = at.inFlight ? 0 : calm + 1)
                await new Promise((done) => setTimeout(done, 0));
        },
    };
}
