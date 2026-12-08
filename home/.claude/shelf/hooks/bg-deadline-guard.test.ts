import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const HOOK = join(import.meta.dirname, 'bg-deadline-guard.py');

function guard(toolInput: object) {
    const out = execFileSync('python3', ['-I', HOOK], {
        encoding: 'utf8',
        input: JSON.stringify({ tool_input: toolInput }),
        timeout: 10_000,
    });
    return out ? (JSON.parse(out).hookSpecificOutput as HookOutput) : null;
}

describe('bg-deadline-guard', () => {
    it.each([
        ['a plain call', 'bun test a.ts', '\n\ntimeout 600 bun test a.ts\n\n'],
        [
            'a chained call, inside a shell',
            "cd ~/frame && echo 'hi'",
            `\n\ntimeout 600 zsh -c 'cd ~/frame && echo '"'"'hi'"'"''\n\n`,
        ],
        [
            'a call led by an env assignment, inside a shell',
            'FOO=1 bun test a.ts',
            "\n\ntimeout 600 zsh -c 'FOO=1 bun test a.ts'\n\n",
        ],
    ])('quotes %s wrapped, ready to copy', (_name, command, line) => {
        const out = guard({ command, run_in_background: true });
        expect(out?.permissionDecision).toBe('deny');
        expect(out?.permissionDecisionReason).toContain(line);
    });

    it('doubles the call’s own timeout as the expected time', () => {
        const out = guard({
            command: 'make',
            run_in_background: true,
            timeout: 90_000,
        });
        expect(out?.permissionDecisionReason).toContain('\n\ntimeout 180 make\n\n');
    });

    it.each([
        ['a wrapped call', { command: 'timeout 60 make', run_in_background: true }],
        ['a foreground call', { command: 'make' }],
    ])('passes %s', (_name, toolInput) => {
        expect(guard(toolInput)).toBeNull();
    });
});

/* Types */
interface HookOutput {
    permissionDecision: string;
    permissionDecisionReason: string;
}
