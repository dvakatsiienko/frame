import type { On } from 'claude-code';
import { type Engine, mock } from 'claude-code/testing';

import { LIMIT_ROWS } from '../hooks/waker.ts';
import { storeRead } from './emoji-store.ts';
import { fileRow, hostStore, processAnswer } from './fake-host.ts';
import { heldReader } from './held-reader.ts';
import { movedFile } from './moved-file.ts';
import { pollSkip } from './poll-skip.ts';
import { appendLog } from './quiet-helpers.ts';
import { recordOf, THREADS_FILE, threadsFile } from './threads.ts';

// the waker (FRM-500): a line to the session that keeps `waker:<id>`, only when the 5h window changes its rung

export const SID = 'p4c3p4c3-clio';
export const PID = 4242;
export const AWAY = { at: 0, by: 'clock', on: true };
export const MIN = 60_000;
export const HOUR = 60 * MIN;
export const NOW = new Date(2026, 10, 3, 14, 0).getTime();
export const METER = '/home/.claude/shelf/fleet/cc-usage-window.json';
export const WATCH = { [ `waker:${ SID }` ]: { since: NOW } };
// the poll this file asks for through X_STASH_POLL_MS: 5× fewer ticks than the live 4 s
export const POLL = 20_000;

export function world(
  on: On,
  initial: Record<string, unknown> = {},
  now = NOW,
  poll = POLL,
) {
  const skipPolls = pollSkip(on, poll);
  const clock = mock.clock(on, { now });
  // the parks and the alarm speak only while he is away, so he is unless a row says otherwise
  const store = new Map<string, unknown>(
    Object.entries({ afk: AWAY, ...initial }),
  );
  const files: Record<string, string> = {
    [ `/home/.claude/sessions/${ PID }.json` ]: JSON.stringify({
      name:      '🦉 clio',
      pid:       PID,
      sessionId: SID,
    }),
    [ THREADS_FILE ]: threadsFile([
      { pid: PID, sessionId: SID, ...recordOf('🦉 clio') },
    ]),
  };
  const turns: string[] = [];
  const state = {
    gate:        undefined as Promise<void> | undefined,
    isRefused:   false,
    // the transcript's rows that name a met limit
    limitRows:   '',
    refusedKey:  undefined as string | undefined,
    refusesRung: false,
    weekly:      40,
  };
  hostStore(on, store, (op, key) => {
    if (op !== 'set') return undefined;
    if (state.refusesRung && key.startsWith('waker-rung:')) return 'refused';
    if (key !== state.refusedKey) return undefined;
    state.refusedKey = undefined;

    return 'refused';
  });
  on('session.id', () => ({ value: SID }));
  on('session.cwd', () => ({ value: '/tmp' }));
  on('session.repo', () => ({
    value: { internal: false, name: null, remote: null, root: '/tmp' },
  }));
  on('session.start', (_$, e) => ({ cwd: e.cwd }));
  on('command.run', () => ({ text: '' }));
  on('ui.log', () => ({ value: undefined }));
  on('session.receive', (_$, e) => ({ text: e.text }));
  on('env.get', (_$, e) => ({
    value: e.name === 'X_STASH_POLL_MS' ? String(poll) : '/home',
  }));
  on('fs.read', (_$, e) =>
    e.path in files ? { value: files[ e.path ] ?? '' } : storeRead(e.path),
  );
  on('fs.write', (_$, e) => {
    files[ e.path ] = e.text;

    return { value: undefined };
  });
  on('fs.list', (_$, e) => ({
    value: Object.keys(files)
      .filter((f) => f.startsWith(`${ e.path }/`) && e.path.endsWith('/sessions'))
      .map((f) => fileRow(f.slice(e.path.length + 1))),
  }));
  on('process.run', (_$, e) => {
    appendLog(files, e.argv);
    movedFile(files, e.argv);

    return processAnswer(
      e.argv.includes(LIMIT_ROWS)
        ? state.limitRows
        : `${ PID }\nMon Oct 12 15:00:00 2026\n`,
    );
  });
  // every pid the registry names is alive
  heldReader(on, (argv) => (argv.at(-1) ?? '').split(',').join('\n'));
  on('tool.register', (_$, e) => ({
    value: { tool: `mcp__x-mod-stash__${ e.name }` },
  }));
  on('tool.call', () => ({ result: {}, text: 'done' }));
  on('ui.render', ($, e) => $.ui.resolve(e).Box({}));
  on('turn.complete', () => ({ text: '' }));
  on('classic.Stop', () => ({}));
  on('prompt.submit', async (_$, e) => {
    if (e.origin?.kind !== 'plugin') return { text: e.text };
    if (state.isRefused) return { drop: 'refused' };
    turns.push(e.text);
    await state.gate;

    return { text: e.text };
  });
  const meter = (used: number, left: number, age = 0, at?: number) => {
    const t = at ?? NOW;
    files[ METER ] = JSON.stringify({
      rate_limits: {
        five_hour: {
          resets_at:       Math.round((t + left) / 1000),
          used_percentage: used,
        },
        seven_day: { used_percentage: state.weekly },
      },
      written_at: Math.round((t - age) / 1000),
    });
  };
  const skip = (ms: number) => skipPolls(clock, ms);
  const skipTo = (at: number) => skip(at - clock.now());

  return { clock, files, meter, skip, skipTo, state, store, turns };
}

export const start = ($: Engine) =>
  $.session.start({ cwd: '/tmp', isInteractive: true, surface: 'desktop' });

// x's thread record carries the role; a seat given none has no record
export const seat = (
  w: ReturnType<typeof world>,
  name: string,
  role?: string,
) => {
  w.files[ `/home/.claude/sessions/${ PID }.json` ] = JSON.stringify({
    name,
    pid:       PID,
    sessionId: SID,
  });
  w.files[ THREADS_FILE ] = threadsFile([
    {
      pid:       PID,
      sessionId: SID,
      ...(role ? { display: name, role } : recordOf(name)),
    },
  ]);
};
export const MEMBER = '⚡ 🔧 codie: mods lane 4';

// a running lane whose codie sits idle, as cc's registry and the lanes file say it
export const LANE_CODIE = '⚡ 🔧 mods | FRM-729';
export const lane = (
  w: ReturnType<typeof world>,
  { endedAt, status = 'idle' }: { endedAt?: number; status?: string } = {},
) => {
  w.files[ '/home/.claude/sessions/901.json' ] = JSON.stringify({
    name:      LANE_CODIE,
    pid:       901,
    sessionId: '901-sid',
    status,
  });
  w.files[ '/home/.claude/shelf/fleet/lanes.json' ] = JSON.stringify({
    lanes: [
      {
        current: 0,
        ...(endedAt ? { endedAt } : {}),
        history: [],
        id:      'l1',
        items:   [{ done: false, text: 'the build' }],
        members: { codie: LANE_CODIE },
        movedAt: 0,
        title:   'mods lane',
      },
    ],
  });
};

export const endTurn = ($: Engine, reason: 'answer' | 'error' = 'answer') =>
  $.turn.complete({
    answer:     reason === 'error' ? '' : 'ok',
    durationMs: 1,
    isAborted:  false,
    reason,
    turnId:     't',
  });

// three hours left is a pace of 40
export const LEFT = 3 * HOUR;
export const paces = (w: ReturnType<typeof world>) =>
  w.turns.filter((t) => /^(🔋|🚨) /u.test(t));
const RUNG_NAMES: Record<string, string> = {
  'back on pace':  'resume',
  'new 5h window': 'new window',
};
export const rungs = (w: ReturnType<typeof world>) =>
  paces(w).map((t) => {
    if (t.startsWith('🚨 ')) return 'alarm';
    const word = t.match(/^🔋 (.*?)(?: %.*)?:/)?.[ 1 ] ?? '';

    return RUNG_NAMES[ word ] ?? word;
  });

export const settings = ($: Engine) =>
  $.ui.mount({
    component: 'Pane',
    plugin:    'x-mod-stash',
    props:     {
      bodyColumns: 80,
      isFocused:   false,
      placement:   'dock',
      scroll:      { bodyRows: 40, offset: 0 },
      title:       '🎛️ settings',
      view:        {},
    },
    requestId: 'stash-settings',
    surface:   'desktop',
  } as never);

export const band = ($: Engine) =>
  $.ui.mount({
    component: 'AbovePrompt',
    plugin:    'x-mod-stash',
    props:     {
      bodyColumns: 140,
      hasSurvey:   false,
      isCollapsed: false,
      isWorking:   false,
      maxRows:     12,
      scroll:      { bodyRows: 40, offset: 0 },
      view:        {},
    },
    surface: 'desktop',
  } as never);
