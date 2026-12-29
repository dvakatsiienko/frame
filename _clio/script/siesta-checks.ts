// the siesta's mechanical checks in one run before the wishkeeper spawn (FRM-496): its output joins the brief, so
// wishkeeper spends its read on judgment, never on re-running a script
// usage: bun siesta-checks.ts --since <siesta-last stamp, or HH:MM today> — exits 0 when every section passes
import { spawnSync, type SpawnSyncReturns } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

import { lanePaceSection } from './lane-pace.ts';
import { readLaneAhead, readSignIssues, sealedAhead } from './sealed-ahead.ts';
import { staleNameLines } from './thread-names.ts';

const OUTPUT_LINES = 40;
const RUN_TIMEOUT_MS = 60_000;
// wish-cover's own exit when the tracker read fails: an outage, never a missed wish
const NOT_CHECKED = 2;
// the same drafts and wish line wish-cover-on-write.sh checks at write time
const DRAFT_NAME = /^(spec\.md|.*proposal.*\.md|.*review.*\.md)$/;
const WISH_LINE = /^wish: *\[?(?:PK|FRM|BYT)-\d+.*$/gim;
const DAY_MS = 24 * 60 * 60 * 1000;
// under 3 runs a p90 is one run's noise: «unmeasured», never green
const MIN_RUNS = 3;
// red past budget × 1.25, and never for a step whose whole-second rows wobble by a second or two
const BUDGET_SLACK = 1.25;
const BUDGET_FLOOR_S = 2;
// the projects whose nesting is kept honest, and the state types that count as closed
const NESTED_PROJECTS = /herdr|mods|cli/i;
const CLOSED_TYPES = [ 'completed', 'canceled' ];
// a capped page must not look complete: nestedTickets follows pageInfo until hasNextPage is false
const NESTED_QUERY = `query($after: String) { issues(first: 100, after: $after, filter: { team: { key: { eq: "FRM" } }, or: [{ parent: { null: false } }, { children: { length: { gt: 0 } } }] }) { pageInfo { hasNextPage endCursor } nodes { identifier state { name type } projectMilestone { id name } parent { identifier } project { name } } } }`;

function main(home: string, since: string) {
  const scripts = path.join(home, 'frame/_clio/script');
  const sections: Section[] = [
    script(scripts, 'pocket-check', 'pocket-check', []),
    // pocket-check runs offline and stays green beside a line whose ticket closed
    script(scripts, 'flyway homes', 'flyway-done', [ 'PK-349', '--check' ]),
    wishCover(home, scripts, since),
    orbitDrift(home),
    sealedAheadSection(home),
    nestedTickets(home),
    script(scripts, 'close net', 'close-net', []),
    script(scripts, 'tails', 'check-tails', []),
    script(scripts, 'reminders fired', 'check-reminders', []),
    script(scripts, 'helper count', 'count-helpers', [ '--since', since ]),
    auditCodie(home, since),
    gatesDrift(home),
    vmDown(home, since),
    fleetChromePages(home),
    gateBudget(home),
    retros(home),
    lanePaceSection(home, sinceDate(since).getTime() / 1000),
    partGrowth(home),
    threadNames(home),
    script(scripts, 'grades unnamed', 'comms-log-render', [ '--unnamed' ]),
    groomCheck(scripts),
    tildeLanes(home),
    unreadChanges(home),
  ];

  for (const s of sections)
    console.log(
      `## ${ s.name } · ${ s.status ?? `exit ${ s.exit }` }\n${ s.output.trimEnd() }\n`,
    );

  return sections.every((s) => s.exit === 0) ? 0 : 1;
}

function script(dir: string, name: string, file: string, args: string[]) {
  const out = spawnSync('bun', [ path.join(dir, `${ file }.ts`), ...args ], {
    cwd:      dir,
    encoding: 'utf8',
    timeout:  RUN_TIMEOUT_MS,
  });
  const lines = `${ out.stdout ?? '' }${ out.stderr ?? '' }`.trimEnd().split('\n');
  const cut = lines.length - OUTPUT_LINES;
  const output = [
    ...(cut > 0 ? [ `… ${ cut } lines cut, the last ${ OUTPUT_LINES } follow` ] : []),
    ...lines.slice(-OUTPUT_LINES),
  ].join('\n');

  return { exit: out.status ?? 1, name, output };
}

// whole, never cut to OUTPUT_LINES: the marking line at the end marks every find read, a cut one included
function unreadChanges(home: string) {
  const repo = path.join(home, 'frame');
  const out = spawnSync(
    'bun',
    [ path.join(repo, 'schedule/jobs/x-changedetector/watch-unread.ts') ],
    { cwd: repo, encoding: 'utf8', timeout: RUN_TIMEOUT_MS },
  );

  return unreadSection(out.status, out.stdout ?? '', out.stderr ?? '');
}

export function unreadSection(
  status: number | null,
  stdout: string,
  stderr: string,
): Section {
  const name = 'unread changes';
  const count = stdout.match(/^read to \d+ · unread (\d+) · broken \d+$/m)?.[ 1 ];
  if (status !== 0 || count === undefined)
    return couldNotRead(name, status, stderr);

  return {
    exit:   0,
    name,
    output: stdout.trimEnd(),
    status: Number(count) ? `${ count } unread` : undefined,
  };
}

// whole too: each red prompt and homeless W-line is a job of its own
function groomCheck(scripts: string) {
  const out = spawnSync(
    'bun',
    [ path.join(scripts, 'prompt-groom.ts'), '--day' ],
    { cwd: scripts, encoding: 'utf8', timeout: RUN_TIMEOUT_MS },
  );

  return groomSection(out.status, out.stdout ?? '', out.stderr ?? '');
}

// green only on the check's own 🟢 line: with linear unread it exits 0 and prints a 🟡 instead
export function groomSection(
  status: number | null,
  stdout: string,
  stderr: string,
): Section {
  const name = 'groom check';
  const isRed = status === 1 && /^🔴 /m.test(stdout);
  if (!isRed && !(status === 0 && /^🟢 /m.test(stdout)))
    return couldNotRead(name, status, stderr);

  return {
    exit:   isRed ? 1 : 0,
    name,
    output: `${ stdout }${ stderr }`.trimEnd(),
  };
}

// tilde's open asks and held pings, over every lane file that names tilde as its coordinator
function tildeLanes(home: string) {
  const lanes = path.join(home, '.local/state/x/lanes');
  const unreadable: string[] = [];
  const open = (
    existsSync(lanes) ? readdirSync(lanes, { withFileTypes: true }) : []
  )
    .filter((lane) => lane.isDirectory())
    .flatMap((lane) => {
      try {
        const text = readFileSync(
          path.join(lanes, lane.name, 'lane.md'),
          'utf8',
        );

        return /^coordinator:.*tilde/m.test(text)
          ? laneAsks(text).map((line) => `${ lane.name } · ${ line }`)
          : [];
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'ENOENT')
          unreadable.push(`could not read: ${ (e as Error).message }`);

        return [];
      }
    });

  return {
    exit:   0,
    name:   'tilde lanes',
    output: [ ...open, ...unreadable ].join('\n') || 'no open ask, no held ping',
    status: openStatus(open.length, unreadable.length),
  };
}

function openStatus(open: number, unreadable: number) {
  if (unreadable) return 'not checked';

  return open ? `${ open } open` : undefined;
}

// a lane file's `open asks:` and `held pings:`, on the key's line or as `- ` lines under it; «none …» is empty
export function laneAsks(text: string) {
  const found: string[] = [];
  let key: string | undefined;

  for (const line of text.split('\n')) {
    const head = line.match(/^(open asks|held pings):(.*)$/);
    if (head) key = head[ 1 ];
    else if (!line.startsWith('- ')) key = undefined;
    const value = (head ? (head[ 2 ] ?? '') : line.slice(2)).trim();
    if (key && value && !/^none\b/i.test(value)) found.push(`${ key }: ${ value }`);
  }

  return found;
}

// a source that gave no answer: said in the header and the body, never red and never a bare «exit 0»
function couldNotRead(
  name: string,
  status: number | null,
  stderr: string,
): Section {
  const lines = stderr.split('\n').filter((l) => l.trim());
  const why =
    lines.find((l) => /^(error|\w*Error):|^🟡/.test(l)) ??
    lines.at(-1) ??
    (status === null ? 'no answer in time' : `exit ${ status }, no summary line`);

  return {
    exit:   0,
    name,
    output: `could not read: ${ why }`,
    status: 'not checked',
  };
}

// a fleet part that cost him 3 turns in a day (FRM-590); size and fixes stay out on his word, 2026-11-25
function partGrowth(home: string) {
  const name = 'part growth';
  const out = spawnSync(
    path.join(home, '.local/bin/x'),
    [ 'fleet', 'growth', '--json' ],
    { encoding: 'utf8', timeout: RUN_TIMEOUT_MS },
  );
  try {
    const { crossings, parts, seeded } = JSON.parse(out.stdout).data as {
      crossings: { ask: string; trigger: string }[];
      parts:     number;
      seeded:    boolean;
    };
    const costly = crossings.filter((c) => c.trigger === 'turns (rough)');
    if (!costly.length)
      return {
        exit:   0,
        name,
        output: seeded
          ? `seeded ${ parts } parts, nothing to name yet`
          : `${ parts } parts, none cost him 3 turns in a day`,
      };

    return {
      exit:   1,
      name,
      output: [
        `🔴 ${ costly.length } part(s) cost him 3 turns in a day: each goes to orbit with its first W-line added`,
        ...costly.map((c) => c.ask),
      ].join('\n\n'),
    };
  } catch {
    return { exit: 0, name, output: '', status: 'not checked' };
  }
}

// a codie that skipped its contract before an edit; a verb that cannot answer reads «not checked», never red
function auditCodie(home: string, since: string) {
  const name = 'audit-codie';
  const day = new Date().toLocaleDateString('sv');
  const stamp = since.includes('T') ? since : `${ day }T${ since }:00`;
  const out = spawnSync(
    path.join(home, '.local/bin/x'),
    [ 'fleet', 'audit-codie', '--since', stamp, '--json' ],
    { encoding: 'utf8', timeout: RUN_TIMEOUT_MS },
  );
  try {
    const { misses, summary } = JSON.parse(out.stdout).data;
    const lines = misses.map(
      (m: { file: string; session: string; why: string }) =>
        `🔴 ${ m.session } ${ m.file }: ${ m.why }`,
    );

    return {
      exit:   out.status === 1 ? 1 : 0,
      name,
      output: [ ...lines, summary ].join('\n'),
    };
  } catch {
    return { exit: 0, name, output: '', status: 'not checked' };
  }
}

// every draft changed in the window that wish-cover-on-write.sh reads — a spec, a proposal or a review under frame's or
// clio's .scratch — against each ticket its wish lines name
function wishCover(home: string, scripts: string, since: string) {
  const from = sinceDate(since).getTime();
  const drafts = [ 'frame/.scratch', 'frame/_clio/.scratch' ]
    .flatMap((root) => drafted(path.join(home, root)))
    .filter((f) => statSync(f).mtimeMs > from);
  const runs = drafts.flatMap((file) => {
    const ids = [ ...readFileSync(file, 'utf8').matchAll(WISH_LINE) ].flatMap(
      (line) => line[ 0 ].match(/\b(?:FRM|BYT|PK)-\d+\b/g) ?? [],
    );

    return [ ...new Set(ids) ].map((id) => ({
      ...script(scripts, 'wish-cover', 'wish-cover', [ id, file ]),
      feature: path.relative(home, file),
    }));
  });
  const unchecked = runs.filter((r) => r.exit === NOT_CHECKED).length;

  return {
    exit:   runs.some((r) => r.exit !== 0 && r.exit !== NOT_CHECKED) ? 1 : 0,
    name:   'wish-cover',
    output: runs.length
      ? [
          ...runs.map((r) => `### ${ r.feature }\n${ r.output }`),
          ...(unchecked
            ? [ `${ unchecked } not checked: the tracker read failed` ]
            : []),
        ].join('\n')
      : 'no spec changed in the window',
    status:
      unchecked && unchecked === runs.length
        ? `${ unchecked } not checked`
        : undefined,
  };
}

// a git hook in frame or bytes that the gates catalog never names: the page is the one list (FRM-530), fixed in place
function gatesDrift(home: string) {
  const name = 'gates drift';
  const page = readText(
    path.join(home, 'frame/docs/knowledge/gates-catalog.md'),
  );
  const named = new Set(
    [ ...page.matchAll(/\*\*([a-z0-9-]+)\*\*/g) ].map((m) => m[ 1 ]),
  );
  const hooks = [ 'frame', 'projects/bytes' ].flatMap((repo) =>
    hookNames(path.join(home, repo, 'lefthook.yaml')).map((hook) => ({
      hook,
      repo,
    })),
  );
  if (!page || !hooks.length)
    return { exit: 0, name, output: '', status: 'not checked' };
  const missing = hooks.filter(({ hook }) => !named.has(hook));

  return {
    exit:   missing.length ? 1 : 0,
    name,
    output: missing.length
      ? missing
          .map(
            ({ hook, repo }) =>
              `🔴 ${ repo } hook ${ hook } is missing from docs/knowledge/gates-catalog.md`,
          )
          .join('\n')
      : `${ hooks.length } hook(s), every one on the page`,
  };
}

// a fleet Chrome page left open after its read: one billing tab burned ~90 % cpu for 6 h and redded every lane's gate (2026-11-18)
function fleetChromePages(home: string) {
  const name = 'fleet chrome';
  if (!existsSync(path.join(home, '.local/state/fleet-chrome')))
    return { exit: 0, name, output: 'no fleet Chrome profile here' };
  const out = spawnSync(
    'curl',
    [ '-sf', '-m', '3', 'http://127.0.0.1:9333/json' ],
    { encoding: 'utf8' },
  );
  if (out.status !== 0)
    return {
      exit:   0,
      name,
      output: 'the fleet Chrome is down, no page open',
    };
  const open = (
    JSON.parse(out.stdout) as { type: string; url: string; id: string }[]
  ).filter((t) => t.type === 'page' && t.url !== 'about:blank');

  return {
    exit:   open.length ? 1 : 0,
    name,
    output: open.length
      ? open
          .map(
            (t) =>
              `🔴 open: ${ t.url.slice(0, 90) } — close it: curl -sf http://127.0.0.1:9333/json/close/${ t.id }`,
          )
          .join('\n')
      : 'only a blank page open',
  };
}

// a live member whose thread name points at a closed ticket or a merged pr (FRM-744): clio renames it by hand this turn
function threadNames(home: string) {
  const lines = staleNameLines(path.join(home, '.claude'));

  return {
    exit:   lines.length ? 1 : 0,
    name:   'thread names',
    output: lines.length ? lines.join('\n') : 'every live member name is true',
  };
}

// a go run that fell back to the mac because vm-go-test was down: a forgotten boot start costs ~2× go cpu all day (FRM-551)
function vmDown(home: string, since: string) {
  const from = sinceDate(since).getTime();
  const down = readText(path.join(home, '.local/state/x/test-cpu-budget.log'))
    .split('\n')
    .map((row) => row.split('\t'))
    .filter((f) => f[ 9 ] === 'vm-down' && Date.parse(f[ 0 ] ?? '') > from);

  return {
    exit:   down.length ? 1 : 0,
    name:   'vm down',
    output: down.length
      ? `🔴 ${ down.length } go run(s) on the mac since ${ since }, the vm was down: limactl start --tty=false vm-go-test`
      : 'no go run fell back to the mac',
  };
}

// a gate step whose last-24 h p90 runs past its budget (FRM-539): a slowdown named the day it starts, never felt first;
// a quiet log while commits landed is red too, since no rows reads exactly like no slowdown
function gateBudget(home: string, now = Date.now()) {
  const from = now - DAY_MS;
  const budgets = readText(
    path.join(home, 'frame/_clio/script/gate-budgets.tsv'),
  )
    .split('\n')
    .filter((l) => l && !l.startsWith('#'))
    .map((l) => l.split('\t'))
    .map(([ src = '', step = '', measure = '', budget = '' ]) => ({
      budget: Number(budget),
      key:    `${ src }\t${ step }`,
      measure,
    }));
  const runs = new Map<
    string,
    { loads: number[]; values: number[]; walls: number[] }
  >();

  for (const f of readText(path.join(home, '.local/state/x/gate-steps.log'))
    .split('\n')
    .map((row) => row.split('\t'))) {
    const at = Date.parse(f[ 0 ] ?? '');
    if (!(at > from) || f[ 6 ] !== '0') continue;
    const key = `${ f[ 2 ] }\t${ stepName(f[ 7 ] ?? '') }`;
    const run = runs.get(key) ?? { loads: [], values: [], walls: [] };
    run.loads.push(Number(f[ 1 ]));
    run.walls.push(Number(f[ 5 ]));
    run.values.push(Number(f[ 8 ]));
    runs.set(key, run);
  }
  const lines: string[] = [];
  let red = false;
  if (!runs.size && landedSince(home, from)) {
    red = true;
    lines.push(
      '🔴 logger silent: commits landed on main in the last 24 h, and gate-steps.log holds no row',
    );
  }

  for (const b of budgets) {
    const run = runs.get(b.key);
    const label = b.key.replace('\t', ' · ');
    if (!run) {
      lines.push(`⚪ ${ label }: no runs in 24 h`);
      continue;
    }
    // the measure the budget reads: a cpu budget over rows that log no cpu has nothing to read
    const measured = (b.measure === 'cpu' ? run.values : run.walls).filter(
      Number.isFinite,
    );
    if (measured.length < MIN_RUNS) {
      lines.push(
        `⚪ ${ label }: unmeasured, ${ measured.length } run(s) with ${ b.measure }`,
      );
      continue;
    }
    const p90 = quantile(measured, 0.9);
    const line = `${ label }: p90 ${ p90.toFixed(1) } s ${ b.measure }, budget ${ b.budget } s, median load ${ quantile(run.loads, 0.5).toFixed(0) }`;
    if (p90 > Math.max(b.budget * BUDGET_SLACK, b.budget + BUDGET_FLOOR_S)) {
      red = true;
      lines.push(`🔴 ${ line }`);
    }
  }
  const known = new Set(budgets.map((b) => b.key));

  for (const [ key, run ] of runs)
    if (!known.has(key) && run.walls.length >= MIN_RUNS)
      lines.push(
        `🟡 ${ key.replace('\t', ' · ') }: no budget, ${ run.walls.length } runs, p90 ${ quantile(run.walls, 0.9).toFixed(1) } s`,
      );

  return {
    exit:   red ? 1 : 0,
    name:   'gate budget',
    output: lines.length
      ? lines.join('\n')
      : `every gate step under its budget (${ budgets.length } budgets)`,
  };
}

// the step as gate-budgets.tsv names it: absolute paths folded, so a worktree's run and main's share one step
function stepName(cmd: string) {
  return cmd
    .replace(/(\/Users|\/private|\/var|\/tmp)\/\S+/g, '…')
    .replace(/\s+/g, ' ')
    .slice(0, 60)
    .trim();
}

function quantile(values: number[], q: number) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return 0;
  const at = (sorted.length - 1) * q;
  const low = Math.floor(at);
  const high = Math.ceil(at);

  return (
    (sorted[ low ] ?? 0) + ((sorted[ high ] ?? 0) - (sorted[ low ] ?? 0)) * (at - low)
  );
}

function landedSince(home: string, from: number) {
  const out = spawnSync(
    'git',
    [
      '-C',
      path.join(home, 'frame'),
      'log',
      'main',
      '--since',
      new Date(from).toISOString(),
      '--format=%h',
    ],
    { encoding: 'utf8', timeout: RUN_TIMEOUT_MS },
  );

  return out.status === 0 && out.stdout.trim().length > 0;
}

// lefthook's two shapes: `commands:` keys (frame) and named `jobs:` entries (bytes)
function hookNames(file: string): string[] {
  if (!existsSync(file)) return [];
  const out = spawnSync('yq', [ '-o', 'json', '.', file ], {
    encoding: 'utf8',
    timeout:  RUN_TIMEOUT_MS,
  });

  return Object.values(parsed(out.stdout ?? '')).flatMap((stage) => {
    if (!stage || typeof stage !== 'object') return [];
    const { commands, jobs } = stage as {
      commands?: Record<string, unknown>;
      jobs?:     { name?: string }[];
    };

    return [
      ...Object.keys(commands ?? {}),
      ...(jobs ?? []).flatMap((j) => (j.name ? [ j.name ] : [])),
    ];
  });
}

// an open orbit ask of clio's that names a pocket item already done: the board and the pocket disagree
function orbitDrift(home: string) {
  const session = readText(
    path.join(home, '.local/state/clio/main-session'),
  ).match(/^session=(\S+)/m)?.[ 1 ];
  const store = path.join(home, '.claude/plugins/store');
  const file = existsSync(store)
    ? readdirSync(store).find((f) => /^x-mod-stash_inline-.*\.json$/.test(f))
    : undefined;
  const kept = file ? parsed(readText(path.join(store, file))) : {};
  const items =
    (kept[ `asks:${ session }` ] as { items?: { id: string; text: string }[] })
      ?.items ?? [];
  const pocket = path.join(home, 'frame/_clio/pocket');
  const drifted = items.flatMap((a) =>
    [ ...a.text.matchAll(/\bPK-(\d+)\b/gi) ]
      .filter((m) => isDone(pocket, m[ 1 ] ?? ''))
      .map((m) => `${ a.id }: PK-${ m[ 1 ] } is done — «${ a.text }»`),
  );

  return {
    exit:   drifted.length ? 1 : 0,
    name:   'orbit drift',
    output: drifted.length
      ? drifted.join('\n')
      : `${ items.length } open ask(s), none on a done pocket item`,
  };
}

// every lane's current chunk and one ahead, sealed or not, and its member (FRM-693, PK-349:W2046): a lane parks into a chunk nobody sealed,
// and a drifted sign is a state of its slot. a command that fails or times out reads «not checked» in one 🟡 line, never red
function sealedAheadSection(home: string) {
  const name = 'sealed ahead';
  try {
    const { exit, lines } = sealedAhead(
      readLaneAhead(home),
      readSignIssues(home),
    );

    // a lane the reads could not check is yellow here; the halt's own call of the entry takes exit 2 as not ready
    return exit === NOT_CHECKED
      ? { exit: 0, name, output: lines.join('\n'), status: 'not checked' }
      : { exit, name, output: lines.join('\n') };
  } catch (e) {
    return {
      exit:   0,
      name,
      output: `🟡 ${ (e as Error).message } failed, the lanes ahead are not checked`,
    };
  }
}

// nesting stays only while it is kept honest (dima, PK-442); a linear failure reads «not checked» in a 🟡 line, never red
function nestedTickets(home: string) {
  const name = 'nested tickets';
  const tickets: NestedTicket[] = [];
  let after: string | null = null;

  do {
    const out: SpawnSyncReturns<string> = spawnSync(
      path.join(home, '.local/bin/x'),
      [ 'linear', 'api', '--vars', JSON.stringify({ after }), NESTED_QUERY ],
      { encoding: 'utf8', timeout: RUN_TIMEOUT_MS },
    );
    const issues: NestedPage | undefined = (
      parsed(out.stdout ?? '').data as { issues?: NestedPage } | undefined
    )?.issues;
    if (out.status !== 0 || !issues?.nodes)
      return {
        exit:   0,
        name,
        output: '🟡 x linear api failed, the nested tickets are not checked',
      };
    tickets.push(
      ...issues.nodes.map((n) => ({
        id:        n.identifier,
        milestone: n.projectMilestone,
        parentId:  n.parent?.identifier ?? null,
        project:   n.project?.name ?? null,
        stateName: n.state.name,
        stateType: n.state.type,
      })),
    );
    after = issues.pageInfo.hasNextPage ? issues.pageInfo.endCursor : null;
  } while (after);
  const { breaches, children, parents } = nestedBreaches(tickets);

  return {
    exit:   breaches.length ? 1 : 0,
    name,
    output: breaches.length
      ? breaches.join('\n')
      : `🟢 nested tickets: ${ parents } parents, ${ children } children, all honest`,
  };
}

// the three rules of an honest nesting, over plain tickets: a ticket outside the nested projects is ignored, and so is a
// child whose parent is
export function nestedBreaches(all: NestedTicket[]) {
  const tickets = all.filter((t) => NESTED_PROJECTS.test(t.project ?? ''));
  const byId = new Map(tickets.map((t) => [ t.id, t ]));
  const kids = new Map<string, NestedTicket[]>();

  for (const t of tickets) {
    if (t.parentId && byId.has(t.parentId))
      kids.set(t.parentId, [ ...(kids.get(t.parentId) ?? []), t ]);
  }
  const isClosed = (t: NestedTicket) => CLOSED_TYPES.includes(t.stateType);
  const breaches: string[] = [];

  for (const [ parentId, children ] of kids) {
    const parent = byId.get(parentId);
    if (!parent) continue;
    if (!isClosed(parent) && children.every(isClosed))
      breaches.push(
        `🔴 ${ parent.id }: every child is closed, the parent is still ${ parent.stateName }: close it or name what is left`,
      );

    for (const child of children) {
      if (isClosed(parent) && !isClosed(child))
        breaches.push(
          `🔴 ${ child.id }: open under closed parent ${ parent.id }: move it out or close it`,
        );
      if (parent.milestone && child.milestone?.id !== parent.milestone.id)
        breaches.push(
          `🔴 ${ child.id }: milestone «${ child.milestone?.name ?? 'none' }» differs from parent ${ parent.id }'s «${ parent.milestone.name }»`,
        );
    }
  }

  return {
    breaches,
    children: [ ...kids.values() ].flat().length,
    parents:  kids.size,
  };
}

// every retro on disk is pending: a fold trashes its files, so what is left waits for this siesta (step 2.7). pending is a
// job, never a red: while dima is afk they wait, and a red would become a high that holds the afk close
function retros(home: string) {
  const lanes = path.join(home, '.local/state/x/lanes');
  const unreadable: string[] = [];
  const pending = (
    existsSync(lanes) ? readdirSync(lanes, { withFileTypes: true }) : []
  )
    .filter((lane) => lane.isDirectory())
    .flatMap((lane) => {
      try {
        return readdirSync(path.join(lanes, lane.name))
          .filter((f) => f.endsWith('-retro.md'))
          .map((f) => path.join(lane.name, f));
      } catch {
        unreadable.push(`unreadable: ${ lane.name }`);

        return [];
      }
    });

  return {
    exit:   unreadable.length ? 1 : 0,
    name:   'retros',
    output: [ ...pending, ...unreadable ].join('\n') || 'none pending',
    status: pending.length ? `${ pending.length } pending` : undefined,
  };
}

function drafted(dir: string): string[] {
  if (!existsSync(dir)) return [];

  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return drafted(full);

    return DRAFT_NAME.test(e.name) ? [ full ] : [];
  });
}

function isDone(pocket: string, n: string) {
  const tasks = path.join(pocket, 'tasks');
  const live = existsSync(tasks)
    ? readdirSync(tasks).find((f) => f.toLowerCase().startsWith(`pk-${ n } `))
    : undefined;
  if (live) return /^status:\s*done\b/im.test(readText(path.join(tasks, live)));

  return elsewhere(pocket, `pk-${ n } `);
}

// an item no longer in tasks/ was filed: completed, archive, or any folder beside them
function elsewhere(dir: string, prefix: string): boolean {
  if (!existsSync(dir)) return false;

  return readdirSync(dir, { withFileTypes: true }).some((e) =>
    e.isDirectory()
      ? elsewhere(path.join(dir, e.name), prefix)
      : e.name.toLowerCase().startsWith(prefix),
  );
}

// a full stamp is its own moment; a bare HH:MM is today's
function sinceDate(since: string) {
  if (since.includes('T')) return new Date(since);
  const [ h = '0', m = '0' ] = since.split(':');
  const at = new Date();
  at.setHours(Number(h), Number(m), 0, 0);

  return at;
}

function readText(file: string) {
  return existsSync(file) ? readFileSync(file, 'utf8') : '';
}

function parsed(text: string): Record<string, unknown> {
  try {
    const value = JSON.parse(text) as unknown;

    return value && typeof value === 'object'
      ? (value as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

if (import.meta.main) {
  const at = process.argv.indexOf('--since');
  const since = at > 0 ? process.argv[ at + 1 ] : undefined;
  if (!since || !/^(\d{4}-\d\d-\d\dT)?\d{1,2}:\d{2}(:\d{2})?$/.test(since)) {
    console.error(
      'usage: bun siesta-checks.ts --since <siesta-last stamp, or HH:MM today>',
    );
    process.exit(2);
  }
  process.exitCode = main(process.env.HOME ?? '', since);
}

/* Types */

export type NestedTicket = {
  id:        string;
  milestone: { id: string; name: string } | null;
  parentId:  string | null;
  project:   string | null;
  stateName: string;
  stateType: string;
};

type NestedPage = {
  nodes?: {
    identifier:       string;
    parent:           { identifier: string } | null;
    project:          { name: string } | null;
    projectMilestone: { id: string; name: string } | null;
    state:            { name: string; type: string };
  }[];
  pageInfo: { endCursor: string | null; hasNextPage: boolean };
};

type Section = { exit: number; name: string; output: string; status?: string };
