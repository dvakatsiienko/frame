// what the send path's test files share

/** the transcript lines of his queued messages pulled out by ↑ */
export const popAll = (...texts: string[]) =>
    texts.map((content) =>
        JSON.stringify({
            content,
            operation: 'popAll',
            type: 'queue-operation',
        }),
    );

/** the deliver path's last awaits run out: a second send would be in by then */
export const settled = () => new Promise((done) => setTimeout(done, 20));

/**
 * a press's own cx as herdr hands it: good until the press's handler returns, then each use throws; what it spawns gets
 * one that lives as long as the spawned work
 */
export function pressCx(run: (cx: never) => void) {
    let isOver = false;
    const check = () => {
        if (isOver)
            throw new TypeError(
                'cx is no longer valid: it was captured during an earlier call and used later',
            );
    };
    const timer = { after: () => {} };
    const spawned = {
        notify: () => {},
        sleep: async () => {},
        spawn: (job: (cx: unknown) => unknown) => job(spawned),
        timer,
    };
    run({
        notify: check,
        spawn: (job: (cx: unknown) => unknown) => {
            check();
            // herdr runs it after the handler
            Promise.resolve().then(() => job(spawned));
        },
        stop_propagation: check,
        timer,
    } as never);
    isOver = true;
}
