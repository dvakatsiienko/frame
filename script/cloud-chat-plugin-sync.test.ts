import { spawnSync } from 'node:child_process';
import {
    cpSync,
    mkdirSync,
    mkdtempSync,
    rmSync,
    symlinkSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const script = join(import.meta.dirname, 'cloud-chat-plugin-sync.ts');

function setup() {
    const root = mkdtempSync(join(tmpdir(), 'cloud-chat-plugin-sync-'));
    const shared = join(root, 'shared');
    mkdirSync(shared);
    writeFileSync(join(shared, 'SKILL.md'), '# notes\n');
    const repo = join(root, 'repo');
    mkdirSync(join(repo, 'skills'), { recursive: true });
    writeFileSync(join(repo, 'CST-SPEC.md'), 'spec\n');
    symlinkSync(join(shared), join(repo, 'skills/notes'));
    const installed = join(root, 'installed');
    cpSync(repo, installed, { dereference: true, recursive: true });
    const run = () =>
        spawnSync('node', [script, '--repo', repo, '--installed', installed], {
            encoding: 'utf8',
            timeout: 10_000,
        });
    return { installed, repo, run };
}

describe('cloud-chat-plugin-sync', () => {
    it('reads green when the installed copy matches the repo through its symlinks', () => {
        const { run } = setup();
        const { status, stdout } = run();
        expect(stdout).toContain('in sync: 2 files');
        expect(status).toBe(0);
    });

    it('names a drifted file and exits 1', () => {
        const { installed, run } = setup();
        writeFileSync(join(installed, 'skills/notes/SKILL.md'), '# old\n');
        const { status, stdout } = run();
        expect(stdout).toContain('drifted skills/notes/SKILL.md');
        expect(status).toBe(1);
    });

    it('reads a folded and a quoted SKILL.md description as in sync', () => {
        const { installed, repo, run } = setup();
        const body = '\n# notes\n\nthe body\n';
        writeFileSync(
            join(repo, 'skills/notes/SKILL.md'),
            `---\nname: notes\ndescription: >\n  Load BEFORE a note,\n  any note.\n---\n${body}`,
        );
        writeFileSync(
            join(installed, 'skills/notes/SKILL.md'),
            `---\nname: notes\ndescription: 'Load BEFORE a note, any note.'\n---\n${body}`,
        );
        const { status, stdout } = run();
        expect(stdout).toContain('in sync: 2 files');
        expect(status).toBe(0);
    });

    it('names a file the installed copy lacks and exits 1', () => {
        const { installed, run } = setup();
        rmSync(join(installed, 'CST-SPEC.md'));
        const { status, stdout } = run();
        expect(stdout).toContain('missing CST-SPEC.md');
        expect(status).toBe(1);
    });
});
