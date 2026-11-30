import { homedir } from 'node:os';
import path from 'node:path';

import { findPaneTerminal } from '../../crew-adviser/scripts/lib.ts';

if (process.argv.length > 2) {
    console.error("helga:stop — stop helga's herdr pane; takes no arguments");
    process.exit(2);
}

const cwd = path.join(homedir(), '.local/state/helga');

// a pane helga is a herdr terminal; a --bg one (a groom booted her without the pane setting) is a cc background session
const address = findPaneTerminal(cwd);
// no claude on the PATH reads as no background helga, as node's spawnSync did
const listed = Bun.which('claude')
    ? Bun.spawnSync(['claude', 'agents', '--json'])
    : undefined;
const bgIds: string[] = listed?.success
    ? JSON.parse(listed.stdout.toString())
          .filter(
              (agent: BackgroundAgent) =>
                  agent.kind === 'background' && agent.cwd === cwd,
          )
          .map((agent: BackgroundAgent) => agent.sessionId.slice(0, 8))
    : [];

if (!address && bgIds.length === 0) {
    console.log('no helga live');
    process.exit(0);
}
const stops: [string, string[]][] = [
    ...(address ? [['hc', ['kill', address]] as [string, string[]]] : []),
    ...bgIds.map((id): [string, string[]] => ['claude', ['stop', id]]),
];
for (const [cmd, cmdArgs] of stops) {
    const run = Bun.spawnSync([cmd, ...cmdArgs]);
    if (!run.success) {
        console.error(
            `${cmd} ${cmdArgs.join(' ')} failed: ${(run.stderr.toString() || run.stdout.toString()).trim()}`,
        );
        process.exit(1);
    }
    console.log(`helga stopped (${cmd} ${cmdArgs.join(' ')})`);
}

/* Types */

interface BackgroundAgent {
    cwd: string;
    kind: string;
    sessionId: string;
}
