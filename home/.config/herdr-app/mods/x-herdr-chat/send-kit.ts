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
