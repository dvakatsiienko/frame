/**
 * bun-outdated — `bun outdated` folded for a human, run as `bno` in any bun repo: one line per
 * package that has a newer release, its workspaces joined. no arguments → `-r`, every workspace;
 * any arguments go to `bun outdated` as they are (`bno -g`, `bno --filter cv`); a release still in
 * its release-age wait is hidden, `--all` shows it marked ⭐.
 */
import {
    foldOutdated,
    formatOutdated,
    parseOutdated,
} from './lib/bun-outdated.ts';

const showWaiting = process.argv.includes('--all');
const args = process.argv.slice(2).filter((arg) => arg !== '--all');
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
const shown = showWaiting ? rows : rows.filter((row) => !row.isAgeHeld);
for (const line of formatOutdated(
    shown,
    process.stdout.isTTY,
    rows.length - shown.length,
))
    console.log(line);
