import { beforeEach, describe, expect, test, vi } from 'vitest';

type Answer = { code?: number; stderr?: string; stdout?: string };
const herdr = vi.hoisted(() => ({
    answer: (_line: string): unknown => ({ code: 1 }),
    panes: [] as unknown[],
    ran: [] as string[],
}));
vi.mock('os', () => ({ default: { platform: () => 'darwin' } }));
vi.mock('herdr', () => ({
    appHome: () => '/app',
    exec: async (cmd: string, args: string[]) => {
        const line = [cmd, ...args].join(' ');
        herdr.ran.push(line);
        return {
            code: 0,
            stderr: '',
            stdout: '',
            ...(herdr.answer(line) as object),
        };
    },
    panes: () => herdr.panes,
}));

const { baseName, gitStatus, prsFor } = await import('./git.js');

/** each command that holds a key answers with it, the first match; any other fails */
const answers = (map: Record<string, Answer>) => {
    herdr.answer = (line) =>
        Object.entries(map).find(([part]) => line.includes(part))?.[1] ?? {
            code: 1,
            stderr: 'refused',
        };
};

beforeEach(() => {
    herdr.ran.length = 0;
    herdr.panes = [];
});

test('a folder’s name is its last part, dots resolved', () => {
    expect(baseName('/Users/me/frame/../bytes/./')).toBe('bytes');
});

describe('a repo’s status', () => {
    test('its branch, upstream, ahead and behind, and every changed file', async () => {
        answers({
            status: {
                stdout: '# branch.oid abc123\n# branch.head main\n# branch.upstream origin/main\n# branch.ab +2 -13\n1 .M N... a.js\n? new.txt\n\n',
            },
        });
        expect(await gitStatus('/r')).toEqual({
            ahead: 2,
            behind: 13,
            branch: 'main',
            dirty: 2,
            oid: 'abc123',
            upstream: 'origin/main',
        });
    });

    test('a branch with no upstream reads 0 and 0', async () => {
        answers({ status: { stdout: '# branch.head lane\n' } });
        expect(await gitStatus('/r')).toMatchObject({
            ahead: 0,
            behind: 0,
            upstream: null,
        });
    });

    test('a folder that is no repo, or a mac with no git, has none', async () => {
        answers({});
        expect(await gitStatus('/r')).toBeNull();
        herdr.answer = () => {
            throw new Error('no git');
        };
        expect(await gitStatus('/r')).toBeNull();
    });
});

describe('the pr of a branch', () => {
    // the origin is read once a folder, so each row has its own
    const github = (folder: string, pr: object | null) =>
        answers({
            'gh pr view': pr ? { stdout: JSON.stringify(pr) } : { code: 1 },
            'remote get-url': { stdout: `git@github.com:me/${folder}.git` },
        });
    const open = {
        headRefOid: 'abc',
        isDraft: false,
        number: 7,
        state: 'OPEN',
        title: 't',
        url: 'u',
    };
    const at = (folder: string, branch = 'lane', oid = 'abc') => [
        { branch, folder, oid },
    ];

    test('an open one, wherever the branch stands', async () => {
        github('/a', open);
        expect((await prsFor(at('/a', 'lane', 'zzz')))['/a|lane']?.pr).toEqual(
            expect.objectContaining({ head: 'abc', number: 7 }),
        );
    });

    test('a merged one only while the branch is still at its last commit', async () => {
        github('/b', { ...open, state: 'MERGED' });
        expect((await prsFor(at('/b')))['/b|lane']?.pr?.number).toBe(7);
        expect((await prsFor(at('/b', 'lane', 'new')))['/b|lane']?.pr).toBe(
            null,
        );
    });

    test('none for a branch with no pr, a detached head or a forge it does not know', async () => {
        github('/c', null);
        expect(await prsFor(at('/c'))).toEqual({ '/c|lane': { pr: null } });
        herdr.ran.length = 0;
        expect(await prsFor(at('/c', '(detached)'))).toEqual({
            '/c|(detached)': { pr: null },
        });
        expect(herdr.ran).toEqual([]);
        answers({ 'remote get-url': { stdout: 'git@codeberg.org:me/d.git' } });
        expect(await prsFor(at('/d'))).toEqual({ '/d|lane': { pr: null } });
        expect(herdr.ran.some((l) => l.startsWith('gh'))).toBe(false);
    });
});
