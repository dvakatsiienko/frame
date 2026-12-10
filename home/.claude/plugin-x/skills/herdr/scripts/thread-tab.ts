// a `hc run --no-parent` thread starts paneless, and herdr's agents list skips it until it has a tab. herdr puts a terminal
// in the tab its labels name, and a tab id it does not know becomes a new tab, last in its space, with his focus untouched
// (herdr's guide § labels; live on 0.1.21, 2026-12-10). `terminal.keep` is never used: it selects its new tab and puts it
// right after his focused one, so ⌘2 stopped reaching his second thread (FRM-723:W25)
export function keepThreadInTab(terminal: string, name: string) {
    const spaces = windowSpaces();
    const tab =
        spaces
            .flatMap((s) => s.tabs)
            .find((t) => t.terminals.some((p) => p.terminal === terminal))
            ?.id ?? newLastTab(terminal, spaces);
    // the window learns of a new tab ~0.2 s after the label, so a rename is retried for up to 4 s
    const isNamed =
        tab && retry(['do', 'tab.rename', JSON.stringify({ id: tab, name })]);
    if (tab && !isNamed)
        console.error(`tab ${tab} is ${terminal}'s, but it took no name`);
    return tab;
}

export function parseThreadTabArgs(argv: string[]) {
    const [terminal, name, ...rest] = argv;
    if (!terminal || !name || rest.length > 0) return null;
    return { name, terminal };
}

function windowSpaces(): WindowSpace[] {
    const listed = retry(['ls']);
    return listed ? JSON.parse(listed.stdout.toString()).spaces : [];
}

function newLastTab(terminal: string, spaces: WindowSpace[]) {
    const space = spaces.find((s) => s.active) ?? spaces[0];
    if (!space) return null;
    const tab = `tb${crypto.randomUUID().replaceAll('-', '')}`;
    const done = Bun.spawnSync(
        [
            'hc',
            'label',
            terminal,
            `herdr.space=${space.id}`,
            `herdr.tab=${tab}`,
        ],
        { stderr: 'ignore' },
    );
    return done.success ? tab : null;
}

function retry(args: string[]) {
    for (let tries = 20; tries > 0; tries--) {
        const done = Bun.spawnSync(['herdr-app', ...args], {
            stderr: 'ignore',
        });
        if (done.success) return done;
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

/* Types */

type WindowSpace = {
    active: boolean;
    id: string;
    tabs: { id: string; terminals: { terminal: string }[] }[];
};
