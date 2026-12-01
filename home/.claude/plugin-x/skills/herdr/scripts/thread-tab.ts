// a `hc run --no-parent` thread starts paneless, and herdr's agents list skips it until it has a tab. the window learns
// of a new terminal ~0.2 s after hc run returns, and the tab keep makes stays unknown to a rename for a moment more
// (probe 2026-11-10: keep ok on its 2nd try, a rename right after it «no tab»), so both steps retry for up to 4 s
// the keep selects the new tab; dima's focus goes back to the tab he was on
export function keepThreadInTab(terminal: string, name: string) {
    const was = focusedTab();
    const tab = retry(['terminal.keep', { place: 'tab', terminal }])?.tab;
    if (tab) retry(['tab.rename', { id: tab, name }]);
    if (tab && was && was !== tab) retry(['tab.select', { id: was }]);
    return tab ?? null;
}

export function parseThreadTabArgs(argv: string[]) {
    const [terminal, name, ...rest] = argv;
    if (!terminal || !name || rest.length > 0) return null;
    return { name, terminal };
}

function focusedTab(): string | null {
    const done = Bun.spawnSync(['herdr-app', 'status'], { stderr: 'ignore' });
    return done.success
        ? (JSON.parse(done.stdout.toString()).tab ?? null)
        : null;
}

function retry([command, args]: [string, Record<string, string>]) {
    for (let tries = 20; tries > 0; tries--) {
        const done = Bun.spawnSync(
            ['herdr-app', 'do', command, JSON.stringify(args)],
            { stderr: 'ignore' },
        );
        if (done.success) return JSON.parse(done.stdout.toString());
        Bun.sleepSync(200);
    }
    return null;
}

if (import.meta.main) {
    const args = parseThreadTabArgs(process.argv.slice(2));
    if (!args) {
        console.error("usage: bun thread-tab.ts <terminal> '<name>'");
        process.exit(2);
    }
    const tab = keepThreadInTab(args.terminal, args.name);
    if (!tab) {
        console.error(`no tab came back for terminal ${args.terminal}`);
        process.exit(1);
    }
    console.log(tab);
}
