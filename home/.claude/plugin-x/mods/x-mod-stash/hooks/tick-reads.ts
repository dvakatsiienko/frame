// one poll tick reads a shared value once: its steps asked the 🎛️ parts and the thread records ~6 times each a tick, and
// each read cost a store or file call through the engine (FRM-703 H8); outside a tick every read goes through. a hook
// that runs while a tick awaits reads the tick's value too: the module cannot tell callers apart, since the validator
// refuses a kept `$` (probed 2 Dec), so the window is the tick's length and a local write ends it with `tickForget`

let reads: Map<string, Promise<unknown>> | undefined;

export function tickBegin() {
    reads = new Map();
}

export function tickEnd() {
    reads = undefined;
}

export function tickRead<T>(key: string, read: () => Promise<T>): Promise<T> {
    if (!reads) return read();
    const kept = reads.get(key) as Promise<T> | undefined;
    if (kept) return kept;
    const fresh = read();
    reads.set(key, fresh);
    // a failed read is never kept: the next reader in the tick tries again
    fresh.catch(() => {
        if (reads?.get(key) === fresh) reads.delete(key);
    });
    return fresh;
}

// a write of the value inside a tick: the tick's later steps read it again
export function tickForget(key: string) {
    reads?.delete(key);
}

export function resetTickReads() {
    reads = undefined;
}
