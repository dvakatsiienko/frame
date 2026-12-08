import type { On } from 'claude-code';

// the pid reader's held `sh` (hooks/pids.ts), answered as the world's `ps -o pid= -p` would print: a test hook may not
// call `$.process.run` itself, so the world hands its ps answer in
// `isSplit` hands each answer over in two pieces; the first `exits` reads find the reader gone, its answers with it
export function heldReader(
    on: On,
    ps: (argv: string[]) => string,
    { exits = 0, isSplit = false } = {},
) {
    const answers: string[] = [];
    const seen = { exits, opens: 0, sends: 0 };
    on('process.open', () => {
        seen.opens++;
        return { value: {} };
    });
    on('process.send', (_$, e) => {
        seen.sends++;
        const pids = e.text.trim().split(' ');
        const printed = ps(['ps', '-o', 'pid=', '-p', pids.join(',')]);
        const alive = new Set(printed.split('\n').map((s) => s.trim()));
        const answer = `${pids
            .filter((p) => alive.has(p))
            .map((p) => `${p}\n`)
            .join('')}.\n`;
        answers.push(
            ...(isSplit ? [answer.slice(0, 1), answer.slice(1)] : [answer]),
        );
        return { value: undefined };
    });
    on('process.read', () => {
        if (seen.exits-- > 0) answers.length = 0;
        const text = answers.shift();
        return {
            value:
                text === undefined
                    ? { exit: { code: 0, signal: null } }
                    : { stream: 'stdout' as const, text },
        };
    });
    on('process.close', () => ({ value: undefined }));
    return seen;
}
