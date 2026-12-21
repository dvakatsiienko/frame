/**
 * jev:test — the fixture suite of every jev flow. one jsonl per flow in `shelf/jev/fixtures/`,
 * a line = the state jev sees + the lane clio gave. run before a criterion changes and at the
 * halt; a criterion edit that lowers a flow's precision is refused. usage: bun run jev:test [flow…]
 */

/* Core */
import { readFileSync } from 'node:fs';

/* Instruments */
import { JevBudgetError, judge } from './lib/jev.ts';
import { laneCells, printTable } from './lib/jev-print.ts';
import { inboxQuestions } from './lib/jev-questions.ts';
import { bold, dim, gb, rb } from './lib/print.ts';

// this tree's fixtures, so a worktree measures its own edits
const FIXTURES = new URL(
    '../home/.claude/shelf/jev/fixtures/',
    import.meta.url,
);

const flows = {
    'inbox-lanes': { answer: 'lane', questions: inboxQuestions },
} as const;

const args = process.argv.slice(2);
const unknown = args.filter((a) => !(a in flows));
if (unknown.length) {
    console.error(
        `unknown flow: ${unknown.join(', ')} — flows: ${Object.keys(flows).join(', ')}`,
    );
    process.exit(2);
}
const names = (
    args.length ? args.filter((a) => a in flows) : Object.keys(flows)
) as FlowName[];

let failed = false;
for (const name of names) {
    const flow = flows[name];
    const fixtures = readFixtures<Fixture>(name);
    const byLane: Record<string, { hit: number; total: number }> = {};
    console.log(`\n${bold(name)} ${dim(`· ${fixtures.length} fixtures`)}`);
    const rows: string[][] = [];
    for (const fx of fixtures) {
        const res = await judge(fx.state, flow.questions).catch(budgetExit);
        const lane = res.answers[flow.answer];
        const hit = lane.choice === fx.expect;
        const tally = byLane[fx.expect] ?? { hit: 0, total: 0 };
        byLane[fx.expect] = {
            hit: tally.hit + (hit ? 1 : 0),
            total: tally.total + 1,
        };
        const text = String(Object.values(fx.state)[0]);
        rows.push([
            hit ? '✅' : '❌',
            ...laneCells(
                lane.choice,
                lane.confidence,
                lane.probabilities,
                hit ? text : `${bold(`want ${fx.expect}`)}  ${text}`,
                70,
            ),
        ]);
    }
    printTable(rows);
    const total = Object.values(byLane).reduce((n, t) => n + t.total, 0);
    const hits = Object.values(byLane).reduce((n, t) => n + t.hit, 0);
    const perLane = Object.entries(byLane)
        .map(([l, t]) => `${l} ${t.hit}/${t.total}`)
        .join('  ');
    const paint = hits === total ? gb : rb;
    console.log(`${paint(bold(`${hits}/${total}`))}  ${dim(perLane)}`);
    if (hits < total) failed = true;
}
process.exit(failed ? 1 : 0);

// over the budget or a 402: one line and exit 2, never a replay dying halfway in a stack trace
function budgetExit(e: unknown): never {
    if (!(e instanceof JevBudgetError)) throw e;
    console.error(e.message);
    process.exit(2);
}

function readFixtures<T>(name: string) {
    return readFileSync(new URL(`${name}.jsonl`, FIXTURES), 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((l) => JSON.parse(l) as T);
}

/* Types */
type FlowName = keyof typeof flows;
type Fixture = {
    state: Record<string, string>;
    expect: string;
};
