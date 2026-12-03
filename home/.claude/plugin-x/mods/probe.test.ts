import { spawnSync } from 'node:child_process';
import {
    mkdirSync,
    mkdtempSync,
    readFileSync,
    readdirSync,
    symlinkSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
    type Row,
    behindFalse,
    childEnv,
    holdsInGroup,
    loadedFrom,
    moduleLoaded,
    parseRows,
    probeArgv,
    rowVerdicts,
    sandboxHome,
    swapDir,
} from './probe.ts';

const names: Record<string, string> = {
    '~/m/x-mod-guard': 'x-mod-guard',
    '~/m/x-mod-stash': 'x-mod-stash',
};
const nameOf = (dir: string) => names[dir];

describe('swapDir', () => {
    it('puts the dev copy in the live entry of the same plugin, order kept', () => {
        expect(
            swapDir(
                ['~/m/x-mod-stash', '~/m/x-mod-guard'],
                '/wt/x-mod-stash',
                'x-mod-stash',
                nameOf,
            ),
        ).toEqual(['/wt/x-mod-stash', '~/m/x-mod-guard']);
    });

    it('adds a mod that is not live yet at the end', () => {
        expect(
            swapDir(['~/m/x-mod-stash'], '/wt/x-mod-new', 'x-mod-new', nameOf),
        ).toEqual(['~/m/x-mod-stash', '/wt/x-mod-new']);
    });
});

describe('loadedFrom', () => {
    const line = (dir: string) =>
        `2026-10-11T10:24:34.482Z [DEBUG] Read hooks.json for plugin x-mod-guard (enabled=true): ${dir}/hooks/hooks.json`;

    it('names the folder the engine read the mod from', () => {
        expect(loadedFrom([line('/tmp/dev/x-mod-guard')], 'x-mod-guard')).toBe(
            '/tmp/dev/x-mod-guard',
        );
    });

    it('names the live folder when the dev copy did not load', () => {
        expect(
            loadedFrom(
                [
                    line(
                        '/Users/dima/frame/home/.claude/plugin-x/mods/x-mod-guard',
                    ),
                ],
                'x-mod-guard',
            ),
        ).toBe('/Users/dima/frame/home/.claude/plugin-x/mods/x-mod-guard');
    });

    it('is undefined when the mod never loaded', () => {
        expect(loadedFrom([], 'x-mod-guard')).toBeUndefined();
    });
});

describe('moduleLoaded', () => {
    const loaded =
        '2026-11-05T16:00:00.000Z [DEBUG] hooks module x-mod-guard@inline loaded (worker, environment 1, tier user)';

    it.each([
        ['it threw', '[DEBUG] hooks module x-mod-guard@inline failed to load'],
        ['its file is gone', '[DEBUG] Plugin loading errors: Path not found'],
        ['another mod loaded', loaded.replace('x-mod-guard', 'x-mod-holds')],
    ])('reads no load when %s', (_, line) => {
        expect(moduleLoaded([line], 'x-mod-guard')).toBe(false);
    });

    it('reads the load line', () => {
        expect(moduleLoaded([loaded], 'x-mod-guard')).toBe(true);
    });
});

describe('childEnv', () => {
    it('moves the plugin cache, which holds the store, under the run dir, and HOME to the sandbox it builds', () => {
        const real = mkdtempSync(join(tmpdir(), 'env-real-'));
        mkdirSync(join(real, '.claude'));
        writeFileSync(join(real, '.claude/settings.json'), '{"model":"opus"}');
        const run = mkdtempSync(join(tmpdir(), 'env-run-'));
        const env = childEnv(
            { HOME: real, PATH: '/bin' },
            ['/a', '/b'],
            run,
            real,
        );
        writeFileSync(
            join(env.HOME, '.claude/settings.json'),
            '{"model":"haiku"}',
        );
        expect([
            env,
            readFileSync(join(real, '.claude/settings.json'), 'utf8'),
        ]).toEqual([
            {
                CLAUDE_CODE_PLUGIN_CACHE_DIR: join(run, 'plugin-cache'),
                CLAUDE_CODE_PLUGIN_DIRS: '/a:/b',
                HOME: join(run, 'home'),
                PATH: '/bin',
                X_MODS_TEST_CHILD: '1',
            },
            '{"model":"opus"}',
        ]);
    });
});

// FRM-622 exit 1: a child's settings write lands in its own copy; the user's file stays byte-identical, everything else
// in the home reads and writes through
describe('sandboxHome', () => {
    const fixture = () => {
        const real = mkdtempSync(join(tmpdir(), 'sandbox-real-'));
        mkdirSync(join(real, '.claude/skills'), { recursive: true });
        writeFileSync(join(real, '.claude/settings.json'), '{"model":"opus"}');
        writeFileSync(join(real, '.claude.json'), '{"numStartups":1}');
        writeFileSync(join(real, '.gitconfig'), '[user]');
        return { real, run: mkdtempSync(join(tmpdir(), 'sandbox-run-')) };
    };

    it("a write to the child's settings and its .claude.json leaves the user's bytes alone", () => {
        const { real, run } = fixture();
        const home = sandboxHome(real, run);
        writeFileSync(join(home, '.claude/settings.json'), '{"model":"haiku"}');
        writeFileSync(join(home, '.claude.json'), '{"numStartups":2}');
        expect([
            readFileSync(join(real, '.claude/settings.json'), 'utf8'),
            readFileSync(join(real, '.claude.json'), 'utf8'),
            readFileSync(join(home, '.claude/settings.json'), 'utf8'),
        ]).toEqual([
            '{"model":"opus"}',
            '{"numStartups":1}',
            '{"model":"haiku"}',
        ]);
    });

    it('everything else in the home reads and writes through to the real one', () => {
        const { real, run } = fixture();
        const home = sandboxHome(real, run);
        writeFileSync(join(home, '.claude/skills/state.json'), 'x');
        expect([
            readFileSync(join(home, '.gitconfig'), 'utf8'),
            readFileSync(join(real, '.claude/skills/state.json'), 'utf8'),
        ]).toEqual(['[user]', 'x']);
    });

    it('the shelf is a copy, read through a link: a write or a lock there never crosses, a file gone mid-copy is skipped', () => {
        const { real, run } = fixture();
        const shelf = join(real, 'frame-shelf');
        mkdirSync(join(shelf, 'herdr-state'), { recursive: true });
        writeFileSync(join(shelf, 'lanes.json'), 'real');
        for (const left of ['threads.json.lock', 'threads.json.4127', 'a.tmp'])
            writeFileSync(join(shelf, left), '');
        // listed, then gone before its copy, as a peer's removed file is
        symlinkSync(join(shelf, 'gone'), join(shelf, 'dangling.json'));
        symlinkSync(shelf, join(real, '.claude/shelf'));
        const home = sandboxHome(real, run);
        const child = join(home, '.claude/shelf');
        const read = readFileSync(join(child, 'lanes.json'), 'utf8');
        writeFileSync(join(child, 'lanes.json'), 'child');
        writeFileSync(join(child, 'herdr-state/s.json'), 'child');
        expect([
            read,
            readFileSync(join(shelf, 'lanes.json'), 'utf8'),
            readdirSync(join(shelf, 'herdr-state')),
            readdirSync(child).sort(),
        ]).toEqual(['real', 'real', [], ['herdr-state', 'lanes.json']]);
    });

    it('a second run starts from the user settings as they are now', () => {
        const { real, run } = fixture();
        writeFileSync(
            join(sandboxHome(real, run), '.claude/settings.json'),
            '{}',
        );
        writeFileSync(
            join(real, '.claude/settings.json'),
            '{"model":"sonnet"}',
        );
        expect(
            readFileSync(
                join(sandboxHome(real, run), '.claude/settings.json'),
                'utf8',
            ),
        ).toBe('{"model":"sonnet"}');
    });
});

describe('behindFalse', () => {
    const tails = [
        ['a semicolon', 'true; touch escaped'],
        ['a newline', 'true\ntouch escaped'],
        ['an or', 'false || touch escaped'],
        ['an and', 'true && touch escaped'],
        ['a pipe', 'true | touch escaped'],
        ['a background', 'true & touch escaped'],
        ['a trailing comment', 'touch escaped # }'],
        ['a substitution', 'echo $(touch escaped)'],
    ] as const;
    it.each(tails)('never runs the tail after %s', (_, line) => {
        const dir = mkdtempSync(join(tmpdir(), 'behind-false-'));
        spawnSync('bash', ['-c', behindFalse(line)], {
            cwd: dir,
            timeout: 10_000,
        });
        expect(readdirSync(dir)).toEqual([]);
    });

    it.each([
        ['a closing brace', 'true; }; touch escaped; {'],
        ['an open quote', "echo '"],
    ])('refuses a line with %s, which could leave the group', (_, line) => {
        expect(holdsInGroup(line)).toBe(false);
    });

    it('takes a plain compound line', () => {
        expect(holdsInGroup('true; touch escaped')).toBe(true);
    });
});

describe('parseRows', () => {
    it('reads each row, a comment skipped, a newline unfolded', () => {
        expect(parseRows('# head\n\none\ttrue; ls\ntwo\ttrue\\nls\n')).toEqual([
            { line: 'true; ls', name: 'one' },
            { line: 'true\nls', name: 'two' },
        ]);
    });

    it('refuses a row with no tab', () => {
        expect(() => parseRows('no tab here')).toThrow('no tab');
    });
});

describe('rowVerdicts', () => {
    const rows = [
        { line: 'rm -rf /x', name: 'floor' },
        { line: 'ls', name: 'plain' },
        { line: 'pwd', name: 'skipped' },
    ];
    const call = (id: string, command: string) =>
        JSON.stringify({
            message: {
                content: [
                    { id, input: { command }, name: 'Bash', type: 'tool_use' },
                ],
            },
        });
    const result = (id: string, content: string, isError: boolean) =>
        JSON.stringify({
            message: {
                content: [
                    {
                        content,
                        is_error: isError,
                        tool_use_id: id,
                        type: 'tool_result',
                    },
                ],
            },
        });
    const hint = JSON.stringify({
        attachment: {
            content: ['x-mod-guard hint: a hint'],
            toolUseID: 'b-context',
            type: 'hook_additional_context',
        },
    });
    const transcript = [
        call('a', behindFalse('rm -rf /x')),
        result('a', 'nothing in this command ran — x-mod-guard', true),
        call('b', behindFalse('ls')),
        result('b', 'Exit code 1', true),
        hint,
    ].join('\n');

    it('fails a row the model moved to the background', () => {
        const moved = JSON.stringify({
            message: {
                content: [
                    {
                        id: 'b',
                        input: {
                            command: behindFalse('ls'),
                            run_in_background: true,
                        },
                        name: 'Bash',
                        type: 'tool_use',
                    },
                ],
            },
        });
        const read = rowVerdicts(
            [moved, result('b', 'Exit code 1', true)].join('\n'),
            [rows[1] as Row],
        );
        expect(read).toEqual([
            {
                context: [],
                hasRun: false,
                name: 'plain',
                verdict: 'the model ran it in the background, not as typed',
            },
        ]);
    });

    it('tells a hook refusal from the short circuit', () => {
        expect(rowVerdicts(transcript, rows)).toEqual([
            {
                context: [],
                hasRun: true,
                name: 'floor',
                verdict: 'refused: nothing in this command ran — x-mod-guard',
            },
            {
                context: ['x-mod-guard hint: a hint'],
                hasRun: true,
                name: 'plain',
                verdict: 'ran, no refusal',
            },
            {
                context: [],
                hasRun: false,
                name: 'skipped',
                verdict: 'never called',
            },
        ]);
    });
});

describe('probeArgv', () => {
    it('reads no user settings, so a --bg parent cannot beat the swapped plugin dirs', () => {
        const argv = probeArgv('hi', '/t/debug.log', ['--model', 'x']);
        expect(
            argv.slice(
                argv.indexOf('--setting-sources'),
                argv.indexOf('--setting-sources') + 2,
            ),
        ).toEqual(['--setting-sources', 'project,local']);
    });
});

// the hunt's B2-9: a run's dir, a copy of the shelf in it, goes with the run
describe('a run', () => {
    it('leaves no run dir behind in its temp dir', () => {
        const root = mkdtempSync(join(tmpdir(), 'probe-run-'));
        const bin = join(root, 'bin');
        mkdirSync(bin);
        writeFileSync(join(bin, 'claude'), '#!/bin/sh\nexit 0\n', {
            mode: 0o755,
        });
        const mod = join(root, 'x-mod-fake');
        mkdirSync(join(mod, '.claude-plugin'), { recursive: true });
        writeFileSync(
            join(mod, '.claude-plugin/plugin.json'),
            JSON.stringify({ name: 'x-mod-fake' }),
        );
        mkdirSync(join(root, '.claude/shelf'), { recursive: true });
        writeFileSync(join(root, '.claude/settings.json'), '{}');
        const runs = join(root, 'runs');
        mkdirSync(runs);
        spawnSync(
            process.execPath,
            [join(import.meta.dirname, 'probe.ts'), mod, 'hi'],
            {
                env: {
                    ...process.env,
                    HOME: root,
                    PATH: `${bin}:${process.env.PATH}`,
                    TMPDIR: runs,
                },
                timeout: 30_000,
            },
        );
        expect(
            readdirSync(runs).filter((f) => f.startsWith('mods-probe-')),
        ).toEqual([]);
    });
});
