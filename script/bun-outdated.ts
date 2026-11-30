/**
 * bun-outdated — `bun outdated` folded for a human, run as `bno` in any bun repo: one line per
 * package that has a newer release, its workspaces joined. no arguments → `-r`, every workspace;
 * any arguments go to `bun outdated` as they are (`bno -g`, `bno --filter cv`).
 */
import {
    foldOutdated,
    formatOutdated,
    parseOutdated,
} from './lib/bun-outdated.ts';

const args = process.argv.slice(2);
const out = Bun.spawnSync(
    [process.execPath, 'outdated', ...(args.length ? args : ['-r'])],
    { stderr: 'inherit', stdin: 'inherit' },
);
const stdout = out.stdout.toString();
if (!out.success) {
    process.stdout.write(stdout);
    process.exit(out.exitCode || 1);
}
const rows = foldOutdated(parseOutdated(stdout));
for (const line of formatOutdated(rows, process.stdout.isTTY))
    console.log(line);
