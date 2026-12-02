import { spawnSync } from 'node:child_process';
import {
    chmodSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';

// FRM-579 exit 2: a revive resumes the same session id, then records it again through x brief summon, since a dead
// thread's record left the store; hc, x and node are fakes that log their argv
function revive(which: string[], livePid?: number) {
    const home = mkdtempSync(join(tmpdir(), 'clio-revive-'));
    const bin = join(home, 'bin');
    const sid = 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa';
    const projects = join(home, '.claude/projects/-Users-dima-frame--clio');
    mkdirSync(projects, { recursive: true });
    mkdirSync(join(home, '.claude/sessions'), { recursive: true });
    mkdirSync(bin);
    const title =
        which[0] === 'main' ? '🦉 clio' : `🦉🪽 clio: wing ${which[1]}`;
    writeFileSync(
        join(projects, `${sid}.jsonl`),
        `${JSON.stringify({ customTitle: title })}\n`,
    );
    const fake = (name: string, body: string) => {
        writeFileSync(join(bin, name), `#!/bin/zsh\n${body}\n`);
        chmodSync(join(bin, name), 0o755);
    };
    // the resumed claude registers under the id it resumed, as cc does
    fake(
        'hc',
        `print -r -- "hc $*" >> "$HOME/calls"\nprint -r -- '{"sessionId":"${sid}","pid":1}' > "$HOME/.claude/sessions/1.json"\nprint -r -- '{"address":"t1"}'`,
    );
    fake(
        'x',
        `print -r -- "x $* hc=\${HC_TERMINAL_ID:-none}" >> "$HOME/calls"\n[[ "$1 $2" == "thread list" ]] && print -r -- '{"data":{"threads":[]}}'\nexit 0`,
    );
    fake('bun', 'exit 0');
    // a thread herdr already brought back: its session file names the id, with no role record behind it
    if (livePid)
        writeFileSync(
            join(home, '.claude/sessions/9.json'),
            JSON.stringify({ pid: livePid, sessionId: sid }),
        );
    const run = spawnSync(
        'zsh',
        [join(import.meta.dirname, 'clio-revive.sh'), ...which],
        {
            encoding: 'utf8',
            // run from dima's herdr pane
            env: {
                HC_TERMINAL_ID: 't9',
                HOME: home,
                PATH: `${bin}:/usr/bin:/bin:/opt/homebrew/bin`,
            },
            timeout: 10_000,
        },
    );
    let calls = '';
    try {
        calls = readFileSync(join(home, 'calls'), 'utf8');
    } catch {}
    rmSync(home, { recursive: true });
    return { calls, run, sid };
}

for (const [which, role] of [
    [['main'], 'coordinator'],
    [['wing', '2'], 'wing:2'],
] as const)
    test(`a revive of ${which.join(' ')} resumes its session and records it as ${role}`, () => {
        const { calls, run, sid } = revive([...which]);
        expect([run.status, calls]).toEqual([
            0,
            expect.stringContaining(
                `x brief summon --apply --role ${role} --session ${sid} hc=none`,
            ),
        ]);
        expect(calls).toContain(`claude --resume ${sid}`);
        expect(calls).toMatch(
            /hc run .*--keep .*env HERDR_RESUME_FLAGS=--model \S+ --effort \S+ --remote-control claude/,
        );
    });

test('a revive refuses a thread herdr already brought back with no role record', () => {
    const { calls, run } = revive(['wing', '2'], process.pid);
    expect([run.status, run.stderr, calls]).toEqual([
        1,
        expect.stringContaining('is alive on its session'),
        expect.not.stringContaining('hc run'),
    ]);
});
