import {
    clearHot,
    fail,
    findPaneTerminal,
    findSession,
    isAlive,
    readState,
    stashModOf,
    storeOf,
    userPluginDirs,
    writeState,
} from './lib.ts';

if (process.argv.length > 2) {
    fail(
        'crow:stop — stop the live crow and switch its 🔥 off; takes no arguments',
    );
}

const running = findSession();
if (!running) {
    console.log('no crow live');
    process.exit(0);
}
const stash = stashModOf(userPluginDirs());
const store = stash && storeOf(stash.name);
// a pane crow has no job id but takes a cli entrypoint: its herdr terminal is killed
if (!running.jobId && running.entrypoint === 'cli') {
    const address = findPaneTerminal(running.cwd);
    if (!address)
        fail(
            `crow pid ${running.pid} is a cli session, but no herdr terminal matches cwd ${running.cwd}`,
        );
    runOrFail(['hc', 'kill', address]);
    if (store) clearHot(store, running.sessionId);
    console.log(`crow stopped (herdr terminal ${address})`);
    process.exit(0);
}
// a desktop tab has no job id: claude stop cannot reach it, and the tab is dima's to close
if (!running.jobId) {
    if (store) clearHot(store, running.sessionId);
    console.log(
        `crow is a desktop tab (pid ${running.pid}): 🔥 off, the tab stays for dima`,
    );
    process.exit(0);
}
const handle = running.jobId;
runOrFail(['claude', 'stop', handle]);

if (store) clearHot(store, running.sessionId);
writeState({ ...readState(), jobId: undefined });

// the registry entry goes before the process does (measured: ~2 s)
for (let i = 0; i < 20 && isAlive(running.pid); i++) {
    await new Promise((done) => setTimeout(done, 500));
}
if (isAlive(running.pid)) {
    fail(
        `crow pid ${running.pid} still alive 10 s after claude stop ${handle}`,
    );
}
console.log(`crow stopped (job ${handle})`);

function runOrFail(command: string[]) {
    let run: ReturnType<typeof Bun.spawnSync>;
    try {
        run = Bun.spawnSync(command);
    } catch (error) {
        fail(`cannot run ${command[0]}: ${(error as Error).message}`);
    }
    if (!run.success)
        fail(
            `${command.join(' ')} failed: ${(run.stderr?.toString() || run.stdout?.toString() || '').trim()}`,
        );
}
