import { beforeEach, describe, expect, test, vi } from 'vitest';

const herdr = vi.hoisted(() => {
  /** each pending watch, answered by a test with the changed list herdr would name */
  const watches: ((changed: string[]) => void)[] = [];

  return {
    exec:         vi.fn(),
    readTextFile: vi.fn(),
    watchFolder:  vi.fn(
      () => new Promise<string[]>((done) => watches.push(done)),
    ),
    watches,
  };
});
vi.mock('herdr', () => ({
  exec:         herdr.exec,
  home:         () => '/Users/me',
  readTextFile: herdr.readTextFile,
  watchFolder:  herdr.watchFolder,
}));

const { LANES, onShelfWrite, sessions } = await import('./shelf.js');

// `~/.claude/shelf` is a link into frame, and herdr names a change by the real path behind it (FRM-620:W58)
const REAL = '/Users/me/frame/home/.claude/shelf/fleet';
const LINKED = '/Users/me/.claude/shelf/fleet';

const settle = () => new Promise((done) => setTimeout(done, 0));

/** how often the watch's act ran after each changed list, in turn; it runs once at the start */
async function actsAfter(...lists: string[][]) {
  let acts = 0;
  onShelfWrite(fakeCx() as never, LANES, () => acts++);
  const seen = [ acts ];

  for (const changed of lists) {
    herdr.watches.shift()?.(changed);
    await settle();
    seen.push(acts);
  }

  return seen;
}

/** a view's context whose timers fire at once, their waits kept, never a 0 */
function fakeCx(waits: number[] = []) {
  return {
    spawn: (run: (cx: unknown) => Promise<void>) => void run(fakeCx(waits)),
    timer: {
      after: (ms: number, fire: () => void) => {
        if (ms > 0) waits.push(ms);
        fire();
      },
    },
  };
}

beforeEach(() => {
  herdr.watches.length = 0;
});

describe('a shelf file’s watcher runs when the file is written', () => {
  const name = 'lanes.json';
  test.each([
    [ 'the real path behind the link', `${ REAL }/${ name }` ],
    [ 'the linked path', `${ LINKED }/${ name }` ],
    [ 'the real folder: refresh everything', REAL ],
    [ 'the linked folder', LINKED ],
  ])('a changed list naming %s', async (_path, changed) => {
    expect(await actsAfter([ changed ])).toEqual([ 1, 2 ]);
  });

  test('a rename names its temp file beside it', async () => {
    expect(
      await actsAfter([ `${ REAL }/${ name }.tmp-1`, `${ REAL }/${ name }` ]),
    ).toEqual([ 1, 2 ]);
  });

  test('a second write, after the watch was armed again', async () => {
    expect(await actsAfter([ `${ REAL }/${ name }` ], [ `${ REAL }/${ name }` ])).toEqual([
      1, 2, 3,
    ]);
  });

  test('a watch herdr let go, its list empty', async () => {
    expect(await actsAfter([])).toEqual([ 1, 2 ]);
  });

  test('another shelf file redraws nothing, one nested under the same name either', async () => {
    expect(
      await actsAfter([
        `${ REAL }/threads.json`,
        `${ REAL }/herdr-state/${ name }`,
        `${ REAL }/not-${ name }`,
      ]),
    ).toEqual([ 1, 1 ]);
  });
});

test.each([
  [ 'refused', () => Promise.reject(new Error('too many watches')) ],
  [ 'let go', () => Promise.resolve([]) ],
])('a watch that is %s reads again after one pause', async (_how, answer) => {
  const waits: number[] = [];
  let acts = 0;
  herdr.watchFolder.mockImplementationOnce(answer);
  onShelfWrite(fakeCx(waits) as never, LANES, () => acts++);
  await settle();
  expect({ acts, waits }).toEqual({ acts: 2, waits: [ 5000 ] });
});

test('the next watch is armed before the write is read, so one in between still wakes it', async () => {
  const pending: number[] = [];
  onShelfWrite(fakeCx() as never, LANES, () =>
    pending.push(herdr.watches.length),
  );
  herdr.watches.shift()?.([ `${ REAL }/lanes.json` ]);
  await settle();
  expect(pending).toEqual([ 1, 1 ]);
});

describe('the live threads', () => {
  test('carry the name of their record, which a dispatch writes while cc still says the old one', async () => {
    const procStart = 'Tue Dec 22 05:04:54 2026';
    const thread = { pid: 7, procStart, sessionId: 's1' };
    const own = '⚡ 🔧 cli | FRM-783';
    herdr.exec.mockResolvedValue({
      code:   0,
      stdout: `7 ${ procStart }\n8 ${ procStart }\n`,
    });
    herdr.readTextFile.mockImplementation(async (path: string) =>
      path.endsWith('/threads.json')
        ? JSON.stringify({
            threads: [
              { ...thread, display: '⚡ 🔧 frame | FRM-766', name: own },
              { ...thread, name: own, pid: 8, sessionId: 's2' },
            ],
          })
        : null,
    );

    const rows = await sessions({ read: [], unread: new Set() }, []);

    expect(rows?.map(({ name }) => name)).toEqual([
      '⚡ 🔧 frame | FRM-766',
      own,
    ]);
  });

  // FRM-750 exit 7: `x hang-heal` sees a hang from outside, the thread's own file goes on saying «working»
  test.each([
    [ 'hung: stuck, since its last sign of life', {}, 'stuck' ],
    [ 'the watcher stopped 4 minutes ago', { age: 4 }, 'working' ],
    [ 'the watcher finds it at work', { seen: 'tool' }, 'working' ],
    [ 'another thread hangs', { sid: 's2' }, 'working' ],
    [
      'hung on its first request, his words a moment before',
      { turn: 11.9 },
      'stuck',
    ],
    [ 'a turn begun after the hang', { turn: 1 }, 'working' ],
    [ 'its turn ended', { own: 'idle' }, 'idle' ],
  ])(
    '%s',
    async (
      _what,
      { age = 1, own = 'working', seen = 'hang', sid = 's1', turn = 30 },
      says,
    ) => {
      const now = Date.now();
      const ago = (min: number) => now - min * 60_000;
      const procStart = 'Tue Dec 22 05:04:54 2026';
      herdr.exec.mockResolvedValue({ code: 0, stdout: `7 ${ procStart }\n` });
      herdr.readTextFile.mockImplementation(async (path: string) => {
        if (path.endsWith('/threads.json'))
          return JSON.stringify({
            threads: [{ name: 'a', pid: 7, procStart, sessionId: 's1' }],
          });

        return path.endsWith('/hang-heal/status.json')
          ? JSON.stringify({
              rows:  [{ sid, since: ago(12), state: seen }],
              stamp: ago(age),
            })
          : null;
      });
      const file = { at: now, pid: 7, sid: 's1', since: ago(turn), state: own };

      const rows = await sessions({ read: [ file ], unread: new Set() }, []);

      expect(rows?.[ 0 ]?.activity).toEqual({
        since: says === 'stuck' ? ago(12) : ago(turn),
        state: says,
      });
    },
  );
});
