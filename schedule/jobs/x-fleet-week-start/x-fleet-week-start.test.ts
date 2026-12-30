import { afterEach, beforeEach, expect, test } from 'bun:test';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { arm, type Doors, type State, tick } from './x-fleet-week-start.ts';

const START = Date.parse('2027-01-04T06:02:00Z');
const RESETS = START / 1000 - 120;
const SID = 'minted-sid';
const CLIO_SID = 'clio-sid';

let home: string;
let world: World;

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'week-start-'));
  write('plan.md', 'the plan');
  write('.claude/shelf/fleet/cc-usage-window.json', {
    rate_limits: { seven_day: { resets_at: RESETS } },
  });
  world = {
    calls:      [],
    hasSpace:   true,
    isOnline:   true,
    isPlugged:  true,
    isReplying: true,
    loggedIn:   true,
    loginEnds:  '2027-02-01T00:00:00Z',
    now:        START + 60_000,
    slugs:      [ 'monday' ],
    terminals:  {},
  };
});
afterEach(() => rmSync(home, { force: true, recursive: true }));

test.each([
  [
    'a past reset',
    () => {
      world.now = START + 3_600_000;
    },
    'in the past',
  ],
  [ 'a missing plan', () => rmSync(join(home, 'plan.md')), 'no plan file' ],
  [
    'a handoff not pending',
    () => {
      world.slugs = [];
    },
    'no pending handoff',
  ],
  [
    'no login',
    () => {
      world.loggedIn = false;
    },
    'login',
  ],
  [
    'a login ending in the window',
    () => {
      world.loginEnds = '2027-01-04T07:00:00Z';
    },
    'login',
  ],
  [
    'battery power',
    () => {
      world.isPlugged = false;
    },
    'AC power',
  ],
])('arm refuses %s, before any summon', async (_, spoil, why) => {
  world.now = START - 3_600_000;
  spoil();
  await expect(armIt()).rejects.toThrow(why);
  expect(called('x brief')).toHaveLength(0);
  expect(readState()).toBeNull();
});

test('arm refuses while armed', async () => {
  armed();
  await expect(armIt()).rejects.toThrow(
    'already armed for 2027-01-04T06:02:00.000Z, disarm first',
  );
  expect(called('x brief')).toHaveLength(0);
});

test('arm takes startAt from resets_at and the sid from the summon', async () => {
  world.now = START - 3_600_000;
  await armIt();
  expect(readState()).toMatchObject({
    giveUpAt: '2027-01-04T12:02:00.000Z',
    sid:      SID,
    startAt:  '2027-01-04T06:02:00.000Z',
  });
  expect(called('x brief')[ 0 ]!.join(' ')).toContain(
    '--reserve-from 2027-01-04T06:02:00.000Z --reserve-until 2027-01-04T12:17:00.000Z --json hc run',
  );
  expect(called('x brief')[ 0 ]!.at(-1)).toContain("'/clio:boot monday\n");
  expect(called('bun run schedule:install x-fleet-week-start')).toHaveLength(1);
});

test('before the start the tick touches nothing', async () => {
  armed();
  world.now = START - 1000;
  await tick(doors());
  expect(world.calls).toHaveLength(0);
});

test('offline is retried later', async () => {
  armed();
  world.isOnline = false;
  await tick(doors());
  expect(readState()).not.toBeNull();
  expect(called('hc run')).toHaveLength(0);
});

test('a closed herdr is opened first', async () => {
  armed();
  world.hasSpace = false;
  await tick(doors());
  expect(called('open -a Herdr')).toHaveLength(1);
  expect(called('herdr-app do space.new')).toHaveLength(1);
  expect(called('hc run')).toHaveLength(1);
});

test('with no clio live she starts on the saved sid, then the job turns off', async () => {
  armed();
  await tick(doors());
  const run = called('hc run')[ 0 ]!;
  const claude = run.indexOf('claude');
  expect(run.slice(claude, claude + 3)).toEqual([
    'claude',
    '--session-id',
    SID,
  ]);
  expect(run.at(-2)).toStartWith('/clio:boot monday\n');
  expect(run).toContain('seat=clio');
  expect(run).toContain('HERDR_RESUME_ROLE=coordinator');
  expect(readState()).toBeNull();
  expect(called('launchctl bootout')).toHaveLength(1);
});

test('a live idle clio gets the prompt and no second start', async () => {
  armed();
  world.terminals = { t1: clio('done') };
  await tick(doors());
  expect(called('env -u HC_TERMINAL_ID hc send t1')).toHaveLength(1);
  expect(called('hc run')).toHaveLength(0);
  expect(readState()).toBeNull();
});

test('a working clio is waited on until she was told', async () => {
  armed();
  world.terminals = { t1: clio('working') };
  await tick(doors());
  expect(called('env -u')).toHaveLength(0);
  expect(readState()).not.toBeNull();
  world.terminals = { t1: clio('idle') };
  await tick(doors());
  expect(called('env -u')).toHaveLength(1);
});

test('working after our prompt is no proof without a new reply', async () => {
  armed();
  world.isReplying = false;
  world.terminals = { t1: clio('idle') };
  await tick(doors());
  world.terminals = { t1: clio('working') };
  await tick(doors());
  expect(readState()).not.toBeNull();
});

test('a wing still labelled seat=clio is not her', async () => {
  armed();
  world.terminals = { t1: clio('idle', '🦉🪽 clio: wing 2') };
  await tick(doors());
  expect(called('env -u')).toHaveLength(0);
  expect(called('hc run')).toHaveLength(1);
});

test('a late reply is proof, never a second send', async () => {
  armed();
  world.isReplying = false;
  world.terminals = { t1: clio('idle') };
  await tick(doors());
  await tick(doors());
  expect(readState()).toMatchObject({ sent: { replies: 0, sid: CLIO_SID } });
  world.isReplying = true;
  reply(CLIO_SID);
  await tick(doors());
  expect(called('env -u')).toHaveLength(1);
  expect(readState()).toBeNull();
});

test('a clio outside herdr stops a second start, shown once', async () => {
  armed();
  write('.claude/sessions/77.json', {
    name:      '🦉 clio',
    pid:       77,
    sessionId: 'outside',
  });
  await tick(doors());
  await tick(doors());
  expect(called('hc run')).toHaveLength(0);
  expect(called('osascript')).toHaveLength(1);
  expect(readState()).not.toBeNull();
});

test('an unproven start is retried until giveUpAt, resuming a left transcript', async () => {
  armed();
  world.isReplying = false;
  await tick(doors());
  await tick(doors());
  world.terminals = { t9: clio('idle') };
  await tick(doors());
  expect(called('hc run')).toHaveLength(2);
  expect(called('env -u')).toHaveLength(0);
  world.terminals = {};
  rmSync(join(home, '.claude/sessions/55.json'));
  write(`.claude/projects/p/${ SID }.jsonl`, '{"type":"user"}\n');
  await tick(doors());
  expect(called('hc run')[ 2 ]).toContain('--resume');
  expect(called('osascript')).toHaveLength(0);
  world.now = START + 7 * 3_600_000;
  await tick(doors());
  expect(readState()).toBeNull();
  expect(readLast()).toMatchObject({ ok: false });
});

test('a tick that slept past the start still starts her', async () => {
  armed();
  world.now = START + 5 * 3_600_000;
  await tick(doors());
  expect(called('hc run')).toHaveLength(1);
});

test('past giveUpAt it alerts and starts nothing', async () => {
  armed();
  world.now = START + 7 * 3_600_000;
  await tick(doors());
  expect(called('hc run')).toHaveLength(0);
  expect(called('osascript')).toHaveLength(1);
  expect(readState()).toBeNull();
});

test('a probe takes no role and no seat, and leaves a live clio alone', async () => {
  world.now = START - 3_600_000;
  await armIt('--probe');
  world.now = START + 60_000;
  world.terminals = { t1: clio('idle') };
  await tick(doors());
  expect(called('x brief')).toHaveLength(0);
  expect(called('env -u')).toHaveLength(0);
  const run = called('hc run')[ 0 ]!.join(' ');
  expect(run).toContain('--model haiku reply with the one word ok');
  expect(run).toMatch(/--name week-start-probe-[0-9a-f]{8} /);
  expect(run).not.toMatch(/seat=clio|HERDR_RESUME|remote-control|--keep/);
});

/* Helpers */
function doors(): Doors {
  return {
    home,
    isAlive:  () => true,
    log:      () => {},
    now:      () => world.now,
    probeDir: (name) => join(home, name),
    run:      async (argv) => {
      world.calls.push(argv);

      return answer(argv);
    },
    sleep: async (ms) => {
      world.now += ms;
    },
  };
}

function answer(argv: string[]) {
  const line = argv.join(' ');
  const ok = (out: unknown = '') => ({
    code: 0,
    out:  typeof out === 'string' ? out : JSON.stringify(out),
  });
  if (line.startsWith('x handoff'))
    return ok({ data: { entries: world.slugs.map((slug) => ({ slug })) } });
  if (line.startsWith('claude auth'))
    return ok({
      loggedIn:       world.loggedIn,
      loginExpiresAt: world.loginEnds,
    });
  if (line.startsWith('pmset'))
    return ok(`Now drawing from '${ world.isPlugged ? 'AC' : 'Battery' } Power'`);
  if (line.startsWith('x brief'))
    return ok({ data: { display: '🦉 clio', sessionId: SID } });
  if (line.startsWith('curl')) return { code: world.isOnline ? 0 : 7, out: '' };
  if (line === 'herdr-app status')
    return ok({ space: world.hasSpace ? 'sp1' : null });
  if (line.startsWith('herdr-app do space.new')) world.hasSpace = true;
  if (line.startsWith('pgrep')) return { code: 1, out: '' };
  if (line === 'hc ls --json')
    return ok({
      terminals: Object.keys(world.terminals).map((address) => ({
        address,
        state: 'live',
      })),
    });
  if (line.startsWith('hc get')) return ok(world.terminals[ argv[ 2 ]! ]);
  if (line.startsWith('hc run')) {
    reply(SID);

    return ok({ address: 't9' });
  }
  if (line.includes('hc send')) reply(CLIO_SID);

  return ok();
}

function reply(sid: string) {
  if (world.isReplying)
    write(`.claude/projects/p/${ sid }.jsonl`, '{"type":"assistant"}\n');
}

function clio(state: string, name = '🦉 clio') {
  write('.claude/sessions/55.json', { name, pid: 55, sessionId: CLIO_SID });

  return {
    foreground: { pid: 55 },
    labels:     { seat: 'clio' },
    status:     { state },
  };
}

function armIt(...more: string[]) {
  return arm(doors(), [
    '--handoff',
    'monday',
    '--plan',
    join(home, 'plan.md'),
    ...more,
  ]);
}

function armed() {
  write('.local/state/x/x-fleet-week-start.json', {
    armedAt:  '2027-01-03T20:00:00.000Z',
    giveUpAt: new Date(START + 6 * 3_600_000).toISOString(),
    handoff:  'monday',
    name:     '🦉 clio',
    plan:     join(home, 'plan.md'),
    sid:      SID,
    startAt:  new Date(START).toISOString(),
  } satisfies State);
}

function write(path: string, value: unknown) {
  mkdirSync(dirname(join(home, path)), { recursive: true });
  writeFileSync(
    join(home, path),
    typeof value === 'string' ? value : JSON.stringify(value),
  );
}

function read(name: string) {
  const path = join(home, '.local/state/x', name);

  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null;
}

function readState() {
  return read('x-fleet-week-start.json');
}

function readLast() {
  return read('x-fleet-week-start-last.json');
}

function called(prefix: string) {
  return world.calls.filter((argv) => argv.join(' ').startsWith(prefix));
}

/* Types */
interface World {
  calls:      string[][];
  hasSpace:   boolean;
  isOnline:   boolean;
  isPlugged:  boolean;
  isReplying: boolean;
  loggedIn:   boolean;
  loginEnds:  string;
  now:        number;
  slugs:      string[];
  terminals:  Record<string, unknown>;
}
