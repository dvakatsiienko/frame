import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
    existsSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    symlinkSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const HOOK = join(import.meta.dirname, 'herdr-resume-announce.sh');
const TOKEN = 'a-terminal-token';
const SID = '4453dea7-e13c-4b2c-9820-4cd22a06a89a';

// a pty (macOS `script`) holding a process named claude, which runs the hook as Claude Code runs a SessionStart hook;
// the pty's output is what herdr-core would read, so the report shows in stdout
function runHook(env: Record<string, string>, source = 'clear') {
    const dir = mkdtempSync(join(tmpdir(), 'resume-announce-'));
    symlinkSync('/bin/sh', join(dir, 'claude'));
    // a stub x keeps its args; the session's own file is already there, so the re-record runs at once
    writeFileSync(join(dir, 'x'), '#!/bin/sh\necho "$@" > "$HOME/x-args"\n', {
        mode: 0o755,
    });
    mkdirSync(join(dir, '.claude/sessions'), { recursive: true });
    writeFileSync(
        join(dir, '.claude/sessions/1.json'),
        JSON.stringify({ sessionId: SID }),
    );
    const input = join(dir, 'input.json');
    writeFileSync(
        input,
        JSON.stringify({ cwd: '/work/tree', session_id: SID, source }),
    );
    const run = `echo "PID=$$"; sh ${HOOK} < ${input}`;
    // the mac's BSD script takes the command after the file; ci's util-linux script takes it by -c, through a shell
    const args =
        process.platform === 'darwin'
            ? ['-q', '/dev/null', 'claude', '-c', run]
            : ['-q', '-c', `exec claude -c '${run}'`, '/dev/null'];
    const out = execFileSync(
        'script',
        args,
        {
            encoding: 'utf8',
            // BSD script reads its stdin's terminal modes: a node pipe is a socket and refuses them, /dev/null does not
            stdio: ['ignore', 'pipe', 'pipe'],
            env: {
                HOME: dir,
                PATH: `${dir}:/usr/bin:/bin:/opt/homebrew/bin`,
                ...env,
            },
            timeout: 10_000,
        },
    );
    const report = out.match(/\x1b\]7577;(.*?):mac=([0-9a-f]{64})\x1b\\/);
    return {
        body: report?.[1],
        mac: report?.[2],
        pid: out.match(/PID=(\d+)/)?.[1],
        recorded: () => recordedArgs(join(dir, 'x-args')),
    };
}

// the re-record runs off the hook's clock: wait for its stub's file, a second at most
function recordedArgs(path: string) {
    const until = Date.now() + 1000;
    while (!existsSync(path) && Date.now() < until)
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    return existsSync(path) ? readFileSync(path, 'utf8').trim() : undefined;
}

function field(body: string | undefined, key: string) {
    return body
        ?.split(':')
        .find((pair) => pair.startsWith(`${key}=`))
        ?.slice(key.length + 1);
}

function decoded(body: string | undefined, key: string) {
    return field(body, key)
        ?.split(',')
        .map((arg) => Buffer.from(arg, 'base64').toString());
}

it('announces claude --resume with the session id and the door flags, under the same env', () => {
    const { body, pid } = runHook({
        HERDR_RESUME_FLAGS: '--settings {"promptSuggestionEnabled":false} --model claude-opus-5-5 --remote-control',
        OSC7577_TOKEN: TOKEN,
    });

    expect(field(body, 'pid')).toBe(pid);
    expect(decoded(body, 'argv')).toEqual([
        'env',
        'HERDR_RESUME_FLAGS=--settings {"promptSuggestionEnabled":false} --model claude-opus-5-5 --remote-control',
        'claude',
        '--resume',
        SID,
        '--settings',
        '{"promptSuggestionEnabled":false}',
        '--model',
        'claude-opus-5-5',
        '--remote-control',
    ]);
    expect(decoded(body, 'cwd')).toEqual(['/work/tree']);
});

it('signs the report with its terminal token', () => {
    const { body, mac } = runHook({
        HERDR_RESUME_FLAGS: '--remote-control',
        OSC7577_TOKEN: TOKEN,
    });

    expect(mac).toBe(
        createHash('sha256').update(`${body}:${TOKEN}`).digest('hex'),
    );
});

it('stays silent in a thread the door did not mark', () => {
    expect(runHook({ OSC7577_TOKEN: TOKEN }).body).toBeUndefined();
});

it('stays silent outside a herdr terminal', () => {
    expect(
        runHook({ HERDR_RESUME_FLAGS: '--remote-control' }).body,
    ).toBeUndefined();
});

it('carries the door role into the resume command', () => {
    const { body } = runHook({
        HERDR_RESUME_FLAGS: '--remote-control',
        HERDR_RESUME_ROLE: 'adviser',
        OSC7577_TOKEN: TOKEN,
    });

    expect(decoded(body, 'argv')?.slice(0, 4)).toEqual([
        'env',
        'HERDR_RESUME_FLAGS=--remote-control',
        'HERDR_RESUME_ROLE=adviser',
        'claude',
    ]);
});

it('records the door role again when herdr resumed the thread', () => {
    const env = {
        HERDR_RESUME_FLAGS: '--remote-control',
        HERDR_RESUME_ROLE: 'wing:2',
        OSC7577_TOKEN: TOKEN,
    };

    expect([
        runHook(env, 'resume').recorded(),
        runHook(env, 'clear').recorded(),
    ]).toEqual([
        `brief summon --apply --role wing:2 --session ${SID}`,
        undefined,
    ]);
});
