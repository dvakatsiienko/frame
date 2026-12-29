// FRM-727: a comms run's rows replayed through the quiet gate's own rules: the share of pushes that needed no turn, and with
// `--before <an older quiet.ts>` what a change of the rules moves, both ways;
// `bun home/.claude/plugin-x/mods/quiet-push-replay.ts <messages tsv> [--before <quiet.ts>]`, a row it cannot judge named with
// why. a `text` column (json, the whole message) is read before `head`, which is cut

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

type Rules = {
  isAsking:       (text: string) => boolean;
  isNeedingClio:  (text: string, from?: string) => boolean;
  isRoundVerdict: (text: string) => boolean;
  quietPush:      (body: string) => string | undefined;
  quietTag:       (body: string) => string;
};
type Lands = 'push' | 'soon' | 'ride';

// a sender by its role, or by the badge its thread's name carries
const CODIE = /^codie$|🔧/u;
const LANE_MEMBER = /^(?:codie|sixth-sense)$|🔧|🔎/u;
const ROUND_CAP_LINE = /^\[escalate\] round \d+ of /;
// the short wait of a held line that needs her: read sooner, it rode a turn of hers and starts none
const SOON_S = 120;
const { positionals, values } = parseArgs({
  allowPositionals: true,
  options:          { before: { type: 'string' } },
});
const [ path ] = positionals;
if (!path) {
  console.error(
    'usage: bun home/.claude/plugin-x/mods/quiet-push-replay.ts <messages tsv> [--before <quiet.ts>]',
  );
  process.exit(2);
}
// the mod's own rules, never a copy; a computed path keeps this scripts' typecheck out of the mod's engine-typed graph
const rulesOf = async (file: string) => (await import(file)) as Rules;
const now = await rulesOf(`${ import.meta.dir }/x-mod-stash/hooks/quiet.ts`);
const before = values.before && (await rulesOf(resolve(values.before)));
const [ head = '', ...lines ] = readFileSync(path, 'utf8').trim().split('\n');
const cols = head.split('\t');
const at = (row: string[], col: string) => row[ cols.indexOf(col) ] ?? '';
const landsBy = (r: Rules, row: string[], text: string): Lands => {
  const isLane = LANE_MEMBER.test(at(row, 'sender'));
  if (
    r.quietPush(text) !== undefined ||
    (isLane && (r.isRoundVerdict(text) || r.isAsking(text)))
  )
    return 'push';

  return r.isNeedingClio(text, at(row, 'name') || at(row, 'sender'))
    ? 'soon'
    : 'ride';
};
const RANK = { push: 0, ride: 2, soon: 1 } as const;
const share = (n: number, of: number) =>
  `${ n } of ${ of } (${ of ? ((100 * n) / of).toFixed(1) : '0' } %)`;

const run = { needless: 0, pushes: 0 };
let pushes = 0;
let needless = 0;
const cut: string[] = [];
const unprojected: string[] = [];
const earlier: string[] = [];
const later: string[] = [];
const woken = { needed: [] as string[], needless: [] as string[] };

for (const row of lines.map((l) => l.split('\t'))) {
  const whole = at(row, 'text');
  const text = whole ? (JSON.parse(whole) as string) : at(row, 'head');
  const id = `#${ at(row, 'id') }`;
  if (!whole) cut.push(id);
  const lands = landsBy(now, row, text);
  const isNeeded = at(row, 'verdict') === 'needed';
  if (before) {
    const was = landsBy(before, row, text);
    if (RANK[ lands ] > RANK[ was ])
      later.push(`${ id }${ isNeeded ? ' needed' : '' }`);
    if (RANK[ lands ] < RANK[ was ]) {
      earlier.push(id);
      if (
        at(row, 'arrival') === 'held' &&
        Number(at(row, 'read_wait_s')) > SOON_S
      )
        woken[ isNeeded ? 'needed' : 'needless' ].push(id);
    }
  }
  if (at(row, 'arrival') !== 'push') continue;
  run.pushes++;
  if (!isNeeded) run.needless++;
  if (ROUND_CAP_LINE.test(text)) {
    unprojected.push(
      `${ id } a round-cap escalate: the round rows carry no plan step`,
    );
    continue;
  }
  if (lands === 'ride') {
    unprojected.push(
      CODIE.test(at(row, 'sender')) && now.quietTag(text) === 'done'
        ? `${ id } a codie's [done]: its chunk's open steps are not in the row`
        : `${ id } no words of its own push it: an answer to her question, or a parked lane's`,
    );
    continue;
  }
  pushes++;
  if (!isNeeded) needless++;
}
console.log(
  `the run's own pushes needing no turn: ${ share(run.needless, run.pushes) }`,
);
console.log(`of those the rules' words explain: ${ share(needless, pushes) }`);
if (before) {
  console.log(`later than before: ${ later.length } ${ later.join(' ') }`);
  console.log(`earlier than before: ${ earlier.length } ${ earlier.join(' ') }`);
  console.log(
    `held lines read past 2 min that now start a turn, if she sat idle: ${ woken.needed.length } needed ${ woken.needed.join(' ') }; ${ woken.needless.length } not ${ woken.needless.join(' ') }`,
  );
  console.log(
    `the run's own with those, needing no turn: ${ share(run.needless + woken.needless.length, run.pushes + woken.needed.length + woken.needless.length) }`,
  );
}
if (cut.length)
  console.log(`read by a cut head alone: ${ cut.length } ${ cut.join(' ') }`);
console.log(`not projected: ${ unprojected.length }`);

for (const u of unprojected) console.log(`- ${ u }`);
