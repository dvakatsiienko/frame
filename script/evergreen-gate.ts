/**
 * evergreen-gate — is every surface current after the wednesday round? frame and bytes npm,
 * x/go and sline go modules fail it; brew and uv only inform. holds come from the renovate
 * configs, majors wait for the major round, a release younger than the preset's
 * minimumReleaseAge is skipped.
 */
import { homedir } from 'node:os';
import { join } from 'node:path';

import { evergreenGate } from './lib/evergreen-gate.ts';

const result = await evergreenGate({
    exec: run,
    now: new Date(),
    roots: {
        bytes: join(homedir(), 'projects/bytes'),
        frame: join(import.meta.dirname, '..'),
    },
});
for (const reportLine of result.lines) console.log(reportLine);
process.exit(result.code);

async function run(cmd: string, args: string[], cwd: string) {
    try {
        const child = Bun.spawn([cmd, ...args], {
            cwd,
            env: { ...process.env, HOMEBREW_NO_AUTO_UPDATE: '1' },
            stderr: 'ignore',
        });
        const stdout = await new Response(child.stdout).text();
        return { code: await child.exited, stdout };
    } catch {
        // a tool off the PATH: bun throws where node's execFile handed back an error
        return { code: 1, stdout: '' };
    }
}
