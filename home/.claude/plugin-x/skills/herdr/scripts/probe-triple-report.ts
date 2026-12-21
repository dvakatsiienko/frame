import { spawnSync } from 'node:child_process';
import {
    cpSync,
    existsSync,
    mkdirSync,
    readFileSync,
    writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { PROBE_HOME } from './probe-window.ts';

// whether herdr tells a triple click's words beside ten other panes (herdr-app#1640): run at every herdr upgrade, in a
// minute dima is away, since it clicks with the real pointer. «herdr reports» is the signal to remove the chat's
// TRIPLE_COPY_UNTIL workaround
const HERE = import.meta.dirname;
const LOG = join(PROBE_HOME, 'data/probe-triple.jsonl');
const LAYOUT = join(PROBE_HOME, 'data/probe-triple-layout.json');
const OTHER_PANES = 10;
// the second paragraph and an empty spot, in the probe window's points
const PARAGRAPH = ['317', '100'];
const EMPTY = ['300', '500'];

const HELP = `probe-triple-report — does herdr tell a triple click's words beside ${OTHER_PANES} other panes? (herdr-app#1640)

  bun probe-triple-report.ts        launch the probe, triple click a paragraph, close; the real pointer, so only in a
                                    minute dima is away
exit 0: herdr stays silent, the chat's workaround is still needed · 1: herdr reports, remove TRIPLE_COPY_UNTIL's
workaround · 2: invalid, the triple click never reached the paragraph`;

type Line = {
    at: number;
    what: string;
    clicks?: number;
    words?: string | null;
};

/** what the probe's log says of its triple click */
export function tripleVerdict(lines: Line[]) {
    const triple = lines.findLast((l) => l.what === 'press' && l.clicks === 3);
    if (!triple) return 'invalid' as const;
    // the paragraph's own words: a double click's word told late would read as a triple fixed
    const isReported = lines.some(
        (l) =>
            l.what === 'report' &&
            l.at >= triple.at &&
            Boolean(l.words?.startsWith('Second paragraph')),
    );
    return isReported ? ('reports' as const) : ('silent' as const);
}

function probe(...args: string[]) {
    const done = spawnSync('bun', [join(HERE, 'probe-window.ts'), ...args], {
        encoding: 'utf8',
    });
    if (done.status !== 0)
        throw new Error(
            `probe-window ${args[0]}: ${done.stderr || done.stdout}`,
        );
    return done.stdout;
}

// a toast of his threads reads as a dialog for a few seconds, and his hands must rest 30 s: a refused click waits
function clickOnceClear(...args: string[]) {
    for (let left = 10; ; left--)
        try {
            probe('click', ...args);
            return;
        } catch (error) {
            if (!left || !String(error).includes('refused:')) throw error;
            spawnSync('sleep', ['4']);
        }
}

function main(argv: string[]) {
    if (argv.length) {
        console.log(HELP);
        return argv.includes('--help') ? 0 : 2;
    }
    cpSync(join(HERE, 'probe-triple'), join(PROBE_HOME, 'mods/probe-triple'), {
        recursive: true,
    });
    mkdirSync(dirname(LOG), { recursive: true });
    writeFileSync(LOG, '');
    writeFileSync(
        LAYOUT,
        JSON.stringify({
            children: [
                {
                    content: { mod: 'probe-triple' },
                    id: 'probe-triple',
                    size: { px: 640 },
                    type: 'block',
                },
                ...Array.from({ length: OTHER_PANES }, (_, i) => ({
                    content: { mod: 'files' },
                    id: `files-${i}`,
                    size: { weight: 1 },
                    type: 'block',
                })),
            ],
            id: 'root',
            type: 'row',
        }),
    );
    probe('launch', '--layout', LAYOUT, '--at', '0,40,1500,950');
    let tab = '';
    try {
        spawnSync('sleep', ['5']);
        // a click goes only while a tab this run made has the focus
        const tabArgs = { argv: ['/bin/sleep', '120'], name: 'probe-triple' };
        tab = JSON.parse(probe('do', 'tab.new', JSON.stringify(tabArgs))).tab;
        spawnSync('sleep', ['2']);
        clickOnceClear(...EMPTY, 'left', '1');
        spawnSync('sleep', ['1']);
        clickOnceClear(...PARAGRAPH, 'left', '3');
        spawnSync('sleep', ['1.5']);
    } finally {
        if (tab)
            probe(
                'do',
                'tab.close',
                '--expect',
                tab,
                JSON.stringify({ id: tab }),
            );
        probe('close');
    }
    const lines = existsSync(LOG)
        ? readFileSync(LOG, 'utf8')
              .split('\n')
              .filter(Boolean)
              .map((l) => JSON.parse(l) as Line)
        : [];
    const verdict = tripleVerdict(lines);
    console.log(
        {
            invalid: 'invalid: the triple click never reached the paragraph',
            reports:
                'herdr reports a triple click beside 10 panes: remove the chat workaround (TRIPLE_COPY_UNTIL)',
            silent: 'herdr stays silent beside 10 panes: herdr-app#1640 holds, keep the workaround',
        }[verdict],
    );
    return { invalid: 2, reports: 1, silent: 0 }[verdict];
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href)
    try {
        process.exitCode = main(process.argv.slice(2));
    } catch (error) {
        // a crash must never read as exit 1, «remove the workaround»
        console.error(`invalid: ${String(error)}`);
        process.exitCode = 2;
    }
