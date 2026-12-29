import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, expect, test, vi } from 'vitest';

const at = vi.hoisted(() => ({
  exec: async (_program: string, _args: string[]) => ({
    code:   0,
    stderr: '',
    stdout: '',
  }),
  files: new Map<string, string>(),
  read:  (path: string) => at.files.get(path) ?? null,
}));
vi.mock('herdr', () => ({
  exec:          (program: string, args: string[]) => at.exec(program, args),
  home:          () => '/Users/me',
  readTextFile:  async (path: string) => at.read(path),
  writeTextFile: async (path: string, text: string) => {
    at.files.set(path, text);

    return null;
  },
}));

const { createAppliedSync, readShownSettings, setSounds, writeSettings } =
  await import('./settings-io.js');

const FILE = '/Users/me/.claude/shelf/board/herdr-settings/settings.json';
const BROKEN = '{"rows":{"stash.wind.notice":55,}}';
beforeEach(() => at.files.clear());

// the hunt's architect-cc 22: the settings window wrote every default over a file that did not parse
test('a press in settings leaves a broken file as he left it and says so', async () => {
  at.files.set(FILE, BROKEN);
  await expect(writeSettings({ 'tabs.size': 'wide' })).rejects.toThrow(
    /broken/,
  );
  expect(at.files.get(FILE)).toBe(BROKEN);
});

test('a press writes every row of the file but the sounds switch, which has a file of its own', async () => {
  await writeSettings({ 'tabs.size': 'wide' });
  const { rows } = JSON.parse(at.files.get(FILE) ?? '');
  expect(rows[ 'tabs.size' ]).toBe('wide');
  expect(rows).not.toHaveProperty([ 'sounds.on' ]);
});

test('the second wind lines’ own sync, no press of his, leaves it too', async () => {
  at.files.set(FILE, BROKEN);
  at.files.set(
    '/Users/me/.claude/shelf/board/second-wind.json',
    JSON.stringify({ applied: { 'wind-at': 80, 'wind-notice': 70 } }),
  );
  const told: string[] = [];
  const sync = createAppliedSync((why) => told.push(why));

  for (let i = 0; i < 3; i++) await sync(true);
  expect(at.files.get(FILE)).toBe(BROKEN);
  expect(told).toHaveLength(1);
  at.files.set(FILE, '{"rows":{}}');
  await sync(true);
  at.files.set(FILE, BROKEN);
  await sync(true);
  expect(told).toHaveLength(2);
});

// FRM-784 exit 7: the row, `snd` and the hook that plays a sound go by one file; the script and the hook run for real, in
// a home of their own, a stub in the player's place
test('the sounds row and sounds-toggle flip one switch, and nothing plays while it is off', async () => {
  const HOME = mkdtempSync(join(tmpdir(), 'sounds-'));
  const files = fileURLToPath(new URL('../../../../', import.meta.url));
  const played = join(HOME, 'played');
  mkdirSync(join(HOME, 'bin'));
  mkdirSync(join(HOME, '.local/bin'), { recursive: true });
  // each play is counted as it ends, one that kept still too: a hook never waits for its own
  const asked = join(HOME, 'asked');
  writeFileSync(
    join(HOME, '.local/bin/sounds-toggle'),
    `#!/bin/sh
"${ join(files, '.local/bin/sounds-toggle') }" "$@"
echo x >> "${ asked }"
`,
    { mode: 0o755 },
  );
  writeFileSync(join(HOME, 'bin/afplay'), `#!/bin/sh\necho x >> "${ played }"\n`);
  chmodSync(join(HOME, 'bin/afplay'), 0o755);
  const run = (path: string, args: string[] = [], input = '{}') => {
    const r = spawnSync(join(files, path), args, {
      encoding: 'utf8',
      env:      { HOME, PATH: `${ HOME }/bin:${ process.env.PATH }` },
      input,
      timeout:  10_000,
    });

    return { code: r.status ?? 1, stderr: r.stderr, stdout: r.stdout.trim() };
  };
  const { exec, read } = at;
  at.exec = async (_program, args) => run('.local/bin/sounds-toggle', args);
  at.read = (path) => {
    const real = path.replace('/Users/me', HOME);

    return existsSync(real) ? readFileSync(real, 'utf8') : null;
  };
  const row = async () => (await readShownSettings()).shown[ 'sounds.on' ];
  const linesOf = (path: string) =>
    existsSync(path) ? readFileSync(path, 'utf8').split('\n').length - 1 : 0;
  /** each hook runs, and its play has ended; how many sounds played so far */
  const hooks = async (...calls: [name: string, input?: string][]) => {
    const until = linesOf(asked) + calls.length;

    for (const [ name, input ] of calls)
      run(`.claude/shelf/hooks/notification-${ name }.sh`, [], input);
    await vi.waitFor(() => expect(linesOf(asked)).toBe(until), 10_000);

    return linesOf(played);
  };
  const reply = () => hooks([ 'host-reply' ]);
  try {
    expect(await row()).toBe(true);
    expect(run('.local/bin/sounds-toggle').stdout).toBe('🔇 sounds off');
    expect([ await row(), await reply() ]).toEqual([ false, 0 ]);
    await setSounds(true);
    expect(await row()).toBe(true);
    expect(run('.local/bin/sounds-toggle', [ 'status' ]).stdout).toBe(
      '🔊 sounds on',
    );
    await setSounds(false);
    expect(run('.local/bin/sounds-toggle', [ 'status' ]).stdout).toBe(
      '🔇 sounds off',
    );
    expect(run('.local/bin/sounds-toggle', [ 'loud' ]).code).toBe(2);
    at.exec = async () => ({ code: 1, stderr: 'no room', stdout: '' });
    await expect(setSounds(true)).rejects.toThrow('no room');
    run('.local/bin/sounds-toggle');
    expect(existsSync(played)).toBe(false);
    // FRM-795: an AFK that is on holds every sound and never touches the switch, unless his row says it does not
    const states = join(HOME, '.claude/shelf/board/herdr-state');
    const settings = join(HOME, '.claude/shelf/board/herdr-settings');
    mkdirSync(states, { recursive: true });
    mkdirSync(settings, { recursive: true });
    const allThree = async (
      isAfk: boolean,
      rows?: Record<string, unknown>,
      onFor = 31,
    ) => {
      const at = Date.now() - onFor * 1000;
      writeFileSync(
        join(states, 'fleet.json'),
        JSON.stringify({ afk: { at, from: at + 30_000, on: isAfk } }),
      );
      if (rows)
        writeFileSync(
          join(settings, 'settings.json'),
          JSON.stringify({ rows }),
        );
      // each hook rings once in a while: a home that never rang
      const rang = join(HOME, '.claude/shelf/sounds');
      rmSync(rang, { force: true, recursive: true });
      mkdirSync(rang, { recursive: true });
      const agent = '{"agent_id":"a","agent_type":"scout"}';

      return await hooks(
        [ 'host-reply' ],
        [ 'spawn-init', agent ],
        [ 'spawn-reply', agent ],
      );
    };
    expect([
      await allThree(true),
      await allThree(true, { 'stash.afk.sounds-follow': true }),
    ]).toEqual([ 0, 0 ]);
    expect(run('.local/bin/sounds-toggle', [ 'status' ]).stdout).toBe(
      '🔊 sounds on',
    );
    expect([
      await allThree(true, { 'stash.afk.sounds-follow': false }),
      await allThree(false, { 'stash.afk.sounds-follow': true }),
    ]).toEqual([ 3, 6 ]);
    // and only once AFK was on for the seconds of its row, 30 for a value the row could not hold
    const quietAfter = (after: unknown, onFor: number) =>
      allThree(true, { 'stash.afk.quiets-after': after }, onFor);
    let total = 6;

    for (const [ after, onFor, sounds ] of [
      [ undefined, 10, 3 ],
      [ 0, 0, 0 ],
      [ 100, 90, 3 ],
      [ 100, 101, 0 ],
      [ 'soon', 10, 3 ],
      [ 'soon', 31, 0 ],
      [ '100', 31, 0 ],
      [ 601, 31, 0 ],
      [ -1, 10, 3 ],
    ] as const) {
      total += sounds;
      expect([ after, onFor, await quietAfter(after, onFor) ]).toEqual([
        after,
        onFor,
        total,
      ]);
    }
  } finally {
    Object.assign(at, { exec, read });
    rmSync(HOME, { force: true, recursive: true });
  }
});
