import { beforeEach, describe, expect, test, vi } from 'vitest';

// FRM-585 A2: a note of the thread shown hears of its thread's state and of its line landing, and of no other thread's
const at = vi.hoisted(() => ({
  /** a `ps` that answers nothing */
  isPsDown:    false,
  /** the next read of a thread's state never answers */
  isStateLost: false,
  /** the long wait of a chat that says it could not read runs out at once too */
  isLongOver:  false,
  /** a wait for the read's answer runs out at once; otherwise it never does */
  isWaitOver:  false,
  joined:      null as string | null,
  joinedText:  '',
  /** what the storage keeps past a reload, his place aside */
  kept:        new Map<string, string>(),
  /** the lost reads' answers, given late by a test */
  late:        [] as ((answer: object) => void)[],
  /** gives the lost state read its answer, late */
  lateState:   (_text: string) => {},
  lines:       [] as { id: string; isWaiting?: boolean; text: string }[],
  /** transcript reads herdr drops: each never answers (FRM-717, a burst of mod reloads) */
  lost:        0,
  /** older pages herdr drops: each never answers */
  lostPages:   0,
  /** reads of his reactions herdr drops */
  lostRecords: 0,
  /** what the log of lost reads was told, and of which file */
  logged:      [] as [string, string][],
  /** the made-up time while each read is slow, and what is due on it */
  clock:       { due: [] as { at: number; run: () => void }[], now: 0 },
  /** how long each read of a transcript takes on that clock, and the lines it brings; null reads at once */
  slow:        null as { lines: { id: string; text: string }[]; ms: number } | null,
  /** folders not made yet: herdr's watch of one rejects */
  missing:     new Set<string>(),
  /** the older pages left, next first: the rows each draws above */
  pages:       [] as { id: string; kind: string; text: string }[][],
  place:       null as { id: string; offset: number } | null,
  /** the stash's reactions record of the open thread, null with none */
  reactions:   null as string | null,
  /** the text of the row he reads before an older page joins it, and after */
  readText:    '',
  /** readers made so far */
  readers:     0,
  /** the paths a folder's watch names at its change, by folder; the folder itself when none is set */
  reported:    new Map<string, string[]>(),
  /** his saved reading place, as the storage holds it */
  saved:       null as string | null,
  /** the stash's «You should know» record of the open thread, null with none */
  sideNotes:   null as string | null,
  /** the conversation each Claude is on, by pid, once a /clear moved it */
  sids:        new Map<string, string | null>(),
  state:       null as object | string | null,
  /** resolves the pending wait for a change of each folder */
  touch:       new Map<string, () => void>(),
}));
const STATES = vi.hoisted(() => '/h/.claude/shelf/board/herdr-state');
vi.mock('gpui-kit', () => ({ View: class {}, div: () => null }));
vi.mock('gpui-base', () => ({
  Textarea:                {},
  TextareaState:           {},
  VirtualListScrollHandle: {},
  h_flex:                  () => null,
  v_flex:                  () => null,
}));
vi.mock('fs/promises', () => ({ readdir: async () => [ '11.json', '22.json' ] }));
vi.mock('herdr', () => ({
  agents:  () => [{}],
  appHome: () => '/app',
  exec:    async (_program: string, args: string[]) => ({
    code: args[ 1 ]?.startsWith('mkdir -p')
      ? (at.logged.push([ args[ 4 ] ?? '', args[ 5 ]?.split('/').at(-1) ?? '' ]), 0)
      : 0,
    stdout: at.isPsDown
      ? ''
      : ' 1 09:00 /sbin/launchd\n11 01:00 claude HC_TERMINAL_ID=t1\n22 01:00 claude HC_TERMINAL_ID=t2',
  }),
  home:         () => '/h',
  readTextFile: async (path: string) => {
    const pid = /sessions\/(\d+)\.json$/.exec(path)?.[ 1 ];
    if (pid && at.sids.get(pid) === null) return '{"cwd":';
    if (pid)
      return JSON.stringify({
        cwd:       '/w',
        sessionId: at.sids.get(pid) ?? `s-${ pid }`,
      });
    if (path.endsWith('fleet.json')) return null;
    if (path.includes('/shelf/board/reactions/') && at.lostRecords > 0) {
      at.lostRecords -= 1;

      return new Promise<string>(() => {});
    }
    if (path.includes('/shelf/board/reactions/')) return at.reactions;
    if (path.includes('/shelf/seen/you-should-know/')) return at.sideNotes;
    if (at.isStateLost && path.startsWith(STATES)) {
      at.isStateLost = false;

      return new Promise<string>((done) => {
        at.lateState = done;
      });
    }
    if (at.state instanceof Error) throw at.state;

    return typeof at.state === 'string' ? at.state : JSON.stringify(at.state);
  },
  watchFolder: (dir: string) =>
    Object.assign(
      at.missing.has(dir)
        ? Promise.reject(new Error(`herdr.watchFolder: ${ dir }`))
        : new Promise((done) =>
            at.touch.set(dir, () => done(at.reported.get(dir) ?? [ dir ])),
          ),
      { cancel: () => {} },
    ),
}));
vi.stubGlobal('localStorage', {
  getItem: (key: string) => at.kept.get(key) ?? at.saved,
  setItem: (key: string, text: string) => at.kept.set(key, text),
});
vi.mock('./reader.js', () => {
  const createReader = (): object => ({
    fresh:   createReader,
    take:    () => {},
    made:    ++at.readers,
    readNew: () => {
      if (at.slow) {
        const { lines, ms } = at.slow;

        return new Promise((done) =>
          at.clock.due.push({
            at:  at.clock.now + ms,
            run: () => done({ isRestart: false, lines }),
          }),
        );
      }
      if (at.lost > 0) {
        at.lost -= 1;

        // held, so a test can answer it late
        return new Promise((done) => at.late.push(done));
      }

      return Promise.resolve({
        isRestart: false,
        lines:     at.lines.splice(0),
      });
    },
  });

  return { createReader };
});
vi.mock('./pages.js', () => ({
  createPages: () => ({
    close:   () => {},
    isStart: () => at.pages.length === 0,
    next:    () => {
      if (at.lostPages > 0) {
        at.lostPages -= 1;

        return new Promise(() => {});
      }
      const page = at.pages.shift();
      if (page && at.slow) {
        const { ms } = at.slow;

        return new Promise((done) =>
          at.clock.due.push({ at: at.clock.now + ms, run: () => done(page) }),
        );
      }

      return page ? Promise.resolve(page) : null;
    },
  }),
}));
const { createThreadFeed } = await import('./thread-feed.js');
const { sidOf } = await import('../_shared/thread.js');

const quiet = (): unknown =>
  new Proxy(() => undefined, { apply: () => quiet(), get: () => quiet() });
const tick = async () => {
  for (let i = 0; i < 200; i++) await Promise.resolve();
};
/** folder-change.js's pause before it watches again, each ended by a test */
const WATCH_RETRY_MS = 5000;
const pauses: (() => void)[] = [];
/** lost-reads.js's look with no change told, each ended by a test */
const LOOK_MS = 5000;
let looks: (() => void)[] = [];
/** lost-reads.js's wait on top of the first, in a chat that said it could not read */
const LONG_WAIT_MS = 50_000;
/** the 2 s look at the shown thread */
let lookAgain = () => {};
/** lets the made-up time run */
async function pass(ms: number) {
  const { clock } = at;
  const end = clock.now + ms;

  for (;;) {
    clock.due.sort((a, b) => a.at - b.at);
    if (!clock.due[ 0 ] || clock.due[ 0 ].at > end) break;
    const next = clock.due.shift();
    clock.now = next?.at ?? end;
    next?.run();
    await tick();
  }
  clock.now = end;
}
const cx = {
  notify: () => {},
  // the wait runs out a macrotask later, past every read that answers
  sleep:  (ms: number) =>
    new Promise((done) => {
      if (at.slow)
        at.clock.due.push({ at: at.clock.now + ms, run: () => done(null) });
      else if (ms === LOOK_MS) looks.push(() => done(null));
      else if (ms === LONG_WAIT_MS ? at.isLongOver : at.isWaitOver)
        setTimeout(done, 0);
    }),
  spawn: (job: (c: unknown) => unknown) => job(cx),
  timer: {
    after: (ms: number, run: (c: unknown) => void) =>
      ms === WATCH_RETRY_MS ? pauses.push(() => run(cx)) : run(cx),
    every: (_ms: number, run: (c: unknown) => void) => {
      lookAgain = () => run(cx);
    },
  },
};
const STATE_DIR = STATES;

/** a page whose last reply joins the first row shown */
const JOINING = [{ id: 'page', kind: 'reply', text: '' }];

function world() {
  const said = {
    arrived:  [] as [string, readonly { text: string }[]][],
    changed:  0,
    /** the transcript named as the views let go of the old thread: the draft they show is that one's */
    cleared:  [] as (string | null)[],
    followed: [] as string[][],
    /** times the failed pictures were given their next try */
    forgot:   0,
    landed:   [] as unknown[][],
    restored: [] as unknown[][],
    settled:  [] as [string, unknown][],
  };
  const answer = { arrived: true, settle: async () => true };
  let joins: unknown = null;
  const rows: object[] = [];
  const feed: ReturnType<typeof createThreadFeed> = createThreadFeed({
    ...(Object.fromEntries(
      [ 'band', 'findBar', 'heights', 'links', 'pickers', 'relayNames' ].map(
        (k) => [ k, quiet() ],
      ),
    ) as object),
    sent: {
      forgetFailed: () => {
        said.forgot += 1;
      },
    },
    clearShown: () => {
      said.cleared.push(feed.file());
      joins = null;
    },
    list: {
      land:     (...to: unknown[]) => said.landed.push(to),
      placeNow: () => ({ height: 300, place: at.place }),
      reset:    () => {},
      restore:  (...to: unknown[]) => said.restored.push(to),
      room:     () => 900,
      size:     () => ({ height: 100, width: 900 }),
    },
    look:  () => undefined,
    model: {
      add: (lines: object[]) => {
        for (const line of lines) rows.push({ kind: 'mine', ...line });

        return {
          changed: (lines as { id: string }[]).map((l) => l.id),
          removed: 0,
        };
      },
      addEarlier: (page: object[]) => {
        // the page's last reply takes the first row in
        if (page === JOINING) at.joined = 'page';
        else rows.unshift(...page);

        return { added: page === JOINING ? 0 : page.length };
      },
      indexOf: (id: string) =>
        id === 'placed'
          ? rows.findIndex((row) => (row as { id: string }).id === id)
          : id === 'l2'
            ? 0
            : -1,
      get rows() {
        if (at.joined) return [{ id: at.joined, text: at.joinedText }];

        return at.readText ? [{ id: 'l2', text: at.readText }] : rows;
      },
    },
    notes: {
      arrived: (file: string, rows: readonly { text: string }[]) => {
        said.arrived.push([ file, rows ]);

        return answer.arrived;
      },
      settle: (file: string) => {
        said.settled.push([ file, feed.joinsOf(file) ]);

        return answer.settle();
      },
    },
    notesChanged: () => {
      said.changed += 1;
    },
    quill: {
      follow: (...files: string[]) =>
        said.followed.push(files.map((f) => sidOf(f))),
      learnSkills:   () => {},
      setDiskSkills: () => {},
    },
    rows: {
      booked:     (shown: object[]) => shown,
      clearFiles: () => {},
      shown:      (all: { kind: string }[]) =>
        all.filter((row) => row.kind !== 'tool'),
    },
    sendPath: {
      joins:       () => joins,
      magic:       { arrived: () => null },
      settle:      () => {},
      showSettled: () => {},
      takeJoins:   (next: unknown) => {
        joins = next;
      },
      waitingArrived: () => false,
    },
  } as never);
  feed.start(cx as never);

  return { answer, feed, said };
}
const open = async (w: ReturnType<typeof world>, address: string) => {
  w.feed.follow(address, cx as never);
  await tick();
};

beforeEach(() => {
  pauses.length = 0;
  looks = [];
  at.isStateLost = false;
  at.lost = 0;
  at.lostPages = 0;
  at.lostRecords = 0;
  at.logged = [];
  at.late = [];
  at.readers = 0;
  at.clock = { due: [], now: 0 };
  at.slow = null;
  at.isLongOver = false;
  at.isWaitOver = false;
  at.joined = null;
  at.lines = [];
  at.pages = [];
  at.place = null;
  at.state = { joins: { joined: [], taken: [ 'j1' ] } };
  at.touch.clear();
  at.sids.clear();
  at.isPsDown = false;
  at.kept.clear();
  at.missing.clear();
  at.reported.clear();
  at.reactions = null;
  at.saved = null;
  at.sideNotes = null;
});

// FRM-582 A: what the stash's own writer puts in the record is what the chat draws, a change redrawing by itself
const { myReactionsText } =
  await import('../../../../.claude/plugin-x/mods/x-mod-stash/hooks/reactions.ts');
const REACTIONS = '/h/.claude/shelf/board/reactions';
const JOINS = '/h/.claude/shelf/board/herdr-joins';
const SIDE_NOTES = '/h/.claude/shelf/seen/you-should-know';

test.each([
  [
    'an agent’s ✅ on his message shows',
    [{ at: 2, emoji: '✅', messageId: 'm1' }],
    [{ at: 2, emoji: '✅', messageId: 'm1' }],
  ],
  [
    'a 👀 swapped for ✅ shows only ✅',
    [{ at: 3, emoji: '✅', messageId: 'm1' }],
    [{ at: 3, emoji: '✅', messageId: 'm1' }],
  ],
  [ 'an unreact, its line gone, shows nothing', [], []],
])('%s, with no new message to cause it', async (_case, mine, shown) => {
  at.reactions = myReactionsText([{ at: 1, emoji: '👀', messageId: 'm1' }]);
  const w = world();
  await open(w, 't1');
  expect(w.feed.reactions()).toEqual([{ at: 1, emoji: '👀', messageId: 'm1' }]);
  const changed = w.said.changed;
  at.reactions = myReactionsText(mine);
  at.touch.get(REACTIONS)?.();
  await tick();
  expect(w.feed.reactions()).toEqual(shown);
  // no transcript line landed: the notes saw nothing
  expect(w.said.changed).toBe(changed);
});

// FRM-717: after a burst of mod reloads herdr may drop a read's answer, and the chat sat on «Reading the thread…»
test('a first read herdr never answers is read again, and the thread opens', async () => {
  at.lost = 1;
  at.isWaitOver = true;
  const w = world();
  await open(w, 't1');
  // each wait runs out a macrotask later: wait on the outcome, never a fixed sleep a busy runner outruns
  await vi.waitFor(() => expect(w.feed.isRead()).toBe(true));
  expect([ w.feed.error(), w.feed.isRead() ]).toEqual([ null, true ]);
});

test('a read lost twice says so, never a frozen «Reading»', async () => {
  at.lost = 2;
  at.isWaitOver = true;
  const w = world();
  await open(w, 't1');
  await vi.waitFor(() => expect(w.feed.error()).toMatch(/no answer/));
});

test('an answer that comes after the second wait ran out draws nothing', async () => {
  at.lost = 2;
  at.isWaitOver = true;
  const w = world();
  await open(w, 't1');
  await vi.waitFor(() => expect(w.feed.error()).toMatch(/no answer/));
  at.late[ 1 ]?.({ isRestart: false, lines: [{ id: 'z', text: 'late' }] });
  await tick();
  expect([ w.feed.error(), w.feed.isRead(), w.said.arrived ]).toEqual([
    expect.stringMatching(/no answer/),
    false,
    [],
  ]);
});

// 22 Dec: one read of a busy thread was lost, and the chat stood still for an hour with no word (FRM-768:W12)
const PROJECT = '/h/.claude/projects/-w';
const say = (...ids: string[]) => {
  at.lines = ids.map((id) => ({ id, text: `line ${ id }` }));
  at.touch.get(PROJECT)?.();
};
const drawn = (w: ReturnType<typeof world>) =>
  w.said.arrived.flatMap(([ , rows ]) => rows.map((r) => r.text));

test('a picture that failed gets its next try at each opening, never at a look', async () => {
  const w = world();
  await open(w, 't1');

  for (const look of looks.splice(0)) look();
  await tick();
  expect(w.said.forgot).toBe(1);
  await open(w, 't2');
  expect(w.said.forgot).toBe(2);
});

test('a new line whose read is lost shows by itself, once, in the thread as it stands', async () => {
  const w = world();
  await open(w, 't1');
  at.isWaitOver = true;
  at.lost = 1;
  say('a', 'b');
  await vi.waitFor(() => expect(drawn(w)).toEqual([ 'line a', 'line b' ]));
  at.late[ 0 ]?.({ isRestart: false, lines: [{ id: 'a', text: 'line a' }] });
  await tick();
  expect([ drawn(w), w.feed.error() ]).toEqual([[ 'line a', 'line b' ], null ]);
  // the views never let go of the thread: his draft, his place and his open folds stand
  expect(w.said.cleared).toHaveLength(2);
  expect(at.logged).toEqual([[ 'new lines', 's-11.jsonl' ]]);
  say('c');
  await vi.waitFor(() => expect(drawn(w).at(-1)).toBe('line c'));
});

test('new lines lost twice say so, and the next line brings them all', async () => {
  const w = world();
  await open(w, 't1');
  at.isWaitOver = true;
  at.lost = 2;
  say('a');
  await vi.waitFor(() => expect(w.feed.error()).toMatch(/no answer/));
  say('a', 'b');
  await vi.waitFor(() => expect(drawn(w)).toEqual([ 'line a', 'line b' ]));
  expect(w.feed.error()).toBe(null);
});

test('a first read lost twice opens the thread at its next line', async () => {
  at.lost = 2;
  at.isWaitOver = true;
  const w = world();
  await open(w, 't1');
  await vi.waitFor(() => expect(w.feed.error()).toMatch(/no answer/));
  say('a');
  await vi.waitFor(() => expect(w.feed.isRead()).toBe(true));
  expect([ w.feed.error(), drawn(w) ]).toEqual([ null, [ 'line a' ]]);
});

// 24 Dec: behind a game each answer took herdr 10 to 15 s, and a chat that dropped it at 10 s stayed unread for good
// a read is three commands: the size, the first line's start, the lines
const SLOW_MS = 3 * 12_000;

test('a chat that could not be read waits for a slow answer, and opens with it', async () => {
  at.slow = { lines: [{ id: 'a', text: 'slow' }], ms: SLOW_MS };
  const w = world();
  await open(w, 't1');
  // a first read keeps its short wait, so a real fault shows fast
  await pass(20_000);
  expect(w.feed.error()).toMatch(/no answer/);
  await pass(5000 + SLOW_MS - 1);
  expect([ w.feed.error(), drawn(w) ]).toEqual([
    expect.stringMatching(/no answer/),
    [],
  ]);
  await pass(1);
  expect([ w.feed.error(), w.feed.isRead(), drawn(w) ]).toEqual([
    null,
    true,
    [ 'slow' ],
  ]);
});

test('the older pages of a slow thread are waited for too', async () => {
  at.slow = { lines: [{ id: 'a', text: 'slow' }], ms: SLOW_MS };
  at.pages = [[{ id: 'old', kind: 'mine', text: 'older' }]];
  const w = world();
  await open(w, 't1');
  await pass(25_000 + SLOW_MS);
  expect(w.feed.isRead()).toBe(true);
  await pass(SLOW_MS);
  expect(drawn(w)).toContain('older');
});

test('a thread that reads fast again gives a lost read up after the short wait', async () => {
  at.slow = { lines: [{ id: 'a', text: 'slow' }], ms: SLOW_MS };
  const w = world();
  await open(w, 't1');
  await pass(25_000 + SLOW_MS);
  at.slow = { lines: [{ id: 'b', text: 'fast' }], ms: 1 };
  await pass(5002);
  expect(drawn(w)).toContain('fast');
  at.logged = [];
  at.slow = { lines: [], ms: SLOW_MS };
  await pass(5000 + 10_000);
  expect(at.logged).toHaveLength(1);
});

test.each([
  [
    'he stayed at the newest: his place comes back',
    () => {},
    { landed: [[ 'placed', 4 ]], restored: [] },
  ],
  [
    'he scrolled to a message: it stays where it is, the page above it',
    () => {
      at.place = { id: 'a', offset: 40 };
    },
    { landed: [], restored: [[ 'a', 40 ]] },
  ],
  [
    'he scrolled and came back to the end: he stays there',
    () => {
      at.saved = null;
    },
    { landed: [], restored: [] },
  ],
])('his old place comes in with a slow page, %s', async (_name, move, came) => {
  at.saved = JSON.stringify({ id: 'placed', offset: 4 });
  at.slow = { lines: [{ id: 'a', text: 'slow' }], ms: SLOW_MS };
  at.pages = [[{ id: 'placed', kind: 'mine', text: 'older' }]];
  const w = world();
  await open(w, 't1');
  await pass(25_000 + SLOW_MS);
  move();
  await pass(SLOW_MS);
  expect(drawn(w)).toContain('older');
  expect({ landed: w.said.landed, restored: w.said.restored }).toEqual(came);
});

test('a quick look that brings no line leaves a slow thread its long wait', async () => {
  at.slow = { lines: [{ id: 'a', text: 'slow' }], ms: SLOW_MS };
  const w = world();
  await open(w, 't1');
  await pass(25_000 + SLOW_MS);
  at.slow = { lines: [], ms: 1 };
  await pass(5002);
  at.logged = [];
  at.slow = { lines: [{ id: 'b', text: 'slow too' }], ms: SLOW_MS };
  await pass(5000 + SLOW_MS);
  expect([ at.logged, drawn(w).includes('slow too') ]).toEqual([[], true ]);
});

test('a thread opened after a slow one says a lost read as fast as any', async () => {
  at.slow = { lines: [], ms: SLOW_MS };
  const w = world();
  await open(w, 't1');
  await pass(20_000);
  await open(w, 't2');
  expect(w.feed.error()).toBe(null);
  await pass(20_000);
  expect(w.feed.error()).toMatch(/no answer/);
});

test('a slow answer for a thread he left meanwhile draws nothing in the next one', async () => {
  at.slow = { lines: [{ id: 'a', text: 'slow' }], ms: SLOW_MS };
  const w = world();
  await open(w, 't1');
  await pass(30_000);
  at.slow = { lines: [{ id: 'b', text: 'next' }], ms: 1 };
  await open(w, 't2');
  await pass(SLOW_MS);
  expect([
    w.feed.error(),
    w.feed.file()?.split('/').at(-1),
    drawn(w).includes('slow'),
  ]).toEqual([ null, 's-22.jsonl', false ]);
  expect(drawn(w)).toContain('next');
});

test('a chat that could not be read asks again when its long wait runs out too', async () => {
  at.lost = 3;
  at.isWaitOver = true;
  at.isLongOver = true;
  const w = world();
  await open(w, 't1');
  await vi.waitFor(() => expect(w.feed.error()).toMatch(/no answer/));

  for (const look of looks.splice(0)) look();
  await vi.waitFor(() => expect(w.feed.isRead()).toBe(true));
  expect(at.logged).toHaveLength(3);
});

test('a new line shows though the watch never told of it', async () => {
  const w = world();
  await open(w, 't1');
  at.lines = [{ id: 'a', text: 'line a' }];

  for (const look of looks.splice(0)) look();
  await vi.waitFor(() => expect(drawn(w)).toEqual([ 'line a' ]));
});

test("the look comes on time while the thread's own subagents write beside it", async () => {
  const w = world();
  await open(w, 't1');
  const first = looks.splice(0);
  at.lines = [{ id: 'a', text: 'line a' }];
  at.reported.set(PROJECT, [ `${ PROJECT }/s-11/subagents/agent-1.jsonl` ]);

  for (let i = 0; i < 3; i++) {
    at.touch.get(PROJECT)?.();
    await tick();
  }
  expect(drawn(w)).toEqual([]);

  for (const look of first) look();
  await vi.waitFor(() => expect(drawn(w)).toEqual([ 'line a' ]));
});

test('a watch herdr let go reads again at the look, never at once', async () => {
  const w = world();
  await open(w, 't1');
  at.lines = [{ id: 'a', text: 'line a' }];
  at.reported.set(PROJECT, []);
  at.touch.get(PROJECT)?.();
  await tick();
  expect(drawn(w)).toEqual([]);
  at.reported.delete(PROJECT);

  for (const look of looks.splice(0)) look();
  await vi.waitFor(() => expect(drawn(w)).toEqual([ 'line a' ]));
  // the watch armed after it tells of the next line
  at.lines = [{ id: 'b', text: 'line b' }];
  at.touch.get(PROJECT)?.();
  await vi.waitFor(() => expect(drawn(w)).toEqual([ 'line a', 'line b' ]));
});

test('a place whose page never comes holds no new line', async () => {
  at.isWaitOver = false;
  at.saved = JSON.stringify({ id: 'gone', offset: 4 });
  at.lostPages = 1;
  const w = world();
  await open(w, 't1');
  say('a');
  await vi.waitFor(() => expect(drawn(w)).toEqual([ 'line a' ]));
});

test('an older page that is lost is asked again, and holds no new line', async () => {
  const w = world();
  await open(w, 't1');
  at.isWaitOver = true;
  at.lostPages = 1;
  at.pages = [[ message('old') ]];
  w.feed.loadEarlier(cx as never);
  await vi.waitFor(() => expect(drawn(w)).toEqual([ 'a line' ]));
  say('a');
  await vi.waitFor(() => expect(drawn(w).at(-1)).toBe('line a'));
  expect(at.logged).toEqual([[ 'an older page', 's-11.jsonl' ]]);
});

test('a lost read of the reactions is asked again', async () => {
  at.isWaitOver = true;
  at.lostRecords = 1;
  at.reactions = myReactionsText([{ at: 1, emoji: '👀', messageId: 'm1' }]);
  const w = world();
  await open(w, 't1');
  await vi.waitFor(() => expect(w.feed.reactions()).toHaveLength(1));
});

test("the reactions' watch herdr let go is armed again at the look, never at once", async () => {
  const w = world();
  await open(w, 't1');
  at.reactions = myReactionsText([{ at: 1, emoji: '👀', messageId: 'm1' }]);
  const letGo = at.touch.get(REACTIONS);
  at.reported.set(REACTIONS, []);
  letGo?.();
  await tick();
  expect(at.touch.get(REACTIONS)).toBe(letGo);
  expect(w.feed.reactions()).toHaveLength(0);

  for (const look of looks.splice(0)) look();
  await vi.waitFor(() => expect(w.feed.reactions()).toHaveLength(1));
  expect(at.touch.get(REACTIONS)).not.toBe(letGo);
});

test('a thread shown while the first read waits keeps its own reader', async () => {
  at.lost = 1;
  at.isWaitOver = true;
  const w = world();
  await open(w, 't1');
  expect(at.late).toHaveLength(1);
  w.feed.follow('t2', cx as never);
  await vi.waitFor(() => expect(w.feed.isRead()).toBe(true));
  await new Promise((done) => setTimeout(done, 5));
  await tick();
  // t1's stalled read makes no retry reader once t2 is shown: one reader each
  expect([ w.feed.file(), w.feed.isRead(), at.readers ]).toEqual([
    expect.stringContaining('s-22'),
    true,
    2,
  ]);
});

// a thread opened in the second before cc made its transcript folder, his wisp of 3 Dec
test('a thread whose transcript folder is not made yet reads it once it is', async () => {
  const dir = '/h/.claude/projects/-w';
  at.missing.add(dir);
  const w = world();
  await open(w, 't1');
  at.missing.delete(dir);
  at.lines = [{ id: 'a', text: 'a line' }];
  at.touch.get('/h/.claude/projects')?.();
  await tick();
  expect(w.feed.error()).toBeNull();
  expect(w.said.arrived).toEqual([
    [ w.feed.file(), [ expect.objectContaining({ text: 'a line' }) ]],
  ]);
});

// FRM-717: the shelf is a link into frame, so a watch on it names a folder made under it by its real path
test('a record folder made after the thread opened is read, its watch naming it by its real path', async () => {
  at.missing.add(SIDE_NOTES);
  const w = world();
  await open(w, 't1');
  at.missing.delete(SIDE_NOTES);
  at.sideNotes = JSON.stringify({
    explanation: '',
    line:        'a note',
    shownAt:     1,
    tag:         'Heads up',
  });
  at.reported.set('/h/.claude/shelf/seen', [
    '/real/frame/home/.claude/shelf/seen/you-should-know/s-11.jsonl',
  ]);
  at.touch.get('/h/.claude/shelf/seen')?.();
  await tick();
  at.touch.get(SIDE_NOTES)?.();
  await tick();
  expect(w.feed.sideNotes().map((n) => n.line)).toEqual([ 'a note' ]);
});

test("the thread's notes settle by its state, at its opening and at each change of it", async () => {
  const w = world();
  await open(w, 't1');
  const file = w.feed.file();
  expect(file).toContain('s-11');
  expect(w.said.settled).toEqual([[ file, { joined: [], taken: [ 'j1' ] }]]);
  at.state = { joins: { joined: [ 'j1' ], taken: [] } };
  at.touch.get(STATE_DIR)?.();
  await tick();
  expect(w.said.settled.at(-1)).toEqual([ file, { joined: [ 'j1' ], taken: [] }]);
  expect(w.said.changed).toBe(2);
});

test('a state read herdr never answers is given up: the next change is read', async () => {
  const w = world();
  await open(w, 't1');
  const file = w.feed.file() ?? '';
  at.isWaitOver = true;
  at.isStateLost = true;
  at.touch.get(STATE_DIR)?.();
  await vi.waitFor(() => expect(at.isStateLost).toBe(false));
  at.state = { joins: { joined: [ 'j1' ], taken: [] } };
  at.touch.get(STATE_DIR)?.();
  await vi.waitFor(() =>
    expect(w.feed.joinsOf(file)).toEqual({ joined: [ 'j1' ], taken: [] }),
  );
});

test('a state read given up that answers after a newer one changes nothing', async () => {
  const w = world();
  await open(w, 't1');
  const file = w.feed.file() ?? '';
  at.isWaitOver = true;
  at.isStateLost = true;
  at.touch.get(STATE_DIR)?.();
  await vi.waitFor(() => expect(at.isStateLost).toBe(false));
  const newer = { joined: [ 'j2' ], taken: [] };
  at.state = { joins: newer };
  at.touch.get(STATE_DIR)?.();
  await vi.waitFor(() => expect(w.feed.joinsOf(file)).toEqual(newer));
  at.lateState('{"joins":{"joined":["j1"],"taken":[]}}');
  await tick();
  expect(w.feed.joinsOf(file)).toEqual(newer);
});

test('herdr refuses the watch of the state folder: it is read again after a pause, never left alone', async () => {
  at.missing.add(STATE_DIR);
  const w = world();
  await open(w, 't1');
  const file = w.feed.file() ?? '';
  expect(pauses).toHaveLength(1);
  at.missing.clear();
  at.state = { joins: { joined: [ 'j1' ], taken: [] } };
  pauses.shift()?.();
  await tick();
  expect(w.feed.joinsOf(file)).toEqual({ joined: [ 'j1' ], taken: [] });
});

test.each([
  [ 'cannot be read', new Error('busy') ],
  [ 'is half written', '{"joins":' ],
])(
  'a state that %s says nothing: what it listed stands',
  async (_how, broken) => {
    const w = world();
    await open(w, 't1');
    const file = w.feed.file() ?? '';
    at.state = broken;
    at.touch.get(STATE_DIR)?.();
    await tick();
    expect([ w.said.settled.length, w.feed.joinsOf(file) ]).toEqual([
      1,
      { joined: [], taken: [ 'j1' ] },
    ]);
    at.state = { joins: { joined: [ 'j1' ], taken: [] } };
    at.touch.get(STATE_DIR)?.();
    await tick();
    expect(w.said.settled).toHaveLength(2);
  },
);

test('a thread with no state file takes no joins', async () => {
  const w = world();
  at.state = null;
  await open(w, 't1');
  expect(w.feed.joinsOf(w.feed.file() ?? '')).toBeNull();
});

test('a state that moved no note says nothing', async () => {
  const w = world();
  w.answer.settle = async () => false;
  await open(w, 't1');
  expect([ w.said.settled.length, w.said.changed ]).toEqual([ 1, 0 ]);
});

test('what its state lists of its joins is unknown until it is read, and of another thread’s always', async () => {
  const w = world();
  await open(w, 't1');
  const first = w.feed.file() ?? '';
  expect(w.feed.joinsOf(first)).toEqual({ joined: [], taken: [ 'j1' ] });
  w.feed.follow('t2', cx as never);

  while (!w.feed.file()?.includes('s-22')) await Promise.resolve();
  const second = w.feed.file() ?? '';
  expect(w.feed.joinsOf(second)).toBeUndefined();
  await tick();
  expect(w.feed.joinsOf(second)).toEqual({ joined: [], taken: [ 'j1' ] });
  expect(w.feed.joinsOf(first)).toBeUndefined();
});

test('an answer that comes after he left the thread says nothing in the next one', async () => {
  const w = world();
  let done = (_is: boolean) => {};
  w.answer.settle = () =>
    new Promise((resolve) => {
      done = resolve;
    });
  await open(w, 't1');
  w.answer.settle = async () => false;
  await open(w, 't2');
  done(true);
  await tick();
  expect(w.said.changed).toBe(0);
});

test('his messages as they land, words that joined marked, never one still in the queue', async () => {
  const w = world();
  await open(w, 't1');
  const dir =
    [ ...at.touch.keys() ].find(
      (d) =>
        d !== STATE_DIR && d !== REACTIONS && d !== JOINS && d !== SIDE_NOTES,
    ) ?? '';
  const changed = w.said.changed;
  at.lines = [
    { id: 'a', isJoin: true, text: 'a line' },
    { id: 'b', isWaiting: true, text: 'queued' },
  ];
  at.touch.get(dir)?.();
  await tick();
  expect(w.said.arrived).toEqual([
    [
      w.feed.file(),
      [ expect.objectContaining({ isJoin: true, text: 'a line' }) ],
    ],
  ]);
  expect(w.said.changed).toBe(changed + 1);
  w.answer.arrived = false;
  at.lines = [{ id: 'c', text: 'another' }];
  at.touch.get(dir)?.();
  await tick();
  expect([ w.said.arrived.length, w.said.changed ]).toEqual([ 2, changed + 1 ]);
});

test.each([
  [ 'a reply', 'l2', [ 'page', 0, 260 ]],
  [ 'a note under it', 'l2#note-n1', [ 'page#note-n1', 40 ]],
  [ 'a file under it', 'l2#file-0', [ 'page#file-0', 40 ]],
  [ 'its pictures', 'l2#pictures', [ 'page#pictures', 40 ]],
  [ 'a side note under it', 'l2#side-17', [ 'page#side-17', 40 ]],
  [
    'an open call’s card',
    'l2#call-toolu_1#card',
    [ 'page#call-toolu_1#card', 40 ],
  ],
  [ 'a row the page left alone', 'l9', [ 'l9', 40 ]],
])(
  'an older page that joins the row he reads keeps his place on %s',
  async (_what, id, to) => {
    const w = world();
    await open(w, 't1');
    at.place = { id, offset: 40 };
    at.pages = [ JOINING ];
    w.feed.loadEarlier(cx as never);
    await tick();
    expect(w.said.restored).toEqual([ to ]);
  },
);

// FRM-768:W11: a thread he opens draws its messages from its pages, so a note among them is known before they draw
test('an older page tells the notes of his messages too', async () => {
  const w = world();
  at.pages = [[{ id: 'n', kind: 'mine', text: 'a note' }]];
  await open(w, 't1');
  expect(w.said.arrived.map(([ , rows ]) => rows.map((r) => r.text))).toEqual([
    [ 'a note' ],
  ]);
});

// the hunt's architect-reading 15: five kinds of row were looked for through 16 pages, then the place was lost
test.each([
  [ 'its pictures', 'l2#pictures', 1 ],
  [ 'its × in the queue', 'waiting-1#unsend', 0 ],
  [ 'a message in the queue', 'waiting-1', 0 ],
])(
  'a reload with %s first on screen reads no older page',
  async (_what, id, landed) => {
    const w = world();
    at.readText = 'a line';
    at.saved = JSON.stringify({ id, offset: 4 });
    // enough to fill the screen, and the pages it must leave alone
    at.pages = Array.from({ length: 12 }, () => [ message('m') ]);
    const left = () => at.pages.length;
    await open(w, 't1');
    const base = left();
    expect(w.said.landed).toHaveLength(landed);
    at.saved = null;
    at.pages = Array.from({ length: 12 }, () => [ message('m') ]);
    const plain = world();
    await open(plain, 't1');
    expect(base).toBe(left());
    at.readText = '';
  },
);

// the 🔎's round 1 on slice B: the page's own files come first in the joined row
test('an older page that brings a file above the row he reads keeps his place on the same file', async () => {
  const w = world();
  await open(w, 't1');
  at.readText = 'see [a](file:///tmp/a.md)';
  at.joinedText = `see [b](file:///tmp/b.md)\n\n${ at.readText }`;
  at.place = { id: 'l2#file-0', offset: 40 };
  at.pages = [ JOINING ];
  w.feed.loadEarlier(cx as never);
  await tick();
  expect(w.said.restored).toEqual([[ 'page#file-1', 40 ]]);
  at.readText = '';
  at.joinedText = '';
});

// FRM-723:W37: a 4 MiB page can be all pictures and Claude Code's own records, so a thread opened on one message or none
const message = (id: string) => ({ id, kind: 'mine', text: 'a line' });
const call = (id: string) => ({ id, kind: 'tool', text: 'Read' });

test('a thread whose newest page shows nothing opens on the messages above it', async () => {
  at.lines = [ { id: 'call', kind: 'tool', text: 'Read' } as never ];
  at.pages = [
    [],
    [ call('c1') ],
    [],
    ...'abcdefgh'.split('').map((id) => [ message(id) ]),
  ];
  const w = world();
  await open(w, 't1');
  // three screens of 100 px, a one-line message 69 px: five messages, the rest left for his scroll
  expect(at.pages).toHaveLength(3);
  expect(w.feed.isRead()).toBe(true);
});

test('one ask near the top reads past the pages that show nothing, and stops at the start', async () => {
  const w = world();
  await open(w, 't1');
  at.place = { id: 'x', offset: 4 };
  at.pages = [[], [], [ message('a') ]];
  w.feed.loadEarlier(cx as never);
  await tick();
  expect(at.pages).toEqual([]);
  // the two blank pages leave his scroll alone
  expect(w.said.restored).toEqual([[ 'x', 4 ]]);
});

describe('the conversation changes under the same Claude', () => {
  const look = async () => {
    lookAgain();
    await tick();
  };

  test('a /clear shows the new one, and the /resume back the old', async () => {
    const w = world();
    await open(w, 't1');
    const files = [ w.feed.file() ];

    for (const sid of [ 's-new', 's-11' ]) {
      at.sids.set('11', sid);
      await look();
      files.push(w.feed.file());
    }
    expect(files.map((f) => f?.split('/').at(-1))).toEqual([
      's-11.jsonl',
      's-new.jsonl',
      's-11.jsonl',
    ]);
    expect(w.feed.address()).toBe('t1');
    // his unsent words go along each time, and the quill is never shown as no thread's between
    expect(w.said.followed).toEqual([
      [ 's-11', 's-new' ],
      [ 's-new', 's-11' ],
    ]);
    expect(w.said.cleared).toEqual([ null, ...files ]);
  });

  test('a /clear while he looks at another tab: his words go along once he is back', async () => {
    const w = world();
    await open(w, 't1');
    const first = w.feed.file() ?? '';
    await open(w, 't2');
    at.sids.set('11', 's-new');
    await open(w, 't1');
    expect(w.said.followed).toEqual([[ 's-11', 's-new' ]]);
    // a send of the old conversation still on its way finds the quill he sees
    expect(w.feed.fileNow(first)).toBe(w.feed.file());
  });

  test('a /clear while the chat reloads: his words go along, and a send cut off finds the new one', async () => {
    const w = world();
    await open(w, 't1');
    const first = w.feed.file() ?? '';
    at.sids.set('11', 's-new');
    const next = world();
    await open(next, 't1');
    expect(next.said.followed).toEqual([[ 's-11', 's-new' ]]);
    expect(next.feed.fileNow(first)).toBe(next.feed.file());
  });

  test('another tab resumed what this one left by a /clear: its words stay there', async () => {
    const w = world();
    await open(w, 't1');
    await open(w, 't2');
    at.sids.set('11', 's-new');
    at.sids.set('22', 's-11');
    await look();
    const resumed = w.feed.file() ?? '';
    const before = w.said.followed.length;
    await open(w, 't1');
    expect(w.said.followed.slice(before)).toEqual([]);
    expect(w.feed.fileNow(resumed)).toBe(resumed);
  });

  test('another thread is no such move: each keeps its own quill', async () => {
    const w = world();
    await open(w, 't1');
    await open(w, 't2');
    await open(w, 't1');
    expect(w.said.followed).toEqual([]);
  });

  test('a thread first seen with its file half-written opens at the next look', async () => {
    at.sids.set('11', null);
    const w = world();
    await open(w, 't1');
    expect([ w.feed.file(), w.feed.error() ]).toEqual([
      null,
      'this thread has no session file yet',
    ]);
    at.sids.clear();
    await look();
    expect([ w.feed.file()?.endsWith('s-11.jsonl'), w.feed.error() ]).toEqual([
      true,
      null,
    ]);
  });

  test('a look that finds the same one, or its file half-written, opens nothing', async () => {
    const w = world();
    await open(w, 't1');
    const made = at.readers;
    await look();
    at.sids.set('11', null);
    await look();
    expect([ at.readers, w.feed.file()?.endsWith('s-11.jsonl') ]).toEqual([
      made,
      true,
    ]);
  });
});

// the hunt's bugs-herdr 50
test('a thread found stays writable, though a later ps answers nothing', async () => {
  const w = world();
  await open(w, 't1');
  const file = w.feed.file();
  at.isPsDown = true;
  lookAgain();
  await tick();
  expect([ w.feed.address(), w.feed.file() ]).toEqual([ 't1', file ]);
});
