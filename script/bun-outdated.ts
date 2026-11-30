/**
 * bun-outdated — `bun outdated` folded for a human, run as `bno` in any bun repo: one line per
 * package that has a newer release, its workspaces joined. no arguments → `-r`, every workspace;
 * any arguments go to `bun outdated` as they are (`bno -g`, `bno --filter cv`).
 */
import { spawnSync } from 'node:child_process';

import {
    foldOutdated,
    formatOutdated,
    parseOutdated,
} from './lib/bun-outdated.ts';

const args = process.argv.slice(2);
const out = spawnSync('bun', ['outdated', ...(args.length ? args : ['-r'])], {
    encoding: 'utf8',
    stdio: ['inherit', 'pipe', 'inherit'],
});
if (out.error) {
    console.error(`bno: ${out.error.message}`);
    process.exit(1);
}
if (out.status !== 0) {
    process.stdout.write(out.stdout);
    process.exit(out.status ?? 1);
}
const rows = foldOutdated(parseOutdated(out.stdout));
for (const line of formatOutdated(rows, process.stdout.isTTY))
    console.log(line);
