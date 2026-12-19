import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test, vi } from 'vitest';

vi.mock('gpui-base', () => ({ h_flex: () => null, v_flex: () => null }));
vi.mock('gpui-kit', () => ({
    div: () => null,
    image: () => null,
    svg: () => null,
}));
const run = vi.fn();
vi.mock('herdr', () => ({ run }));

const {
    focusThread,
    liveClioOf,
    mainClioOf,
    pictureSize,
    START_CLIO,
    startFailure,
} = await import('./opening-view.js');

describe('the opening picture', () => {
    test('keeps T10s 760 × 430 in a roomy area', () => {
        expect(pictureSize({ height: 900, width: 1200 })).toEqual({
            height: 430,
            width: 760,
        });
    });

    test('shrinks by its ratio in a narrow area, 24 px of air each side', () => {
        expect(pictureSize({ height: 900, width: 428 })).toEqual({
            height: 215,
            width: 380,
        });
    });
});

describe('main clio', () => {
    const agent = (tab_name: string) => ({
        address: `t:${tab_name}`,
        tab_name,
    });

    test('is the tab clio-start names', () => {
        expect(mainClioOf([agent('🪼 tilde'), agent('🦉 clio')])?.address).toBe(
            't:🦉 clio',
        );
    });

    test('is never a wing', () => {
        expect(mainClioOf([agent('🦉🪽 clio: wing 2')])).toBeNull();
    });
});

describe('a clio already running', () => {
    // two rows of `hc ls --json` as it printed them on 17 Dec
    const listed = (name: string, state = 'live') =>
        JSON.stringify({
            hidden_finished: 8,
            terminals: [
                { address: 't1n7', name: 'tilde', state: 'live' },
                { address: 't1n5', name, state },
            ],
        });

    test('is found by her hc name, with a tab or none', () => {
        expect(liveClioOf(listed('clio'))).toBe('t1n5');
    });

    test('is not a wing', () => {
        expect(liveClioOf(listed('wing-2'))).toBeNull();
    });

    test('is not a clio that ended', () => {
        expect(liveClioOf(listed('clio', 'exited'))).toBeNull();
    });
});

describe('going to clio', () => {
    test('focuses the pane showing her terminal, by the argument herdr reads', () => {
        focusThread('t1n5');
        expect(run).toHaveBeenCalledWith('pane.focus', { terminal: 't1n5' });
    });
});

describe('a start from the button', () => {
    // a stand-in bun on PATH, so the real clio-start never runs
    const press = (body: string) => {
        const bin = mkdtempSync(join(tmpdir(), 'opening-start-'));
        writeFileSync(join(bin, 'bun'), `#!/bin/sh\n${body}\n`, {
            mode: 0o755,
        });
        const out = spawnSync('sh', START_CLIO, {
            encoding: 'utf8',
            env: { ...process.env, PATH: `${bin}:${process.env.PATH}` },
            timeout: 10_000,
        });
        rmSync(bin, { recursive: true });
        return out;
    };

    // bsd script(1) takes its command as arguments, linux's only through -c, and herdr runs on the mac alone
    test.runIf(process.platform === 'darwin')(
        'gives clio-start a terminal and its own exit code',
        () => {
            const out = press('[ -t 0 ] && echo "tty $*"; exit 3');
            expect(out.stdout).toContain('tty run clio:start');
            expect(out.status).toBe(3);
        },
    );

    test('tells clio-start’s own line, never bun’s under it', () => {
        expect(
            startFailure({
                code: 1,
                stderr: '',
                stdout: '$ ./clio-start.sh\r\nclio-start: no session\r\nerror: script "clio:start" exited with code 1\r\n',
            }),
        ).toBe('clio-start: no session');
        expect(startFailure({ code: 4, stderr: '', stdout: '' })).toBe(
            'clio-start ended with 4',
        );
    });
});
