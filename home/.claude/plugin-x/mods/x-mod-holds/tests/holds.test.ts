// size: every row runs on the one mocked git, disk and clock below, and a second file would pay another host start
import type { On } from 'claude-code';

import { type Engine, expect, mock, test } from './shared-boot.ts';

type GitState = 'modified' | 'untracked';

const START = 'Sun Oct  4 21:00:00 2026';
const MIN = 60 * 1000;
// B sorts before A, so a tie broken by session id alone would hand B the file
const A = 'b1b1b1b1-aaaa';
const B = 'a2a2a2a2-bbbb';
const C = 'c3c3c3c3-cccc';
const PIDS: Record<string, number> = { [ A ]: 100, [ B ]: 200, [ C ]: 300 };
const WORKTREE = '/repo/.claude/worktrees/w1';
// the home the seat rows name too
const HOME = '/home';
const SHELF = `${ HOME }/.claude/shelf/board/holds`;

// two sessions in one checkout at /repo, with a git that answers like the real one
function world(on: On) {
  const clock = mock.clock(on, { now: 1_000_000 });
  const files = new Map<string, GitState>();
  const dead = new Set<number>();
  // a command that fails to run: 'exit' answers an error, 'throw' never starts
  const broken: { git?: 'exit' | 'throw'; ps?: 'exit' | 'throw' } = {};
  const gone = new Set<string>();
  // files that stand and do not open
  const shut = new Set<string>();
  const links = new Map<string, string>();
  const logs: string[] = [];
  // the disk under the mocked home: a write, move or removal outside it fails the row that made it
  const disk = new Map<string, string>();
  // every disk write and move under the holds dir, in order
  const shelfOps: string[] = [];
  const isHome = (path: string) => {
    if (!path.startsWith(`${ HOME }/`))
      throw new Error(`a disk change outside the mocked home: ${ path }`);

    return true;
  };
  // a few hops between a disk call and its answer, as a real one takes
  const tick = async () => {
    for (let i = 0; i < 5; i++) await Promise.resolve();
  };
  // one-shot hooks into the middle of a claim: inside git rev-parse, inside the tool itself
  const fails = { next: false };
  // a hook beneath (x-mod-guard) refuses the next call before the tool runs
  const refuses = { next: false };
  const during: {
    edit?:     () => Promise<void>;
    revParse?: () => Promise<void>;
    status?:   () => Promise<void>;
    tool?:     () => Promise<void>;
    write?:    () => Promise<void>;
  } = {};
  const fire = async (k: keyof typeof during) => {
    const f = during[ k ];
    during[ k ] = undefined;
    await f?.();
  };
  let sid = A;
  on('session.id', () => ({ value: sid }));
  on('session.repo', () => ({
    value: { internal: false, name: null, remote: null, root: '/repo' },
  }));
  on('session.start', (_$, e) => ({ cwd: e.cwd }));
  on('prompt.submit', (_$, e) => ({ text: e.text }));
  on('ui.render', ($, e) => $.ui.resolve(e).Box({}));
  on('ui.log', (_$, e) => {
    logs.push(e.text);

    return { value: undefined };
  });
  on('env.get', (_$, e) => ({
    value: e.name === 'HOME' ? HOME : undefined,
  }));
  on('fs.write', async (_$, e) => {
    await fire('write');
    await tick();
    if (e.path.startsWith(`${ SHELF }/`)) shelfOps.push(`write ${ e.path }`);
    if (isHome(e.path)) disk.set(e.path, e.text);

    return { value: undefined };
  });
  // a path off the disk goes on to a row's own reader (the seat rows' threads.json)
  on('fs.read', async (_$, e, next) => {
    await tick();
    if (shut.has(e.path)) throw new Error('EACCES');
    const text = disk.get(e.path);

    return text === undefined ? next(e) : { value: text };
  });
  on('session.end', (_$, e) => ({ sessionId: e.sessionId }));
  on('command.run', () => ({ text: '' }));
  on('fs.list', (_$, e) => {
    if (shut.has(e.path) || gone.has(e.path)) throw new Error('EACCES');

    return {
      value: [ ...disk.keys() ]
        .filter((p) => p.startsWith(`${ e.path }/`))
        .map((p) => ({
          isLink:  false,
          kind:    'file' as const,
          mtimeMs: 0,
          name:    p.slice(e.path.length + 1),
          size:    1,
        })),
    };
  });
  on('fs.exists', (_$, e) => ({ value: !gone.has(e.path) }));
  on('fs.stat', (_$, e) => ({
    value: {
      isLink:   false,
      kind:     'file' as const,
      mtimeMs:  0,
      realPath: links.get(e.path) ?? e.path,
      size:     1,
    },
  }));
  on('process.run', async (_$, e) => {
    const [ cmd, ...args ] = e.argv;
    const out = (stdout: string, exitCode = 0, stderr = '') => ({
      value: {
        exitCode,
        isStderrTruncated: false,
        isStdoutTruncated: false,
        stderr,
        stdout,
      },
    });
    const how =
      cmd === 'ps' || args[ 0 ] === 'status' ? broken[ cmd as 'git' ] : undefined;
    if (how === 'throw') throw new Error(`spawn ${ cmd } failed`);
    if (how === 'exit')
      return out('', cmd === 'ps' ? 1 : 128, `${ cmd }: cannot run`);
    if (cmd === 'sh') return out(`${ PIDS[ sid ] }\n${ START }\n`);
    if (cmd === 'mv') {
      const [ , from = '', to = '' ] = args;
      if (to.startsWith(`${ SHELF }/`)) shelfOps.push(`mv ${ from } ${ to }`);
      await tick();
      const text = disk.get(from);
      if (!isHome(from) || !isHome(to) || text === undefined)
        return out('', 1, `mv: ${ from }: No such file or directory`);
      disk.delete(from);
      disk.set(to, text);

      return out('');
    }
    if (cmd === 'rm') {
      const path = String(args.at(-1));
      if (isHome(path)) disk.delete(path);

      return out('');
    }
    if (cmd === 'ps') {
      const pid = Number(args.at(-1));

      return out(dead.has(pid) ? '' : `${ START }\n`, dead.has(pid) ? 1 : 0);
    }
    if (args[ 0 ] === 'rev-parse') {
      await fire('revParse');

      return out(
        e.init?.cwd?.startsWith(WORKTREE) ? `${ WORKTREE }\n` : '/repo\n',
      );
    }
    if (!e.init?.cwd?.startsWith('/repo'))
      return out('', 128, 'fatal: not a git repository');
    const spec = String(args.at(-1));
    const file = spec.replace(':(literal)', '');
    // as git reads a spec: brackets are a glob unless it says literal
    const glob = new RegExp(`^${ file.replaceAll('.', '\\.') }$`);
    const state =
      spec === file
        ? [ ...files ].find(([ name ]) => glob.test(name))?.[ 1 ]
        : files.get(file);
    if (args[ 0 ] === 'status') await fire('status');
    if (args[ 0 ] === 'status')
      return out(
        state ? `${ state === 'untracked' ? '??' : ' M' } ${ file }\n` : '',
      );

    // git diff never sees an untracked file
    return out('', state === 'modified' ? 1 : 0);
  });
  on('tool.call', async (_$, e) => {
    if (e.tool === 'Edit') await fire('edit');
    if (refuses.next) {
      refuses.next = false;

      return { deny: 'x-mod-guard stopped this one command' };
    }
    await fire('tool');
    if (!fails.next) return { result: {}, text: 'done' };
    fails.next = false;

    return {
      isError: true as const,
      result:  'old_string not found',
      text:    'old_string not found',
    };
  });
  on('turn.complete', () => ({ text: '' }));

  return {
    as: async ($: Engine, who: string, cwd = '/repo') => {
      sid = who;
      await $.session.start({
        cwd,
        isInteractive: true,
        surface:       'terminal',
      });
    },
    be: (who: string) => {
      sid = who;
    },
    clock,
    broken,
    dead,
    gone,
    shut,
    disk,
    during,
    fails,
    files,
    links,
    logs,
    refuses,
    // a session's holds file as the mod wrote it, or undefined
    shelf: (who: string) => {
      const text = disk.get(`${ SHELF }/${ who }.json`);

      return text === undefined ? undefined : (JSON.parse(text) as ShelfFile);
    },
    shelfOps,
  };
}

// an edit leaves the file modified in git, as a real Edit does
async function edit(
  $: Engine,
  w: ReturnType<typeof world>,
  file: string,
  state: GitState = 'modified',
) {
  const r = await $.tool.call({
    file_path:  file,
    new_string: 'b',
    old_string: 'a',
    tool:       'Edit',
  });
  const real = w.links.get(file) ?? file;
  if (r.deny === undefined && !r.isError)
    w.files.set(real, w.files.get(real) ?? state);

  return r;
}

async function endTurn($: Engine) {
  await $.turn.complete({
    answer:     '',
    durationMs: 1,
    isAborted:  false,
    reason:     'answer',
    turnId:     't',
  });
}

test('a first edit takes the hold', async ($, on) => {
  mock.store(on);
  const w = world(on);
  await w.as($, A);
  await edit($, w, '/repo/x.ts');
  await w.clock.advance(3 * MIN);
  await w.as($, B);
  const r = await edit($, w, '/repo/x.ts');
  expect(r.deny).toBeDefined();
  expect(r.deny).toContain(`held by session ${ A.slice(0, 8) }`);
  expect(r.deny).toContain('3 min ago, working now');
  expect(r.deny).toContain('quoting `/repo/x.ts`');
});

test('the holder keeps editing', async ($, on) => {
  mock.store(on);
  const w = world(on);
  await w.as($, A);
  await edit($, w, '/repo/x.ts');
  expect((await edit($, w, '/repo/x.ts')).deny).toBeUndefined();
});

test('other files stay free', async ($, on) => {
  mock.store(on);
  const w = world(on);
  await w.as($, A);
  await edit($, w, '/repo/x.ts');
  await w.as($, B);
  expect((await edit($, w, '/repo/y.ts')).deny).toBeUndefined();
});

test("a commit releases the holder's file", async ($, on) => {
  mock.store(on);
  const w = world(on);
  await w.as($, A);
  await edit($, w, '/repo/x.ts');
  w.files.delete('/repo/x.ts');
  await w.as($, B);
  expect((await edit($, w, '/repo/x.ts')).deny).toBeUndefined();
  // A's hold is gone: the file is B's now
  await w.as($, A);
  expect((await edit($, w, '/repo/x.ts')).deny).toContain(B.slice(0, 8));
});

test('an edit refused beneath the holds leaves no hold', async ($, on) => {
  mock.store(on);
  const w = world(on);
  await w.as($, A);
  w.refuses.next = true;
  const refused = await edit($, w, '/repo/x.ts');
  await w.as($, B);
  expect([ refused.deny, (await edit($, w, '/repo/x.ts')).deny ]).toEqual([
    'x-mod-guard stopped this one command',
    undefined,
  ]);
});

test('a refused edit keeps the hold an earlier edit landed', async ($, on) => {
  mock.store(on);
  const w = world(on);
  await w.as($, A);
  await edit($, w, '/repo/x.ts');
  w.refuses.next = true;
  await edit($, w, '/repo/x.ts');
  await w.as($, B);
  expect((await edit($, w, '/repo/x.ts')).deny).toContain(
    `held by session ${ A.slice(0, 8) }`,
  );
});

// FRM-472 07c (dima's o19): an edit the tool refused wrote nothing, so its hold never blocks a rival until 30 min idle
test('an edit that errored leaves no hold', async ($, on) => {
  mock.store(on);
  const w = world(on);
  await w.as($, A);
  w.fails.next = true;
  const errored = await edit($, w, '/repo/x.ts');
  await w.as($, B);
  expect([ errored.isError, (await edit($, w, '/repo/x.ts')).deny ]).toEqual([
    true,
    undefined,
  ]);
});

test('an errored edit keeps the hold an earlier edit landed', async ($, on) => {
  mock.store(on);
  const w = world(on);
  await w.as($, A);
  await edit($, w, '/repo/x.ts');
  w.fails.next = true;
  await edit($, w, '/repo/x.ts');
  await w.as($, B);
  expect((await edit($, w, '/repo/x.ts')).deny).toContain(
    `held by session ${ A.slice(0, 8) }`,
  );
});

test('a commit releases a hold whose first edit failed', async ($, on) => {
  mock.store(on);
  const w = world(on);
  await w.as($, A);
  w.fails.next = true;
  await edit($, w, '/repo/x.ts');
  await edit($, w, '/repo/x.ts');
  w.files.delete('/repo/x.ts');
  await w.as($, B);
  expect((await edit($, w, '/repo/x.ts')).deny).toBeUndefined();
});

test('a new file stays held until committed', async ($, on) => {
  mock.store(on);
  const w = world(on);
  await w.as($, A);
  await edit($, w, '/repo/new.ts', 'untracked');
  await w.as($, B);
  expect((await edit($, w, '/repo/new.ts')).deny).toBeDefined();
});

test('a dead holder releases', async ($, on) => {
  mock.store(on);
  const w = world(on);
  await w.as($, A);
  await edit($, w, '/repo/x.ts');
  w.dead.add(PIDS[ A ] ?? 0);
  await w.as($, B);
  expect((await edit($, w, '/repo/x.ts')).deny).toBeUndefined();
});

for (const how of [ 'exit', 'throw' ] as const) {
  test(`a ps that fails (${ how }) frees no file and removes no holds file`, async ($, on) => {
    mock.store(on);
    const w = world(on);
    const temp = `${ SHELF }/.${ C }.json.4242.tmp`;
    await w.as($, A);
    await edit($, w, '/repo/x.ts');
    w.disk.set(temp, '{"holder":null,"holds":[]}');
    w.broken.ps = how;
    await w.as($, B);
    expect((await edit($, w, '/repo/x.ts')).deny).toBeDefined();
    expect([ w.shelf(A)?.holds.length, w.disk.has(temp) ]).toEqual([ 1, true ]);
  });

  test(`a git status that fails (${ how }) frees no file`, async ($, on) => {
    mock.store(on);
    const w = world(on);
    await w.as($, A);
    await edit($, w, '/repo/x.ts');
    w.files.delete('/repo/x.ts');
    w.broken.git = how;
    await w.as($, B);
    expect((await edit($, w, '/repo/x.ts')).deny).toBeDefined();
  });
}

test('a folder that is gone frees its file', async ($, on) => {
  mock.store(on);
  const w = world(on);
  await w.as($, A);
  await edit($, w, '/repo/sub/x.ts');
  w.gone.add('/repo/sub');
  w.broken.git = 'throw';
  await w.as($, B);
  expect((await edit($, w, '/repo/sub/x.ts')).deny).toBeUndefined();
});

test('a holder idle for 30 min releases', async ($, on) => {
  mock.store(on);
  const w = world(on);
  await w.as($, A);
  await edit($, w, '/repo/x.ts');
  await endTurn($);
  await w.clock.advance(31 * MIN);
  await w.as($, B);
  expect((await edit($, w, '/repo/x.ts')).deny).toBeUndefined();
});

// H4 of the FRM-703 hunt: a holder back from its idle release took every hold back, so it and the session that took a
// file meanwhile each refused the other's edit
test('a holder back from its idle release keeps only the files no session took since', async ($, on) => {
  mock.store(on);
  const w = world(on);
  await w.as($, B);
  await w.as($, A);
  await edit($, w, '/repo/x.ts');
  await edit($, w, '/repo/y.ts');
  await endTurn($);
  await w.clock.advance(31 * MIN);
  w.be(B);
  await edit($, w, '/repo/x.ts');
  w.be(A);
  await $.prompt.submit({
    origin: { kind: 'composer' },
    text:   'back',
    wait:   false,
  });
  const kept = w.shelf(A)?.holds.map((h) => h.file);
  w.be(B);
  expect([ kept, (await edit($, w, '/repo/x.ts')).deny ]).toEqual([
    [ '/repo/y.ts' ],
    undefined,
  ]);
});

// the hunt's bugs-cc 15: a prompt queued behind a turn is submitted while it runs, so that turn's end stamped the queued
// one idle from its start
for (const [ who, agentId, isHeld ] of [
  [ 'a queued turn', undefined, true ],
  [ 'a subagent beside an idle thread', 'a1', false ],
] as const)
  test(`${ who } 31 min in ${ isHeld ? 'still holds its file' : 'keeps no hold' }`, async ($, on) => {
    mock.store(on);
    const w = world(on);
    on('turn.start', (_$, e) => ({ turnId: e.turnId }));
    await w.as($, A);
    await edit($, w, '/repo/x.ts');
    await $.prompt.submit({
      origin: { kind: 'composer' },
      text:   'then this',
      wait:   false,
    });
    await endTurn($);
    await $.turn.start({ agentId, text: 'then this', turnId: 't2' });
    await w.clock.advance(31 * MIN);
    await w.as($, B);
    const { deny } = await edit($, w, '/repo/x.ts');
    expect(deny !== undefined).toBe(isHeld);
  });

test('a holder idle under 30 min keeps the hold', async ($, on) => {
  mock.store(on);
  const w = world(on);
  await w.as($, A);
  await edit($, w, '/repo/x.ts');
  await endTurn($);
  await w.clock.advance(29 * MIN);
  await w.as($, B);
  expect((await edit($, w, '/repo/x.ts')).deny).toContain(
    '29 min ago, idle 29 min',
  );
});

test('one winner when two sessions take a new file in the same second', async ($, on) => {
  mock.store(on);
  const w = world(on);
  await w.as($, A);
  const first = await edit($, w, '/repo/new.ts', 'untracked');
  await w.as($, B);
  const second = await edit($, w, '/repo/new.ts', 'untracked');
  expect([ first.deny, second.deny ].filter(Boolean)).toHaveLength(1);
});

test('one winner when a rival writes while the claim is in flight', async ($, on) => {
  mock.store(on);
  const w = world(on);
  let second: Awaited<ReturnType<typeof edit>> | undefined;
  await w.as($, A);
  // B takes the file a second later, between A's read and A's write
  w.during.revParse = async () => {
    await w.clock.advance(1000);
    await w.as($, B);
    second = await edit($, w, '/repo/new.ts', 'untracked');
    w.be(A);
  };
  const first = await edit($, w, '/repo/new.ts', 'untracked');
  expect([ first.deny, second?.deny ].filter(Boolean)).toHaveLength(1);
});

test('a hold whose edit has not landed stays held on a clean file', async ($, on) => {
  mock.store(on);
  const w = world(on);
  let rival: Awaited<ReturnType<typeof edit>> | undefined;
  await w.as($, A);
  // B edits while A's edit waits on its permission prompt
  w.during.tool = async () => {
    await w.as($, B);
    rival = await edit($, w, '/repo/x.ts');
    w.be(A);
  };
  await edit($, w, '/repo/x.ts');
  expect(rival?.deny).toBeDefined();
});

// FRM-816: a clean file read as «committed» dropped the hold of an edit that had not written yet
for (const [ end, run ] of [
  [ 'a commit', ($: Engine) => bash($, 'git commit -m y') ],
  [ "a turn's end", endTurn ],
] as const)
  for (const isAgain of [ false, true ])
    test(`${ end } keeps the hold of ${ isAgain ? 'a second' : 'a first' } edit still on its way`, async ($, on) => {
      mock.store(on);
      const w = world(on);
      let rival: Awaited<ReturnType<typeof edit>> | undefined;
      await w.as($, A);
      if (isAgain) await edit($, w, '/repo/x.ts');
      w.during.tool = async () => {
        w.files.delete('/repo/x.ts');
        await run($);
        await w.as($, B);
        rival = await edit($, w, '/repo/x.ts');
        w.be(A);
      };
      await edit($, w, '/repo/x.ts');
      expect(rival?.deny).toContain(`held by session ${ A.slice(0, 8) }`);
    });

for (const how of [ 'fails', 'refuses' ] as const)
  test(`an edit that ${ how } after a commit came in between leaves its file free`, async ($, on) => {
    mock.store(on);
    const w = world(on);
    await w.as($, A);
    await edit($, w, '/repo/x.ts');
    w.during.edit = async () => {
      w.files.delete('/repo/x.ts');
      await bash($, 'git commit -m y');
      w[ how ].next = true;
    };
    await edit($, w, '/repo/x.ts');
    await w.as($, B);
    expect((await edit($, w, '/repo/x.ts')).deny).toBeUndefined();
  });

test('a failed edit leaves the hold to another of the same file still on its way', async ($, on) => {
  mock.store(on);
  const w = world(on);
  let rival: Awaited<ReturnType<typeof edit>> | undefined;
  await w.as($, A);
  w.during.tool = async () => {
    w.fails.next = true;
    await edit($, w, '/repo/x.ts');
    await w.as($, B);
    rival = await edit($, w, '/repo/x.ts');
    w.be(A);
  };
  await edit($, w, '/repo/x.ts');
  expect(rival?.deny).toContain(`held by session ${ A.slice(0, 8) }`);
});

test('a second edit on its way holds a file cleaned with no commit', async ($, on) => {
  mock.store(on);
  const w = world(on);
  let rival: Awaited<ReturnType<typeof edit>> | undefined;
  await w.as($, A);
  await edit($, w, '/repo/x.ts');
  w.files.delete('/repo/x.ts');
  w.during.tool = async () => {
    await w.as($, B);
    rival = await edit($, w, '/repo/x.ts');
    w.be(A);
  };
  await edit($, w, '/repo/x.ts');
  expect(rival?.deny).toContain(`held by session ${ A.slice(0, 8) }`);
});

test('an edit that outlives a /clear leaves no hold on its way behind it', async ($, on) => {
  mock.store(on);
  const w = world(on);
  await w.as($, A);
  w.during.tool = async () => {
    w.be(C);
  };
  await edit($, w, '/repo/x.ts');
  w.be(A);
  w.files.delete('/repo/x.ts');
  await bash($, 'git commit -m y');
  expect(w.shelf(A)?.holds ?? []).toEqual([]);
});

test('a session that died with an edit on its way leaves its file free', async ($, on) => {
  mock.store(on);
  const w = world(on);
  let rival: Awaited<ReturnType<typeof edit>> | undefined;
  await w.as($, A);
  w.during.tool = async () => {
    await endTurn($);
    w.dead.add(PIDS[ A ] ?? 0);
    await w.as($, B);
    rival = await edit($, w, '/repo/x.ts');
    w.be(A);
  };
  await edit($, w, '/repo/x.ts');
  expect(rival?.deny).toBeUndefined();
});

test('a file reached through a symlink stays held', async ($, on) => {
  mock.store(on);
  const w = world(on);
  w.links.set('/home/.claude/CLAUDE.md', '/repo/home/.claude/CLAUDE.md');
  await w.as($, A);
  await edit($, w, '/home/.claude/CLAUDE.md');
  await w.as($, B);
  expect((await edit($, w, '/repo/home/.claude/CLAUDE.md')).deny).toBeDefined();
});

// FRM-571: the holds live in the holds files, so a broken store keeps every hold
test('a broken store never blocks an edit, and the hold is taken', async ($, on) => {
  const w = world(on);
  const broken = () => ({ deny: 'store unreadable' });
  on('store.get', broken);
  on('store.set', broken);
  on('store.keys', broken);
  on('store.delete', broken);
  await w.as($, B);
  expect([ (await edit($, w, '/repo/x.ts')).deny, held(w, B) ]).toEqual([
    undefined,
    [ '/repo/x.ts' ],
  ]);
});

test('a torn holds file holds nothing and never blocks an edit', async ($, on) => {
  mock.store(on);
  const w = world(on);
  await w.as($, A);
  await edit($, w, '/repo/x.ts');
  w.disk.set(`${ SHELF }/${ A }.json`, '{"holder":{"pid":');
  await w.as($, B);
  expect((await edit($, w, '/repo/x.ts')).deny).toBeUndefined();
});

// x-mod-holds' $.store as a Map the test reads back
function liveStore(on: On) {
  const store = new Map<string, unknown>();
  on('store.get', (_$, e) => ({ value: store.get(e.key) }));
  on('store.set', (_$, e) => {
    store.set(e.key, e.value);

    return { value: undefined };
  });
  on('store.keys', () => ({ value: [ ...store.keys() ] }));
  on('store.delete', (_$, e) => {
    store.delete(e.key);

    return { value: undefined };
  });

  return store;
}

// the files a session's holds file names
const held = (w: ReturnType<typeof world>, sid: string) =>
  w.shelf(sid)?.holds.map((h) => h.file) ?? [];

// A holds x.ts, its file is clean again, and it runs one Bash command mid-turn
async function holdsAfterBash($: Engine, on: On, command: string) {
  liveStore(on);
  on('session.cwd', () => ({ value: '/repo' }));
  on('env.get', () => ({ value: '/home' }));
  const w = world(on);
  await w.as($, A);
  await edit($, w, '/repo/x.ts');
  w.files.delete('/repo/x.ts');
  await bash($, command);

  return held(w, A);
}

test('a commit through Bash releases the clean holds before the turn ends', async ($, on) => {
  expect(await holdsAfterBash($, on, 'x lane commit m.txt -- x.ts')).toEqual(
    [],
  );
});

for (const command of [
  'git -c user.useConfigOnly=true commit -m x -- x.ts',
  'git --no-pager commit -m x -- x.ts',
  'git -C /repo -c core.editor=true commit -m x',
])
  test(`a commit behind git's own options releases the clean holds too (H5): ${ command }`, async ($, on) => {
    expect(await holdsAfterBash($, on, command)).toEqual([]);
  });

test('a Bash command that commits nothing keeps the holds until the turn ends', async ($, on) => {
  expect(await holdsAfterBash($, on, 'ls')).toHaveLength(1);
});

function bash($: Engine, command: string) {
  return $.tool.call({ command, tool: 'Bash' });
}

// FRM-544 slice 2d: dima's tick on an ask quoting the held file lets the asking session write it until its next commit
// or its turn's end; the holder is told once, and the hold stays for every other session
type Tick = {
  id:         string;
  text:       string;
  targets:    string[];
  at:         number;
  pressedAt?: number;
};
function ticked(on: On) {
  const kept = { ticks: [] as Tick[] };
  on('state.get', (_$, e, next) =>
    e.plugin === 'x-mod-stash' && e.key === 'ticks'
      ? { value: { value: kept.ticks, version: 1 } }
      : next(e),
  );
  on('env.get', () => ({ value: '/home' }));

  return kept;
}
const tickOn = (file: string, at: number): Tick => ({
  at,
  id:      'o7',
  targets: [ file ],
  text:    `let B write \`${ file }\` past A's hold`,
});
// A holds x.ts, then B acts with dima's tick on the given ask in its own stash record
async function passWorld($: Engine, on: On, tick?: (now: number) => Tick) {
  const store = liveStore(on);
  const kept = ticked(on);
  const w = world(on);
  await w.as($, A);
  await edit($, w, '/repo/x.ts');
  await w.clock.advance(MIN);
  await w.as($, B);
  if (tick) kept.ticks = [ tick(1_000_000 + MIN) ];

  return { kept, store, w };
}
const passTick = (now: number) => tickOn('/repo/x.ts', now);

test('a tick quoting the held file lets the asking session write it', async ($, on) => {
  const { w } = await passWorld($, on, passTick);
  expect((await edit($, w, '/repo/x.ts')).deny).toBeUndefined();
  expect((await edit($, w, '/repo/x.ts')).deny).toBeUndefined();
});

// x-mod-stash reads herdr's file at its next poll: until then the tick's record still stands
for (const [ verdict, isOpen ] of [
  [ 'untick', false ],
  [ 'replay', false ],
  [ 'tick', true ],
] as const)
  test(`a ${ verdict } in herdr after the tick, not read by the stash yet: the pass ${ isOpen ? 'opens' : 'stays shut' }`, async ($, on) => {
    const at = 1_000_000 + MIN;
    const { w } = await passWorld($, on, passTick);
    w.disk.set(
      `${ HOME }/.claude/shelf/board/orbit-ticks/${ B }.jsonl`,
      JSON.stringify({ at, id: 'o7', verdict }),
    );
    expect((await edit($, w, '/repo/x.ts')).deny === undefined).toBe(isOpen);
  });

// the hunt's A5-4: a pass and its spend are the asking session's own; only the holder's note crosses sessions
test('a pass keeps only the holder’s note in the shared store', async ($, on) => {
  const { store, w } = await passWorld($, on, passTick);
  await edit($, w, '/repo/x.ts');
  expect(
    [ ...store.keys() ].filter((k) => /^(pass|spent|passed):/.test(k)),
  ).toEqual([ `passed:${ A }:${ B }:/repo/x.ts` ]);
});

test('a pass takes no hold: the file stays the holder’s for every other session', async ($, on) => {
  const { kept, w } = await passWorld($, on, passTick);
  await edit($, w, '/repo/x.ts');
  expect(held(w, B)).toEqual([]);
  kept.ticks = [];
  await w.as($, C);
  expect((await edit($, w, '/repo/x.ts')).deny).toContain(
    `held by session ${ A.slice(0, 8) }`,
  );
});

test('the holder hears of the pass once, at its next prompt', async ($, on) => {
  const { w } = await passWorld($, on, passTick);
  await edit($, w, '/repo/x.ts');
  w.be(A);
  const told = async () =>
    (
      await $.prompt.submit({
        origin: { kind: 'composer' },
        text:   'go',
        wait:   false,
      })
    ).context ?? [];
  expect(await told()).toEqual([
    `x-mod-holds: dima's tick let session ${ B.slice(0, 8) } write /repo/x.ts past your hold, until its next commit or its turn's end; your hold stays for every other session.`,
  ]);
  expect(await told()).toEqual([]);
});

test('the pass ends with the asking session’s turn, and the spent tick opens no new one', async ($, on) => {
  const { w } = await passWorld($, on, passTick);
  await edit($, w, '/repo/x.ts');
  await endTurn($);
  expect((await edit($, w, '/repo/x.ts')).deny).toContain(
    `held by session ${ A.slice(0, 8) }`,
  );
});

test('the pass ends at the asking session’s commit through Bash', async ($, on) => {
  const { w } = await passWorld($, on, passTick);
  await edit($, w, '/repo/x.ts');
  await bash($, 'x lane commit m.txt -- y.ts');
  expect((await edit($, w, '/repo/x.ts')).deny).toContain(
    `held by session ${ A.slice(0, 8) }`,
  );
});

// the ci review's find: subagents edit in parallel under one id, and one tick quoting two held files opens both passes
test('one tick opens a pass on each of two files edited at once', async ($, on) => {
  // the first pass's write lands late: the other edit reads and writes both records in between
  let isLate = true;
  on('state.set', async (_$, e, next) => {
    if (e.key === 'passes' && isLate) {
      isLate = false;

      for (let i = 0; i < 200; i++) await Promise.resolve();
    }

    return next(e);
  });
  const { kept, w } = await passWorld($, on);
  w.be(A);
  await edit($, w, '/repo/y.ts');
  w.be(B);
  kept.ticks = [
    { ...passTick(1_000_000 + MIN), targets: [ '/repo/x.ts', '/repo/y.ts' ] },
  ];
  await Promise.all([ edit($, w, '/repo/x.ts'), edit($, w, '/repo/y.ts') ]);
  expect([
    (await edit($, w, '/repo/x.ts')).deny,
    (await edit($, w, '/repo/y.ts')).deny,
  ]).toEqual([ undefined, undefined ]);
});

for (const [ shape, tick ] of [
  [ 'no tick', undefined ],
  [ 'a tick quoting another file', (now: number) => tickOn('/repo/y.ts', now) ],
  [
    'a tick quoting the file only in prose',
    (now: number) => ({ ...tickOn('/repo/x.ts', now), targets: [] }),
  ],
  [
    'a tick older than 2 h',
    (now: number) => tickOn('/repo/x.ts', now - 121 * MIN),
  ],
  [
    'a record a minute old of a press past 2 h',
    (now: number) => ({
      ...passTick(now - MIN),
      pressedAt: now - 121 * MIN,
    }),
  ],
  [
    'a tick stamped in the future',
    (now: number) => tickOn('/repo/x.ts', now + MIN),
  ],
] as const)
  test(`the hold refuses the asking session on ${ shape }`, async ($, on) => {
    const { w } = await passWorld($, on, tick);
    expect((await edit($, w, '/repo/x.ts')).deny).toContain(
      `held by session ${ A.slice(0, 8) }`,
    );
  });

test('a tick quoting the file through a linked folder passes it', async ($, on) => {
  const { w } = await passWorld($, on, (now) => tickOn('/link/x.ts', now));
  w.links.set('/link/x.ts', '/repo/x.ts');
  expect((await edit($, w, '/repo/x.ts')).deny).toBeUndefined();
});

test('a tick quoting the file from ~ passes it', async ($, on) => {
  const { w } = await passWorld($, on, (now) => tickOn('~/link/x.ts', now));
  w.links.set('/home/link/x.ts', '/repo/x.ts');
  expect((await edit($, w, '/repo/x.ts')).deny).toBeUndefined();
});

// FRM-596: x writes whom the seat came from and when on the record it makes coordinator; the old main's holds from before
// then follow the seat to the new main alone
const THREADS = '/home/.claude/shelf/fleet/threads.json';
const SWITCHED = 1_000_000 + 5 * MIN;
function seats(on: On, threads: unknown) {
  on('env.get', () => ({ value: '/home' }));
  on('fs.read', (_$, e) =>
    e.path === THREADS && threads !== undefined
      ? {
          value:
            typeof threads === 'string' ? threads : JSON.stringify({ threads }),
        }
      : { deny: 'no such file' },
  );
}
const newMain = (sid: string, seatTakenFrom: string, at = SWITCHED) => ({
  role:        'coordinator',
  seatTakenAt: at,
  seatTakenFrom,
  sessionId:   sid,
});

test("the new main takes the old main's hold", async ($, on) => {
  mock.store(on);
  const w = world(on);
  seats(on, [ newMain(B, A), { role: 'wing', sessionId: A }]);
  await w.as($, A);
  await edit($, w, '/repo/x.ts');
  await w.clock.advance(6 * MIN);
  await w.as($, B);
  const taken = (await edit($, w, '/repo/x.ts')).deny;
  await w.as($, C);
  expect([ taken, (await edit($, w, '/repo/x.ts')).deny ]).toEqual([
    undefined,
    expect.stringContaining(`held by session ${ B.slice(0, 8) }`),
  ]);
});

test("a third session is still refused the old main's file after the switch", async ($, on) => {
  mock.store(on);
  const w = world(on);
  seats(on, [ newMain(B, A), { role: 'wing', sessionId: C, wing: 2 }]);
  await w.as($, A);
  await edit($, w, '/repo/x.ts');
  await w.clock.advance(6 * MIN);
  await w.as($, C);
  expect((await edit($, w, '/repo/x.ts')).deny).toContain(
    `held by session ${ A.slice(0, 8) }`,
  );
});

test('a hold the old main took after the switch stays its own', async ($, on) => {
  mock.store(on);
  const w = world(on);
  seats(on, [ newMain(B, A) ]);
  await w.clock.advance(6 * MIN);
  await w.as($, A);
  await edit($, w, '/repo/x.ts');
  await w.as($, B);
  expect((await edit($, w, '/repo/x.ts')).deny).toContain(
    `held by session ${ A.slice(0, 8) }`,
  );
});

test('a hold in a worktree stays the old main’s after the switch', async ($, on) => {
  mock.store(on);
  const w = world(on);
  seats(on, [ newMain(B, A) ]);
  await w.as($, A, WORKTREE);
  await edit($, w, `${ WORKTREE }/x.ts`);
  await w.clock.advance(6 * MIN);
  await w.as($, B);
  expect((await edit($, w, `${ WORKTREE }/x.ts`)).deny).toContain(
    `held by session ${ A.slice(0, 8) }`,
  );
});

// the sixth sense's round 1: the old main's hold goes only as the new main's edit lands
for (const [ why, plant ] of [
  [ 'errors', 'fails' ],
  [ 'a hook beneath refuses', 'refuses' ],
] as const)
  test(`a new main's edit that ${ why } leaves the old main's hold to every other session`, async ($, on) => {
    mock.store(on);
    const w = world(on);
    seats(on, [ newMain(B, A) ]);
    await w.as($, A);
    await edit($, w, '/repo/x.ts');
    await w.clock.advance(6 * MIN);
    await w.as($, B);
    w[ plant ].next = true;
    await edit($, w, '/repo/x.ts');
    await w.as($, C);
    const third = (await edit($, w, '/repo/x.ts')).deny;
    await w.as($, B);
    expect([ third, (await edit($, w, '/repo/x.ts')).deny ]).toEqual([
      expect.stringContaining(`held by session ${ A.slice(0, 8) }`),
      undefined,
    ]);
  });

test("a new main's edit still running refuses every other session", async ($, on) => {
  mock.store(on);
  const w = world(on);
  seats(on, [ newMain(B, A) ]);
  await w.as($, A);
  await edit($, w, '/repo/x.ts');
  await w.clock.advance(6 * MIN);
  await w.as($, B);
  let third: string | undefined;
  w.during.tool = async () => {
    w.be(C);
    third = (await edit($, w, '/repo/x.ts')).deny;
    w.be(B);
  };
  await edit($, w, '/repo/x.ts');
  expect(third).toContain('held by session');
});

test('a file the old main edited again after the switch stays its own', async ($, on) => {
  mock.store(on);
  const w = world(on);
  seats(on, [ newMain(B, A) ]);
  await w.as($, A);
  await edit($, w, '/repo/x.ts');
  await w.clock.advance(6 * MIN);
  await edit($, w, '/repo/x.ts');
  await w.as($, B);
  expect((await edit($, w, '/repo/x.ts')).deny).toContain(
    `held by session ${ A.slice(0, 8) }`,
  );
});

// the seat moved A to B to C: C's record names B alone, so A's older holds stay closed to C until they age out (exit 5b)
test('a seat moved twice opens only the last main’s holds', async ($, on) => {
  mock.store(on);
  const w = world(on);
  seats(on, [ newMain(C, B), { role: 'wing', sessionId: B }]);
  await w.as($, A);
  await edit($, w, '/repo/x.ts');
  await w.as($, B);
  await edit($, w, '/repo/y.ts');
  await w.clock.advance(6 * MIN);
  await w.as($, C);
  expect([
    (await edit($, w, '/repo/x.ts')).deny,
    (await edit($, w, '/repo/y.ts')).deny,
  ]).toEqual([
    expect.stringContaining(`held by session ${ A.slice(0, 8) }`),
    undefined,
  ]);
});

for (const [ why, threads ] of [
  [ 'missing', undefined ],
  [ 'torn', '{"threads":[{' ],
  [ 'of another shape', '{"v":1}' ],
  [ 'stepped down since', [{ ...newMain(B, A), role: 'wing' }]],
  [ 'with no time', [{ ...newMain(B, A), seatTakenAt: undefined }]],
  [ 'with a time in words', [{ ...newMain(B, A), seatTakenAt: 'now' }]],
] as const)
  test(`a new main whose record is ${ why } takes no hold over`, async ($, on) => {
    mock.store(on);
    const w = world(on);
    seats(on, threads);
    await w.as($, A);
    await edit($, w, '/repo/x.ts');
    await w.clock.advance(6 * MIN);
    await w.as($, B);
    expect((await edit($, w, '/repo/x.ts')).deny).toContain(
      `held by session ${ A.slice(0, 8) }`,
    );
  });

// FRM-571: each session's holder and holds land in `~/.claude/shelf/board/holds/<sid>.json`, the file x and x-mod-guard read
type ShelfFile = {
  holder: { pid?: number; start?: string; idleSince: number | null } | null;
  holds:  { file: string; at: number; landed?: boolean; top: string }[];
};

// the writer's bytes for A's landed edit; `holds-file.test.ts` beside `twins.test.ts` keeps x's go fixture,
// `x/go/testdata/holds/session.json`, equal to this line
const WRITTEN =
  '{"holder":{"pid":100,"start":"Sun Oct  4 21:00:00 2026","idleSince":null},"holds":[{"at":1000000,"file":"/repo/x.ts","top":"/repo","landed":true}]}\n';

test('a landed edit names the file, its time and the holder in the holds file', async ($, on) => {
  mock.store(on);
  const w = world(on);
  await w.as($, A);
  await edit($, w, '/repo/x.ts');
  expect(w.disk.get(`${ SHELF }/${ A }.json`)).toBe(WRITTEN);
});

test('a commit takes the hold out of the holds file', async ($, on) => {
  mock.store(on);
  const w = world(on);
  await w.as($, A);
  await edit($, w, '/repo/x.ts');
  w.files.delete('/repo/x.ts');
  await bash($, 'git commit -m x');
  expect(w.shelf(A)?.holds).toEqual([]);
});

test('a turn that ends idle with a hold left stamps the holder idle', async ($, on) => {
  mock.store(on);
  const w = world(on);
  await w.as($, A);
  await edit($, w, '/repo/x.ts');
  await w.clock.advance(2 * MIN);
  await endTurn($);
  expect(w.shelf(A)?.holder?.idleSince).toBe(1_000_000 + 2 * MIN);
});

test("a session's end drops the pass keys an older build left in the store", async ($, on) => {
  const store = liveStore(on);
  const w = world(on);
  await w.as($, A);
  store.set(`pass:${ A }:/repo/x.ts`, { at: 1 });
  store.set(`spent:${ A }`, []);
  store.set(`refused:${ A }:/repo/x.ts`, 1);
  await $.session.end({ reason: 'other', sessionId: A } as never);
  expect(
    [ ...store.keys() ].filter((k) => /^(pass|spent|refused):/.test(k)),
  ).toEqual([]);
});

test("a session's end removes its holds file", async ($, on) => {
  mock.store(on);
  const w = world(on);
  await w.as($, A);
  await edit($, w, '/repo/x.ts');
  await $.session.end({ reason: 'other', sessionId: A } as never);
  expect(w.shelf(A)).toBeUndefined();
});

for (const command of [ 'clear', 'resume' ])
  test(`a /${ command } removes the holds file`, async ($, on) => {
    mock.store(on);
    const w = world(on);
    await w.as($, A);
    await edit($, w, '/repo/x.ts');
    await $.command.run({
      args:         '',
      command,
      origin:       { kind: 'composer' },
      presentation: { columns: 80, isFullscreen: false },
    });
    expect(w.shelf(A)).toBeUndefined();
  });

test("a peer's released hold stays in the peer's file", async ($, on) => {
  mock.store(on);
  const w = world(on);
  await w.as($, A);
  await edit($, w, '/repo/x.ts');
  const before = w.shelf(A);
  w.files.delete('/repo/x.ts');
  await w.as($, B);
  await edit($, w, '/repo/x.ts');
  expect([ w.shelf(A), w.shelf(B)?.holds.map((h) => h.file) ]).toEqual([
    before,
    [ '/repo/x.ts' ],
  ]);
});

// FRM-729 slice A: a writer that died between its write and its move leaves its temp beside the holds file for good
test("a dead writer's temp is gone after a session's start, a live writer's stays", async ($, on) => {
  mock.store(on);
  const w = world(on);
  const dead = `${ SHELF }/.${ A }.json.4242.tmp`;
  const live = `${ SHELF }/.${ B }.json.${ PIDS[ B ] }.tmp`;
  w.disk.set(dead, '{"holder":null,"holds":[]}');
  w.disk.set(live, '{"holder":null,"holds":[]}');
  w.dead.add(4242);
  await w.as($, C);
  expect([ w.disk.has(dead), w.disk.has(live) ]).toEqual([ false, true ]);
});

test("a dead holder's file is gone after another session's start", async ($, on) => {
  mock.store(on);
  const w = world(on);
  await w.as($, A);
  await edit($, w, '/repo/x.ts');
  await w.as($, B);
  await edit($, w, '/repo/y.ts');
  w.dead.add(PIDS[ A ] ?? 0);
  await w.as($, C);
  expect([ w.shelf(A), w.shelf(B)?.holds.length ]).toEqual([ undefined, 1 ]);
});

test("a holds file that does not open outlives another session's start, one that does not parse goes", async ($, on) => {
  mock.store(on);
  const w = world(on);
  const [ shut, torn ] = [ `${ SHELF }/${ A }.json`, `${ SHELF }/torn.json` ];
  w.disk.set(shut, '{"holder":null,"holds":[]}');
  w.disk.set(torn, '{"holder":{"pid":');
  w.shut.add(shut);
  await w.as($, C);
  await edit($, w, '/repo/x.ts');
  expect([ w.disk.has(shut), w.disk.has(torn), held(w, C) ]).toEqual([
    true,
    false,
    [ '/repo/x.ts' ],
  ]);
});

// two subagents of one session: the second edit runs whole while the first one's write is in flight
for (const how of [
  'prompt',
  'turn',
  'turn, its folder shut too',
  'edit',
  'commit',
  '/clear',
] as const)
  test(`a session's own holds file that does not open outlives its ${ how }`, async ($, on) => {
    mock.store(on);
    const w = world(on);
    await w.as($, A);
    await edit($, w, '/repo/x.ts');
    const own = `${ SHELF }/${ A }.json`;
    w.shut.add(own);
    if (how === 'prompt') await $.prompt.submit({ text: 'go on' } as never);
    if (how.endsWith('shut too')) w.shut.add(SHELF);
    if (how.startsWith('turn')) await endTurn($);
    if (how === 'edit') await edit($, w, '/repo/z.ts');
    if (how === 'commit')
      await $.tool.call({ command: 'git commit -m x', tool: 'Bash' });
    if (how === '/clear')
      await $.command.run({ args: '', command: 'clear' } as never);
    w.shut.clear();
    const left = held(w, A);
    await w.as($, B);
    const rival = await edit($, w, '/repo/x.ts');
    expect({ isRefused: rival.deny !== undefined, left }).toEqual({
      isRefused: true,
      left:      [ '/repo/x.ts' ],
    });
  });

test('a first edit makes the holds folder', async ($, on) => {
  mock.store(on);
  const w = world(on);
  w.gone.add(SHELF);
  await w.as($, A);
  await edit($, w, '/repo/x.ts');
  expect(held(w, A)).toEqual([ '/repo/x.ts' ]);
});

test('a committed file with brackets in its path is free, though a peer edits the file a glob of it names', async ($, on) => {
  mock.store(on);
  const w = world(on);
  await w.as($, A);
  await edit($, w, '/repo/app/[id]/p.tsx');
  w.files.delete('/repo/app/[id]/p.tsx');
  w.files.set('/repo/app/i/p.tsx', 'modified');
  await endTurn($);
  expect(w.shelf(A)).toBe(undefined);
});

test('two edits of one session at once both keep their hold in the file', async ($, on) => {
  mock.store(on);
  const w = world(on);
  await w.as($, A);
  let second: Promise<unknown> = Promise.resolve();
  w.during.write = async () => {
    second = edit($, w, '/repo/y.ts');
    // a queued second write waits for this one, so the first goes on after a bounded wait
    let hops = 2000;
    const waited = (async () => {
      while (hops-- > 0) await Promise.resolve();
    })();
    await Promise.race([ second, waited ]);
  };
  await edit($, w, '/repo/x.ts');
  await second;
  expect(
    w
      .shelf(A)
      ?.holds.map((h) => h.file)
      .sort(),
  ).toEqual([ '/repo/x.ts', '/repo/y.ts' ]);
});

test('no write, move or removal leaves the mocked home', async ($, on) => {
  mock.store(on);
  const w = world(on);
  await w.as($, A);
  await edit($, w, '/repo/x.ts');
  await w.as($, B);
  await edit($, w, '/repo/y.ts');
  w.files.delete('/repo/y.ts');
  await bash($, 'git commit -m y');
  await endTurn($);
  w.dead.add(PIDS[ A ] ?? 0);
  await w.as($, C);
  await $.session.end({ reason: 'other', sessionId: B } as never);
  expect([ w.shelf(A), w.shelf(B), w.logs ]).toEqual([ undefined, undefined, []]);
});

// the main turn ends while a subagent of the session still edits: its new hold survives the turn's settle
test("a subagent's hold taken while the turn settles stays in the file", async ($, on) => {
  mock.store(on);
  const w = world(on);
  await w.as($, A);
  await edit($, w, '/repo/x.ts');
  w.files.delete('/repo/x.ts');
  let late: Promise<unknown> = Promise.resolve();
  // the subagent's edit starts while the settle reads git; the settle goes on only once that edit has queued its write
  w.during.status = async () => {
    let queued = () => {};
    const atWrite = new Promise<void>((r) => {
      queued = r;
    });
    w.during.revParse = async () => {
      queued();
    };
    late = edit($, w, '/repo/y.ts');
    await atWrite;

    for (let i = 0; i < 50; i++) await Promise.resolve();
  };
  await endTurn($);
  await late;
  expect(held(w, A)).toEqual([ '/repo/y.ts' ]);
});

for (const [ why, body ] of [
  [ 'an entry with no file', '{"holder":{"idleSince":null},"holds":[{}]}' ],
  [ 'a null entry', '{"holder":{"idleSince":null},"holds":[null]}' ],
  [ 'a body of null', 'null' ],
  [ 'holds of another shape', '{"holder":{"idleSince":null},"holds":{}}' ],
] as const)
  test(`a peer's holds file with ${ why } never turns the holds off`, async ($, on) => {
    mock.store(on);
    const w = world(on);
    await w.as($, A);
    await edit($, w, '/repo/x.ts');
    w.disk.set(`${ SHELF }/${ C }.json`, body);
    await w.as($, B);
    expect([ (await edit($, w, '/repo/x.ts')).deny, w.logs ]).toEqual([
      expect.stringContaining(`held by session ${ A.slice(0, 8) }`),
      [],
    ]);
  });

test('every write of a holds file goes to a temp name, then one move into place', async ($, on) => {
  mock.store(on);
  const w = world(on);
  await w.as($, A);
  await edit($, w, '/repo/x.ts');
  await edit($, w, '/repo/y.ts');
  const final = `${ SHELF }/${ A }.json`;
  const temp = `${ SHELF }/.${ A }.json.${ PIDS[ A ] }.tmp`;
  expect(w.shelfOps.length).toBeGreaterThan(0);
  expect(w.shelfOps).toEqual(
    Array.from({ length: w.shelfOps.length / 2 }, () => [
      `write ${ temp }`,
      `mv ${ temp } ${ final }`,
    ]).flat(),
  );
});

test("a session's hold outlives a cleared store", async ($, on) => {
  const store = liveStore(on);
  const w = world(on);
  await w.as($, A);
  await edit($, w, '/repo/x.ts');
  store.clear();
  await endTurn($);
  await w.as($, B);
  expect([ held(w, A), (await edit($, w, '/repo/x.ts')).deny ]).toEqual([
    [ '/repo/x.ts' ],
    expect.stringContaining(`held by session ${ A.slice(0, 8) }`),
  ]);
});

// FRM-729 slice B: the store's holds from before FRM-571 are read no more; a hold lives only in its holds file
test('an old hold key in the store holds nothing', async ($, on) => {
  const store = liveStore(on);
  store.set(`hold:${ A }:/repo/x.ts`, {
    at:     1_000_000,
    file:   '/repo/x.ts',
    landed: true,
    top:    '/repo',
  });
  store.set(`holder:${ A }`, { idleSince: null, pid: PIDS[ A ], start: START });
  const w = world(on);
  w.files.set('/repo/x.ts', 'modified');
  await w.as($, A);
  await w.as($, B);
  expect([ held(w, A), (await edit($, w, '/repo/x.ts')).deny ]).toEqual([
    [],
    undefined,
  ]);
});
