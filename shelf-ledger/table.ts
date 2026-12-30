// every place on this mac that our work fills, one row each: what it is, what reads it, how it gets cleaned, its cap.
// the check (check.ts), the cleaner (clean.ts) and the shelf's move read it; a new thing on a mapped root gets its row here first

export const FEATURE = 'shelf-ledger';
export const SHELF = '~/.claude/shelf';
// where the shelf's files sit in git
export const SHELF_IN_FRAME = 'home/.claude/shelf';
// the map file dima reads on the shelf's root; its presence says the move has run
export const SHELF_MAP = 'MAP.md';
// the daily clean: its job, and what its last run left for the check
export const CLEAN_JOB =
  'schedule/jobs/x-shelf-ledger-clean/com.dima.x-shelf-ledger-clean.plist';
export const LAST_CLEAN = '~/.local/state/x/shelf-ledger-last-clean.json';

const STASH = 'home/.claude/plugin-x/mods/x-mod-stash/hooks';
const HERDR = 'home/.config/herdr-app/mods/_shared';

// what a cleaner may do with a place. a place no row marks cleanable is kept, whatever its age
const keep = (why: string) => ({ how: 'keep', why }) as const;
// each entry untouched for longer than `days`
const age = (days: number) => ({ days, how: 'age' }) as const;
// each folder whose lane is closed: its tickets are, no thread sits in it, nothing live points at it, two weeks untouched
const lane = { days: 14, how: 'lane' } as const;
// `lane`, and of the data copies inside a folder that stays, only the newest `copies` stay
const laneCopies = { ...lane, copies: 2 } as const;
// a thread's temp folder: unchanged for `days`, no live thread names it, no program holds it, and a repo in it is saved elsewhere
const scratch = { days: 3, how: 'scratch' } as const;
// another program already cleans it, and stays its one owner
const owner = (by: string, days: number) =>
  ({ by, days, how: 'owner' }) as const;

const LIVE = keep('state its programs rewrite in place');
const OURS = keep('written by hand');

// the shelf's folders after the move, in the order the map prints them
export const SHELF_FOLDERS = [
  { name: 'flawlog', what: 'what went wrong each day, for the next fix' },
  { name: 'handoffs', what: 'a thread’s state on its way to the next thread' },
  { name: 'yt-transcripts', what: 'videos turned into text' },
  { name: 'hooks', what: 'the scripts Claude Code runs around its work' },
  { name: 'sounds', what: 'the sounds a thread plays' },
  {
    name: 'board',
    what: 'what the board and herdr tell each other: asks, ticks, joins, settings',
  },
  {
    name: 'fleet',
    what: 'who is running: threads, lanes, usage, verified prs',
  },
  { name: 'logs', what: 'what ran and when' },
  { name: 'seen', what: 'what you were already told, so nobody says it twice' },
] as const;

// the map, word for word; shelf-ledger/move.test.ts holds the file to it
export const mapText = () =>
  [
    '# the shelf',
    '',
    'what the fleet keeps between threads, one folder a kind. a new thing gets its row in `shelf-ledger/table.ts` first.',
    '',
    ...SHELF_FOLDERS.map(({ name, what }) => `- **${ name }** — ${ what }`),
    '',
  ].join('\n');

const shelf = (
  name: string,
  folder: ShelfFolder | null,
  what: string,
  rest: Partial<Omit<Place, 'at' | 'what'>> = {},
): Place => ({
  at:    `${ SHELF }/${ name }`,
  capMb: 5,
  clean: LIVE,
  // `null`: it stays where it is
  next:  folder ? `${ SHELF }/${ folder }/${ name }` : `${ SHELF }/${ name }`,
  reads: [],
  what,
  ...rest,
});

export const SHELF_PLACES: readonly Place[] = [
  shelf('flawlog', null, 'the day’s flaws, a file a day', {
    clean: age(30),
    reads: [ 'x/go/fleet_flow.go' ],
  }),
  shelf('handoffs', null, 'handoffs waiting for their reader', {
    clean: keep('nothing is deleted by age, its spec says so'),
    reads: [ 'x/go/store.go', 'home/.claude/sline/paths.go' ],
  }),
  shelf('yt-transcripts', null, 'transcripts of videos', {
    capMb: 50,
    clean: keep('dima’s reading'),
    reads: [ 'home/.claude/plugin-x/skills/yt-transcript/scripts/fetch.sh' ],
  }),
  shelf('hooks', null, 'hook scripts and their tests', {
    clean: OURS,
    reads: [ 'home/.claude/settings.json' ],
  }),
  shelf('sounds', null, 'game sounds dima ripped, and his picks', {
    capMb: 30,
    clean: keep('dima’s own files'),
    reads: [ 'home/.claude/shelf/hooks/notification-host-reply.sh' ],
  }),

  shelf(
    'events',
    'board',
    'the turn log: a folder a day, `open/` for running turns',
    {
      capMb: 80,
      clean: owner(`${ STASH }/turn-log.ts`, 30),
      reads: [ `${ STASH }/turn-log.ts`, 'x/go/fleet_stats.go' ],
    },
  ),
  shelf('orbit-ticks', 'board', 'dima’s ticks from herdr, a file a thread', {
    reads: [ `${ STASH }/orbit-store.ts`, `${ HERDR }/shelf-paths.js` ],
  }),
  shelf('herdr-joins', 'board', 'words dima sent from herdr’s chat', {
    reads: [ `${ STASH }/joins.ts`, `${ HERDR }/shelf-paths.js` ],
  }),
  shelf('herdr-state', 'board', 'each thread’s drawn state, crow’s tips', {
    reads: [
      `${ STASH }/session-record.ts`,
      `${ STASH }/roster.ts`,
      `${ HERDR }/shelf-paths.js`,
      'home/.claude/plugin-x/skills/crew-adviser/scripts/tips.ts',
    ],
  }),
  shelf('herdr-settings', 'board', 'herdr’s settings rows', {
    reads: [ `${ STASH }/settings-store.ts`, `${ HERDR }/shelf-paths.js` ],
  }),
  shelf('reactions', 'board', 'emoji reactions, a file a thread', {
    reads: [ `${ STASH }/reaction-record.ts`, 'x/go/fleet_stats.go' ],
  }),
  shelf('holds', 'board', 'which thread holds which file', {
    reads: [
      'home/.claude/plugin-x/mods/x-mod-holds/hooks/holds-file.ts',
      'x/go/holds.go',
    ],
  }),
  shelf('band-presses', 'board', 'presses on herdr’s bottom band', {
    reads: [ `${ STASH }/orbit.ts`, `${ HERDR }/shelf-paths.js` ],
  }),
  shelf('band-settings.json', 'board', 'how long an override press holds', {
    reads: [ `${ STASH }/override.ts` ],
  }),
  shelf('delivery-ledger', 'board', 'which message reached whom', {
    reads: [ `${ STASH }/delivery-books.ts`, 'x/go/merge_unread.go' ],
  }),
  shelf('second-wind.json', 'board', 'the second wind’s texts and thresholds', {
    reads: [ `${ STASH }/wind-store.ts`, `${ HERDR }/shelf-paths.js` ],
  }),

  shelf(
    'threads.json',
    'fleet',
    'every live thread: name, role, lane, ticket',
    {
      reads: [ 'x/go/thread.go', `${ STASH }/session-identity.ts` ],
    },
  ),
  shelf('threads.json.lock', 'fleet', 'one writer of threads.json at a time', {
    reads: [ 'x/go/thread.go' ],
  }),
  shelf('lanes.json', 'fleet', 'the running lanes’ cards', {
    reads: [ `${ STASH }/lanes-store.ts`, `${ HERDR }/shelf-paths.js` ],
  }),
  shelf('lane-rounds.json', 'fleet', 'each lane’s review rounds', {
    reads: [ `${ STASH }/rounds.ts` ],
  }),
  shelf('lanes-archive.json', 'fleet', 'the cards of ended lanes', {
    reads: [ `${ STASH }/lanes-store.ts` ],
  }),
  shelf(
    'cc-usage-window.json',
    'fleet',
    'how much of the 5 h and the week is used',
    {
      reads: [
        'home/.claude/sline/usage.go',
        `${ STASH }/usage.ts`,
        `${ HERDR }/shelf-paths.js`,
      ],
    },
  ),
  shelf('fleet-stats.json', 'fleet', 'the last answer of x fleet stats', {
    reads: [ 'x/go/fleet_stats.go' ],
  }),
  shelf('fleet-stats.json.lock', 'fleet', 'one count of the stats at a time', {
    reads: [ 'x/go/fleet_stats.go' ],
  }),
  shelf('pr-verified.json', 'fleet', 'the prs a sixth sense called clean', {
    reads: [ 'x/go/merge_sixth_sense.go' ],
  }),

  shelf('barrel-probe.log', 'logs', 'clio’s probe of slow imports'),
  shelf('quiet-log', 'logs', 'every held or pushed message, a file a day', {
    capMb: 20,
    reads: [ `${ STASH }/quiet-books.ts`, 'x/go/hang_heal_lane.go' ],
  }),
  shelf('hang-heal', 'logs', 'threads that hung, and what woke them', {
    reads: [
      'x/go/hang_heal.go',
      `${ STASH }/hang-heal.ts`,
      `${ HERDR }/shelf-paths.js`,
    ],
  }),
  shelf('comms-log.jsonl', 'logs', 'how the fleet’s replies landed with dima', {
    reads: [ 'docs/knowledge/comms-log.md' ],
  }),
  shelf(
    'permission-request-allows.jsonl',
    'logs',
    'commands the bypass hook let through',
    {
      reads: [ 'home/.claude/shelf/hooks/permission-request-bypass-allow.py' ],
    },
  ),

  shelf('ci-seen.json', 'seen', 'ci runs already told'),
  shelf('gh-watch-seen.tsv', 'seen', 'github news already told'),
  shelf('watch-pr-seen.json', 'seen', 'pr news already told'),
  shelf('boot-digest.stamp', 'seen', 'when clio’s boot last read the digest'),
  shelf('you-should-know', 'seen', 'notes a thread has offered dima', {
    reads: [ `${ STASH }/you-should-know.ts`, `${ HERDR }/shelf-paths.js` ],
  }),

  shelf('jev', null, 'jev’s runs, spend and vetted answers', {
    next:  '~/frame/script/jev',
    reads: [ 'script/lib/jev.ts', 'script/lib/jev-vet.ts' ],
  }),
  shelf('orbit-areas.txt', null, 'the areas an ask may name', {
    clean: OURS,
    next:  '~/frame/home/.claude/plugin-x/mods/x-mod-stash/orbit-areas.txt',
    reads: [ `${ STASH }/orbit-ask-origin.ts` ],
  }),
];

const place = (
  at: string,
  what: string,
  capMb: number | null,
  clean: Clean,
  reads: readonly string[] = [],
): Place => ({ at, capMb, clean, next: at, reads, what });

const X = '~/.local/state/x';

const STATE_PLACES: readonly Place[] = [
  place(
    '~/.local/state/looks',
    'shots of finished work, a folder a ticket',
    1000,
    age(14),
  ),
  place(
    '~/.local/state/fleet-chrome',
    'the profile of the fleet’s own browser',
    3000,
    LIVE,
    [ 'script/fleet-chrome-start.sh' ],
  ),
  place('~/.local/state/clio', 'clio’s own state', 200, LIVE),
  place('~/.local/state/crow', 'the adviser’s packets', 150, LIVE, [
    'home/.claude/plugin-x/skills/crew-adviser/scripts/transcript.ts',
  ]),
  place(
    '~/.local/state/reply-check-remind',
    'what a reply check has already said',
    10,
    LIVE,
    [ 'home/.claude/shelf/hooks/reply-check.py' ],
  ),
  place(
    `${ X }/lanes`,
    'a folder a lane: its plan, its measures, its notes',
    1500,
    laneCopies,
    [ `${ STASH }/lanes-follow.ts` ],
  ),
  place(
    `${ X }/traces`,
    'every x call, a file a day',
    400,
    keep('x stats reads the whole history'),
    [ 'x/go/trace.go' ],
  ),
  place(`${ X }/turbo-runs`, 'a report for each push’s checks', 500, age(45), [
    'script/turbo-report.ts',
  ]),
  place(
    `${ X }/x-mods-edit`,
    'a thread’s half-done mod edits',
    200,
    keep('an edit there may not be landed yet'),
    [ 'x/go/mods.go' ],
  ),
  place(
    `${ X }/git-slim`,
    'the small git the fleet’s shells run',
    200,
    keep('live shells run the old versions too'),
    [ 'script/git-slim.sh' ],
  ),
  place(`${ X }/briefs`, 'the brief each member was started with', 50, LIVE, [
    'x/go/brief.go',
  ]),
  place(
    `${ X }/bun-test-timings.json`,
    'how long each test file takes, so the slowest start first',
    1,
    LIVE,
    [ 'script/test-bun.ts' ],
  ),
  place(`${ X }/commit-logs`, 'the output of refused commits', 20, age(30), [
    'x/go/lane_commit_refusal.go',
  ]),
  place(`${ X }/gate-runs`, 'the output of checks run by hand', 20, age(30), [
    'x/go/gate_run.go',
  ]),
  place(
    `${ X }/commit-ledger.tsv`,
    'who made each commit, and whether its tests ran',
    5,
    LIVE,
    [ 'script/lib/commit-ledger.ts' ],
  ),
  place(`${ X }/owed-trees`, 'commits that still owe their tests', 5, LIVE, [
    'script/test-commit.sh',
  ]),
  place(
    `${ X }/shelf-ledger-move`,
    'the shelf as it was before its move, whole',
    200,
    keep('the way back, until dima says it can go'),
    [ 'shelf-ledger/move.ts' ],
  ),
  place(
    `${ X }/herdr-land/chat-words`,
    'dima’s unsent words, copied before each restart of his chat',
    20,
    age(30),
    [ 'herdr/herdr-mods-land.ts' ],
  ),
  place(`${ X }/credit`, 'cards run on the free credit', 50, LIVE, [
    'script/credit-run.sh',
  ]),
];

const SCRATCH_PLACES: readonly Place[] = [
  place(
    '~/frame/.scratch',
    'a lane’s spec and working files, outside git',
    2000,
    lane,
  ),
  place('~/frame/.scratch/_archive', 'the specs of landed lanes', 1000, lane, [
    'x/go/lane_landed_spec.go',
  ]),
  place(
    '~/frame/.claude/worktrees',
    'a lane’s own checkout',
    5000,
    keep('x lane landed takes a done tree down with its branch'),
    [ 'x/go/lane_sweep.go' ],
  ),
  place(
    '/private/tmp/claude-501',
    'each thread’s scratch folder',
    40_000,
    keep('live threads work here'),
  ),
  // its size is counted in the row above
  place('/private/tmp/claude-501/s', 'a folder a thread', null, scratch),
];

const frame = (what: string, ...names: string[]) =>
  names.map((name) => place(`~/frame/${ name }`, what, null, OURS));
const MADE = keep('a program makes it again');
const made = (what: string, ...names: string[]) =>
  names.map((name) => place(`~/frame/${ name }`, what, null, MADE));

const FRAME_PLACES: readonly Place[] = [
  ...frame('a fleet member’s home', '_clio', '_crow', '_duet', '_tilde'),
  ...frame(
    'Claude Code’s settings for this repo',
    '.claude',
    '.claude-plugin',
    'cc',
  ),
  ...frame(
    'what each kind of tool reads at a repo’s root',
    '.coderabbit.yaml',
    '.editorconfig',
    '.git-blame-ignore-revs',
    '.gitattributes',
    '.github',
    '.gitignore',
    '.node-version',
    '.vscode',
    'bun.lock',
    'bunfig.toml',
    'lefthook.yaml',
    'linear.toml',
    'oxfmt.config.ts',
    'oxlint.config.ts',
    'package.json',
    'renovate.json',
    'tsconfig.json',
    'turbo.json',
  ),
  ...frame(
    'what a reader opens first',
    'AGENTS.md',
    'GLOSSARY-MAP.md',
    'GLOSSARY.md',
    'LICENSE',
    'README.md',
    'REVIEW.md',
  ),
  ...frame(
    'a feature’s home',
    'design',
    'gmail',
    'herdr',
    'hotkeys',
    FEATURE,
    'recipes',
    'renovate',
    'schedule',
    'vellum',
    'x',
  ),
  ...frame('art for the readme and the crew', 'assets', 'brand', 'gifs'),
  ...frame(
    'what lives in the home folder, and what an app imports by hand',
    'Brewfile',
    'home',
    'import',
    'op.env',
  ),
  ...frame('shared scripts and docs', 'docs', 'script'),
  ...made(
    'a tool’s cache or its own store',
    '.DS_Store',
    '.conductor',
    '.git',
    '.impeccable',
    '.turbo',
    '.ua',
    '.vitest',
    'node_modules',
  ),
];

// what `script/` still holds, a row a file, so a new one is refused and goes to its feature. a test beside its file needs no row
const SCRIPT_PLACES: readonly Place[] = [
  ...frame(
    'the checks of a commit, a push and a ci run',
    'script/commit-agent-trailer.ts',
    'script/commit-ledger-record.ts',
    'script/commit-msg-lint.ts',
    'script/crew-contract-check.ts',
    'script/date-gates-push.ts',
    'script/fleet-hazards-check.ts',
    'script/gate-queue.sh',
    'script/git-crypt-rename-check.ts',
    'script/git-slim.sh',
    'script/index-run.sh',
  ),
  ...frame(
    'what runs the tests and counts their cost',
    'script/suites-in-clean-clone.sh',
    'script/test-bun.ts',
    'script/test-commit.sh',
    'script/test-cpu-budget.sh',
    'script/test-cpu-budget.tsv',
    'script/test-piece.ts',
    'script/test-pushed.ts',
    'script/test-vm-go.sh',
    'script/turbo-go.sh',
    'script/turbo-proof.ts',
    'script/turbo-report.ts',
    'script/turbo-test.ts',
    'script/turbo.sh',
  ),
  ...frame(
    'a mac set up from this repo',
    'script/badges-sync.ts',
    'script/bun-outdated.ts',
    'script/frame-link.ts',
    'script/macos-setup.ts',
    'script/repo-defaults.ts',
    'script/seed.sh',
    'script/toolchain-sync.ts',
  ),
  ...frame(
    'members run these, and not all of them may enter `_clio`',
    'script/credit-run.sh',
    'script/ctx-init-trace.ts',
    'script/fleet-chrome-start.sh',
    'script/fleet-chrome-tab.ts',
    'script/github-agent-token.ts',
    'script/jev-report.ts',
    'script/jev-test.ts',
    'script/jev-vet.ts',
    'script/memory-load-guide-share.py',
    'script/memory-load-replay.py',
    'script/op-run.sh',
    'script/recipe-brief.ts',
    'script/reply-check-report.ts',
    'script/research-lanes.sh',
    'script/research-log.ts',
    'script/shift-checkup.ts',
    'script/skill-evergreen-apps.ts',
    'script/test-drive-list.ts',
    'script/web-bot-blocked-fetch.ts',
    'script/wispr-add.ts',
    'script/x-plugin-duet-sync.ts',
  ),
  ...frame(
    'code the scripts share',
    'script/lib/agent-trailer.ts',
    'script/lib/bun-outdated.ts',
    'script/lib/ci-go-ask.ts',
    'script/lib/ci-go-reach.ts',
    'script/lib/commit-ledger.ts',
    'script/lib/commit-msg-lint.ts',
    'script/lib/commit-paths.ts',
    'script/lib/crew-contract.ts',
    'script/lib/date-gates.ts',
    'script/lib/fleet-hazards-check.ts',
    'script/lib/gate-queue-kit.ts',
    'script/lib/git-fixture.ts',
    'script/lib/handoff-names.json',
    'script/lib/jev-print.ts',
    'script/lib/jev-questions.ts',
    'script/lib/jev-report.ts',
    'script/lib/jev-vet.ts',
    'script/lib/jev.ts',
    'script/lib/lefthook-rc.sh',
    'script/lib/manifest.ts',
    'script/lib/memory-only.sh',
    'script/lib/piece-suites.ts',
    'script/lib/print.ts',
    'script/lib/sign.sh',
    'script/lib/test-bun-preload.ts',
    'script/lib/test-files.ts',
    'script/lib/test-temp-dir.ts',
    'script/lib/test-vm-go-kit.ts',
    'script/lib/turbo-tasks.ts',
    'script/lib/x-go-reads.txt',
  ),
  ...frame(
    'a test with no file of its own here',
    'script/lib/ci-binaries.test.ts',
    'script/lib/clio-watch.test.ts',
    'script/lib/code-rule-coverage.test.ts',
    'script/lib/code-size.test.ts',
    'script/lib/crew-dna-cloud.test.ts',
    'script/lib/crow-start.test.ts',
    'script/lib/emoji-literals.test.ts',
    'script/lib/gate-queue-cpu.test.ts',
    'script/lib/gate-queue-line.test.ts',
    'script/lib/gate-queue-order-wrapped.test.ts',
    'script/lib/gate-queue-order.test.ts',
    'script/lib/gate-queue-status.test.ts',
    'script/lib/gate-queue.test.ts',
    'script/lib/git-crypt-rename-check.test.ts',
    'script/lib/git-slim.test.ts',
    'script/lib/index-run.test.ts',
    'script/lib/memory-load-agents-md.test.ts',
    'script/lib/memory-load-rule-lazy.test.ts',
    'script/lib/model-cards-cap.test.ts',
    'script/lib/node-starts.test.ts',
    'script/lib/output-styles.test.ts',
    'script/lib/package-json-shape.test.ts',
    'script/lib/plugin-bin-imports.test.ts',
    'script/lib/recipe-brief.test.ts',
    'script/lib/recipe-shape.test.ts',
    'script/lib/reply-check.test.ts',
    'script/lib/research-lanes.test.ts',
    'script/lib/skill-size.test.ts',
    'script/lib/stash-resets.test.ts',
    'script/lib/suites-in-clean-clone.test.ts',
    'script/lib/test-bun.test.ts',
    'script/lib/test-commit-repo.test.ts',
    'script/lib/test-commit.test.ts',
    'script/lib/test-cpu-budget.test.ts',
    'script/lib/test-piece.test.ts',
    'script/lib/test-pushed.test.ts',
    'script/lib/test-vm-go-leg.test.ts',
    'script/lib/test-vm-go.test.ts',
    'script/lib/turbo-report.test.ts',
    'script/lib/turbo-test.test.ts',
    'script/lib/vibe-contract.test.ts',
    'script/lib/wind-threshold.test.ts',
  ),
];

const DOCS_PLACES: readonly Place[] = [
  place('~/frame/docs/adr', 'decisions about the repo', 5, OURS),
  place('~/frame/docs/agents', 'how the skills use our tracker', 5, OURS),
  place(
    '~/frame/docs/knowledge',
    'facts to read before a delicate move',
    50,
    OURS,
  ),
  place(
    '~/frame/docs/research',
    'answered questions, each with the day it dies',
    50,
    OURS,
  ),
  place('~/frame/docs/research-log', 'one page a research run', 20, OURS),
  place(
    '~/frame/docs/test-drive',
    'tools on trial, measured over time',
    50,
    OURS,
  ),
  place('~/frame/docs/tracker', 'words and decisions of the tracker', 5, OURS),
];

export const PLACES: readonly Place[] = [
  ...SHELF_PLACES,
  ...STATE_PLACES,
  ...SCRATCH_PLACES,
  ...FRAME_PLACES,
  ...SCRIPT_PLACES,
  ...DOCS_PLACES,
];

// a mapped root holds nothing without a row. `goes` names the right home for a stray: the first pattern its name matches
export const ROOTS: readonly Root[] = [
  {
    at:   SHELF,
    git:  SHELF_IN_FRAME,
    goes: [
      [ /\.log$|log/, `${ SHELF }/logs` ],
      [ /seen|stamp/, `${ SHELF }/seen` ],
      [ /thread|lane|fleet|usage|verified/, `${ SHELF }/fleet` ],
      [ /\.(ts|py|sh)$/, `${ SHELF }/hooks` ],
      [ /./, `${ SHELF }/board` ],
    ],
    // written beside a file for a moment, then renamed over it or let go
    passing: /\.tmp$|\.sync$|\.lock$|^\.DS_Store$/,
  },
  {
    at:   '~/frame',
    git:  '',
    goes: [
      [ /\.md$/, 'docs/' ],
      [ /\.(ts|py|sh|js)$/, 'its feature’s folder' ],
      [ /\.(png|gif|svg|jpe?g)$/, 'assets/' ],
      [ /./, 'its feature’s folder; a new feature gets a row' ],
    ],
    passing: /\.tmp$|\.lock$|\.scratch\.ts$/,
  },
  ...[ 'script', 'script/lib' ].map((dir) => ({
    at:   `~/frame/${ dir }`,
    git:  dir,
    goes: [
      [
        /./,
        'the folder of the feature it serves (hotkeys/, herdr/, x/, a skill’s scripts/)',
      ],
    ] as const,
    passing: /^\.DS_Store$|^__pycache__$|\.tmp$/,
  })),
  {
    at:      '~/frame/docs',
    git:     'docs',
    goes:    [[ /./, 'docs/research, docs/knowledge or docs/test-drive' ]],
    passing: /^\.DS_Store$/,
  },
];

/* Types */

export type Clean =
  | ReturnType<typeof age>
  | ReturnType<typeof keep>
  | ReturnType<typeof owner>
  | typeof lane
  | typeof laneCopies
  | typeof scratch;

export type Place = {
  at:    string;
  // its home after the shelf's move; the same as `at` for all that stays
  next:  string;
  what:  string;
  // frame paths of what reads or writes it; none: clio's own scripts, or a person
  reads: readonly string[];
  clean: Clean;
  // `null`: git holds it, or a program remakes it, so its size is nobody’s worry
  capMb: number | null;
};

export type Root = {
  at:      string;
  // the same root as git names it
  git:     string;
  goes:    readonly (readonly [RegExp, string])[];
  passing: RegExp;
};

type ShelfFolder = (typeof SHELF_FOLDERS)[ number ][ 'name' ];
