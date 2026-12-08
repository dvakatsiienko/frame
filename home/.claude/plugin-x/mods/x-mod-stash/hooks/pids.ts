// which pids are alive, read through one `sh` the session holds open (`$.process.open`, cc 2.1.336): the poll asked
// `ps` every few seconds, a child a read; `kill -0` is the shell's own, so a read starts no process
import type { Child, EngineInterface } from 'claude-code';

import { serial } from './util.ts';

// one line of pids in, the live ones out a line each, then a `.` line: the reader's end of each answer
const READER =
    'while IFS= read -r line; do for p in $line; do kill -0 "$p" 2>/dev/null && echo "$p"; done; echo .; done';
const ANSWERED = /(^|\n)\.\n$/;

let reader: Child | undefined;
const oneAtATime = serial();

// a set of the pids alive now; a failed read rejects and drops its reader, so the next read opens a fresh one
export function alivePids($: EngineInterface, pids: readonly number[]) {
    const line = pids.filter((p) => Number.isInteger(p) && p > 0).join(' ');
    if (!line) return Promise.resolve(new Set<number>());
    return oneAtATime(() => readAlive($, line));
}

async function readAlive($: EngineInterface, line: string) {
    try {
        reader ??= (await $.process.open({ argv: ['sh', '-c', READER] })).token;
        return await ask($, reader, line);
    } catch (err) {
        const failed = reader;
        reader = undefined;
        if (failed)
            await $.process.close({ token: failed }).catch(() => undefined);
        throw err;
    }
}

async function ask($: EngineInterface, token: Child, line: string) {
    await $.process.send({ text: `${line}\n`, token });
    let out = '';
    while (!ANSWERED.test(out)) {
        const piece = await $.process.read({ token });
        if ('exit' in piece) throw new Error('the pid reader exited');
        if (piece.stream === 'stdout' && 'text' in piece) out += piece.text;
    }
    return new Set(out.split('\n').map(Number).filter(Boolean));
}

// a quit: the next session's first read opens its own reader; the engine ends the old one with the process
export function resetPids() {
    reader = undefined;
    oneAtATime.reset();
}
