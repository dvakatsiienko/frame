import { execFileSync, spawnSync } from 'node:child_process';
import {
    chmodSync,
    copyFileSync,
    existsSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    readdirSync,
    realpathSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

import { gitEnv } from './git-fixture.ts';

const root = join(import.meta.dirname, '../..');

// a repo with two commits on a side branch's tip and main behind it, turbo stubbed on the twin's path
function fixture() {
    const dir = mkdtempSync(
        join(process.env.TMPDIR ?? tmpdir(), 'runner-twin-'),
    );
    const repo = join(dir, 'repo');
    mkdirSync(join(repo, 'script'), { recursive: true });
    mkdirSync(join(repo, 'node_modules/.bin'), { recursive: true });
    for (const script of ['runner-twin.sh', 'turbo.sh'])
        copyFileSync(
            join(root, 'script', script),
            join(repo, 'script', script),
        );
    mkdirSync(join(repo, 'script/lib'));
    copyFileSync(
        join(root, 'script/lib/memory-only.sh'),
        join(repo, 'script/lib/memory-only.sh'),
    );
    writeFileSync(join(repo, 'bunfig.toml'), '');
    writeFileSync(join(repo, '.gitignore'), 'node_modules\n');
    writeFileSync(
        join(repo, 'node_modules/.bin/turbo'),
        `#!/bin/sh\nprintf '%s ' "$@" >"${dir}/args"\ngit rev-parse HEAD >"${dir}/tested"\nprintf '%s' "\${GIT_DIR:-unset}" >"${dir}/git-dir"\nprintf '%s' "$TURBO_CACHE_DIR" >"${dir}/cache-dir"\n`,
    );
    chmodSync(join(repo, 'node_modules/.bin/turbo'), 0o755);
    const git = (...args: string[]) =>
        execFileSync('git', args, {
            cwd: repo,
            encoding: 'utf8',
            env: gitEnv(),
            timeout: 10_000,
        }).trim();
    git('init', '-q');
    git('add', '-A');
    git('commit', '-q', '-m', 'main');
    const head = git('rev-parse', 'HEAD');
    git('switch', '-q', '-c', 'codie/FRM-1-x');
    git('commit', '-q', '--allow-empty', '-m', 'pushed');
    const pushed = git('rev-parse', 'HEAD');
    git('switch', '-q', '-');
    return { dir, git, head, pushed, repo };
}

function twin(
    { repo }: ReturnType<typeof fixture>,
    input: string,
    extra: NodeJS.ProcessEnv = {},
    args: string[] = [],
) {
    return spawnSync('bash', [join(repo, 'script/runner-twin.sh'), ...args], {
        cwd: repo,
        encoding: 'utf8',
        // a turbo run outside hands its cache dir down; the twin under test reads its own repo's
        env: {
            ...gitEnv(),
            PATH: process.env.PATH,
            TURBO_CACHE_DIR: '',
            ...versions,
            ...extra,
        },
        input,
        timeout: 10_000,
    });
}

// the versions turbo keys on, set so no test spawns go, bun, node or claude to read them
const versions = {
    X_TURBO_BUN: 'b',
    X_TURBO_CLAUDE: 'c',
    X_TURBO_GIT: 'git',
    X_TURBO_GO: 'g',
    X_TURBO_NODE: 'n',
};
const tested = (dir: string) =>
    readFileSync(join(dir, 'tested'), 'utf8').trim();
const zeros = '0'.repeat(40);

describe('runner-twin', () => {
    const pushOf = (path: string) => {
        const context = fixture();
        context.git('switch', '-q', 'codie/FRM-1-x');
        mkdirSync(join(context.repo, path, '..'), { recursive: true });
        writeFileSync(join(context.repo, path), 'x\n');
        context.git('add', '-A');
        context.git('commit', '-q', '-m', 'a push');
        const sha = context.git('rev-parse', 'HEAD');
        context.git('switch', '-q', '-');
        return { context, sha };
    };
    const argsOf = (dir: string) => readFileSync(join(dir, 'args'), 'utf8');
    const ran = (dir: string) => existsSync(join(dir, 'args'));
    const lastRow = (dir: string) =>
        (
            readFileSync(join(dir, 'state/gate-steps.log'), 'utf8')
                .trimEnd()
                .split('\n')
                .at(-1) ?? ''
        ).split('\t');
    const logged = (context: ReturnType<typeof fixture>) => ({
        VITEST: '',
        X_STATE: join(context.dir, 'state'),
    });
    // a push that carries files on top of main's head: each path committed on the side branch
    const pushOfPaths = (paths: string[]) => {
        const context = fixture();
        context.git('switch', '-q', 'codie/FRM-1-x');
        for (const path of paths) {
            mkdirSync(join(context.repo, path, '..'), { recursive: true });
            writeFileSync(join(context.repo, path), 'x\n');
        }
        context.git('add', '-A');
        context.git('commit', '-q', '-m', 'a push');
        const sha = context.git('rev-parse', 'HEAD');
        context.git('switch', '-q', '-');
        return { context, sha };
    };

    test('a branch push with code runs the push tasks on its own sha', () => {
        const { context, sha } = pushOf('script/a.ts');
        twin(
            context,
            `refs/heads/lane/x ${sha} refs/heads/lane/x ${context.head}\n`,
        );
        expect(tested(context.dir)).toBe(sha);
    });

    test('a branch push of only .md skips, says so once and logs a skipped row', () => {
        const { context, sha } = pushOf('docs/a.md');
        const got = twin(
            context,
            `refs/heads/lane/x ${sha} refs/heads/lane/x ${context.head}\n`,
            logged(context),
        );
        expect(got.status, got.stderr).toBe(0);
        expect(ran(context.dir)).toBe(false);
        expect(got.stdout.split('runner-twin: skipped')).toHaveLength(2);
        expect(lastRow(context.dir).slice(2, 4)).toEqual([
            'push',
            'refs/heads/lane/x',
        ]);
        expect(lastRow(context.dir)[7]).toBe('test:twin:skipped');
    });

    // a new branch has no remote sha: it compares with where it left origin/main
    test.each([
        ['only .md', 'docs/a.md', false],
        ['code', 'script/a.ts', true],
    ])(
        'a new branch of %s, read from where it left origin/main, runs: %s',
        (_name, path, runs) => {
            const { context, sha } = pushOf(path);
            context.git('update-ref', 'refs/remotes/origin/main', context.head);
            twin(
                context,
                `refs/heads/lane/x ${sha} refs/heads/lane/x ${zeros}\n`,
            );
            expect(ran(context.dir)).toBe(runs);
        },
    );

    test('a push carrying code on two commits is refused, nothing tested', () => {
        const { context, sha } = pushOf('script/a.ts');
        const got = twin(
            context,
            `refs/heads/main ${sha} refs/heads/main ${context.head}\nrefs/heads/lane/x ${context.pushed} refs/heads/lane/x ${zeros}\n`,
        );
        expect(got.status).toBe(1);
        expect(got.stderr).toContain('two commits');
        expect(ran(context.dir)).toBe(false);
    });

    test("turbo's run summary outlives the copy, named by the tested sha", () => {
        const { context, sha } = pushOf('script/a.ts');
        writeFileSync(
            join(context.repo, 'node_modules/.bin/turbo'),
            '#!/bin/sh\nmkdir -p .turbo/runs && echo "{}" > .turbo/runs/run.json\n',
        );
        const got = twin(
            context,
            `refs/heads/main ${sha} refs/heads/main ${context.head}\n`,
            logged(context),
        );
        expect(got.status, got.stderr).toBe(0);
        const kept = readdirSync(join(context.dir, 'state/turbo-runs'));
        expect(kept).toHaveLength(1);
        expect(kept[0]).toMatch(new RegExp(`-${sha.slice(0, 7)}.*\\.json$`));
    });

    test('a new branch with no origin/main to compare runs the twin', () => {
        const { context, sha } = pushOf('docs/a.md');
        twin(context, `refs/heads/lane/x ${sha} refs/heads/lane/x ${zeros}\n`);
        expect(tested(context.dir)).toBe(sha);
    });

    test('a local branch pushed to main runs the twin', () => {
        const { context, sha } = pushOf('script/a.ts');
        twin(
            context,
            `refs/heads/lane/x ${sha} refs/heads/main ${context.head}\n`,
        );
        expect(tested(context.dir)).toBe(sha);
    });

    test('main first with code and a tag second runs the twin', () => {
        const { context, sha } = pushOf('script/a.ts');
        twin(
            context,
            `refs/heads/main ${sha} refs/heads/main ${context.head}\nrefs/tags/v1 ${sha} refs/tags/v1 ${zeros}\n`,
        );
        expect(tested(context.dir)).toBe(sha);
    });

    test('a main push of only a pocket task, a memory path and a readme skips', () => {
        const { context, sha } = pushOfPaths([
            '_clio/pocket/tasks/pk-1.md',
            '_clio/memory/habit-x.md',
            'README.md',
        ]);
        const got = twin(
            context,
            `r ${sha} refs/heads/main ${context.head}\n`,
            logged(context),
        );
        expect(ran(context.dir)).toBe(false);
        expect(got.stdout).toContain('runner-twin: skipped');
        expect(lastRow(context.dir)[7]).toBe('test:twin:skipped');
    });

    test('a main push that moves code to a .md runs the twin', () => {
        const context = fixture();
        context.git('switch', '-q', 'codie/FRM-1-x');
        mkdirSync(join(context.repo, 'script/lib'), { recursive: true });
        writeFileSync(
            join(context.repo, 'script/lib/a.ts'),
            'export const a = 1;\n'.repeat(20),
        );
        context.git('add', '-A');
        context.git('commit', '-q', '-m', 'code');
        const base = context.git('rev-parse', 'HEAD');
        context.git('mv', 'script/lib/a.ts', 'docs-a.md');
        context.git('commit', '-q', '-m', 'archive it as a note');
        const sha = context.git('rev-parse', 'HEAD');
        context.git('switch', '-q', '-');
        twin(context, `r ${sha} refs/heads/main ${base}\n`);
        expect(tested(context.dir)).toBe(sha);
    });

    test('a main push of only a memory path that is no .md skips', () => {
        const { context, sha } = pushOf(
            'recipes/nurture-memory/scripts/memory-budgets.tsv',
        );
        twin(context, `r ${sha} refs/heads/main ${context.head}\n`);
        expect(ran(context.dir)).toBe(false);
    });

    test("a main push with code runs the push tasks through turbo, on the checkout's one cache", () => {
        const { context, sha } = pushOf('script/a.ts');
        twin(context, `r ${sha} refs/heads/main ${context.head}\n`);
        expect([
            argsOf(context.dir).trim(),
            readFileSync(join(context.dir, 'cache-dir'), 'utf8'),
        ]).toEqual([
            'run gate:test-gate-tools gate:test-x-go gate:test-sline gate:test-herdr gate:test-clio gate:test-mods gate:test-rest --continue --output-logs=errors-only --concurrency=2 --summarize',
            join(realpathSync(context.repo), '.turbo/cache'),
        ]);
    });

    test('a main push with a zero remote sha, nothing to compare, runs the twin', () => {
        const { context, sha } = pushOf('_clio/memory/habit-x.md');
        twin(context, `r ${sha} refs/heads/main ${zeros}\n`);
        expect(tested(context.dir)).toBe(sha);
    });

    test('tests the commit the hook names, not the checkout HEAD', () => {
        const context = fixture();
        const got = twin(
            context,
            `refs/heads/codie/FRM-1-x ${context.pushed} refs/heads/main ${zeros}\n`,
        );
        expect(got.status, got.stderr).toBe(0);
        expect(tested(context.dir)).toBe(context.pushed);
    });

    test('a red at push logs its ref, its commit, its exit and its remote sha', () => {
        const { context, sha } = pushOf('script/a.ts');
        writeFileSync(
            join(context.repo, 'node_modules/.bin/turbo'),
            '#!/bin/sh\nexit 4\n',
        );
        const got = twin(
            context,
            `refs/heads/codie/FRM-1-x ${sha} refs/heads/main ${context.head}\n`,
            logged(context),
        );
        expect(got.status).toBe(4);
        const row = lastRow(context.dir);
        expect(row.slice(2, 4)).toEqual(['push', 'refs/heads/main']);
        expect(sha.startsWith(row[4] ?? 'none')).toBe(true);
        expect(row.slice(6)).toEqual(['4', 'test:twin', '-', context.head]);
    });

    test('a sha-named push logs its remote ref', () => {
        const context = fixture();
        const got = twin(
            context,
            `${context.pushed} ${context.pushed} refs/heads/main ${zeros}\n`,
            logged(context),
        );
        expect(got.status, got.stderr).toBe(0);
        expect(lastRow(context.dir).slice(2, 4)).toEqual([
            'push',
            'refs/heads/main',
        ]);
    });

    test.each([
        ['no stdin', () => []],
        ['a named commit', (pushed: string) => [pushed]],
    ])('a hand run with %s logs other and unnamed', (_name, args) => {
        const context = fixture();
        const state = join(context.dir, 'state');
        const got = twin(
            context,
            '',
            { VITEST: '', X_STATE: state },
            args(context.pushed),
        );
        expect(got.status, got.stderr).toBe(0);
        const row = readFileSync(join(state, 'gate-steps.log'), 'utf8')
            .trimEnd()
            .split('\t');
        expect(row.slice(2, 4)).toEqual(['other', 'unnamed']);
    });

    test('a deleted branch on stdin skips, its ref logged', () => {
        const context = fixture();
        const got = twin(
            context,
            `(delete) ${zeros} refs/heads/gone ${context.head}\n`,
            logged(context),
        );
        expect(got.status, got.stderr).toBe(0);
        expect(ran(context.dir)).toBe(false);
        expect(lastRow(context.dir).slice(3, 4)).toEqual(['refs/heads/gone']);
    });

    test('no stdin tests HEAD', () => {
        const context = fixture();
        const got = twin(context, '');
        expect(got.status, got.stderr).toBe(0);
        expect(tested(context.dir)).toBe(context.head);
    });

    test('an argument wins over stdin', () => {
        const context = fixture();
        twin(
            context,
            `refs/heads/x ${context.head} refs/heads/x ${zeros}\n`,
            {},
            [context.pushed],
        );
        expect(tested(context.dir)).toBe(context.pushed);
    });

    test('its clone sits in TMPDIR, and is gone at exit', () => {
        const context = fixture();
        const scratch = join(context.dir, 'scratch');
        mkdirSync(scratch);
        writeFileSync(
            join(context.repo, 'node_modules/.bin/turbo'),
            `#!/bin/sh\nls "${scratch}" >"${context.dir}/during"\n`,
        );
        const got = twin(context, '', { TMPDIR: scratch });
        expect(got.status, got.stderr).toBe(0);
        expect(readFileSync(join(context.dir, 'during'), 'utf8')).toContain(
            'runner-twin.',
        );
        expect(readdirSync(scratch)).toEqual([]);
    });

    test("a hook's GIT_DIR never reaches the clone or its tests", () => {
        const context = fixture();
        const got = twin(context, '', { GIT_DIR: join(context.repo, '.git') });
        expect(got.status, got.stderr).toBe(0);
        expect(readFileSync(join(context.dir, 'git-dir'), 'utf8')).toBe(
            'unset',
        );
        const head = execFileSync('git', ['rev-parse', 'HEAD'], {
            cwd: context.repo,
            encoding: 'utf8',
            env: gitEnv(),
            timeout: 10_000,
        }).trim();
        expect(head).toBe(context.head);
    });
});
