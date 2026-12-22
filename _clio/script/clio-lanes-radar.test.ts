import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

import { gitEnv } from '../../script/lib/git-fixture.ts';

const SCRIPT = join(import.meta.dirname, 'clio-lanes-radar.ts');
const DEAD_PID = spawnSync('node', [ '-e', '' ], { timeout: 10_000 }).pid;

function world() {
  const base = mkdtempSync(join(tmpdir(), 'clio-lanes-radar-'));
  const claude = join(base, 'claude');
  const root = join(base, 'frame');

  for (const dir of [ 'sessions', 'plugins/store', 'shelf/fleet' ]) {
    mkdirSync(join(claude, dir), { recursive: true });
  }
  mkdirSync(join(root, '_clio/pocket/tasks'), { recursive: true });
  writeFileSync(join(claude, 'shelf/fleet/lanes.json'), '{"lanes":[]}');
  const storeFile = join(claude, 'plugins/store/x-mod-stash_inline-a.json');
  writeFileSync(storeFile, '{}');

  const session = (name: string, sessionId: string, more: object = {}) => {
    writeFileSync(
      join(claude, 'sessions', `${ sessionId }.json`),
      JSON.stringify({
        kind:            'interactive',
        name,
        pid:             process.pid,
        sessionId,
        status:          'idle',
        statusUpdatedAt: Date.now(),
        ...more,
      }),
    );
  };
  const flyway = (key: string, lines: string[]) => {
    writeFileSync(
      join(root, `_clio/pocket/tasks/pk-${ key }.md`),
      `---\ntitle: 'flyway: ${ key }'\n---\n${ lines.join('\n') }\n`,
    );
  };
  const traces = join(base, 'traces');
  mkdirSync(traces);
  const shelf = (file: string, data: object) =>
    writeFileSync(join(claude, 'shelf/fleet', file), JSON.stringify(data));
  const trace = (day: string, rows: object[]) =>
    writeFileSync(
      join(traces, `${ day }.jsonl`),
      rows
        .map(
          (row) =>
            `${ JSON.stringify({ 'process.exit.code': 0, start_time: new Date(), ...row }) }\n`,
        )
        .join(''),
    );
  const statesFile = join(base, 'states.json');
  writeFileSync(statesFile, '{}');
  const states = (read: object) =>
    writeFileSync(statesFile, JSON.stringify(read));
  const run = (args: string[] = [], input = '') => {
    return spawnSync('node', [ SCRIPT, ...args ], {
      encoding: 'utf8',
      env:      {
        ...process.env,
        CLIO_LANES_RADAR_CLAUDE: claude,
        CLIO_LANES_RADAR_ROOT:   root,
        CLIO_LANES_RADAR_TRACES: traces,
        THREAD_NAMES_STATES:     statesFile,
        TZ:                      'Asia/Tokyo',
      },
      input,
      timeout: 10_000,
    }).stdout;
  };
  const git = (dir: string, ...args: string[]) => {
    return spawnSync('git', [ '-C', dir, ...args ], {
      encoding: 'utf8',
      env:      gitEnv(),
      timeout:  10_000,
    });
  };
  const addTree = (name: string) => {
    const tree = join(root, '.claude/worktrees', name);
    git(root, 'worktree', 'add', '-q', '-b', name, tree);

    return tree;
  };
  const commit = (dir: string, file: string) => {
    writeFileSync(join(dir, file), 'x\n');
    git(dir, 'add', file);
    git(dir, 'commit', '-q', '-m', file);
  };
  const gitRepo = () => {
    git(root, 'init', '-q', '-b', 'main');
    commit(root, 'a.txt');
  };

  return {
    addTree,
    claude,
    commit,
    flyway,
    gitRepo,
    root,
    run,
    session,
    shelf,
    states,
    storeFile,
    trace,
  };
}

describe('clio-lanes-radar', () => {
  test('a live thread shows its status, phases and wait from the board store', () => {
    const w = world();
    w.session('🦉🪽 clio: wing 2', 'sid-2', { status: 'busy' });
    writeFileSync(
      w.storeFile,
      JSON.stringify({
        'kept:sid-2': {
          orbit: { plan: { lines: [ 'build the view' ] } },
        },
        'reply:sid-2': { wait: '🔭 waiting on crow' },
      }),
    );
    const out = w.run();
    expect(out).toContain('🦉🪽 clio: wing 2: alive, busy 0 min');
    expect(out).toContain('  - build the view');
    expect(out).toContain('waits: 🔭 waiting on crow');
  });

  test('a dead thread keeps its flyway as parked and drops its old phases', () => {
    const w = world();
    w.session('🦉🪽 clio: wing 1', 'sid-1', { pid: DEAD_PID });
    w.flyway('wing 1', [ '- [ ] #1 the cpu chore' ]);
    writeFileSync(
      w.storeFile,
      JSON.stringify({
        'kept:sid-1': { orbit: { plan: { lines: [ 'old phase' ] } } },
      }),
    );
    const out = w.run();
    expect(out).toContain('🦉🪽 clio: wing 1: dead');
    expect(out).toContain('flyway, parked:\n  - the cpu chore');
    expect(out).not.toContain('old phase');
  });

  test('a flyway with no session reads dead too', () => {
    const w = world();
    w.flyway('wing 7', [ '- [ ] #1 waits for its wing' ]);
    expect(w.run()).toContain('🦉🪽 clio: wing 7: dead\nflyway, parked:');
  });

  test('a flyway lists its open lines only, in its own order', () => {
    const w = world();
    w.session('🦉 clio', 'sid-m');
    w.flyway('main', [
      '- [x] #1 finished',
      '- [ ] #2 a chore',
      '- [ ] #3 ⏳ a watch — waits for: 2026-11-14',
    ]);
    const out = w.run();
    expect(out).toContain(
      'flyway:\n  - a chore\n  - ⏳ a watch — waits for: 2026-11-14',
    );
    expect(out).not.toContain('finished');
  });

  test('a pocket item that only talks about flyways is no flyway', () => {
    const w = world();
    writeFileSync(
      join(w.root, '_clio/pocket/tasks/pk-9.md'),
      "---\ntitle: 'flyways board view'\n---\n- [ ] #1 a wish\n",
    );
    expect(w.run()).not.toContain('a wish');
  });

  test('a running card sits under its runner, a card with no runner under main, an ended one nowhere', () => {
    const w = world();
    w.session('🦉 clio', 'sid-m');
    w.session('🦉🪽 clio: wing 1', 'sid-1');
    const items = [{ text: 'first' }, { text: 'second' }];
    writeFileSync(
      join(w.claude, 'shelf/fleet/lanes.json'),
      JSON.stringify({
        lanes: [
          {
            current: 1,
            items,
            members: { codie: '🔧 codie: mods' },
            title:   'mods lane',
          },
          {
            current: 0,
            items,
            runner:  '🦉🪽 clio: wing 1',
            title:   'git slim',
          },
          { current: 2, endedAt: 1, items, title: 'long over' },
        ],
      }),
    );
    const [ , main = '', wing = '' ] = w.run().split('\n\n');
    expect(main).toContain('mods lane: step 2 of 2, second; 🔧 codie: mods');
    expect(wing).toContain('git slim: step 1 of 2, first');
    expect(main + wing).not.toContain('long over');
  });

  test('sidecars and unrelated sessions hold no lane', () => {
    const w = world();
    w.session('🦉 clio', 'sid-m');
    w.session('🦉🪽 clio: wing 3', 'sid-bg', { kind: 'bg' });
    w.session('💻 cc games', 'sid-g');
    const out = w.run();
    expect(out).not.toContain('wing 3');
    expect(out).not.toContain('cc games');
  });

  test('a tree reads against main, under its thread, a fork by session id, a stray apart', () => {
    const w = world();
    w.gitRepo();
    w.session('🦉🪽 clio: wing 1', 'abcd1234-rest');
    const wing = w.addTree('clio-wing-2');
    w.addTree('fork-abcd1234');
    w.addTree('fork-00000000');
    w.session('🦉 clio (fork)', '11111111-rest');
    w.addTree('fork-11111111');
    w.addTree('verify-1');
    w.commit(w.root, 'behind.txt');
    w.commit(wing, 'ahead.txt');
    writeFileSync(join(wing, 'a.txt'), 'edited\n');
    const out = w.run();
    expect(out).toContain(
      '🦉🪽 clio: wing 2: dead\ntree clio-wing-2: 1 behind main, 1 not on main, 1 uncommitted',
    );
    expect(out).toContain(
      'alive, idle 0 min\ntree fork-abcd1234: 1 behind main',
    );
    expect(out).toContain('trees outside a thread:\n  - tree fork-00000000');
    expect(out).toContain('fork-11111111: 1 behind main, 🦉 clio (fork)');
    expect(out).not.toContain('verify-1');
  });

  test('a level tree says so', () => {
    const w = world();
    w.gitRepo();
    w.addTree('clio-wing-4');
    expect(w.run()).toContain('tree clio-wing-4: level with main, clean');
  });

  test('an untracked stray keeps a tree from reading clean', () => {
    const w = world();
    w.gitRepo();
    writeFileSync(join(w.addTree('clio-wing-4'), 'stray.txt'), 'x\n');
    expect(w.run()).toContain('tree clio-wing-4: 1 uncommitted');
  });

  test('a reused pid reads dead: alive by pid, but another process', () => {
    const w = world();
    w.session('🦉 clio', 'sid-m', {
      procStart: 'Thu Jan  1 00:00:00 1970',
    });
    expect(w.run()).toContain('🦉 clio: dead');
  });

  test('the process the registry names reads alive', () => {
    const w = world();
    const procStart = spawnSync(
      'ps',
      [ '-o', 'lstart=', '-p', `${ process.pid }` ],
      {
        encoding: 'utf8',
        env:      { ...process.env, TZ: 'UTC' },
        timeout:  10_000,
      },
    ).stdout.trim();
    w.session('🦉 clio', 'sid-m', { procStart });
    expect(w.run()).toContain('🦉 clio: alive');
  });

  test('a pocket file gone mid-read is named, and the view still prints', () => {
    const w = world();
    w.session('🦉 clio', 'sid-m');
    mkdirSync(join(w.root, '_clio/pocket/tasks/pk-gone.md'));
    const out = w.run();
    expect(out).toContain('🦉 clio: alive');
    expect(out).toContain('pk-gone.md');
  });

  test('a source it cannot read is named, not read as nothing there', () => {
    const w = world();
    w.session('🦉 clio', 'sid-m');
    writeFileSync(join(w.claude, 'shelf/fleet/lanes.json'), '{broken');
    expect(w.run()).toContain('📌 unread, so this view may miss things');
  });

  test('a live member named after a closed ticket reds in the view with the rename door; an open one stays out', () => {
    const w = world();
    w.session('⚡ 🔧 cli | FRM-9', 'sid-c');
    w.states({ tickets: { 'FRM-9': 'canceled' } });
    expect(w.run()).toContain(
      `stale thread names:\n🔴 «⚡ 🔧 cli | FRM-9» (pid ${ process.pid }): FRM-9 is canceled; rename it: x thread rename '⚡ 🔧 cli | FRM-9' '<new name>'`,
    );
    w.states({ tickets: { 'FRM-9': 'started' } });
    expect(w.run()).not.toContain('stale thread names');
  });

  describe('a lane at an old ticket', () => {
    const dispatchedAt = Date.now() - 3 * 60_000;
    const lane = (card: object, record: object = {}) => {
      const w = world();
      w.session('⚡ 🔧 cli | FRM-8', 'sid-c');
      w.shelf('threads.json', {
        threads: [
          {
            area:      'cli',
            dispatchedAt,
            lane:      'cli-9',
            role:      'codie',
            sessionId: 'sid-c',
            ticket:    'FRM-8',
            ...record,
          },
        ],
      });
      w.shelf('lanes.json', {
        lanes: [
          {
            current: 0,
            items:   [{ text: 'a' }],
            plan:    '~/.local/state/x/lanes/cli-9/lane-plan.md',
            title:   'cli — FRM-8 the row',
            ...card,
          },
        ],
      });

      return w;
    };
    const commit = (ticket: string, more: object = {}) => ({
      name:         'lane commit',
      'session.id': 'sid-c',
      'x.flags':    [],
      'x.ids':      [ ticket ],
      ...more,
    });
    const dispatch = (flags: string[], more: object = {}) => ({
      name:      'lane dispatch',
      'x.flags': flags,
      'x.ids':   [ 'FRM-9', 'sid-c' ],
      ...more,
    });
    const applied = [ 'apply', 'session' ];
    const red = (w: ReturnType<typeof world>) =>
      w
        .run()
        .split('\n')
        .filter((line) => line.startsWith('🔴 lane'));

    test('a coder whose newest commit is for a ticket never dispatched reds once, with the command', () => {
      const w = lane({});
      // the plan of a dispatch, with no --apply, renamed nothing
      w.trace('2026-12-01', [ dispatch([ 'session' ]) ]);
      w.trace('2026-12-22', [
        commit('FRM-8'),
        commit('FRM-9'),
        commit('FRM-7', { 'x.flags': [ 'dry' ] }),
        commit('FRM-7', { 'process.exit.code': 1 }),
        commit('FRM-7', { 'session.id': 'sid-other' }),
      ]);
      expect(red(w)).toEqual([
        '🔴 lane cli-9: its coder commits for FRM-9, never dispatched; rename it: x lane dispatch FRM-9 --session sid-c --lane cli-9 --apply',
      ]);
    });

    test.each([
      // a rider of a ticket the coder had weeks ago
      [ 'its own old one', dispatch(applied), {}, 0 ],
      [
        'one from before x traced the coder',
        dispatch(applied, { 'x.ids': [ 'FRM-9' ] }),
        {},
        0,
      ],
      [
        "another coder's",
        dispatch(applied, { 'x.ids': [ 'FRM-9', 'sid-other' ] }),
        {},
        1,
      ],
      [
        'one that left a member behind',
        dispatch(applied, {
          'process.exit.code': 1,
          'x.steps':           [{ name: 'write FRM-9' }],
        }),
        {},
        0,
      ],
      [
        'one refused before a write',
        dispatch(applied, { 'process.exit.code': 1 }),
        {},
        1,
      ],
      [
        'none, the commit older than its dispatch',
        dispatch([]),
        { start_time: new Date(dispatchedAt - 1000) },
        0,
      ],
    ])(
      'a commit for a ticket whose dispatch is %s',
      (_name, sent, more, count) => {
        const w = lane({});
        w.trace('2026-12-01', [ sent ]);
        w.trace('2026-12-22', [ commit('FRM-9', more) ]);
        expect(red(w)).toHaveLength(count);
      },
    );

    test.each([
      [ 'old after 2 min', { title: 'cli — FRM-80 before' }, {}, 1 ],
      [
        'old, just dispatched',
        { title: 'cli — FRM-7 before' },
        { dispatchedAt: Date.now() },
        0,
      ],
      [
        'given by hand since',
        { history: [{ act: 'edit', at: Date.now() }], title: 'her words' },
        {},
        0,
      ],
      [ 'true', {}, {}, 0 ],
      [
        "old on tilde's card",
        { runner: '🪼 tilde', title: 'cli — FRM-80 before' },
        {},
        1,
      ],
      [
        'old on a card made by hand before',
        {
          history:   [{ act: 'create', at: 1 }],
          linkedIds: { codie: 'sid-c' },
          plan:      undefined,
          title:     'cli — FRM-80 before',
        },
        {},
        1,
      ],
      [
        'of a card made by hand since',
        {
          history:   [{ act: 'create', at: Date.now() }],
          linkedIds: { codie: 'sid-c' },
          plan:      undefined,
          title:     'her words',
        },
        {},
        0,
      ],
    ])('a glide title %s', (_name, card, record, count) => {
      const lines = red(lane(card, record));
      expect(lines).toHaveLength(count);
      if (count)
        expect(lines[ 0 ]).toBe(
          '🔴 lane cli-9: its glide still reads «cli — FRM-80 before», dispatched on FRM-8; rename it: x lane dispatch FRM-8 --session sid-c --lane cli-9 --apply',
        );
    });

    test.each([
      [ "the ticket's own", 'cli — FRM-8 the row', {}, 0 ],
      [ 'the lane before', 'speak — FRM-8 the row', {}, 1 ],
      [
        'not the one its words open with',
        'cli — FRM-8 vellum (v2): our app',
        {},
        1,
      ],
      [ 'one its words only start like', 'cli — FRM-8 speaker notes', {}, 0 ],
      [ 'a project with no scope', 'lab — FRM-8 notes', { area: 'lab' }, 0 ],
      [ 'named by no title', 'frame: FRM-8, the dead files', {}, 0 ],
      [ "a starry thread's", 'cli — FRM-8 mods: a chore', { area: 'starry' }, 0 ],
      [ 'a starry batch in its words', 'cli — FRM-8 starry: a chore', {}, 0 ],
      [
        'old, just dispatched',
        'speak — FRM-8 the row',
        { dispatchedAt: Date.now() },
        0,
      ],
    ])('a glide area %s', (_name, title, record, count) => {
      const lines = red(lane({ title }, record));
      expect(lines).toHaveLength(count);
      if (count) expect(lines[ 0 ]).toContain('is in the wrong area');
    });

    // l188 on 22 Dec: dispatched on speak, then retitled twice by the glide's own follower, each an `edit`
    test('a glide area wrong since the follower retitled the card reds too', () => {
      const w = lane({
        history: [
          { act: 'create', at: dispatchedAt - 1 },
          { act: 'edit', at: dispatchedAt + 1 },
          { act: 'edit', at: dispatchedAt + 2 },
        ],
        title: 'cli — FRM-8 vellum (blueprint v2): our canvas app',
      });
      expect(red(w)[ 0 ]).toContain("FRM-8 is vellum's");
    });

    test("a quick lane's command carries --quick", () => {
      const w = lane({ title: 'cli — FRM-80 before' }, { laneKind: 'quick' });
      expect(red(w)[ 0 ]).toMatch(/--lane cli-9 --quick --apply$/);
    });
  });

  test('the start hook stays silent for a parked sidecar and prints for a clio', () => {
    const w = world();
    w.session('🐦‍⬛ crow', 'sid-bg', { kind: 'bg' });
    w.session('🦉 clio', 'sid-m');
    expect(w.run([ '--hook' ], '{"session_id": "sid-bg"}')).toBe('');
    expect(w.run([ '--hook' ], '{"session_id": "sid-m"}')).toContain(
      '🦉 clio: alive',
    );
  });
});
