// FRM-727 exit 3: run 4's push rows replayed through the quiet gate's own rules, the projected share that needed no turn;
// `bun home/.claude/plugin-x/mods/quiet-push-replay.ts <messages tsv>`, a row it cannot project named with why

import { readFileSync } from 'node:fs';

// the mod's own rules, never a copy; a computed path keeps this scripts' typecheck out of the mod's engine-typed graph
const rules: string = './x-mod-stash/hooks/quiet.ts';
const { isAsking, isNeedingClio, isRoundVerdict, quietPush, quietTag } =
    (await import(rules)) as {
        isAsking: (text: string) => boolean;
        isNeedingClio: (text: string, from?: string) => boolean;
        isRoundVerdict: (text: string) => boolean;
        quietPush: (body: string) => string | undefined;
        quietTag: (body: string) => string;
    };

const LANE_MEMBERS: ReadonlySet<string> = new Set(['codie', 'sixth-sense']);
const ROUND_CAP_LINE = /^\[escalate\] round \d+ of /;
const path = process.argv[2];
if (!path) {
    console.error(
        'usage: bun home/.claude/plugin-x/mods/quiet-push-replay.ts <messages tsv>',
    );
    process.exit(2);
}
const [head = '', ...lines] = readFileSync(path, 'utf8').trim().split('\n');
const cols = head.split('\t');
const at = (row: string[], col: string) => row[cols.indexOf(col)] ?? '';

let pushes = 0;
let needless = 0;
const unprojected: string[] = [];
for (const row of lines.map((l) => l.split('\t'))) {
    if (at(row, 'arrival') !== 'push') continue;
    const text = at(row, 'head');
    const sender = at(row, 'sender');
    const isLane = LANE_MEMBERS.has(sender);
    if (ROUND_CAP_LINE.test(text)) {
        unprojected.push(
            `#${at(row, 'id')} a round-cap escalate: the round rows carry no plan step`,
        );
        continue;
    }
    const projected =
        quietPush(text) !== undefined ||
        (isLane && isRoundVerdict(text)) ||
        (isLane && isAsking(text)) ||
        isNeedingClio(text, at(row, 'name'))
            ? 'push'
            : sender === 'codie' && quietTag(text) === 'done'
              ? undefined
              : 'ride';
    if (!projected) {
        unprojected.push(
            `#${at(row, 'id')} a codie's [done]: its chunk's open steps are not in the row`,
        );
        continue;
    }
    if (projected === 'ride') continue;
    pushes++;
    if (at(row, 'verdict') !== 'needed') needless++;
}
const share = pushes ? ((100 * needless) / pushes).toFixed(1) : '0';
console.log(
    `projected pushes: ${pushes}, needing no turn: ${needless} (${share} %)`,
);
console.log(
    'not modelled: the all-parked wake (no registry in the rows); heads cut at 150 chars, so a question past them reads as none',
);
for (const u of unprojected) console.log(`not projected: ${u}`);
